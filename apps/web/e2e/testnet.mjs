#!/usr/bin/env node
// Demo 9, end to end on Stellar testnet, in a real Chrome with nothing installed or funded beforehand:
//   open an account with the software Orak, pay, five attacks, a passkey, a cancelled and a finished key swap, the old
//   Orak refused, the new one paying, and a send from the account app.
//   pnpm start                      (in one terminal)
//   pnpm test:browser:testnet       (in another; about three and a half minutes, a minute of it the timelock)
// --record writes demos/results/9-browser-orak.json and the Orak's screens for `pnpm verify` and the site.
// SHOTS=dir saves the whole page at the moments that matter.
// The passkey comes from Chrome's virtual authenticator. Every hash is checked on Horizon before it counts.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { xdr } from "@stellar/stellar-sdk";
import { BASE, chrome, finger, reachable, screen } from "./lib.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const record = process.argv.includes("--record");
const EXPLORER = "https://stellar.expert/explorer/testnet/tx/", HORIZON = "https://horizon-testnet.stellar.org/transactions/";
await reachable();
const b = await chrome();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();
const errors = [];
p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
p.on("pageerror", (e) => errors.push(e.message));
const cdp = await ctx.newCDPSession(p);
await cdp.send("WebAuthn.enable");
await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });

const { hold, reject, letGoEarly } = finger(p);
const T0 = Date.now();
const say = (m) => console.log(`${((Date.now() - T0) / 1000).toFixed(1).padStart(6)}s  ${m}`);
const button = (re) => p.getByRole("button", { name: re }).first();
const snap = (name) => process.env.SHOTS && p.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) });
/** Waits for a heading. If the page asks about a network fee on the way, it reads the figure and pays. */
const heading = async (re, ms = 90_000) => {
  const dialog = p.getByRole("alertdialog");
  for (;;) {
    const want = p.getByRole("heading", { name: re }).first();
    await want.or(dialog).first().waitFor({ timeout: ms });
    if (!(await dialog.count())) return;
    say(`asked    ${(await dialog.innerText()).replace(/\s+/g, " ")}`);
    await snap("fee-asked");
    await dialog.getByRole("button", { name: /Pay it/ }).click();
    await dialog.waitFor({ state: "detached" });
  }
};
/** What the page says a payment cost, once it landed. */
const feePaid = async () => {
  const shown = Number((await p.locator(".fee", { hasText: "Fee paid" }).innerText()).match(/[\d.]+/)[0]), real = (await saved()).log[0].tx.fee;
  if (Math.abs(shown - real) > real * 0.05) throw new Error(`the page says the fee was ${shown} XLM, the network charged ${real}`);
  say(`fee paid ${shown} XLM on the page, ${real} charged`);
};
const text = (re, ms = 60_000) => p.getByText(re).first().waitFor({ timeout: ms });
const settle = (ms = 400) => p.waitForTimeout(ms);
const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem("orak.soft.account.v1") ?? "{}"));
const last = async (kind) => {
  const row = (await saved()).log?.[0];
  if (row?.kind !== kind) throw new Error(`expected the last entry to be "${kind}", got "${row?.kind}"`);
  return row;
};
const expect = async (kind, result, why) => {
  const row = await last(kind);
  if (row.result !== result) throw new Error(`${kind}: expected ${result}, got ${row.result} (${row.why ?? ""})`);
  if (why && !why.test(row.why ?? "")) throw new Error(`${kind}: expected ${why}, got "${row.why}"`);
  say(`${result.padEnd(8)} ${row.what}${row.why ? ` (${row.why})` : ""}${row.tx ? `  ${row.tx.hash.slice(0, 12)}…` : ""}`);
};
const shots = {};
const shoot = async (kind, name) => {
  if (!record) return;
  const f = `demos/shots/9-${name}.png`;
  fs.writeFileSync(path.join(repo, f), await screen(p));
  (shots[kind] ??= []).push(f);
};
const attack = async (label) => {
  await p.getByRole("radio", { name: label }).click();
  await button(/^Attack$/).click();
};

let failed;
try {
  await p.goto(BASE + "/try");
  await text(/Opening costs \d+/); // the price is there before anyone agrees to it
  await snap("open-cost");
  await button(/Make my keys/).click();
  await heading(/Your keys are made/);
  await settle();
  await hold(); // "I wrote them"
  await heading(/^Send$/);
  await expect("open", "landed");
  const first = Date.now();

  // the amount is typed on the phone's own keys
  for (const k of ["2", "5"]) await p.getByRole("button", { name: k, exact: true }).click();
  if ((await p.getByLabel("Amount in XLM").inputValue()) !== "25") throw new Error("the phone's keypad did not type the amount");
  await button(/Ask the Orak/).click();
  await heading(/Check the Orak/);
  await settle();
  await shoot("pay", "browser-review");
  await letGoEarly(); // letting go early must sign nothing
  await settle(300);
  if ((await saved()).log[0].kind !== "open") throw new Error("letting go early must not sign");
  await hold();
  await heading(/^Landed$/);
  await settle();
  await shoot("pay", "browser-signed");
  await expect("pay", "landed");
  await feePaid();
  await snap("landed");
  say(`first payment ${((Date.now() - T0) / 1000).toFixed(0)} s after the page opened (${((Date.now() - first) / 1000).toFixed(0)} s after the account did)`);

  await p.goto(BASE + "/try/attack");
  await attack(/Swap the address/);
  await heading(/Different address/);
  await settle();
  await shoot("swap", "browser-wont-sign");
  await hold(); // there is no Sign button: holding there does nothing but press the wide Reject
  await heading(/Nothing was signed/);
  await expect("swap", "stopped", /would not sign/);
  for (const [label, kind, why] of [
    [/Steal today’s key/, "steal", /PqSignatureMissing/],
    [/Forge the quantum-safe key/, "fake", /signature check failed/],
    [/Reuse your last/, "replay", /signature check failed/],
  ]) {
    await attack(label);
    await heading(/Refused on chain/);
    await expect(kind, "refused", why);
  }
  await attack(/Lie to the Orak/);
  await heading(/Is that Alice/);
  await settle();
  await reject();
  await heading(/Nothing was signed/);
  await expect("lie", "stopped");

  await p.goto(BASE + "/try/rotate");
  await button(/Add a passkey/).click();
  await heading(/Set a new passkey/);
  await settle();
  await shoot("passkey", "browser-passkey");
  await hold();
  await heading(/Unbox a new Orak/);
  await expect("passkey", "landed");
  await button(/Start the new Orak/).click();
  await heading(/It made its own keys/);
  await settle();
  await hold();
  await heading(/Ask to switch/);
  await settle(1500);
  await snap("ask-to-switch");
  await button(/Use my passkey/).click();
  await heading(/clock is running/);
  await expect("propose", "landed");
  await button(/Cancel with the old Orak/).click();
  await heading(/Cancel the key rotation/);
  await settle();
  await shoot("cancel", "browser-cancel");
  await hold();
  await heading(/Ask to switch/);
  await expect("cancel", "landed");
  await settle();
  await button(/Use my passkey/).click();
  await heading(/clock is running/);
  await expect("propose", "landed");
  await button(/Finish the swap/).waitFor({ timeout: 120_000 });
  await button(/Finish the swap/).click();
  await heading(/The new Orak is in/);
  await expect("finish", "landed");
  const showing = (re) => p.waitForFunction((s) => new RegExp(s).test(document.querySelector(".orak-glass").getAttribute("aria-label")), re, { timeout: 30_000 });
  await button(/Let the old one try/).click();
  await showing("Send 5 XLM");
  await settle();
  await hold();
  await heading(/Refused on chain/);
  await expect("old", "refused", /signature check failed/);
  await button(/Pay with the new one/).click();
  await showing("Send 5 XLM");
  await settle();
  await hold();
  await heading(/5 XLM landed/);
  await expect("pay", "landed");

  await p.goto(BASE + "/app/send");
  await button(/Ask the Orak/).click(); // the slip starts with 10 XLM to Alice
  await button(/Hold on the Orak/).waitFor({ timeout: 30_000 });
  await settle();
  await hold();
  await text(/^Landed$/);
  await expect("pay", "landed");
  await feePaid();
  await settle();
  await snap("app-send-landed");
} catch (e) {
  failed = e.message.split("\n")[0];
  await p.screenshot({ path: path.join(process.env.TMPDIR ?? "/tmp", "orak-e2e-failed.png") }).catch(() => {});
}
const st = await saved().catch(() => ({}));
const secs = Math.round((Date.now() - T0) / 1000);
await b.close();
if (failed) {
  console.error(`\nFAILED: ${failed}`);
  process.exit(1);
}
if (errors.length) {
  console.error(`\nFAILED: the page logged errors: ${[...new Set(errors)].slice(0, 4).join(" | ")}`);
  process.exit(1);
}

// ------------------------------------------------------------------ what the chain says
const ORAK = "Orak Stellar firmware in a browser (WebAssembly, not the device)";
const WHO = { "your Orak": ORAK, "the old Orak": `${ORAK}, the replaced one`, "your passkey": "Passkey (WebAuthn, Chrome virtual authenticator)", "the attacker": "Attacker script (this page)" };
async function onHorizon(hash) {
  for (let i = 0; i < 20; i++) {
    const r = await fetch(HORIZON + hash);
    if (r.ok) return r.json();
    await new Promise((f) => setTimeout(f, 1500));
  }
  throw new Error(`Horizon does not know ${hash}`);
}
const steps = [];
const rows = [...st.log].reverse();
rows.splice(1, 0, { kind: "fund", what: "friendbot funds it with 10,000 test XLM", by: "friendbot", result: "landed", tx: st.opened.fund });
for (const r of rows) {
  const step = { what: r.what, signer: WHO[r.by] ?? (r.by === "friendbot" ? "Friendbot (G-account)" : "Fee payer (G-account)"), expected: r.result === "landed" ? "accepted" : "refused" };
  if (r.tx) {
    const h = await onHorizon(r.tx.hash);
    const want = r.result === "landed";
    if (r.tx.fee !== undefined && r.tx.fee !== Number(h.fee_charged) / 1e7) throw new Error(`${r.what}: the page kept a fee of ${r.tx.fee} XLM, Horizon says ${Number(h.fee_charged) / 1e7}`);
    if (h.successful !== want) throw new Error(`${r.what}: the page said ${r.result}, Horizon says successful=${h.successful}`);
    const ext = xdr.TransactionEnvelope.fromXdr(h.envelope_xdr, "base64").v1?.tx?.ext;
    const instructions = ext?.sorobanData && Number(ext.sorobanData.resources.instructions); // the budget the transaction declared
    if (r.by !== "friendbot" && !instructions) throw new Error(`${r.what}: no instruction budget in its envelope`);
    step.tx = {
      hash: r.tx.hash, status: want ? "SUCCESS" : "FAILED", ledger: h.ledger, explorer: EXPLORER + r.tx.hash, horizon: HORIZON + r.tx.hash, instructions,
      horizonChecked: { successful: h.successful, ledger: h.ledger, createdAt: h.created_at, feeCharged: h.fee_charged, operationCount: h.operation_count }, feeCharged: h.fee_charged,
    };
  }
  if (r.why) step.simulation = { ok: false, error: r.why };
  if (shots[r.kind]) {
    step.screenshots = shots[r.kind];
    delete shots[r.kind];
  }
  steps.push(step);
}
const txs = steps.filter((x) => x.tx);
console.log(`\nPASS in ${secs} s: ${txs.length} transactions match Horizon, ${txs.filter((x) => x.tx.status === "FAILED").length} of them refused on chain; ${steps.length - txs.length} attacks stopped on the Orak. Account ${st.account}`);
if (record) {
  const out = { id: "9-browser-orak", title: "An Orak in the browser: open, pay, attack, replace", ranAt: new Date().toISOString(), network: "testnet", account: st.account, seconds: secs, steps, passed: true };
  fs.writeFileSync(path.join(repo, "demos/results/9-browser-orak.json"), JSON.stringify(out, null, 2) + "\n");
  console.log("wrote demos/results/9-browser-orak.json");
}

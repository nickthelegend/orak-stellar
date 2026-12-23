#!/usr/bin/env node
// Demo 9, end to end on Stellar testnet, in a real Chrome with nothing installed or funded beforehand:
//   open an account with the software Orak, pay, five attacks, a passkey, a cancelled and a finished key swap, the old
//   Orak refused, the new one paying, a send from the account app and one at phone width. On the way the fee key is
//   emptied, so the page has to get more test XLM by itself, and storage is priced out of reach once.
//   pnpm start                      (in one terminal)
//   pnpm test:browser:testnet       (in another; about four minutes, a minute of it the timelock)
// --record writes demos/results/9-browser-orak.json and the Orak's screens for `pnpm verify` and the site.
// SHOTS=dir saves the whole page at the moments that matter.
// The passkey comes from Chrome's virtual authenticator. Every hash is checked on Horizon before it counts.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Asset, Keypair, Networks, Operation, TransactionBuilder, rpc } from "@stellar/stellar-sdk";
import { BASE, budget, chrome, finger, picture, reachable, screen } from "./lib.mjs";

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
const snap = (name) => process.env.SHOTS && picture(p, { path: path.join(process.env.SHOTS, `${name}.png`) });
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

/** Sends the page's fee money away, all but the XLM it has to keep and 0.01 more, so the next step needs a top-up even when storage is
 *  cheap: on Dec 23 2026 it cost under 1 XLM. A throwaway faucet key, read from this test's own browser. */
const emptyPurse = async () => {
  const s = new rpc.Server("https://soroban-testnet.stellar.org"), k = Keypair.fromSecret((await saved()).payer);
  const from = await s.getAccount(k.publicKey()), h = await (await fetch(`https://horizon-testnet.stellar.org/accounts/${k.publicKey()}`)).json();
  const amount = (Number(h.balances.find((x) => x.asset_type === "native").balance) - 1.011).toFixed(7); // 1 it must keep, 0.001 for this payment
  const tx = new TransactionBuilder(from, { fee: "10000", networkPassphrase: Networks.TESTNET }).addOperation(Operation.payment({ destination: ALICE, asset: Asset.native(), amount })).setTimeout(60).build();
  tx.sign(k);
  await s.sendTransaction(tx);
  await onHorizon(Buffer.from(tx.hash()).toString("hex"));
  say(`emptied  the page's fee key: ${Number(amount).toLocaleString("en-US")} XLM sent away`);
  return k.publicKey();
};
/** Merges into an account, from Horizon: the top-ups it had. */
const topUps = async (who) => (await (await fetch(`https://horizon-testnet.stellar.org/accounts/${who}/payments?limit=200&order=desc`)).json())._embedded.records.filter((x) => x.type === "account_merge" && x.into === who).map((x) => x.transaction_hash);

const ALICE = JSON.parse(fs.readFileSync(path.join(repo, "demos/results/2-address-swap.json"), "utf8")).steps[1].device[0].review.to;

let failed;
const extra = [];
try {
  await p.goto(BASE + "/try");
  await text(/The faucet pays the \d+/); // the price is there before anyone agrees to it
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

  // storage priced far past what the wallet can get, however cheap it is today (testnet's own replies, scaled): the recorded swap, with the price
  const dear = await ctx.newPage(), k = 200_000 / (await saved()).log.find((x) => x.kind === "open").tx.fee;
  await dear.route(/soroban-testnet/, async (route) => {
    if (!/"simulateTransaction"/.test(route.request().postData() ?? "")) return route.continue();
    const res = await route.fetch(), j = await res.json();
    if (j.result?.minResourceFee) j.result.minResourceFee = String(Math.round(Number(j.result.minResourceFee) * k));
    return route.fulfill({ response: res, json: j });
  });
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await dear.setViewportSize({ width, height });
    await dear.goto(BASE + "/try/rotate");
    await dear.getByRole("heading", { name: "A recorded swap." }).waitFor({ timeout: 45_000 });
    const line = await dear.getByText(/Testnet is too dear now/).innerText(), wide = await dear.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (wide > 0) throw new Error(`the recorded swap scrolls sideways by ${wide}px at ${width}`);
    if (process.env.SHOTS) await dear.waitForTimeout(1500), await dear.screenshot({ path: path.join(process.env.SHOTS, `swap-out-of-reach-${width}.png`) });
    say(`shown    a recorded swap at ${width}: ${line}`);
  }
  await dear.unrouteAll({ behavior: "ignoreErrors" });
  await dear.close();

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
  const payer = await emptyPurse(), had = (await topUps(payer)).length;
  await button(/Use my passkey/).click();
  const topping = p.getByText("Getting more test XLM").first().waitFor({ timeout: 90_000 }).then(async () => (await snap("topping-up"), say("shown    Getting more test XLM")));
  await heading(/clock is running/);
  await topping;
  await expect("propose", "landed");
  for (const h of (await topUps(payer)).slice(0, -had || undefined)) extra.push(h), say(`topped up by a merge  ${h}`);
  if (!extra.length) throw new Error("the page said it was getting more test XLM, but Horizon has no merge");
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

  // the whole way at phone width
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: false });
  const small = async (name) => process.env.SHOTS && fs.writeFileSync(path.join(process.env.SHOTS, `${name}.png`), Buffer.from((await cdp.send("Page.captureScreenshot", { format: "png" })).data, "base64")); // p.screenshot() would go back to the wide page
  await p.goto(BASE + "/try");
  await button(/Ask the Orak/).click();
  await showing("Send 25 XLM");
  await settle();
  await hold();
  await text(/Network fee [\d.]+ XLM/);
  await small("fee-after-signing-390");
  await heading(/^Landed$/);
  await expect("pay", "landed");
  await feePaid();
  await settle(2500);
  await small("fee-paid-390");
} catch (e) {
  failed = e.message.split("\n")[0];
  await picture(p, { path: path.join(process.env.TMPDIR ?? "/tmp", "orak-e2e-failed.png") }).catch(() => {});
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
    const instructions = budget(h.envelope_xdr);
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
console.log(`\nPASS in ${secs} s: ${txs.length} transactions match Horizon, ${txs.filter((x) => x.tx.status === "FAILED").length} of them refused on chain; ${extra.length} top-up${extra.length === 1 ? "" : "s"}; ${steps.length - txs.length} attacks stopped on the Orak. Account ${st.account}`);
if (record) {
  const out = { id: "9-browser-orak", title: "An Orak in the browser: open, pay, attack, replace", ranAt: new Date().toISOString(), network: "testnet", account: st.account, seconds: secs, steps, passed: true };
  fs.writeFileSync(path.join(repo, "demos/results/9-browser-orak.json"), JSON.stringify(out, null, 2) + "\n");
  console.log("wrote demos/results/9-browser-orak.json");
}

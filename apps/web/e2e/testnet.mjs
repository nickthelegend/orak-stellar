#!/usr/bin/env node
// Demo 9, end to end on Stellar testnet, in a real Chrome with nothing installed or funded beforehand:
//   open an account with the software Orak, pay, five attacks, a passkey, a cancelled and a finished key swap, the old
//   Orak refused, the new one paying, a send from the account app and one at phone width. On the way the fee key is
//   emptied, so the page has to get more test XLM by itself, and storage is priced out of reach once.
//   pnpm start                      (in one terminal)
//   pnpm test:browser:testnet       (in another; about four minutes, a minute of it the timelock)
//   pnpm test:browser:testnet pay   only the payments and the attacks; `lose` is the other half. Each opens its own account.
// --record writes demos/results/9-browser-orak.json and the Orak's screens for `pnpm verify` and the site.
// --phone does the same on a 390 x 844 page, and looks at every step of Send, Attack it and Lose it there, at 360 x 740 and
// at 390 x 664 (the browser's own bar showing) for words or buttons that lie on the Orak, on its label or on each other.
// The kept run has no WebGL: only there the Orak's own frame buffer is a canvas that can be read.
// SHOTS=dir saves the whole page at the moments that matter.
// The passkey comes from Chrome's virtual authenticator. Every hash is checked on Horizon before it counts.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Asset, Keypair, Networks, Operation, TransactionBuilder, rpc } from "@stellar/stellar-sdk";
import { BASE, FLAT, budget, chrome, finger, early, onTop, picked, picture, reachable, screen } from "./lib.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const record = process.argv.includes("--record"), phone = process.argv.includes("--phone"), SIZE = phone ? { width: 390, height: 844 } : { width: 1440, height: 900 };
const half = process.argv.slice(2).find((x) => !x.startsWith("-")), does = (x) => !half || half === x;
if (record && (phone || half)) throw new Error("the kept run is the wide one, and whole: --record alone");
if (half && half !== "pay" && half !== "lose") throw new Error(`there is no half called ${half}: pay, lose`);
const EXPLORER = "https://stellar.expert/explorer/testnet/tx/", HORIZON = "https://horizon-testnet.stellar.org/transactions/";
await reachable();
const b = await chrome(record ? FLAT : []);
const ctx = await b.newContext({ viewport: SIZE });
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
  const shown = Number((await p.locator(".fee, .desk-type p", { hasText: /Fee paid|fee/ }).innerText()).match(/fee (?:paid )?([\d.]+)/i)[1]), real = (await saved()).log[0].tx.fee;
  if (Math.abs(shown - real) > real * 0.05) throw new Error(`the page says the fee was ${shown} XLM, the network charged ${real}`);
  say(`fee paid ${shown} XLM on the page, ${real} charged`);
};
const text = (re, ms = 60_000) => p.getByText(re).first().waitFor({ timeout: ms });
const settle = (ms = 400) => p.waitForTimeout(ms);
/** The Orak on the table is open, with this on its screen, and stands still. */
const asks = (says, on) => picked(p, says, on, 90_000).then(() => settle(1000));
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
// what lies on top of something else, at every step the page shows while the Orak stands still
const crowded = new Set(), walked = new Set();
const look = async () => {
  const now = await p.evaluate(`({ at: [document.querySelector(".table")?.dataset.at, document.querySelector(".table")?.dataset.rest].join(), says: document.querySelector(".desk-in :is(h1, h2)")?.innerText, w: innerWidth, h: innerHeight, bad: (${onTop})(), early: (${early})() })`).catch(() => null);
  const soon = `${now?.w} x ${now?.h}, "${now?.says}": words beside the phone before it stands open`;
  if (now?.early && !crowded.has(soon)) crowded.add(soon), say(`crowded  ${soon}`);
  if (now?.at && now.says && now.at === look.was?.at && now.says === look.was.says && now.w === look.was.w && now.h === look.was.h) {
    walked.add(`${now.w} ${now.says}`);
    for (const x of now.bad) if (!crowded.has(`${now.w} x ${now.h}, "${now.says}": ${x}`)) crowded.add(`${now.w} x ${now.h}, "${now.says}": ${x}`), say(`crowded  ${[...crowded].at(-1)}`);
  }
  look.was = now;
};
let walking = true;
const walk = (async () => { for (; walking; await new Promise((f) => setTimeout(f, 200))) await look(); })();
/** A step that waits for a person, on three phones. `inView` has to be there without scrolling. */
const fits = async (name, ...inView) => {
  if (!phone) return settle();
  for (const [width, height] of [[360, 740], [390, 844], [390, 664]]) { // the last step changes the height alone, as a browser's bar does
    await p.setViewportSize({ width, height });
    await p.evaluate(() => scrollTo(0, 0));
    await settle(1300);
    await look(), await look();
    for (const x of inView) if (!(await p.locator(x).first().evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }))) crowded.add(`${width} x ${height}, ${name}: ${x} is not in view`), say(`crowded  ${[...crowded].at(-1)}`);
    if (process.env.SHOTS) await picture(p, { path: path.join(process.env.SHOTS, `${name}-${width}x${height}.png`) });
  }
  await p.setViewportSize(SIZE);
  await settle(1300);
  await look(), await look();
};
const shots = {};
const shoot = async (kind, name) => {
  if (!record) return;
  const f = `demos/shots/9-${name}.png`;
  fs.writeFileSync(path.join(repo, f), await screen(p));
  (shots[kind] ??= []).push(f);
};
const attack = async (label) => {
  const next = button(/^Next attack/);
  if (await next.count()) await next.click(); // what the last one came to is still there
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
  await text(/Free: test money pays the \d+/); // the price is there before anyone agrees to it
  await snap("open-cost");
  await fits("first");
  await button(/Make my keys/).click();
  await asks("24 new backup words", "words");
  await fits("keys-made");
  await hold(); // "I wrote them"
  await heading(/^Send$/);
  await expect("open", "landed");
  const first = Date.now();

  if (does("pay")) {
    await fits("send");
    await p.getByLabel("Amount in XLM").fill("25");
    await button(/Ask the Orak/).click();
    await asks("Send 25 XLM");
    await fits("review");
    await shoot("pay", "browser-review");
    await letGoEarly(); // letting go early must sign nothing
    await settle(300);
    if ((await saved()).log[0].kind !== "open") throw new Error("letting go early must not sign");
    await hold();
    await heading(/^Landed\.$/);
    await fits("landed");
    await shoot("pay", "browser-signed");
    await expect("pay", "landed");
    await feePaid();
    await snap("landed");
    say(`first payment ${((Date.now() - T0) / 1000).toFixed(0)} s after the page opened (${((Date.now() - first) / 1000).toFixed(0)} s after the account did)`);

    await p.goto(BASE + "/try/attack");
    await heading(/Swap the address/);
    await fits("attack");
    await attack(/Swap the address/);
    await asks("Send 25 XLM");
    await text(/The phone read something else/);
    await fits("wont-sign");
    if (!phone) await snap("wont-sign");
    await shoot("swap", "browser-wont-sign");
    await hold(); // there is no Sign button: holding there does nothing but press the wide Reject
    await heading(/Nothing was signed/);
    await expect("swap", "stopped", /would not sign/);
    await fits("swap-stopped");
    for (const [label, kind, why] of [
      [/Steal today’s key/, "steal", /PqSignatureMissing/],
      [/Forge the second key/, "fake", /signature check failed/],
      [/Reuse your last/, "replay", /signature check failed/],
    ]) {
      await attack(label);
      await heading(/Refused on chain/);
      await expect(kind, "refused", why);
      await fits(`${kind}-refused`);
      if (!phone) await settle(900), await snap(`${kind}-refused`);
    }
    await attack(/Lie to the Orak/);
    await asks("Send 25 XLM");
    await heading(/Is that Alice/);
    await fits("lie");
    await reject();
    await heading(/Nothing was signed/);
    await expect("lie", "stopped");
    await fits("lie-stopped");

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
  }
  if (does("lose")) {
    await p.goto(BASE + "/try/rotate");
    await heading(/Add a way back/);
    await fits("way-back");
    await button(/Add a passkey/).click();
    await asks("passkey");
    await fits("passkey");
    await shoot("passkey", "browser-passkey");
    await hold();
    await heading(/Unbox a new Orak/);
    await expect("passkey", "landed");
    await fits("unbox");
    await button(/Start the new Orak/).click();
    await asks("The new Orak shows its 24 new words", "words");
    await fits("new-keys");
    await hold();
    await heading(/Ask to switch/);
    await settle(1500);
    await snap("ask-to-switch");
    await fits("ask-to-switch");
    await button(/Use my passkey/).click();
    await heading(/clock is running/);
    await expect("propose", "landed");
    await fits("clock", ".desk-go .btn", ".count");
    await button(/Cancel with the old Orak/).click();
    await asks("Cancel");
    await fits("cancel");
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
    await fits("wait-over", ".desk-go .btn", ".count");
    await button(/Finish the swap/).click();
    await heading(/The new Orak is in/);
    await expect("finish", "landed");
    await fits("new-in");
    await button(/Let the old one try/).click();
    await asks("Send 5 XLM");
    await text(phone ? "The old Orak tries" : "Old Orak, software demo"); // on a phone the open Orak takes the label's place
    await fits("old-asks");
    await hold();
    await heading(/Refused on chain/);
    await expect("old", "refused", /signature check failed/);
    await fits("old-refused");
    await button(/Pay with the new one/).click();
    await asks("Send 5 XLM");
    await fits("new-asks");
    await hold();
    await heading(/^Landed\.$/);
    await expect("pay", "landed");
    await fits("new-pays");
  }
  if (does("pay")) {
    await p.goto(BASE + "/app/send");
    await button(/Ask the Orak/).click(); // the slip starts with 10 XLM to Alice
    await p.locator('.table[data-at="ringing"]').waitFor({ timeout: 30_000 }); // it rings, and opens by itself
    await picked(p, "Send 10 XLM");
    await settle(1000);
    const names = (await p.locator(".beside .kp figcaption").allInnerTexts()).join(" ");
    if (!/ed25519/.test(names) || !/ML-DSA-65/.test(names)) throw new Error(`the two keys beside the phone: "${names}"`);
    await snap("app-send-open");
    await hold();
    await heading(/^Landed\.$/);
    const drawn = (await p.locator(".desk-type .tape b").allInnerTexts()).map((x) => x.split(/\s/)[0]).join(" + ");
    if (drawn !== "64 + 3,309") throw new Error(`the signatures the page draws: "${drawn}"`);
    say(`drawn    ${drawn} bytes, the payment's own two signatures`);
    await expect("pay", "landed");
    await feePaid();
    await settle();
    await snap("app-send-landed");
    // and Approvals keeps the screen it was read on
    await p.getByRole("link", { name: "Approvals" }).first().click();
    await p.waitForFunction(() => document.querySelector('.table[data-at="open"] > p[role=status]')?.textContent.endsWith("Software demo"), undefined, { timeout: 20_000 });
    const kept = (await saved()).log[0].shot;
    if (!/^data:image\/png/.test(kept ?? "")) throw new Error("the payment's screen wasn't kept");
    await settle(1600);
    await snap("app-approvals");

    // the whole way at phone width
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: false });
    const small = async (name) => process.env.SHOTS && fs.writeFileSync(path.join(process.env.SHOTS, `${name}.png`), Buffer.from((await cdp.send("Page.captureScreenshot", { format: "png" })).data, "base64")); // p.screenshot() would go back to the wide page
    await p.goto(BASE + "/try");
    await button(/Ask the Orak/).click();
    await asks("Send 10 XLM");
    await small("asked-390");
    await hold();
    await heading(/^Landed\.$/);
    await expect("pay", "landed");
    await feePaid();
    await settle(2500);
    await small("fee-paid-390");
  }
} catch (e) {
  failed = e.message.split("\n")[0];
  await picture(p, { path: path.join(process.env.TMPDIR ?? "/tmp", "orak-e2e-failed.png") }).catch(() => {});
}
walking = false;
await walk;
const st = await saved().catch(() => ({}));
const secs = Math.round((Date.now() - T0) / 1000);
await b.close();
if (failed) {
  console.error(`\nFAILED: ${failed}`);
  process.exit(1);
}
say(`walked   ${walked.size} steps and sizes, nothing on top of anything: ${crowded.size === 0}`);
if (crowded.size) {
  console.error(`\nFAILED: words or buttons lie on something, or are out of view, in ${crowded.size} places`);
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

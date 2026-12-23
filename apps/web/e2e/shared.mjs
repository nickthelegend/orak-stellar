#!/usr/bin/env node
// Demo 10, on Stellar testnet in a real Chrome: an agent's allowance, then a treasury of three Oraks.
//   the Orak approves the allowance, the agent pays alone, the account refuses it over each cap, the Orak ends it;
//   two more Oraks make their keys, the treasury opens, money moves in, any two pay, and one alone sends nothing.
//   pnpm start                     (in one terminal)
//   pnpm test:browser:shared       (in another; about four minutes)
//   pnpm test:browser:shared allowance   or   treasury   only that half, with an account of its own
// SHOTS=dir saves each state at 1440 and 390. Every hash is checked on Horizon before it counts. New accounts, faucet money only.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BASE, chrome, cutOff, finger, picked, picture, reachable } from "./lib.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const ALICE = JSON.parse(fs.readFileSync(path.join(repo, "demos/results/2-address-swap.json"), "utf8")).steps[1].device[0].review.to;
const half = process.argv[2];
if (half && !["allowance", "treasury"].includes(half)) {
  console.error(`There is no half called ${half}. There are: allowance, treasury`);
  process.exit(1);
}
await reachable();
const b = await chrome();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();
const errors = [];
p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
p.on("pageerror", (e) => errors.push(e.message));
const { hold, reject } = finger(p);
/** What testnet says about an account, asked by the bridge and not by the page under test. */
const onChain = async (id) => {
  const r = await fetch(`${BASE}/api/account?id=${id}`);
  if (!r.ok) throw new Error(`/api/account: ${await r.text()}`);
  return r.json();
};
const T0 = Date.now(), say = (m) => console.log(`${((Date.now() - T0) / 1000).toFixed(1).padStart(6)}s  ${m}`);
const button = (name) => p.getByRole("button", { name }).first();
const said = (t, ms = 90_000) => p.getByText(t, { exact: true }).first().waitFor({ timeout: ms });
const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem("orak.soft.account.v1") ?? "{}"));
/** The phone on the table has rung and opened, with this on its screen. */
const shows = (says, screen) => picked(p, says, screen, 90_000).then(() => p.waitForTimeout(700));
const must = (ok, what) => {
  if (!ok) throw new Error(what);
  say(`ok       ${what}`);
};
const cuts = [];
/** Both widths of this state. The narrow one is also where words get cut off first. */
const snap = async (name) => {
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(1300);
    const cut = await p.evaluate(cutOff), wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (cut.length || wide > 0) cuts.push(`${name} at ${width}: ${cut.join(", ")}${wide > 0 ? ` scrolls sideways by ${wide}px` : ""}`);
    if (process.env.SHOTS) await picture(p, { path: path.join(process.env.SHOTS, `${name}-${width}.png`), fullPage: width === 390 });
  }
};
/** The words and the phone's glass keep apart, at two more window sizes. */
const apart = async (name) => {
  for (const [width, height] of [[1366, 768], [1024, 768]]) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(1300);
    const by = await p.evaluate(() => {
      const box = document.querySelector(".desk-slip, .claim, .desk-type").getBoundingClientRect(), glass = document.querySelector(".table-glass, .table-pick")?.getBoundingClientRect();
      return Math.round(glass ? Math.max(glass.left - box.right, box.top - glass.bottom) : innerWidth);
    });
    must(by > 0, `${name} at ${width}: ${by} px between the words and the phone`);
  }
};
/** Both keys stand beside the open phone, with their names. */
const keys = async (when) => {
  const names = (await p.locator(".beside .kp figcaption").allInnerTexts()).join(" ");
  must(/ed25519/.test(names) && /ML-DSA-65/.test(names), `${when}: both keys are beside the phone`);
};
const txs = [];
const last = async (kind, result, why) => {
  const row = (await saved()).log[0];
  if (row.kind !== kind || row.result !== result || (why && !why.test(row.why ?? ""))) throw new Error(`expected ${kind} ${result}, got ${row.kind} ${row.result} (${row.why ?? ""})`);
  if (row.tx) txs.push({ what: row.what, hash: row.tx.hash, landed: result === "landed" });
  say(`${result.padEnd(8)} ${row.what}${row.why ? ` (${row.why})` : ""}${row.tx ? `  ${row.tx.hash}` : ""}`);
};

let failed;
try {
  await p.goto(BASE + "/try");
  await button(/Make my keys/).click({ timeout: 60_000 });
  await shows("24 new backup words", "words");
  await p.waitForTimeout(400);
  await hold();
  await p.getByRole("heading", { name: /^Send$/ }).waitFor({ timeout: 120_000 });
  await last("open", "landed");
  const account = (await saved()).account;

  if (half !== "treasury") {
    // ---- an allowance
    await p.goto(BASE + "/app");
    await p.getByRole("link", { name: "AI agent" }).waitFor({ timeout: 30_000 });
    await snap("overview");
    await p.setViewportSize({ width: 390, height: 844 });
    await p.evaluate(() => scrollTo(0, 260));
    await p.getByRole("link", { name: "AI agent" }).click();
    await button("Ask the Orak").waitFor();
    must((await p.evaluate(() => scrollY)) === 0, "the next screen starts at its top");
    await p.waitForFunction(() => !document.querySelector(".slip .btn.primary")?.disabled, null, { timeout: 30_000 });
    await snap("allow-form");
    await apart("allow-form");
    await button("Ask the Orak").click();
    await shows("Set the agent allowance.* to G");
    await keys("the allowance");
    await snap("allow-asked");
    await hold();
    await said("It’s set.");
    await snap("allow-landed");
    await last("allow", "landed");
    const info = await onChain(account);
    must(info.agent?.perPayment === 5 && info.agent.perDay === 12 && info.agent.asset === "XLM" && info.agent.recipients.join() === ALICE, "the account on testnet has it: 5 XLM each time, 12 a day, only to Alice");
    await button("Done").click();
    await said("Left today");
    await snap("allow-set");
    const agentPays = async (amount, result) => {
      await p.getByLabel("Agent pays").fill(amount);
      await button("Let it pay").click();
      await said(result);
      await last("agent", result === "Paid." ? "landed" : "refused", result === "Paid." ? undefined : /OverAgentCap/);
    };
    await agentPays("5", "Paid.");
    await button("Again").click();
    await p.getByText("9,995 XLM in the account").waitFor({ timeout: 8000 }); // sooner than its usual 20 s
    must(true, "the balance follows the payment");
    await agentPays("6", "Over its limit."); // more than one payment may be
    await snap("allow-over");
    await button("Again").click();
    await agentPays("5", "Paid.");
    await button("Again").click();
    await agentPays("5", "Over its limit."); // 15 in a day
    await button("Again").click();
    await p.waitForFunction(() => document.querySelector(".slip-amount strong")?.textContent === "2", null, { timeout: 30_000 });
    must(true, "2 of the 12 XLM are left on the page");
    await p.goto(BASE + "/app");
    await said("AI agent");
    await p.getByText("XLM left today").first().waitFor({ timeout: 30_000 });
    await snap("overview-agent");
    await p.getByRole("link", { name: "AI agent" }).click();
    await button("Turn it off").click();
    await shows("Turn the agent off");
    await snap("allow-off");
    await hold();
    await said("It’s off.");
    await last("disallow", "landed");
    must((await onChain(account)).agent === null, "the account on testnet has no agent any more");
  }
  if (half !== "allowance") {
    // ---- a treasury
    await p.goto(BASE + "/app");
    await p.locator(".accts a", { hasText: "Treasury" }).click();
    await p.getByText(/Opening costs/).waitFor({ timeout: 30_000 });
    await snap("treasury-none");
    await p.setViewportSize({ width: 390, height: 844 });
    await apart("treasury-none");
    for (const n of [2, 3]) {
      await button(`Make Orak ${n}`).click();
      await shows("24 new words", "words");
      if (n === 2) await snap("treasury-making");
      await hold();
      await button(n === 2 ? "Make Orak 3" : "Open the treasury").waitFor({ timeout: 30_000 });
    }
    await snap("treasury-ready");
    await button("Open the treasury").click();
    await said("It’s open.");
    await last("treasury", "landed");
    const { treasury } = await saved(), t = await onChain(treasury);
    must(t.threshold === 2 && t.oraks.length === 3 && new Set(t.oraks.map((o) => o.pqFingerprint)).size === 3, `the treasury on testnet has three Oraks and takes two: ${treasury}`);
    await snap("treasury-open");
    await button("Move money in").click();
    await button("Ask the Orak").click();
    await shows("Send 100 XLM to C");
    await keys("the money for the treasury");
    await hold();
    await said("It’s in.");
    await last("pay", "landed");
    await button("Pay from it").click();
    await button("Ask Oraks 1 and 2").waitFor({ timeout: 30_000 });
    await p.goto(BASE + "/app");
    const rest = half ? "9,900" : "9,890"; // the agent of the first half paid 5 and 5 from the same account
    await p.waitForFunction((x) => (document.querySelector(".holds-xlm:not([aria-busy=true])")?.textContent ?? "").startsWith(x), rest, { timeout: 30_000 });
    must(true, `your own account has the rest: ${rest} XLM`);
    await p.goto(BASE + "/app/treasury");
    /** Which circles are filled, and which one is waited for: a signature may only show once it is here. */
    const signers = async (filled, wait) => {
      const is = (c) => p.locator(`.claim .slip-two .${c}`).allTextContents().then((x) => x.join());
      await p.waitForFunction((w) => [...document.querySelectorAll(".claim .slip-two .wait")].map((x) => x.textContent).join() === w, wait, { timeout: 60_000 });
      must((await is("signed")) === filled, `${filled ? `signed by ${filled}` : "nobody has signed"}, waiting for ${wait}`);
      must((await p.locator(".soft-chip").first().textContent()) === `Orak ${wait}, software demo`, `and the phone on the table is Orak ${wait}`);
    };
    const two = async (a, c, amount, end = "Landed.") => {
      await button(`Ask Oraks ${a} and ${c}`).waitFor({ timeout: 30_000 });
      await p.getByLabel(/^Amount in/).fill(amount);
      await button(`Ask Oraks ${a} and ${c}`).click();
      await shows(`Send ${amount} XLM`);
      await signers("", String(a));
      await keys(`Orak ${a}`);
      if (amount === "10") await snap("treasury-first");
      await hold();
      await signers(String(a), String(c));
      await shows(`Send ${amount} XLM`);
      if (amount === "10") await snap("treasury-second");
      await (end === "Landed." ? hold : reject)();
      await said(end);
      await last("pay", end === "Landed." ? "landed" : "stopped");
      if (end !== "Landed.") await snap("treasury-stopped");
    };
    await snap("treasury-send");
    await two(1, 2, "10");
    await snap("treasury-landed");
    await button("Send another").click();
    await two(1, 2, "7", "Nothing sent."); // the first held, the second said no
    await button("Send another").click();
    await button("Orak 3").click();
    await two(2, 3, "5"); // without yours
    await p.waitForTimeout(3000);
    must((await onChain(treasury)).balanceXlm === 85, "85 of the 100 XLM are left in the treasury");
    await p.goto(BASE + "/app");
    await p.getByRole("radio", { name: /Treasury/ }).click();
    await p.getByText("2 of 3 sign").waitFor({ timeout: 30_000 });
    await p.locator(".moved li").first().waitFor({ timeout: 30_000 });
    await p.setViewportSize({ width: 390, height: 844 });
    await p.waitForTimeout(600);
    const tile = await p.locator(".accts [aria-checked=true]").boundingBox();
    must(tile.x >= 0 && tile.x + tile.width <= 390, "the chosen account is in view on a phone");
    await snap("overview-treasury");
  }
} catch (e) {
  failed = e;
  if (process.env.SHOTS) await picture(p, { path: path.join(process.env.SHOTS, "failed.png"), fullPage: true });
  if (errors.length) console.error(`the page said: ${[...new Set(errors)].join(" | ")}`);
}
for (const x of txs) {
  const r = await fetch(`https://horizon-testnet.stellar.org/transactions/${x.hash}`), j = r.ok ? await r.json() : {};
  if (!r.ok || j.successful !== x.landed) failed ??= new Error(`${x.hash}: Horizon says ${r.ok ? `successful ${j.successful}` : `HTTP ${r.status}`}`);
}
if (cuts.length) failed ??= new Error(cuts.join(" | "));
if (errors.length) failed ??= new Error(`console: ${[...new Set(errors)].join(" | ")}`);
await b.close();
if (failed) {
  console.error(`\nFAIL ${failed.message}`);
  process.exit(1);
}
say(`PASS${half ? `, only the ${half}` : ""}     ${txs.filter((x) => x.landed).length} transactions landed and ${txs.filter((x) => !x.landed).length} were refused, all on Horizon`);

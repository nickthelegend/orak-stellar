#!/usr/bin/env node
// Demo 11, on Stellar testnet in a real Chrome: the page's own agent buys from Stellar's own x402 demo service (https://stellar.org/x402-demo).
//   the Orak approves a swap for a little USDC, then an allowance of 0.01 a payment and 0.025 a day; the agent buys the page twice, and the
//   account's contract refuses the third time.
//   pnpm start                     (in one terminal, without ANTHROPIC_API_KEY)
//   pnpm test:browser:agent        (in another; about two minutes)
// No AI: the page has no key here, says "Setup required", and runs the same tools as a script that it calls a script.
// SHOTS=dir saves each state at 1440 and 390. Every hash is checked on Horizon. A new account, faucet money only.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import path from "node:path";
import { BASE, chrome, cutOff, finger, picture, reachable, screen } from "./lib.mjs";

await reachable();
const brain = await fetch(`${BASE}/api/agent`).then((r) => r.json());
if (brain.ready) {
  console.error("This test never asks Claude. Start the bridge without ANTHROPIC_API_KEY.");
  process.exit(1);
}
const b = await chrome();
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const errors = [], cuts = [], txs = [], T0 = Date.now(), say = (m) => console.log(`${((Date.now() - T0) / 1000).toFixed(1).padStart(6)}s  ${m}`);
p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
p.on("pageerror", (e) => errors.push(e.message));
const { hold } = finger(p), button = (name) => p.getByRole("button", { name }).first();
const said = (t, ms = 90_000) => p.getByText(t, { exact: true }).first().waitFor({ timeout: ms });
const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem("orak.soft.account.v1") ?? "{}"));
const shows = (re) => p.waitForFunction((r) => new RegExp(r).test(document.querySelector(".orak-glass")?.getAttribute("aria-label") ?? ""), re.source, { timeout: 90_000 }).then(() => p.waitForTimeout(500));
const must = (ok, what) => {
  if (!ok) throw new Error(what);
  say(`ok       ${what}`);
};
const snap = async (name) => {
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(1300);
    const cut = await p.evaluate(cutOff), wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (cut.length || wide > 0) cuts.push(`${name} at ${width}: ${cut.join(", ")}${wide > 0 ? ` scrolls sideways by ${wide}px` : ""}`);
    if (process.env.SHOTS) await picture(p, { path: path.join(process.env.SHOTS, `${name}-${width}.png`), fullPage: width === 390 });
  }
};
const onOrak = async (name) => process.env.SHOTS && fs.writeFileSync(path.join(process.env.SHOTS, `orak-${name}.png`), await screen(p));

let failed;
try {
  await p.goto(BASE + "/try");
  await button(/Make my keys/).click({ timeout: 60_000 });
  await p.getByRole("heading", { name: /Your keys are made/ }).waitFor({ timeout: 60_000 });
  await p.waitForTimeout(400);
  await hold();
  await p.getByRole("heading", { name: /^Send$/ }).waitFor({ timeout: 120_000 });
  const { account } = await saved();
  say(`         ${account}`);

  await p.goto(BASE + "/app/agent");
  await said("It has no money yet.");
  await snap("agent-none");
  await p.getByRole("link", { name: /Set an allowance/ }).click();
  await button("Only to Alice, change").click();
  await button("stellar.org").click(); // what its page costs came from the service itself
  must((await p.getByLabel(/The most for one payment/).inputValue()) === "0.01", "stellar.org asks 0.01 for its page, and the form has it");
  await p.waitForFunction(() => !document.querySelector(".slip .btn.primary")?.disabled, null, { timeout: 30_000 });
  await snap("agent-form");
  await button("Ask the Orak").click();
  await shows(/Swap .* XLM/);
  await onOrak("agent-swap");
  await hold();
  await shows(/Set the agent allowance, only to GCHEI4PQ/);
  await onOrak("agent-allow");
  await hold();
  await said("It’s set");
  await button("Done").click();
  await said("Left today");
  await snap("agent-set");
  await p.getByRole("link", { name: "Give it a task" }).click();
  await said("Setup required");
  await snap("agent-setup");
  await button("Run a script instead").click();
  await said("Script, no AI");
  await said("Over the limit. Your account said no.", 180_000);
  await button("Run it again").waitFor({ timeout: 60_000 });
  await p.waitForTimeout(2500);
  await snap("agent-ran");
  const seen = await p.evaluate(() => {
    const r = [...document.querySelectorAll(".talk-did.bad")].at(-1).getBoundingClientRect(), box = document.querySelector(".talk-lines").getBoundingClientRect();
    return { y: scrollY, whole: r.top >= box.top && r.bottom <= Math.min(box.bottom, innerHeight) + 1 };
  });
  must(seen.y === 0 && seen.whole, "the refused payment is in view, and the page didn't scroll by itself");
  must((await p.getByText("Paid 0.01 USDC", { exact: true }).count()) === 2, "the page shows two payments and one refusal");
  // An account's first agent payment writes a record. While storage is dear the service won't pay for that, and the page pays 0.0000001 first.
  const small = p.locator(".talk-did", { hasText: "First payment ever" }), own = (await small.count()) === 1, exact = own ? "0.0049999" : "0.005";
  const left = p.locator(".talk-left"), shown = own ? "0.0049" : "0.005";
  must((await left.locator("b").textContent()) === shown && (await left.getAttribute("title")) === `${exact} USDC`, `${shown} USDC left today, and ${exact} in its title${own ? "" : ": the service paid for the record itself"}`);
  const { log } = await saved(), info = await fetch(`${BASE}/api/account?id=${account}`).then((r) => r.json());
  must(info.agent.perPayment === 0.01 && info.agent.perDay === 0.025 && info.spentToday.agent === (own ? 0.0200001 : 0.02), `testnet has the allowance, and ${info.spentToday.agent} USDC of it is spent`);
  for (const x of log) if (x.tx) txs.push({ what: x.what, hash: x.tx.hash, landed: x.result === "landed" });
  if (own) txs.unshift({ what: "The first 0.0000001 USDC", hash: (await small.locator("a").getAttribute("href")).split("/").pop(), landed: true });
  await p.goto(BASE + "/app/approvals");
  await said("Your Orak");
  await snap("agent-approvals");
} catch (e) {
  failed = e;
  if (process.env.SHOTS) await picture(p, { path: path.join(process.env.SHOTS, "agent-failed.png"), fullPage: true });
  if (errors.length) console.error(`the page said: ${[...new Set(errors)].join(" | ")}`);
}
for (const x of txs.reverse()) {
  const r = await fetch(`https://horizon-testnet.stellar.org/transactions/${x.hash}`), j = r.ok ? await r.json() : {};
  say(`${x.landed ? "landed  " : "refused "} ${x.hash}  ${x.what}`);
  if (!r.ok || j.successful !== x.landed) failed ??= new Error(`${x.hash}: Horizon says ${r.ok ? `successful ${j.successful}` : `HTTP ${r.status}`}`);
}
if (cuts.length) failed ??= new Error(cuts.join(" | "));
if (errors.length) failed ??= new Error(`console: ${[...new Set(errors)].join(" | ")}`);
await b.close();
if (failed) {
  console.error(`\nFAIL ${failed.message}`);
  process.exit(1);
}
say(`PASS     ${txs.filter((x) => x.landed).length} transactions landed and ${txs.filter((x) => !x.landed).length} was refused, all on Horizon. A script, not an AI.`);

#!/usr/bin/env node
// An account that takes Falcon-512 too, in a real Chrome on Stellar testnet: it is opened with that choice, its Orak pays once with each
// quantum-safe signature, and Horizon says what was in both payments. At 1440 and at 390 wide. About a minute and a half.
//   pnpm --filter orak-stellar-web build && pnpm test:browser:falcon [wide|phone]       SHOTS=dir saves the pages
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import path from "node:path";
import { TransactionBuilder, Networks } from "@stellar/stellar-sdk";
import { chrome, cutOff, finger, hostedCopy, onTop, picked, picture } from "./lib.mjs";

const only = process.argv[2], site = process.env.ORAK_WEB ? { url: process.env.ORAK_WEB, close() {} } : await hostedCopy(), b = await chrome();
const sleep = (ms) => new Promise((f) => setTimeout(f, ms));
/** The quantum-safe half that a landed payment really carried: its length in bytes. */
async function halfOnChain(hash) {
  for (let i = 0; i < 20; i++, await sleep(2000)) {
    const r = await fetch(`https://horizon-testnet.stellar.org/transactions/${hash}`);
    if (!r.ok) continue;
    const t = await r.json();
    if (!t.successful) throw new Error(`${hash} failed on chain`);
    const entry = TransactionBuilder.fromXDR(t.envelope_xdr, Networks.TESTNET).operations[0].auth[0].toXDR("hex"), key = "0000000f00000002707100000000000d", at = entry.indexOf(key); // the symbol "pq", then bytes
    if (at < 0) throw new Error(`${hash} carries no quantum-safe signature`);
    return parseInt(entry.slice(at + key.length, at + key.length + 8), 16);
  }
  throw new Error(`Horizon doesn't know ${hash}`);
}

async function run(name, size) {
  const ctx = await b.newContext({ viewport: size }), p = await ctx.newPage(), errors = [], { hold } = finger(p), t0 = Date.now();
  const say = (m) => console.log(`${name.padEnd(5)} ${((Date.now() - t0) / 1000).toFixed(0).padStart(3)} s  ${m}`);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const snap = async (what) => {
    await p.waitForTimeout(900);
    const bad = [...(await p.evaluate(cutOff)), ...(await p.evaluate(onTop))];
    if (process.env.SHOTS) await picture(p, { path: path.join(process.env.SHOTS, `falcon-${name}-${what}.png`) });
    if (bad.length) errors.push(`${what}: ${bad.join("; ")}`);
  };
  /** The same page in windows as low as a laptop's: nothing may lie on anything, and the way on has to be in sight. */
  const low = async (what, go) => {
    for (const [width, height] of name === "wide" ? [[1440, 780], [1280, 720], [1366, 630]] : [[390, 664], [360, 640]]) {
      await p.setViewportSize({ width, height });
      await snap(`${what}-${width}x${height}`);
      const r = await go.boundingBox();
      if (!r || r.y < 0 || r.y + r.height > height) errors.push(`${what} at ${width} x ${height}: its button is out of sight`);
      const gap = await p.evaluate(() => document.querySelector(".desk-in :is(h1, .slip-amount)").getBoundingClientRect().top - document.querySelector(".tries").getBoundingClientRect().bottom);
      if (gap < 6) errors.push(`${what} at ${width} x ${height}: ${gap.toFixed(0)} px between the tabs and what is below them`);
    }
    await p.setViewportSize(size);
  };
  const button = (re) => p.getByRole("button", { name: re }).first(), saved = () => p.evaluate(() => JSON.parse(localStorage.getItem("orak.soft.account.v1") ?? "{}"));
  await p.goto(site.url + "/try");
  await p.getByText(/Free: test money pays the \d+/).waitFor({ timeout: 60_000 });
  const choice = p.getByRole("radiogroup", { name: "Quantum-safe signature" });
  await choice.getByRole("radio", { name: /Falcon-512 too/ }).click();
  await snap("first");
  await low("first", button(/Make my keys/));
  await button(/Make my keys/).click();
  await picked(p, "24 new backup words", "words", 90_000);
  await p.waitForTimeout(1000);
  await hold();
  await p.getByRole("heading", { name: /^Send$/ }).or(p.getByRole("alert")).first().waitFor({ timeout: 90_000 });
  const opened = await saved();
  if (!opened.account) throw new Error(`no account: ${await p.getByRole("alert").allInnerTexts()}`);
  if (!opened.falcon) throw new Error("the choice was lost: an account without Falcon-512 was opened");
  say(`opened ${opened.account}, and it takes Falcon-512 too`);
  const sent = [];
  for (const [label, bytes] of [["Falcon-512", 666], ["ML-DSA-65", 3309]]) {
    await choice.getByRole("radio", { name: label }).click();
    await p.getByLabel("Amount in XLM").fill("25");
    await snap(`send-${bytes}`);
    if (bytes === 666) await low("send", button(/Ask the Orak/));
    await button(/Ask the Orak/).click();
    await picked(p, "Send 25 XLM");
    await p.locator(".kp figcaption", { hasText: label }).waitFor({ timeout: 10_000 }); // beside the phone: the key it will sign with
    await snap(`review-${bytes}`);
    await hold();
    await p.getByRole("heading", { name: /^Landed\.$/ }).waitFor({ timeout: 60_000 });
    await p.getByText(`${label} on chain`).waitFor({ timeout: 10_000 });
    await p.waitForTimeout(1800);
    await snap(`landed-${bytes}`);
    const { tx } = (await saved()).log[0], on = await halfOnChain(tx.hash);
    if (on !== bytes) throw new Error(`${label}: ${on} bytes on chain, not ${bytes}`);
    sent.push(tx.hash);
    say(`paid with ${label}: ${on} bytes on chain, fee ${tx.fee} XLM, ${tx.hash}`);
    await button(/Send another/).click();
  }
  await ctx.close();
  if (errors.length) throw new Error(`${name}: ${[...new Set(errors)].join("\n")}`);
}
const sizes = { wide: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
const done = await Promise.allSettled(Object.entries(sizes).filter(([k]) => !only || k === only).map(([k, v]) => run(k, v)));
await b.close();
site.close();
for (const d of done) if (d.status === "rejected") console.error(d.reason.message), (process.exitCode = 1);
if (!process.exitCode) console.log("ok");

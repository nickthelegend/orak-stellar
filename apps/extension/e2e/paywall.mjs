#!/usr/bin/env node
// A page that somebody else wrote: Stellar's own x402 paywall, with our module in its list of wallets (demos/paywall says what was changed, and
// builds it). It asks the extension by itself, the public facilitator sends the payment and pays the fee, and the page opens.
//   node demos/paywall/setup.mjs ../paywall       then start it as it says, and
//   PAYWALL=http://localhost:3001/protected/testnet pnpm --filter orak-stellar-extension test:paywall
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import path from "node:path";
import { ASK, asWindow, browser, button, finger, head, picture, practiceOrak } from "./lib.mjs";

const at = process.env.PAYWALL;
if (!at || !(await fetch(at).catch(() => null))) console.error("Setup required: PAYWALL=http://localhost:3001/protected/testnet, and the paywall running there (demos/paywall)."), process.exit(1);
const b = await browser({ scale: Number(process.env.DSF ?? 1) }), T0 = Date.now(), say = (m) => console.log(`${((Date.now() - T0) / 1000).toFixed(1).padStart(6)}s  ok  ${m}`);
const snap = async (name, p) => process.env.SHOTS && (await p.waitForTimeout(500), await picture(p, { path: path.join(process.env.SHOTS, `paywall-${name}.png`) }));
let failed;
try {
  const { hand, account } = await practiceOrak(b);
  say(`account ${account}`);
  const page = await b.open(at, 1100, 760);
  await button(page, /connect/i).first().click();
  await snap("kit", page);
  let w = await b.next(() => page.getByText("Orak", { exact: true }).last().click(), ASK);
  await asWindow(w);
  await button(w, "Connect").click();
  const pay = button(page, /^pay/i).first();
  await pay.waitFor({ timeout: 30_000 });
  await snap("ready", page);
  w = await b.next(() => pay.click(), ASK);
  await asWindow(w);
  await w.getByText("Answer on your Orak").waitFor({ timeout: 40_000 });
  await snap("ask", w);
  const got = page.waitForResponse((r) => !!r.headers()["payment-response"], { timeout: 90_000 });
  await finger(hand).hold();
  await head(w, "Signed.");
  const { transaction, success } = JSON.parse(Buffer.from((await got).headers()["payment-response"], "base64").toString());
  const tx = await fetch(`https://horizon-testnet.stellar.org/transactions/${transaction}`).then((r) => r.json());
  if (!success || !tx.successful) throw new Error(`the payment failed: ${transaction}`);
  say(`somebody else's page is paid through the extension: ${transaction}, fee paid by ${tx.fee_account.slice(0, 6)}…`);
  await page.waitForTimeout(2500);
  await snap("open", page);
} catch (e) {
  failed = e;
  if (process.env.SHOTS) for (const [i, p] of b.ctx.pages().entries()) await picture(p, { path: path.join(process.env.SHOTS, `paywall-failed-${i}.png`) }).catch(() => {});
}
await b.close();
if (failed) console.error(`FAILED: ${failed.stack}`), process.exit(1);

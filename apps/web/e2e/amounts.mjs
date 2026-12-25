#!/usr/bin/env node
// Amounts go to seven decimals. The longest ones, on Stellar testnet in a real Chrome, beside the open phone: a payment, nearly the whole
// account, and the swap a shop's USDC link needs. At six window sizes no word lies on the phone, on another word or outside the window, and
// nothing scrolls sideways; a short amount keeps the size it has.
//   pnpm web:build && pnpm test:browser:amounts     the built site as vercel.json has it; about a minute and a half
//   ORAK_WEB=https://… pnpm test:browser:amounts    a copy that is hosted elsewhere
// SHOTS=dir saves each step. One payment lands, 3.3894194 XLM to Alice; the others are turned down on the Orak. A new account, faucet money only.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import path from "node:path";
import { Asset, Keypair, Networks, Operation, TransactionBuilder, rpc } from "@stellar/stellar-sdk";
import { chrome, cutOff, finger, hostedCopy, onTop, picked, picture } from "./lib.mjs";

const copy = process.env.ORAK_WEB ? undefined : await hostedCopy(), BASE = copy?.url ?? process.env.ORAK_WEB, SIZES = [[1440, 810], [1440, 900], [1180, 820], [430, 932], [390, 844], [375, 667]];
const USDC = new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"), shop = Keypair.random(); // a shop of our own, for this run
/** The shop has to be able to take USDC: a trustline. */
const opensShop = async () => {
  if (!(await fetch(`https://friendbot.stellar.org?addr=${shop.publicKey()}`)).ok) throw new Error("friendbot gave the shop nothing");
  const s = new rpc.Server("https://soroban-testnet.stellar.org"), tx = new TransactionBuilder(await s.getAccount(shop.publicKey()), { fee: "10000", networkPassphrase: Networks.TESTNET }).addOperation(Operation.changeTrust({ asset: USDC })).setTimeout(120).build();
  tx.sign(shop);
  const got = await s.pollTransaction((await s.sendTransaction(tx)).hash, { attempts: 40 });
  if (got.status !== "SUCCESS") throw new Error(`the shop got no trustline: ${got.status}`);
};
const LINK = `web+stellar:pay?destination=${shop.publicKey()}&amount=12.3456789&asset_code=USDC&asset_issuer=${USDC.issuer}&memo=1042&memo_type=MEMO_ID&msg=Two%20coffees&network_passphrase=${encodeURIComponent(Networks.TESTNET)}`;
const T0 = Date.now(), say = (m) => console.log(`${((Date.now() - T0) / 1000).toFixed(1).padStart(6)}s  ${m}`), errors = [], bad = [];
const b = await chrome(), p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })).newPage();
p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
p.on("pageerror", (e) => errors.push(e.message));
const { hold, reject } = finger(p), button = (name) => p.getByRole("button", { name }).first(), head = (name, ms = 60_000) => p.getByRole("heading", { name }).first().waitFor({ timeout: ms });
/** The call beside the open phone, or what stands there after it, at every size. `short`: its amount has the page's own size. */
const look = async (name, short) => {
  for (const [width, height] of SIZES) {
    await p.setViewportSize({ width, height });
    await p.evaluate(() => scrollTo(0, 0));
    await p.waitForTimeout(1300);
    const cut = [...(await p.evaluate(cutOff)), ...(await p.evaluate(onTop))], r = await p.evaluate(() => ({ wide: document.documentElement.scrollWidth - innerWidth, big: parseFloat(getComputedStyle(document.querySelector(".claim > strong") ?? document.body).fontSize), beside: matchMedia("(min-width: 1024px) and (min-aspect-ratio: 112/100)").matches }));
    if (cut.length || r.wide > 0) bad.push(`${name} at ${width} x ${height}: ${cut.join(", ")}${r.wide > 0 ? ` scrolls sideways by ${r.wide}px` : ""}`);
    if (short && r.beside && Math.abs(r.big - Math.min(104, Math.max(60, width * 0.066))) > 0.1) bad.push(`${name} at ${width} x ${height}: a short amount is ${r.big}px`);
    if (process.env.SHOTS) await picture(p, { path: path.join(process.env.SHOTS, `amount-${name}-${width}x${height}.png`) });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.waitForTimeout(900);
  say(`${bad.some((x) => x.startsWith(name)) ? "FAIL" : "ok  "}     ${name}`);
};
/** Asks for this much; the Orak opens and shows it. */
const asks = async (amount) => {
  await p.locator(".slip-amount input").fill(amount);
  await button("Ask the Orak").click();
  await picked(p, `${amount.replace(/^9999/, "9,?999")} XLM`);
};
const no = async () => (await reject(), await head("Nothing signed."), await button("Send another").click());

let failed;
try {
  await p.goto(BASE + "/try");
  await button("Make my keys").click({ timeout: 60_000 });
  await picked(p, "24 new backup words", "words", 60_000);
  await hold();
  await button("Ask the Orak").waitFor({ timeout: 60_000 });
  await asks("10");
  await look("short", true);
  await no();
  await asks("9999.9999999");
  await look("whole");
  await no();
  await asks("3.3894194");
  await look("long");
  await hold();
  await head("Landed.");
  await look("landed");

  await opensShop();
  await p.goto(`${BASE}/app/send`);
  await button(/^Alice, change$/).click({ timeout: 60_000 });
  await p.getByPlaceholder("Address or pay link").fill(LINK);
  await button(/^Swap, then pay$/).click({ timeout: 60_000 });
  await picked(p, "[Ss]wap");
  await look("swap");
  await reject();
  await head("Nothing signed.");
  if (bad.length) throw new Error(`looks wrong: ${bad.join("; ")}`);
  if (errors.length) throw new Error(`console errors: ${errors.join(" | ")}`);
} catch (e) {
  failed = e;
  if (process.env.SHOTS) await picture(p, { path: path.join(process.env.SHOTS, "amount-failed.png") }).catch(() => {});
}
await b.close();
copy?.close();
if (failed) {
  console.error(`FAILED: ${failed.message}${errors.length ? `\n${errors.join("\n")}` : ""}${bad.length ? `\n${bad.join("\n")}` : ""}`);
  process.exit(1);
}
say(`PASS     the longest amounts fit beside the phone at ${SIZES.length} sizes, and a short one keeps its size`);

#!/usr/bin/env node
// The whole way, for real, on Stellar testnet: the packed extension, an Orak, its account, and a shop that knows Stellar Wallets Kit and our module.
// The shop is paid twice, with an approval and with a whole transaction; every payment is checked on Horizon and found again by the extension.
//   pnpm --filter orak-stellar-extension test:testnet            the practice Orak in a window beside it
//   pnpm --filter orak-stellar-extension test:testnet phone      a second browser is the phone: it shares nothing with the first but the code it scans
// The relay is the one on our server. Faucet money. SHOTS=dir saves every state. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Account, Keypair, Networks, Operation, TransactionBuilder, rpc, scValToNative } from "@stellar/stellar-sdk";
import jsQR from "jsqr";
import { chromium } from "playwright-core";
import { ASK, CHROMIUM, SITE, asWindow, browser, button, finger, head, opened, picture, popup, practiceOrak, shooter, switchOn } from "./lib.mjs";
/** Seconds a new Orak has to wait in this account, from the contract on testnet. */
const waitOf = async (contract) => {
  const ask = new TransactionBuilder(new Account(Keypair.random().publicKey(), "0"), { fee: "100", networkPassphrase: Networks.TESTNET }).addOperation(Operation.invokeContractFunction({ contract, function: "config", args: [] })).setTimeout(30).build();
  return Number(scValToNative((await new rpc.Server("https://soroban-testnet.stellar.org").simulateTransaction(ask)).result.retval).timelock);
};

const PHONE = process.argv.includes("phone"), T0 = Date.now(), done = [], paid = [], say = (m) => (done.push(m), console.log(`${((Date.now() - T0) / 1000).toFixed(1).padStart(6)}s  ok  ${m}`));
const must = (ok, what) => { if (!ok) throw new Error(what); say(what); };
const b = await browser({ scale: Number(process.env.DSF ?? 1) });
const snap = shooter(PHONE ? "phone-" : "");
let failed, second;
try {
  let home, hand, account;
  if (!PHONE) {
    const pop = await popup(b);
    await head(pop, /Connect/);
    await pop.fit();
    await snap("popup-new", pop);
    await pop.close();
    ({ home, hand, account } = await practiceOrak(b, snap));
  }
  else {
    second = await chromium.launch({ executablePath: CHROMIUM, headless: true, args: b.ours.args });
    const ctx = await second.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    home = b.home;
    await head(home, /Scan it/);
    await home.waitForTimeout(600);
    // what the phone's camera sees: a picture of the screen
    const seen = await home.evaluate(async (png) => { const i = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))])), c = new OffscreenCanvas(i.width, i.height), x = c.getContext("2d"); x.drawImage(i, 0, 0); return { w: i.width, h: i.height, d: [...x.getImageData(0, 0, i.width, i.height).data] }; }, (await home.screenshot()).toString("base64"));
    const code = jsQR(Uint8ClampedArray.from(seen.d), seen.w, seen.h)?.data;
    must(new RegExp(`^${SITE}/ring#[A-Za-z0-9_-]{43}$`).test(code ?? ""), "a camera reads the code");
    hand = await ctx.newPage();
    await hand.goto(code);
    await head(home, /tap your phone/);
    await snap("tap", home);
    await switchOn(hand);
    await head(home, /own keys/);
    await button(home, "Make them on it").click();
    await hand.waitForFunction(() => document.querySelector(".table")?.dataset.at === "open" && document.querySelector(".ck")?.dataset.screen === "words");
    await finger(hand).hold();
    await button(home, "Open its account").click();
    await opened(home);
    account = await home.locator(".copy").getAttribute("title");
  }
  say(`${PHONE ? "a phone" : "the practice Orak"} is connected, and its account is open: ${account}`);
  const sum = (x) => createHash("sha256").update(x).digest("hex"), site = sum(fs.readFileSync(new URL("../../web/public/orak/orak_account_v2.wasm", import.meta.url)));
  must(sum(await new rpc.Server("https://soroban-testnet.stellar.org").getContractWasmByContractId(account)) === site, "its contract on testnet is the site's, the one with friends");
  must((await waitOf(account)) === 86_400, "a new Orak would wait a day there: nobody picked anything else");
  await home.locator(".have h1 small").waitFor({ timeout: 30_000 });
  await snap("home-empty", home);

  const shop = await b.open(`${SITE}/shop`, 1280, 800);
  await button(shop, "Connect a wallet").click();
  await snap("shop-kit", shop);
  let w = await b.next(() => shop.getByText("Orak", { exact: true }).last().click(), ASK);
  await asWindow(w);
  await w.locator("button.main:enabled").waitFor();
  await snap("allow", w);
  await button(w, "Connect").click();
  await button(shop, "Pay 2 XLM").waitFor();
  must((await shop.locator(".shop-who .mono").textContent()).startsWith(account.slice(0, 4)), "the shop has the account, through Stellar Wallets Kit");
  await snap("shop", shop);

  const pay = async (name, what, shot) => {
    w = await b.next(() => button(shop, name).click(), ASK, 90_000); // the shop fills its till from the faucet before it asks
    await asWindow(w);
    await w.getByText("Answer on your Orak").waitFor({ timeout: 40_000 });
    const to = await w.locator(".facts dd").first().textContent(), sum = await w.locator(".sum").textContent();
    if (sum !== "2XLM" || !/^G[A-Z2-7]{55}$/.test(to)) throw new Error(`the window shows ${sum} to ${to}`);
    if (shot) await snap("ask", w), await hand.waitForTimeout(6500), await snap("ask-hand", hand);
    await finger(hand).hold();
    await head(w, "Signed.");
    if (shot) await snap("signed", w);
    await shop.locator(".shop-paid a").waitFor({ timeout: 90_000 });
    const hash = (await shop.locator(".shop-paid a").getAttribute("href")).split("/").pop();
    const [tx, ops] = await Promise.all(["", "/effects"].map((x) => fetch(`https://horizon-testnet.stellar.org/transactions/${hash}${x}`).then((r) => r.json())));
    const out = ops._embedded.records.find((e) => e.type === "contract_debited" && e.contract === account);
    must(tx.successful === true && Number(out?.amount) === 2, `${what}: ${hash}`);
    paid.push(hash);
    if (shot) await snap("shop-paid", shop);
  };
  await pay("Pay 2 XLM", "paid with an approval, checked on Horizon", true);
  await pay("As a transaction", "paid with a whole transaction, checked on Horizon");
  await home.bringToFront();
  await home.waitForFunction((n) => document.querySelectorAll(".rows a").length === n, paid.length, { timeout: 60_000 });
  const found = await home.locator(".rows a").evaluateAll((all) => all.map((a) => a.href.split("/").pop()));
  must(paid.every((h) => found.includes(h)), "the extension found both on the ledger by itself");
  await home.waitForTimeout(16_000);
  await snap("home", home);
  const pop = await popup(b);
  await pop.locator(".rows a").first().waitFor();
  await pop.locator(".have h1:not(.old) small").waitFor({ timeout: 90_000 }); // testnet can be slow; until it answers, the last balance is there, dimmed
  await pop.fit();
  await snap("popup", pop);
  if (b.errors.length) throw new Error(`errors in the pages:\n${b.errors.join("\n")}`);
} catch (e) {
  failed = e;
  if (process.env.SHOTS) for (const [i, p] of b.ctx.pages().entries()) await picture(p, { path: path.join(process.env.SHOTS, `failed-${i}.png`) }).catch(() => {});
}
await second?.close();
await b.close();
if (failed) console.error(`FAILED after ${done.length}: ${failed.stack}\n${b.errors.join("\n")}`), process.exit(1);
if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify({ at: new Date().toISOString(), by: PHONE ? "phone" : "practice", paid }, null, 2) + "\n");
console.log(`\n${done.length} checks passed`);

#!/usr/bin/env node
// Demo 13, on Stellar testnet in a real Chrome: an old account's XLM moves into the Orak account this page opened. First a sample account
// the page makes, then one from "Freighter".
//   pnpm web:build && pnpm test:browser:move     the built site as vercel.json has it; about two minutes
//   ORAK_WEB=https://… pnpm test:browser:move    a copy that is hosted elsewhere
// The extension is not real: this script plays its side of the window, with a key it made. What it signs is real, and so is every transfer.
// Not yet tried with the extension itself. SHOTS=dir saves each step. Every transfer is checked on Horizon. New accounts, faucet money only.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import path from "node:path";
import { Asset, Keypair, Networks, Operation, TransactionBuilder, rpc } from "@stellar/stellar-sdk";
import { chrome, cutOff, finger, hostedCopy, onTop, picked, picture } from "./lib.mjs";

const copy = process.env.ORAK_WEB ? undefined : await hostedCopy(), BASE = copy?.url ?? process.env.ORAK_WEB, HORIZON = "https://horizon-testnet.stellar.org";
const T0 = Date.now(), say = (m) => console.log(`${((Date.now() - T0) / 1000).toFixed(1).padStart(6)}s  ${m}`), errors = [], bad = [];
const must = (ok, what) => {
  if (!ok) throw new Error(what);
  say(`ok       ${what}`);
};
const b = await chrome(), p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })).newPage();
p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
p.on("pageerror", (e) => errors.push(e.message));
const { hold } = finger(p), button = (name) => p.getByRole("button", { name }).first(), head = (name, ms = 60_000) => p.getByRole("heading", { name }).first().waitFor({ timeout: ms }), alert = (re) => p.getByRole("alert").filter({ hasText: re }).waitFor({ timeout: 30_000 });
const look = async (name) => {
  for (const [width, height] of [[1440, 900], [1180, 820], [430, 932], [390, 844], [375, 667]]) {
    await p.setViewportSize({ width, height });
    await p.evaluate(() => scrollTo(0, 0));
    await p.waitForTimeout(1300);
    const cut = [...(await p.evaluate(cutOff)), ...(await p.evaluate(onTop))], wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (cut.length || wide > 0) bad.push(`${name} at ${width} x ${height}: ${cut.join(", ")}${wide > 0 ? ` scrolls sideways by ${wide}px` : ""}`);
    if (process.env.SHOTS) await picture(p, { path: path.join(process.env.SHOTS, `move-${name}-${width}.png`) });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.waitForTimeout(900);
};
const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem("orak.soft.account.v1") ?? "{}"));
const holds = async (g) => (await (await fetch(`${HORIZON}/accounts/${g}`)).json()).balances?.find((x) => x.asset_type === "native")?.balance;
/** The last transfer, from Horizon and not from the page: who gave what. */
const landed = async (from) => {
  const { log, account } = await saved(), tx = log[0]?.tx?.hash, on = await (await fetch(`${HORIZON}/transactions/${tx}`)).json();
  must(log[0].kind === "move" && on.successful === true && on.source_account === from && on.fee_account === from, `it landed, and the old account paid the fee: ${tx}`);
  const { _embedded: { records } } = await (await fetch(`${HORIZON}/transactions/${tx}/operations`)).json(), moved = records[0].asset_balance_changes?.[0], shown = log[0].what.match(/^[\d,.]+/)[0].replaceAll(",", "");
  must(records.length === 1 && moved?.from === from && moved?.to === account && Number(moved.amount) === Number(shown), `one transfer, of the ${shown} XLM the page had shown`);
};

/** The second old account had a life before: it holds 5 OLD, which have to stay. */
const withAsset = async (key) => {
  const s = new rpc.Server("https://soroban-testnet.stellar.org"), issuer = Keypair.random(), asset = new Asset("OLD", issuer.publicKey());
  for (const k of [key, issuer]) if (!(await fetch(`https://friendbot.stellar.org?addr=${k.publicKey()}`)).ok) throw new Error("friendbot gave nothing");
  const tx = new TransactionBuilder(await s.getAccount(key.publicKey()), { fee: "10000", networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.changeTrust({ asset }))
    .addOperation(Operation.payment({ source: issuer.publicKey(), destination: key.publicKey(), asset, amount: "5" }))
    .setTimeout(120).build();
  tx.sign(key, issuer);
  const got = await s.pollTransaction((await s.sendTransaction(tx)).hash, { attempts: 40 });
  if (got.status !== "SUCCESS") throw new Error(`the second old account got no asset: ${got.status}`);
};

// ---- Freighter's side of the window: the real extension answers the same messages (@stellar/freighter-api 6)
const old = Keypair.random(), other = Keypair.random();
let mood = "yes";
await p.exposeFunction("freighterSigns", (tx, net) => {
  if (mood === "no") return null;
  const t = TransactionBuilder.fromXdr(tx, net);
  t.sign(mood === "other" ? other : old);
  return t.toXdr();
});
const plug = (network) => p.evaluate(([publicKey, networkPassphrase]) => {
  removeEventListener("message", window.playsFreighter);
  addEventListener("message", (window.playsFreighter = async ({ data: q }) => {
    if (q?.source !== "FREIGHTER_EXTERNAL_MSG_REQUEST") return;
    const say = (x) => postMessage({ source: "FREIGHTER_EXTERNAL_MSG_RESPONSE", messagedId: q.messageId, ...x }, location.origin);
    if (q.type === "REQUEST_CONNECTION_STATUS") say({ isConnected: true });
    if (q.type === "REQUEST_ACCESS") say({ publicKey });
    if (q.type === "REQUEST_NETWORK_DETAILS") say({ networkDetails: { network: "", networkUrl: "", networkPassphrase } });
    if (q.type === "SUBMIT_TRANSACTION") {
      const signedTransaction = await window.freighterSigns(q.transactionXdr, q.networkPassphrase);
      say(signedTransaction ? { signedTransaction, signerAddress: publicKey } : { signedTransaction: "", signerAddress: "", apiError: { code: -4, message: "The user rejected this request." } });
    }
  }));
}, [old.publicKey(), network]);

let failed;
try {
  await p.goto(BASE + "/app/move");
  await head("Moving in takes an Orak.");
  say("ok       without an account there is nothing to move into, and the page says so");
  await p.goto(BASE + "/try");
  await button("Make my keys").click({ timeout: 60_000 });
  await picked(p, "24 new backup words", "words", 60_000);
  await hold();
  await head(/^Send$/, 120_000);
  await p.getByRole("link", { name: "Bring your old account" }).waitFor({ timeout: 30_000 });
  await look("opened");
  await p.goto(BASE + "/app");
  await p.getByRole("link", { name: "Bring your old account" }).first().waitFor({ timeout: 30_000 });
  await look("overview");
  await p.getByRole("link", { name: "Bring your old account" }).first().click();
  await head("Your old account has one key.");
  await look("start");

  await button("Connect Freighter").click();
  await alert("Freighter isn’t in this browser.");
  await button("Use a sample old account").click();
  await button("Move it in").waitFor({ timeout: 60_000 });
  must((await p.locator(".slip-msg").innerText()) === "Sample old account", "a sample is called a sample");
  await look("sample");
  const sample = await p.locator(".slip-facts dd").first().getAttribute("title");
  await button("Move it in").click();
  await head("Moved in.", 120_000);
  await landed(sample);
  must((await p.locator(".desk-type.done p").innerText()).startsWith(`${(Math.round(Number(await holds(sample)) * 10) / 10).toLocaleString("en-US")} XLM stays with the old key`), "what the page says stays is what Horizon says stayed");
  await look("moved");
  await p.getByRole("link", { name: "See your account" }).click();
  await p.waitForFunction(() => Number(document.querySelector(".holds-xlm")?.innerText.replace(/[^\d]/g, "")) >= 19_990, null, { timeout: 60_000 });
  say("ok       the overview holds both");

  await withAsset(old);
  const had = Number(await holds(old.publicKey()));
  await p.getByRole("link", { name: "Bring your old account" }).first().click();
  await plug(Networks.PUBLIC);
  await button("Connect Freighter").click();
  await alert("Switch Freighter to Testnet.");
  await plug(Networks.TESTNET);
  await button("Connect Freighter").click();
  await button("Move it in").waitFor({ timeout: 60_000 });
  must((await p.locator(".slip-msg").innerText()) === "Your old account" && (await p.locator(".slip-facts dd").first().getAttribute("title")) === old.publicKey(), "the account from the wallet is on the slip");
  must(/1\.\d XLM, 5 OLD$/.test(await p.locator(".slip-facts dd").nth(1).innerText()), "the slip says that the 5 OLD stay");
  await look("asset");
  mood = "no";
  await button("Move it in").click();
  await head("Nothing signed.");
  await look("refused");
  await button("Back").click();
  mood = "other";
  await button("Move it in").click();
  await alert("Nothing was sent.");
  must(Number(await holds(old.publicKey())) === had, "after a no and a wrong signature the old account still has all of it");
  await look("wrong");
  mood = "yes";
  await button("Move it in").click();
  await head("Moved in.", 120_000);
  await landed(old.publicKey());
  if (bad.length) throw new Error(`looks wrong: ${bad.join("; ")}`);
  if (errors.length) throw new Error(`console errors: ${errors.join(" | ")}`);
} catch (e) {
  failed = e;
  if (process.env.SHOTS) await picture(p, { path: path.join(process.env.SHOTS, "move-failed.png") }).catch(() => {});
}
await b.close();
copy?.close();
if (failed) {
  console.error(`FAILED: ${failed.message}${errors.length ? `\n${errors.join("\n")}` : ""}${bad.length ? `\n${bad.join("\n")}` : ""}`);
  process.exit(1);
}
say("PASS     a sample and an account from a wallet moved in. The wallet was played by this script.");

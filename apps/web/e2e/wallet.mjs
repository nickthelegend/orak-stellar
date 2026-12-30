#!/usr/bin/env node
// Demo 15, on Stellar testnet in a real Chrome: another app asks for an Orak through the module for Stellar Wallets Kit (packages/wallet). A
// page on an address of its own runs the module as it is; its window is Orak's own /sign. The Orak shows the payment and a finger holds; a
// token's approve comes back unsigned, with the Orak's own words.
//   pnpm web:build && pnpm test:browser:wallet     the built site as vercel.json has it; about a minute
//   ORAK_WEB=https://… pnpm test:browser:wallet    a copy that is hosted elsewhere
// The app is this script's, not somebody else's, and it uses the module without the kit around it. SHOTS=dir saves each step. The payment is
// checked on Horizon. New accounts, faucet money only. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { Keypair, rpc, xdr } from "@stellar/stellar-sdk";
import { TESTNET, addr, friendbot, i128, invokeAuthorized, u32 } from "orak-stellar-sdk/browser";
import { transformWithEsbuild } from "vite";
import { chrome, cutOff, finger, hostedCopy, onTop, picked, picture } from "./lib.mjs";

const copy = process.env.ORAK_WEB ? undefined : await hostedCopy(), BASE = copy?.url ?? process.env.ORAK_WEB;
const T0 = Date.now(), say = (m) => console.log(`${((Date.now() - T0) / 1000).toFixed(1).padStart(6)}s  ${m}`), errors = [], bad = [];
const must = (ok, what) => {
  if (!ok) throw new Error(what);
  say(`ok       ${what}`);
};
// ---- the app: one page, the module, two buttons
const { code } = await transformWithEsbuild(fs.readFileSync(new URL("../../../packages/wallet/src/index.ts", import.meta.url), "utf8"), "index.ts");
const PAGE = `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><title>A shop</title><button id="connect">Connect</button><button id="pay">Pay</button><script type="module">
import { OrakModule } from "/module.js";
const w = new OrakModule({ base: ${JSON.stringify(BASE)} }), said = (p) => p.then((x) => (window.said = x), (e) => (window.said = { code: e.code, message: e.message }));
connect.onclick = () => said(w.getAddress());
pay.onclick = () => said(w.signAuthEntry(window.asks, { networkPassphrase: ${JSON.stringify(TESTNET.passphrase)} }));
</script>`;
const shop = http.createServer((q, a) => a.writeHead(200, { "content-type": q.url === "/module.js" ? "text/javascript" : "text/html" }).end(q.url === "/module.js" ? code : PAGE));
await new Promise((r) => shop.listen(0, "127.0.0.1", r));
const HOST = `shop.localhost:${shop.address().port}`;

const b = await chrome(), ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
ctx.on("page", (p) => {
  p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  p.on("pageerror", (e) => errors.push(e.message));
});
const look = async (p, name, sizes = [[480, 780], [390, 844], [360, 740]]) => {
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(1300);
    const cut = [...(await p.evaluate(cutOff)), ...(await p.evaluate(onTop))], wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (cut.length || wide > 0) bad.push(`${name} at ${width} x ${height}: ${cut.join(", ")}${wide > 0 ? ` scrolls sideways by ${wide}px` : ""}`);
    if (process.env.SHOTS) await picture(p, { path: path.join(process.env.SHOTS, `wallet-${name}-${width}.png`) });
  }
  await p.setViewportSize({ width: sizes[0][0], height: sizes[0][1] });
  await p.waitForTimeout(900);
};
const s = new rpc.Server("https://soroban-testnet.stellar.org"), payer = Keypair.random(), till = Keypair.random().publicKey();
let failed;
try {
  // an account first, as anybody opens one
  const p = await ctx.newPage(), { hold } = finger(p);
  await p.goto(BASE + "/try");
  await p.getByRole("button", { name: "Make my keys" }).click({ timeout: 60_000 });
  await picked(p, "24 new backup words", "words", 60_000);
  await hold();
  await p.getByRole("button", { name: "Ask the Orak" }).waitFor({ timeout: 120_000 });
  const { account } = await p.evaluate(() => JSON.parse(localStorage.getItem("orak.soft.account.v1")));
  await p.close();
  for (const g of [payer.publicKey(), till]) await friendbot(g);

  const app = await ctx.newPage();
  await app.goto(`http://${HOST}/`);
  const asks = async (id) => (await app.evaluate(() => void delete window.said), (await Promise.all([ctx.waitForEvent("page"), app.click(id)]))[0]);
  const answer = () => app.waitForFunction(() => window.said, null, { timeout: 60_000 }).then((h) => h.jsonValue());

  let w = await asks("#connect");
  await w.getByText("wants your address.").waitFor({ timeout: 60_000 });
  must((await w.locator(".who").innerText()) === HOST, "the window names the site that asks, as the browser knows it");
  await look(w, "address");
  await w.getByRole("button", { name: "Show it" }).click();
  must((await answer()).address === account, `the app has the account's address, and nothing else: ${account}`);

  const entry = async (preimage) => app.evaluate((x) => void (window.asks = x), Buffer.from(preimage).toString("base64"));
  const invoke = (fn, args, sign) => invokeAuthorized(s, { payer, account, contract: TESTNET.xlmSac, fn, args, sign, fee: { show: () => {}, ask: async () => true } });
  const { tx } = await invoke("transfer", [addr(account), addr(till), i128(12_500_000n)], async ({ preimage }) => {
    await entry(preimage);
    w = await asks("#pay");
    const up = w.getByRole("button", { name: "Pick up" });
    await up.click({ timeout: 60_000 }).catch(() => {}); // it opens by itself after three rings
    await picked(w, "1.25 XLM", "review");
    await look(w, "review");
    await Promise.all([w.waitForEvent("close", { timeout: 60_000 }), finger(w).hold().catch((e) => { if (!w.isClosed()) throw e; })]); // with the approval the app shuts the window
    const x = await answer();
    if (!x.signedAuthEntry) throw new Error(`the app got no approval: ${x.message}`);
    return xdr.ScVal.fromXdr(x.signedAuthEntry, "base64");
  });
  must(tx?.status === "SUCCESS" && tx.horizonChecked?.successful, `the app sent it, and it landed: ${tx?.hash}`);

  const { sequence } = await s.getLatestLedger(), no = await invoke("approve", [addr(account), addr(till), i128(10_000_000_000n), u32(sequence + 10_000)], async ({ preimage }) => {
    await entry(preimage);
    w = await asks("#pay");
    const x = await answer();
    throw Object.assign(new Error(x.message ?? "signed"), { code: x.code });
  }).catch((e) => e);
  must(no.code === -3 && no.message === "Orak won't sign: it calls approve", `an approve comes back unsigned: "${no.message}"`);
  if (bad.length) throw new Error(`looks wrong: ${bad.join("; ")}`);
  if (errors.length) throw new Error(`console errors: ${errors.join(" | ")}`);
} catch (e) {
  failed = e;
  if (process.env.SHOTS) for (const [i, p] of ctx.pages().entries()) await picture(p, { path: path.join(process.env.SHOTS, `wallet-failed-${i}.png`) }).catch(() => {});
}
await b.close();
copy?.close(), shop.close(), shop.closeAllConnections();
if (failed) {
  console.error(`FAILED: ${failed.message}${errors.length ? `\n${errors.join("\n")}` : ""}${bad.length ? `\n${bad.join("\n")}` : ""}`);
  process.exit(1);
}
say("PASS     another app got an address and one approval, and no approve.");

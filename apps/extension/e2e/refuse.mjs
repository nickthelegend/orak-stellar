#!/usr/bin/env node
// Everything that must not become a yes, tried in a real browser with the packed extension and a real account on testnet: sites that weren't
// allowed, frames, mainnet, bytes that say something else, a second ask, a changed ask, windows and pages that close, the relay down, the Orak gone.
// The relay is one on this computer, so that it can be cut off. Copyright (c) 2026 Nivesh Gajengi. MIT License.
//   pnpm --filter orak-stellar-extension test:browser        about three minutes; SHOTS=dir saves every state
import path from "node:path";
import { Address, Keypair, Networks, hash, nativeToScVal, rpc, xdr } from "@stellar/stellar-sdk";
import { serve } from "../../../packages/relay/src/relay.ts";
import { ASK, HAND, ID, asWindow, browser, button, finger, head, picture, practiceOrak, strangers } from "./lib.mjs";

const T0 = Date.now(), done = [], say = (m) => (done.push(m), console.log(`${((Date.now() - T0) / 1000).toFixed(1).padStart(6)}s  ok  ${m}`));
const same = (got, want, what) => {
  for (const k in want) if (want[k] instanceof RegExp ? !want[k].test(got?.[k]) : got?.[k] !== want[k]) throw new Error(`${what}: ${JSON.stringify(got)}`);
  say(what);
};
const relay = serve(), sites = await strangers();
await new Promise((r) => relay.listen(0, "127.0.0.1", r));
const b = await browser({ relay: `http://127.0.0.1:${relay.address().port}/relay`, scale: Number(process.env.DSF ?? 1) });
const snap = async (name, p) => process.env.SHOTS && (await p.waitForTimeout(450), await picture(p, { path: path.join(process.env.SHOTS, `${name}.png`) }));
const TESTNET = "Test SDF Network ; September 2015", XLM = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC", s = new rpc.Server("https://soroban-testnet.stellar.org");
let failed;
try {
  const { home, hand, account } = await practiceOrak(b);
  say(`a practice Orak and its account ${account}`);
  const { sequence } = await s.getLatestLedger(), to = Keypair.random().publicKey();
  const i128 = (n) => nativeToScVal(n, { type: "i128" }), adr = (a) => new Address(a).toScVal();
  const call = (at, functionName, args, subInvocations = []) => new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({ contractAddress: new Address(at).toScAddress(), functionName, args })), subInvocations });
  const pays = (n, from = account, token = XLM) => call(token, "transfer", [adr(from), adr(to), i128(n)]);
  const entry = (inv, { net = TESTNET, until = sequence + 150 } = {}) => xdr.HashIdPreimage.envelopeTypeSorobanAuthorizationWithAddress(new xdr.HashIdPreimageSorobanAuthorizationWithAddress({ networkId: hash(new TextEncoder().encode(net)), nonce: BigInt(Math.floor(Math.random() * 1e15)), signatureExpirationLedger: until, address: new Address(account).toScAddress(), invocation: inv })).toXdr("base64");
  const ask = (inv, o) => ({ t: "entry", entry: entry(inv, o), address: account, network: TESTNET });
  const site = await b.open(sites.a, 900, 640), other = await b.open(sites.b, 900, 640);
  const heard = (p, ms = 30_000) => p.waitForFunction(() => window.heard, undefined, { timeout: ms }).then((h) => h.jsonValue());
  const start = async (p, q) => { const w = await b.next(() => p.evaluate((q) => start(q), q), ASK); await asWindow(w); return w; };

  // ---- before a site is allowed
  same(await site.evaluate((q) => ask(q), ask(pays(1n))), { t: "no", code: -3, message: "This site isn't connected to Orak." }, "a site that wasn't allowed can't ask for a signature");
  same(await site.evaluate(() => ask({ t: "address", quiet: true })), { t: "no", code: -3 }, "and learns nothing by asking quietly");
  let w = await start(site, { t: "address" });
  await button(w, "Connect").waitFor();
  await snap("allow", w);
  await w.close();
  same(await heard(site), { t: "no", code: -4, message: "Orak's window was closed. Nothing was signed." }, "closing the window is a no");
  w = await start(site, { t: "address" });
  await button(w, "Not now").click();
  same(await heard(site), { t: "no", code: -4, message: "The person said no." }, "so is Not now");
  w = await start(site, { t: "address" });
  await button(w, "Connect").click();
  same(await heard(site), { t: "address", address: account }, "Connect gives the site the address, once and for all");
  await head(w, "Connected.");
  await snap("connected", w);
  await w.waitForEvent("close", { timeout: 10_000 });
  same(await site.evaluate(() => ask({ t: "address", quiet: true })), { t: "address", address: account }, "it is known the next time, without a window");
  same(await other.evaluate((q) => ask(q), ask(pays(1n))), { t: "no", message: "This site isn't connected to Orak." }, "another site isn't, on the same computer");

  // ---- who can't ask at all
  const outside = await b.open(`${sites.a}/frame`, 900, 640), frame = outside.frames().find((f) => f.parentFrame());
  same(await frame.evaluate(() => ask({ t: "address", quiet: true })), { t: "no", message: "Orak answers no page inside another page." }, "the same site inside another page gets no answer");
  await outside.close();
  const pretends = await site.evaluate((id) => new Promise((r) => { const f = document.createElement("iframe"); f.src = `chrome-extension://${id}/ask.html`; f.onload = () => r(f.contentDocument === null ? "blocked or opaque" : "open"); document.body.append(f); setTimeout(() => r("nothing"), 2000); }), ID);
  const blocked = !site.frames().some((f) => f.url().startsWith("chrome-extension://"));
  same({ blocked, pretends }, { blocked: true }, "a site can't put the extension's window into its own page");
  same(await site.evaluate(() => ask({ t: "yes", answer: { signed: "AAAA" } }, "some-id")), { t: "no", message: "Orak doesn't know this request." }, "nor speak as that window");

  // ---- what can't be asked. The Orak never hears of it
  const wont = async (q, line, message, what, shot) => {
    const w = await start(site, q);
    await head(w, line);
    if (shot) await snap(shot, w);
    same(await heard(site), { t: "no", code: -3, message }, what);
    await button(w, "Close").click();
  };
  await wont({ ...ask(pays(1n)), network: Networks.PUBLIC }, /real money/, "Orak won't sign: it is for mainnet, with real money", "mainnet is refused by its name", "mainnet");
  await wont(ask(pays(1n), { net: Networks.PUBLIC }), /real money/, "Orak won't sign: it is for mainnet, with real money", "and by the bytes, whatever the site calls it");
  await wont({ ...ask(pays(1n)), entry: "AAAA" }, /can’t read/, "Orak won't sign: it can't be read", "what can't be read is refused", "unreadable");
  await wont(ask(call(XLM, "approve", [adr(account), adr(to), i128(1n), xdr.ScVal.scvU32(9e6)])), /approve/, "Orak won't sign: it calls approve", "a call that isn't a payment or a swap is refused, by name", "unknown-call");
  await wont(ask(pays(1n, account, account)), /./, "Orak won't sign: an app can't change this account", "nobody changes the account from a site");
  await wont(ask(call(XLM, "transfer", [adr(account), adr(to), i128(1n)], [pays(9n)])), /hidden/, "Orak won't sign: a payment with something else in it", "a payment with another one hidden in it is refused", "hidden");
  await wont(ask(pays(1n), { until: sequence + 400_000 }), /too long/, "Orak won't sign: it would stay good for more than a day", "an approval that stays good for weeks is refused");

  // ---- while one is open
  w = await start(site, ask(pays(20_000_000n)));
  await w.getByText("Answer on your Orak").waitFor();
  await snap("ask", w);
  await snap("ask-hand", hand);
  await w.waitForTimeout(40_000); // Chrome ends a worker that nothing was said to for 30 seconds, and with it every open ask
  same(await other.evaluate(() => ask({ t: "address" })), { t: "no", code: -1, message: "Orak is busy with another request. Answer that one, then ask again." }, "a second site has to wait, and the open ask stays");
  same(await site.evaluate((q) => { const old = window.line; return ask(q).then((x) => ((window.line = old), x)); }, ask(pays(90_000_000n))), { t: "no", code: -1 }, "so does the same site");
  if (!(await w.getByText("Answer on your Orak").isVisible()) || !(await w.locator(".sum").textContent()).startsWith("2")) throw new Error("the open ask isn't on the screen any more");
  await site.evaluate((q) => line.postMessage(q), ask(pays(90_000_000n)));
  await head(w, /changed its ask/);
  await snap("changed", w);
  same(await heard(site), { t: "no", code: -3, message: "The site changed its request. Nothing was signed." }, "a site that changes its ask loses it");
  await button(w, "Close").click();
  // the Orak still shows the ask that was given up. A yes on it goes nowhere, and the next ask waits for it
  await site.evaluate(() => (window.heard = undefined));
  w = await start(site, ask(pays(30_000_000n)));
  await w.getByText("Finish the old ask on it").waitFor();
  await snap("old-ask", w);
  await finger(hand).hold();
  await w.getByText("Answer on your Orak").waitFor();
  if (await site.evaluate(() => window.heard)) throw new Error("the site heard of a signature that was for an older ask");
  say("a yes to an ask that was given up reaches nobody");
  await finger(hand).reject();
  await head(w, "Rejected.");
  await snap("rejected", w);
  same(await heard(site), { t: "no", code: -4, message: "Rejected on the Orak." }, "Reject on the Orak is a no");
  await button(w, "Close").click();

  w = await start(site, ask(pays(20_000_000n)));
  await w.getByText("Answer on your Orak").waitFor();
  await w.close();
  same(await heard(site), { t: "no", code: -4, message: "Orak's window was closed. Nothing was signed." }, "closing the window in the middle is a no");
  await finger(hand).reject();
  w = await start(site, ask(pays(20_000_000n)));
  await w.getByText("Answer on your Orak").waitFor();
  await site.goto("about:blank");
  await head(w, /The site left/);
  await snap("left", w);
  say("when the site's page is left, the ask is over");
  await finger(hand).hold(); // too late
  await button(w, "Close").click();
  await site.goto(sites.a);

  // ---- without a relay, without an Orak
  b.down.relay = true;
  w = await start(site, ask(pays(20_000_000n)));
  await w.getByText("Can’t reach the relay").waitFor({ timeout: 40_000 });
  await snap("relay-down", w);
  await button(w, "Reject").click();
  same(await heard(site), { t: "no", code: -4 }, "with the relay down it says so, and nothing is signed");
  const fresh = await b.open("home.html");
  await button(fresh, "Use another").click();
  await head(fresh, /Can’t reach the relay/, 40_000);
  await snap("relay-down-pairing", fresh);
  say("and no new Orak can be connected");
  b.down.relay = false;
  await button(fresh, "Try again").click();
  await head(fresh, /Scan it/);
  if ((await site.evaluate(() => ask({ t: "address", quiet: true }))).t !== "no") throw new Error("a site is still allowed after the Orak was changed");
  say("another Orak: every site has to be allowed anew");
  await home.close();
  const hand2 = await b.next(() => button(fresh, "No phone? Practice.").click(), HAND);
  await hand2.setViewportSize({ width: 400, height: 752 });
  await button(hand2, "Switch it on").click();
  await fresh.getByRole("heading", { name: "Last asks" }).waitFor({ timeout: 60_000 });
  if ((await fresh.locator(".copy").getAttribute("title")) !== account) throw new Error("the Orak didn't get its account back");
  say("the same Orak gets its account back");
  w = await start(site, { t: "address" });
  await button(w, "Connect").click();
  await heard(site);
  await hand2.close();
  w = await start(site, ask(pays(20_000_000n)));
  await w.getByText("It’s closed.").waitFor({ timeout: 40_000 });
  await snap("orak-gone", w);
  const hand3 = await b.next(() => button(w, "Open it").click(), HAND);
  await hand3.setViewportSize({ width: 400, height: 752 });
  await button(hand3, "Switch it on").click();
  await w.getByText("Answer on your Orak").waitFor({ timeout: 40_000 });
  await finger(hand3).reject();
  same(await heard(site), { t: "no", code: -4, message: "Rejected on the Orak." }, "an Orak that was gone comes back, and the ask with it");

  // ---- removed
  await fresh.bringToFront();
  await button(fresh, /^Remove/).first().click();
  await fresh.getByText("No site is connected.").waitFor();
  same(await site.evaluate((q) => ask(q), ask(pays(1n))), { t: "no", code: -3, message: "This site isn't connected to Orak." }, "a site that was removed can't ask any more");
  await snap("home-asks", fresh);
  if (b.errors.length) throw new Error(`errors in the pages:\n${b.errors.join("\n")}`);
} catch (e) {
  failed = e;
  if (process.env.SHOTS) for (const [i, p] of b.ctx.pages().entries()) await picture(p, { path: path.join(process.env.SHOTS, `failed-${i}.png`) }).catch(() => {});
}
await b.close();
sites.close(), relay.close(), relay.closeAllConnections();
if (failed) console.error(`FAILED after ${done.length}: ${failed.stack}\n${b.errors.join("\n")}`), process.exit(1);
console.log(`\n${done.length} checks passed`);

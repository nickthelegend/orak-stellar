#!/usr/bin/env node
// Trusted friends, on Stellar testnet in a real Chrome: an account picks three friends, one of them locks it, two bring it back with a new
// Orak, the old Orak cancels, they do it again, and after the wait the new Orak has it. Then the same for a browser that never saw the
// account: it knows its address and nothing else. At the end two friends who aren't test friends: one with a wallet, one with an Orak
// account of their own.
//   pnpm web:build && pnpm test:browser:friends     the built site as vercel.json has it; about eight minutes
//   ORAK_WEB=https://… pnpm test:browser:friends    a copy that is hosted elsewhere
// Three friends are the page's own test friends, whose keys it makes. The wallet is not the real Freighter: this script plays its side of the
// window, with a key it made, and what it signs is real. The account waits 60 seconds, as every one that is
// opened in a browser. SHOTS=dir saves each step. Every transaction is checked on Horizon, and what became of the account is read from
// the account. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import path from "node:path";
import { Keypair, Networks, TransactionBuilder, rpc } from "@stellar/stellar-sdk";
import { accountInfo } from "orak-stellar-sdk/browser";
import { chrome, cutOff, finger, hostedCopy, onTop, picked, picture } from "./lib.mjs";

const copy = process.env.ORAK_WEB ? undefined : await hostedCopy(), BASE = copy?.url ?? process.env.ORAK_WEB, HORIZON = "https://horizon-testnet.stellar.org/transactions/";
let away = 0; // testnet's RPC didn't answer: the page asks again by itself, and so does this script
const T0 = Date.now(), say = (m) => console.log(`${((Date.now() - T0) / 1000).toFixed(1).padStart(6)}s  ${m}`), errors = [], bad = [];
const must = (ok, what) => {
  if (!ok) throw new Error(what);
  say(`ok       ${what}`);
};
const b = await chrome(), s = new rpc.Server("https://soroban-testnet.stellar.org");
async function person(name) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }), p = await ctx.newPage();
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
  p.on("console", (m) => m.type() === "error" && (/soroban-testnet.*CORS policy|net::ERR_FAILED|status of 5\d\d/.test(m.text()) ? away++ : errors.push(`${name}: ${m.text()}`)));
  p.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem("orak.soft.account.v1") ?? "{}"));
  return {
    p, ctx, saved, ...finger(p),
    button: (n) => p.getByRole("button", { name: n, exact: true }).first(),
    link: (n) => p.getByRole("link", { name: n }).first(),
    head: (n, ms = 90_000) => p.getByRole("heading", { name: n }).first().waitFor({ timeout: ms }),
    code: async () => (await p.locator(".new-orak b").first().textContent()).trim(),
  };
}
const SIZES = [[1440, 900], [1180, 820], [430, 932], [390, 844], [375, 667]];
const look = async ({ p }, name, sizes = SIZES) => {
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    await p.evaluate(() => scrollTo(0, 0));
    await p.waitForTimeout(1300);
    const cut = [...(await p.evaluate(cutOff)), ...(await p.evaluate(onTop))], wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (cut.length || wide > 0) bad.push(`${name} at ${width} x ${height}: ${cut.join(", ")}${wide > 0 ? ` scrolls sideways by ${wide}px` : ""}`);
    const words = await p.evaluate(() => { // on the first view: the bar and the page's own words, without the phone's screen
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), all = [];
      for (let n; (n = w.nextNode()); ) {
        if (n.parentElement.closest(".sr, script, style, header, .tabs") || !n.parentElement.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const r = document.createRange();
        r.selectNodeContents(n);
        const q = r.getBoundingClientRect(), t = n.data.trim();
        if (t && q.width > 2 && q.top < innerHeight && q.bottom > 0) all.push([t, parseFloat(getComputedStyle(n.parentElement).fontSize)]);
      }
      return { count: all.flatMap(([t]) => t.split(/\s+/).filter((x) => /[\p{L}\p{N}]/u.test(x))).length, small: all.filter(([, px]) => px < 13).map(([t]) => t) };
    });
    if (words.count > 45 || words.small.length) bad.push(`${name} at ${width} x ${height}: ${words.count} words, under 13 px: ${words.small.join(", ") || "none"}`);
    if (process.env.SHOTS) await picture(p, { path: path.join(process.env.SHOTS, `friends-${name}-${width}.png`) });
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.waitForTimeout(900);
};
/** What the page has for its last transaction, from Horizon and not from the page. */
const landed = async (me, kind) => {
  let row, on;
  for (let i = 0; i < 40 && row?.kind !== kind; i++) ({ log: [row] } = await me.saved()), await new Promise((f) => setTimeout(f, 500));
  must(row?.kind === kind && row.result === "landed", `${row?.what}, by ${row?.by}`);
  for (let i = 0; i < 20 && !on; i++) {
    const r = await fetch(HORIZON + row.tx.hash);
    if (r.ok) on = await r.json();
    else await new Promise((f) => setTimeout(f, 1500));
  }
  must(on?.successful, `         on Horizon: ${row.tx.hash}`);
};

let failed;
const me = await person("the owner"), { p } = me;
try {
  await p.goto(BASE + "/try");
  await me.button("Make my keys").click({ timeout: 60_000 });
  await picked(p, "24 new backup words", "words", 60_000);
  await me.hold();
  await me.head(/^Send$/);
  await me.button("Ask the Orak").waitFor({ timeout: 90_000 });
  const { account } = await me.saved(), read = async () => {
    for (let i = 0; ; i++) {
      try {
        return await accountInfo(s, account);
      } catch (e) {
        if (i > 20) throw e;
        away++, await new Promise((r) => setTimeout(r, 3000));
      }
    }
  };
  say(`account ${account}`);
  await p.goto(BASE + "/try/rotate");
  await look(me, "lose");
  await me.link("Pick friends").click();
  await me.head("Who can bring you back?");
  await look(me, "none");
  await me.button("Use test friends").click();
  await me.button("Approve on your Orak").waitFor({ timeout: 60_000 });
  await look(me, "list");
  await me.button("Add").click();
  await look(me, "add");
  await me.button("Back").click();
  await me.button("Approve on your Orak").click();
  await picked(p, "Any 2 of 3 friends");
  await look(me, "orak");
  await me.hold();
  await me.head("Any 2 of 3 can bring it back.");
  await landed(me, "friends");
  let a = await read();
  const names = await p.evaluate((id) => JSON.parse(localStorage.getItem(`orak.friends.${id}.v1`)), account);
  must(a.friends.who.length === 3 && a.friends.need === 2 && a.friends.who.every((g, i) => names[i].address === g), "the account has these three, and needs two");
  await look(me, "set");
  await p.goto(BASE + "/app");
  await p.getByText("2 of 3").waitFor({ timeout: 60_000 });
  await look(me, "overview", [[1440, 900], [390, 844]]);
  await p.goto(BASE + "/app/friends");

  await me.link("Be Mia").click();
  await me.head("Something wrong? Lock it.");
  await look(me, "mia");
  await me.button("Lock the account").click();
  await me.head("Locked.");
  await landed(me, "flock");
  must((await read()).locked?.by === names[0].address, "the account is locked, by Mia");
  await look(me, "mia-locked");
  await me.link("Back to the owner").click();
  await me.head("Mia locked it.");
  await look(me, "locked");

  await me.button("I lost my Orak").click();
  await picked(p, "24 new words", "words", 60_000);
  await me.hold();
  await me.head("Ask 2 friends.");
  await look(me, "ask");
  const code = await me.code();
  await me.link("Be Mia").click();
  await me.head("Is this their new Orak?");
  must((await me.code()) === code, `Mia's page shows the code of the owner's page: ${code}`);
  await look(me, "mia-code");
  await me.button("Same code, bring it back").click();
  await me.head("You said yes. 1 more.");
  await landed(me, "yes");
  a = await read();
  must(a.rotation === null && a.friends.votes.length === 1 && a.friends.votes[0].code === code, "one of two is not enough");
  await look(me, "mia-yes");
  await me.link("Now be Sam").click();
  await me.button("Same code, bring it back").click();
  await me.head("The clock is running.");
  await landed(me, "yes");
  must((await read()).rotation?.byFriends, "two are: the wait has begun");
  await look(me, "clock", [[1440, 900], [390, 844]]);
  await me.link("Back to the owner").click();
  await me.button("Cancel with your Orak").click({ timeout: 20_000 });
  await picked(p);
  await me.hold();
  await me.head("Ask 2 friends.");
  await landed(me, "cancel");
  a = await read();
  must(a.rotation === null && a.friends.votes.length === 0 && !!a.locked, "the old Orak cancelled it: no swap, no votes, still locked");

  for (const [name, link] of [["Sam", "Be Sam"], ["Mia", /^Now be (Mia|Dad)$/]]) {
    await me.link(link).click();
    await me.button("Same code, bring it back").click();
    await me.head(name === "Sam" ? "You said yes. 1 more." : "The clock is running.");
    await landed(me, "yes");
  }
  await me.link("Back to the owner").click();
  await me.head("The clock is running.");
  await look(me, "owner-clock", [[1440, 900], [390, 844]]);
  await me.button("Let the new Orak in").waitFor({ timeout: 120_000 });
  await look(me, "over", [[1440, 900], [390, 844]]);
  await me.button("Let the new Orak in").click();
  await me.head("You have it back.", 120_000);
  await landed(me, "finish");
  a = await read();
  must(a.oraks.length === 1 && a.rotation === null && !!a.locked, `the account answers to the new Orak ${a.oraks[0].pqFingerprint}, still locked`);
  await look(me, "back");
  await me.button("Unlock with the new Orak").click();
  await picked(p, "Unlock the account");
  await me.hold();
  await me.head("Any 2 of 3 can bring it back.");
  await landed(me, "unlock");
  must((await read()).locked === null, "unlocked by the new Orak");

  // a browser that never saw this account
  const other = await person("the new browser"), was = (await read()).oraks[0].address;
  await other.p.goto(BASE + "/app/friends");
  await other.head("Lost your Orak?");
  await look(other, "lost");
  await other.p.getByLabel("Your account").fill(account);
  await other.button("Start a new Orak").click();
  await picked(other.p, "24 new words", "words", 60_000);
  await other.hold();
  await other.head("Ask 2 friends.");
  await look(other, "lost-ask", [[1440, 900], [390, 844]]);
  const code2 = await other.code(), links = [];
  for (const i of [0, 2]) {
    await other.p.getByRole("button", { name: "Copy link" }).nth(links.length ? 1 : i).click();
    await other.p.getByText("Copied").waitFor();
    links.push(await other.p.evaluate(() => navigator.clipboard.readText()));
    await other.p.waitForTimeout(1800);
  }
  must(links[0] !== links[1] && links.every((l) => l.startsWith(BASE + "/friend#")), `two links, ${links[0].length} letters each`);
  for (const [i, l] of links.entries()) {
    await p.goto("about:blank");
    await p.goto(l);
    await me.head("Is this their new Orak?");
    must((await me.code()) === code2, `friend ${i + 1} sees ${code2} too`);
    await me.button("Same code, bring it back").click();
    await me.head(i ? "The clock is running." : "You said yes. 1 more.");
  }
  await other.button("Let the new Orak in").click({ timeout: 150_000 });
  await other.head("You have it back.", 120_000);
  a = await read();
  must(a.oraks.length === 1 && a.oraks[0].address !== was && (await other.saved()).account === account, `the new browser's Orak ${a.oraks[0].pqFingerprint} has the account now`);
  await other.button("Pay with the new Orak").click();
  await picked(other.p);
  await other.hold();
  await other.head("Landed.");
  await landed(other, "pay");

  // two friends with keys of their own: a wallet, and the Orak account of somebody else
  const pal = await person("a friend with an Orak"), ann = Keypair.random();
  if (!(await fetch(`https://friendbot.stellar.org?addr=${ann.publicKey()}`)).ok) throw new Error("friendbot gave nothing");
  await pal.p.goto(BASE + "/try");
  await pal.p.getByRole("radio", { name: "1 day" }).click({ timeout: 60_000 }); // an account to keep
  await pal.button("Make my keys").click({ timeout: 60_000 });
  await picked(pal.p, "24 new backup words", "words", 60_000);
  await pal.hold();
  await pal.head(/^Send$/);
  await pal.button("Ask the Orak").waitFor({ timeout: 90_000 });
  const theirs = (await pal.saved()).account;
  const waits = [(await read()).timelockSecs, (await accountInfo(s, theirs)).timelockSecs];
  if (waits.join() !== "60,86400") throw new Error(`the accounts wait ${waits.join(" and ")} seconds on testnet, not 60 and 86400`);
  say("on testnet the first account waits 60 seconds, and the friend's own waits the day that was picked");
  await other.p.goto(BASE + "/app/friends");
  await other.button("Change").click({ timeout: 90_000 });
  await other.p.getByText("Any").first().waitFor();
  for (let i = 0; i < 3; i++) await other.p.getByRole("button", { name: /^Remove / }).first().click();
  await other.head("Remove everyone?");
  await look(other, "none-left", [[1440, 900], [390, 844]]);
  for (const [i, [name, address]] of [["Ann", ann.publicKey()], ["Bo", theirs]].entries()) {
    await other.button(i ? "Add" : "Add your own").click();
    await other.p.getByLabel("Name").fill(name);
    if (!i) {
      await other.p.getByLabel("Address").fill(account);
      await other.p.getByRole("alert").filter({ hasText: "That’s this account itself." }).waitFor();
      say("ok       the account can't be its own friend");
    }
    await other.p.getByLabel("Address").fill(address);
    await other.p.locator("form .btn.primary").click();
    await other.head(i ? "Both together" : "Add one more.");
    if (!i) await look(other, "one", [[1440, 900], [390, 844]]);
  }
  await look(other, "own", [[1440, 900], [390, 844]]);
  const row = await other.p.locator(".risk div").first().evaluate((e) => getComputedStyle(e).display);
  must(row === "flex", "the page brings its own styles, opened as the only one");
  await other.button("Approve on your Orak").click();
  await picked(other.p, "All 2 friends");
  await other.hold();
  await other.head("All 2 together can bring it back.");
  await landed(other, "friends");
  must((await read()).friends.who.join() === [ann.publicKey(), theirs].join(), "the account has the wallet and the other Orak account as its friends");
  const invite = async (i) => {
    await other.p.getByRole("button", { name: "Copy link" }).nth(i).click();
    await other.p.getByText("Copied").waitFor();
    const l = await other.p.evaluate(() => navigator.clipboard.readText());
    await other.p.waitForTimeout(1800);
    return l;
  };
  const [toAnn, toBo] = [await invite(0), await invite(1)];
  await pal.p.goto("about:blank");
  await pal.p.goto(toBo);
  await pal.head("Something wrong? Lock it.");
  await look(pal, "bo", [[1440, 900], [390, 844]]);
  await pal.button("Lock the account").click();
  await picked(pal.p, "Lock a friend");
  await look(pal, "bo-orak", [[1440, 900], [390, 844]]);
  await pal.hold();
  await pal.head("Locked.");
  must((await read()).locked?.by === theirs, "locked by the friend's own Orak, with both of its signatures");
  await other.head("Bo locked it.");
  await other.button("Unlock with your Orak").click();
  await picked(other.p, "Unlock the account");
  await other.hold();
  await other.head("All 2 together can bring it back.");
  // Freighter's side of the window, as in move.mjs
  await me.p.exposeFunction("freighterSigns", (tx, net) => {
    const t = TransactionBuilder.fromXdr(tx, net);
    t.sign(ann);
    return t.toXdr();
  });
  await p.goto("about:blank");
  await p.goto(toAnn);
  await me.button("Lock the account").click();
  await p.getByRole("alert").filter({ hasText: "Freighter isn’t in this browser." }).waitFor({ timeout: 30_000 });
  await look(me, "ann-no-wallet", [[1440, 900], [390, 844]]);
  await p.evaluate(([publicKey, networkPassphrase]) => addEventListener("message", async ({ data: q }) => {
    if (q?.source !== "FREIGHTER_EXTERNAL_MSG_REQUEST") return;
    const answer = (x) => postMessage({ source: "FREIGHTER_EXTERNAL_MSG_RESPONSE", messagedId: q.messageId, ...x }, location.origin);
    if (q.type === "REQUEST_CONNECTION_STATUS") answer({ isConnected: true });
    if (q.type === "REQUEST_ACCESS") answer({ publicKey });
    if (q.type === "REQUEST_NETWORK_DETAILS") answer({ networkDetails: { network: "", networkUrl: "", networkPassphrase } });
    if (q.type === "SUBMIT_TRANSACTION") answer({ signedTransaction: await window.freighterSigns(q.transactionXdr, q.networkPassphrase), signerAddress: publicKey });
  }), [ann.publicKey(), Networks.TESTNET]);
  await me.button("Lock the account").click();
  await me.head("Locked.");
  must((await read()).locked?.by === ann.publicKey(), "locked by the friend with a wallet");

  // the owner takes everybody off the list again
  await other.head("Ann locked it.");
  await other.button("Unlock with your Orak").click();
  await picked(other.p, "Unlock the account");
  await other.hold();
  await other.head("All 2 together can bring it back.");
  await other.button("Change").click();
  for (let i = 0; i < 2; i++) await other.p.getByRole("button", { name: /^Remove / }).first().click();
  await other.button("Approve on your Orak").click();
  await picked(other.p, "Remove all friends");
  await other.hold();
  await other.head("Who can bring you back?");
  must((await read()).friends.who.length === 0, "nobody is on the list any more");
  if (bad.length) throw new Error(`looks wrong: ${bad.join("; ")}`);
  if (errors.length) throw new Error(`console errors: ${errors.join(" | ")}`);
} catch (e) {
  failed = e;
  if (process.env.SHOTS) await picture(p, { path: path.join(process.env.SHOTS, "friends-failed.png") }).catch(() => {});
}
if (away) say(`testnet's RPC gave no answer ${away} times`);
for (const x of bad) console.log("LOOKS  " + x);
for (const x of errors) console.log("ERROR  " + x);
await b.close();
copy?.close();
if (failed) {
  console.error(`FAIL  ${failed.message}`);
  process.exit(1);
}
say("PASS     friends locked it, brought it back twice, and never moved a coin");

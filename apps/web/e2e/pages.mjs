#!/usr/bin/env node
// Every page in a real Chrome, at six widths from 1440 to 390: no sideways scroll, no words cut off, no console errors, nothing
// to press under 44 px.
// Then the landing page's live Orak: a short hold signs nothing, a full hold gives two signatures that verify.
// Then the app with testnet out of reach, or taking no writes: it opens, and /try shows the shared demo vault.
//   pnpm start          (in one terminal)
//   pnpm test:browser   (in another). No keys and no payments: see test:browser:testnet for those.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Keypair } from "@stellar/stellar-sdk";
import { BASE, chrome, cutOff, finger, reachable } from "./lib.mjs";

await reachable();
const ROUTES = ["/", "/try", "/try/attack", "/try/rotate", "/start", "/app", "/app/send", "/app/approvals", "/costs", "/device", "/docs", "/no-such-page"];
const b = await chrome();
let bad = 0;
const fail = (m) => {
  bad++;
  console.log(`FAIL  ${m}`);
};
/** One h1, no sideways scroll, no small targets, no console errors. */
const TWO = [[1440, 900], [390, 844]], SIX = [[1440, 900], [1280, 800], [1180, 820], [1000, 800], [768, 1024], [390, 844]];
async function look(b, routes, how = "", setup, expected, sizes = TWO) {
  for (const [width, height] of sizes) {
    const ctx = await b.newContext({ viewport: { width, height }, reducedMotion: "reduce" });
    await setup?.(ctx);
    for (const route of routes) {
      const p = await ctx.newPage();
      const errors = [];
      p.on("console", (m) => m.type() === "error" && !expected?.test(m.text()) && errors.push(m.text()));
      p.on("pageerror", (e) => errors.push(e.message));
      await p.goto(BASE + route, { waitUntil: "load" });
      await p.locator("h1").first().waitFor({ timeout: 15_000 });
      await p.waitForTimeout(1200);
      const r = await p.evaluate(() => {
        const small = [...document.querySelectorAll("button, a[href], input, summary, [role=radio], [role=tab]")].filter((e) => {
          const x = e.getBoundingClientRect(), s = getComputedStyle(e);
          // links inside a sentence are exempt (WCAG 2.5.8); everything that looks like a control is not
          const inline = e.tagName === "A" && s.display === "inline";
          // a key drawn on the phone already fills its cell, up to the next key; on a phone or tablet that must be 44 too
          const least = e.classList.contains("phone-key") && innerWidth > 820 ? 38 : 43.5;
          return x.width > 0 && s.visibility !== "hidden" && !inline && x.height < least;
        });
        return { wide: document.documentElement.scrollWidth - innerWidth, h1: document.querySelectorAll("h1").length, small: small.slice(0, 4).map((e) => `${e.tagName.toLowerCase()} "${(e.textContent || e.getAttribute("aria-label") || "").trim().slice(0, 24)}" ${Math.round(e.getBoundingClientRect().height)}px`) };
      });
      const at = `${String(width).padEnd(4)} ${route}${how}`;
      const cut = await p.evaluate(cutOff);
      if (cut.length) fail(`${at}  ${cut.slice(0, 4).join(", ")}`);
      if (r.wide > 0) fail(`${at}  scrolls sideways by ${r.wide}px`);
      if (r.h1 !== 1) fail(`${at}  has ${r.h1} h1 headings`);
      if (r.small.length) fail(`${at}  small targets: ${r.small.join(", ")}`);
      if (errors.length) fail(`${at}  console: ${[...new Set(errors)].slice(0, 3).join(" | ")}`);
      if (!cut.length && r.wide <= 0 && r.h1 === 1 && !r.small.length && !errors.length) console.log(`ok    ${at}`);
      await p.close();
    }
    await ctx.close();
  }
}
await look(b, ROUTES, "", undefined, undefined, SIX);

const asked = (p) => p.waitForFunction(() => /Send 25 XLM/.test(document.querySelector(".orak-glass")?.getAttribute("aria-label") ?? ""), null, { timeout: 30_000 });
const signed = (p, how) => p.getByText(/Signed twice/).waitFor({ timeout: 10_000 }).then(() => console.log(`ok    ${how} signs with ed25519 and ML-DSA-65, both verified in the page`), () => fail(`${how} did not sign the practice payment`));
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await p.goto(BASE + "/");
await asked(p);
const { hold, letGoEarly } = finger(p);
await letGoEarly();
await p.waitForTimeout(700);
(await p.locator(".hero-said").count()) ? fail("letting go early signed the practice payment") : console.log("ok    letting go early signs nothing");
await hold();
await signed(p, "a full hold on the screen");
await p.locator(".phone[data-shut]").waitFor({ timeout: 5000 }).then(() => console.log("ok    the phone folds shut when it is done"), () => fail("the phone did not fold shut"));

// the phone's own keys: # with a mouse on the keypad, then # on this computer's keyboard
await p.getByRole("button", { name: "Open the Orak" }).click();
await asked(p);
await p.waitForTimeout(1500);
const hash = await p.getByRole("button", { name: /^Hash/ }).boundingBox();
await p.mouse.move(hash.x + hash.width / 2, hash.y + hash.height / 2);
await p.mouse.down();
await p.waitForTimeout(1500);
await p.mouse.up();
await signed(p, "holding # on the phone's keypad");
await p.getByRole("button", { name: "Again" }).click();
await asked(p);
await p.keyboard.down("#");
await p.waitForTimeout(1500);
await p.keyboard.up("#");
await signed(p, "holding # on the computer's keyboard");
await p.getByRole("button", { name: "Again" }).click();
await asked(p);
await p.keyboard.press("*");
await p.getByText(/Nothing signed/).waitFor({ timeout: 5000 }).then(() => console.log("ok    * rejects, and nothing is signed"), () => fail("* did not reject the practice payment"));
await b.close();

// no 3D: a still of the same phone, and it signs all the same
const flat = await chrome(["--disable-3d-apis"]);
await look(flat, ["/", "/try", "/try/attack"], "  (no WebGL)");
const q = await (await flat.newContext({ viewport: { width: 390, height: 844 } })).newPage();
await q.goto(BASE + "/");
await asked(q);
(await q.locator(".phone.still .phone-still").count()) ? console.log("ok    without WebGL a still of the phone stands in") : fail("without WebGL there is no still");
await finger(q).hold();
await signed(q, "without WebGL, a full hold");
await flat.close();
// ------------------------------------------------------------------ testnet can't be written to, or can't be reached
// The app must open all the same, and /try must show the shared demo vault instead of an account nobody could open.
const t = await chrome();
const cut = /Failed to load resource|net::ERR_/; // Chrome's own note about a request this test cut
const TESTNET = /stellar\.org/;
/** Real answers from testnet, with every write cut: no friendbot, no sendTransaction. `price` replaces what opening an account costs in its reply, so these checks don't depend on the day's price. */
const noWrites = (price) => (ctx) =>
  ctx.route(TESTNET, async (route) => {
    const req = route.request(), body = req.postData() ?? "";
    if (/friendbot/.test(req.url()) || /"sendTransaction"/.test(body)) return route.abort();
    if (!/"simulateTransaction"/.test(body)) return route.continue();
    const res = await route.fetch(), j = await res.json();
    if (Number(j.result?.minResourceFee) > 1e7) j.result.minResourceFee = String(price); // opening is the only thing here over 1 XLM
    return route.fulfill({ response: res, json: j });
  });
const offline = (ctx) => ctx.route(TESTNET, (route) => route.abort());
await look(t, ROUTES, "  (testnet cut off)", offline, cut);

const vault = async (name, setup, says, { live, act } = {}) => {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const ctx = await t.newContext({ viewport: { width, height } });
    await setup(ctx);
    const p = await ctx.newPage(), at = `${width} ${name}`;
    try {
      await p.goto(BASE + "/try");
      await act?.(p);
      const panel = p.locator("main, body").first(); // the list sits under the phone on a small screen
      await panel.getByText("Shared demo vault").waitFor({ timeout: 45_000 });
      await panel.getByText(says).waitFor();
      if (live) await p.waitForFunction(() => /\d/.test(document.querySelector(".shared .holds strong")?.textContent ?? ""), null, { timeout: 30_000 });
      else await panel.locator(".holds strong").waitFor({ state: "detached", timeout: 60_000 }); // no answer, so no number
      if (process.env.SHOTS) await p.waitForTimeout(1500), await p.screenshot({ path: `${process.env.SHOTS}/${name.replace(/\W+/g, "-")}-${width}.png` });
      const links = () => panel.locator('li a[href*="stellar.expert/explorer/testnet/tx/"]').count();
      if ((await links()) !== 3) throw new Error(`${await links()} payments with an explorer link, not 3`);
      for (const [tab, title, n] of [["Attack it", "Recorded attacks.", 2], ["Lose it", "A recorded swap.", 4]]) {
        await p.getByRole("link", { name: tab }).click();
        await p.getByRole("heading", { name: title }).waitFor();
        if ((await links()) !== n) throw new Error(`${title} ${await links()} explorer links, not ${n}`);
      }
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (wide > 0) throw new Error(`scrolls sideways by ${wide}px`);
      console.log(`ok    ${at}: the shared demo vault, with its real transactions`);
    } catch (e) {
      fail(`${at}: ${e.message.split("\n")[0]}`);
    }
    await ctx.unrouteAll({ behavior: "ignoreErrors" }); // a reply may still be on its way
    await ctx.close();
  }
};
// at 4,000 XLM per KB a new account still opens, on four top-ups, and the page says what it costs before the button
for (const [width, height] of [[1440, 900], [390, 844]]) {
  const ctx = await t.newContext({ viewport: { width, height } });
  await noWrites(429_080_000_000)(ctx);
  const p = await ctx.newPage(), at = `${width} opening at 42,909 XLM`;
  await p.goto(BASE + "/try");
  await p.getByText("Opening costs 42,909 test XLM. The faucet pays.").waitFor({ timeout: 45_000 }).then(() => p.getByRole("button", { name: /Make my keys/ }).click({ trial: true, timeout: 5000 })).then(() => console.log(`ok    ${at}: said first, and it can be pressed`), (e) => fail(`${at}: ${e.message.split("\n")[0]}`));
  await ctx.unrouteAll({ behavior: "ignoreErrors" });
  await ctx.close();
}
await vault("opening over what the faucet can give", noWrites(600_000_000_000), /Testnet is too dear now: 60,001 XLM\. We can get 49,995/, { live: true });
await vault("testnet cut off", offline, /Testnet didn’t answer/);
await vault("writes blocked", noWrites(400_000_000), /Can’t reach testnet/, {
  live: true,
  act: async (p) => {
    await p.getByRole("button", { name: /Make my keys/ }).click({ timeout: 45_000 });
    await p.getByRole("heading", { name: /Your keys are made/ }).waitFor({ timeout: 30_000 });
    await finger(p).hold();
  },
});
// 24 words typed on the Orak: SEP-0005's published test phrase, as digits on its keys (packages/sdk/test/backup-words.ts works them out)
const PHRASE = "2360#48700#5800#3450#2840#94700#74250#32200#46780#77700#3900#7587#8480#28840#2272#228#3378000#7542#33700#72820#2626#2336#3769#2388#", STANDS_FOR = "FQ3546sQ8/jxQo1yOmU5Zi4YHsh4E1U5bOxfws4I12A=";
/** Are these the 32 bytes in this page's stand-in for flash? The vault's record starts with "OVK1" (vault.c). */
const keptIs = (want) => {
  const v = atob(localStorage.getItem("orak.soft.a.v1") ?? "");
  const at = v.indexOf("OVK1") + 56;
  return at > 56 && btoa(v.slice(at, at + 32)) === want;
};
for (const [width, height] of [[1440, 900], [390, 844]]) {
  const ctx = await t.newContext({ viewport: { width, height } });
  await noWrites(400_000_000)(ctx);
  const p = await ctx.newPage(), at = `${width} the 24 words, typed on the Orak`, shot = (n) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/words-${n}-${width}.png` });
  try {
    await p.goto(BASE + "/try");
    await p.getByText(/Opening costs/).waitFor({ timeout: 45_000 });
    await p.waitForTimeout(1500);
    await shot("first");
    // the first presses are on the phone's keys, or on its screen where a small page has no room for them
    const f = finger(p), glass = (k) => ((i) => f.tap(62 + (i % 3) * 98, 275 + Math.floor(i / 3) * 56))("123456789*0#".indexOf(k));
    await p.getByRole("button", { name: width < 981 ? "I have my 24 words" : /^Hash/ }).click();
    await p.getByRole("heading", { name: "Type your 24 words." }).waitFor({ timeout: 5000 });
    for (const [i, k] of [...PHRASE].entries()) {
      if (i >= 12) await p.keyboard.press(k, { delay: 20 }); // the rest on this computer's
      else if (width < 981) await glass(k);
      else await p.getByRole("button", { name: k === "#" ? /^Hash/ : k, exact: true }).click();
      if (i === 8) await p.waitForTimeout(900), await shot("typing");
    }
    await p.getByRole("heading", { name: "Use these keys?" }).waitFor({ timeout: 10_000 });
    await p.waitForTimeout(1500);
    await shot("ready");
    if (await p.evaluate(() => localStorage.getItem("orak.soft.a.v1"))) throw new Error("it kept keys before the hold");
    await finger(p).hold();
    await p.waitForFunction(keptIs, STANDS_FOR, { timeout: 30_000 });
    await p.getByText("Shared demo vault").first().waitFor({ timeout: 45_000 }); // it went on to open an account, and this test blocks that
    console.log(`ok    ${at}: the keys are the ones they stand for`);
  } catch (e) {
    await shot("failed");
    fail(`${at}: ${e.message.split("\n")[0]}`);
  }
  await ctx.unrouteAll({ behavior: "ignoreErrors" });
  await ctx.close();
}
// Its PIN: set on the phone, asked for after a reload, and what the page could read before is encrypted
const ACCOUNT = "CAEVNKE527EBJXDVLT75RAVTCYIDBIRHVLHZU5VY4YNCV43X3PLDVB4A"; // an old one of the browser story's; nothing is sent
const PIN = "271828", readable = (want) => {
  const v = atob(localStorage.getItem("orak.soft.a.v1") ?? "");
  return [v.charCodeAt(v.indexOf("OVK1") + 8) & 1, v.includes(atob(want))].join();
};
for (const [width, height] of [[1440, 900], [390, 844]]) {
  const ctx = await t.newContext({ viewport: { width, height } });
  await noWrites(400_000_000)(ctx);
  await ctx.addInitScript((v) => localStorage.getItem("orak.soft.account.v1") || localStorage.setItem("orak.soft.account.v1", v), JSON.stringify({ v: 1, payer: Keypair.random().secret(), current: "a", account: ACCOUNT, log: [{ kind: "open", what: "Opened your account", by: "fee payer", result: "landed", at: 1 }] }));
  const p = await ctx.newPage(), at = `${width} the PIN`, shot = async (n) => process.env.SHOTS && (await p.waitForTimeout(1200), await p.screenshot({ path: `${process.env.SHOTS}/pin-${n}-${width}.png` }));
  const type = async (keys) => { for (const k of keys) await p.keyboard.press(k, { delay: 20 }); };
  const says = (name) => p.getByRole("heading", { name }).waitFor({ timeout: 15_000 });
  const phone = (what) => p.getByLabel(what).first().waitFor({ timeout: 15_000 });
  try {
    await p.goto(BASE + "/try");
    await phone(/no keys yet/);
    await type("#" + PHRASE);
    await phone(/restore keys/);
    await p.waitForTimeout(800);
    await finger(p).hold();
    await phone(/home, waiting/);
    await p.getByRole("button", { name: "PIN", exact: true }).click();
    await says("Your PIN.");
    await shot("none-yet");
    await type("#" + PIN.slice(0, 4));
    await shot("choose");
    await type(PIN.slice(4) + PIN);
    for (const t0 = Date.now(); (await p.evaluate(readable, STANDS_FOR)) !== "1,false"; await p.waitForTimeout(200)) if (Date.now() - t0 > 15_000) throw new Error("the keys can still be read");
    await shot("on");
    await p.reload();
    await phone(/type your PIN/);
    await says("Your PIN.");
    await shot("locked");
    await type("000000");
    await p.waitForTimeout(1500);
    await shot("wrong");
    await phone(/type your PIN/);
    await type(PIN);
    await phone(/home, waiting/);
    await p.goto(BASE + "/try/attack"); // a new load: locked again
    await says("Your PIN.");
    await p.waitForTimeout(1500);
    await type(PIN);
    await p.getByRole("radio", { name: /Steal today/ }).click();
    await p.getByRole("button", { name: "Attack" }).click();
    await p.getByText("Your PIN kept this page out.").first().waitFor({ timeout: 15_000 });
    await shot("steal");
    console.log(`ok    ${at}: nothing readable in storage, a reload asks for it, and the thief reads nothing`);
  } catch (e) {
    await shot("failed");
    fail(`${at}: ${e.message.split("\n")[0]}`);
  }
  await ctx.unrouteAll({ behavior: "ignoreErrors" });
  await ctx.close();
}
await t.close();
console.log(bad ? `\n${bad} problem${bad === 1 ? "" : "s"}` : "\nall pages pass");
process.exit(bad ? 1 : 0);

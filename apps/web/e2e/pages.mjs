#!/usr/bin/env node
// Every page in a real Chrome, at six widths from 1440 to 390: no sideways scroll, no words cut off, no console errors, nothing
// to press under 44 px, and where the Orak lies on its table nothing that lies on it, on its label or on something else.
// Then the landing page's live Orak: a quantum computer that has the old key, a lie it won't sign, a short hold that signs nothing, a full
// one that gives two signatures that verify.
// Then the same pages as a copy hosted elsewhere, without a bridge: nothing asks for one, and every link leads somewhere.
// Then Approvals: every recorded step, and the screen the phone showed for it.
// Then the app with testnet out of reach, or taking no writes: it opens, and /try shows the shared demo vault.
// Then the wait a new account gets: a minute first where people try it, a day first where they open one to keep.
// Then what is typed on the Orak (24 words, a PIN), and a shop's payment link: opened, pasted, and held up to a camera.
//   pnpm start          (in one terminal)
//   pnpm test:browser   (in another). No keys and no payments: see test:browser:testnet for those.
//   pnpm test:browser call hosted   only those parts. All of them: pages call race holds hosted flat approvals offline vault wait words pin link; `states` is the last six
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { BASE, camera, chrome, cutOff, finger, hostedCopy, onTop, picked, reachable } from "./lib.mjs";

const PARTS = ["pages", "call", "race", "holds", "hosted", "flat", "approvals", "offline", "vault", "wait", "words", "pin", "link"], asked = process.argv.slice(2).flatMap((x) => (x === "states" ? PARTS.slice(-6) : [x]));
const odd = asked.find((x) => !PARTS.includes(x)), does = (x) => !asked.length || asked.includes(x);
if (odd) {
  console.error(`There is no part called ${odd}. There are: ${PARTS.join(", ")}, and states for the last six`);
  process.exit(1);
}
await reachable();
/** The line beside the phone is there, whole, in the window, and on nothing else that is written there. */
const seesWarning = async (p) => {
  const line = p.getByText("Test words only. Never type a real wallet’s words into a website.", { exact: true });
  await line.waitFor({ timeout: 5000 });
  await p.waitForTimeout(1300); // the phone comes up
  const bad = await line.evaluate((el) => {
    const r = el.parentElement.getBoundingClientRect();
    if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) return `out of the window: ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`;
    const on = [...document.querySelectorAll("h1, h2, p, a, button, .table-glass")].filter((x) => {
      const q = x.getBoundingClientRect();
      return !el.parentElement.contains(x) && q.width && getComputedStyle(x).visibility !== "hidden" && q.left < r.right - 1 && q.right > r.left + 1 && q.top < r.bottom - 1 && q.bottom > r.top + 1;
    });
    return on.length ? `it covers ${on.map((x) => x.innerText || x.getAttribute("aria-label") || x.className).join(", ")}` : "";
  });
  if (bad) throw new Error(`the warning about real words: ${bad}`);
};
const ROUTES = ["/", "/try", "/try/attack", "/try/rotate", "/start", "/flash", "/app", "/app/send", "/app/approvals", "/app/allowance", "/app/agent", "/app/treasury", "/app/move", "/app/friends", "/friend", "/costs", "/device", "/docs", "/ring", "/sign", "/shop", "/extension", "/privacy", "/no-such-page"];
let bad = 0;
const fail = (m) => {
  bad++;
  console.log(`FAIL  ${m}`);
};
const finish = () => {
  console.log(bad ? `\n${bad} problem${bad === 1 ? "" : "s"}` : `\nall pages pass${asked.length ? `, only: ${asked.join(" ")}` : ""}`);
  process.exit(bad ? 1 : 0);
};
/** One h1, no sideways scroll, no small targets, no console errors. */
const TWO = [[1440, 900], [390, 844]], SIX = [[1440, 900], [1280, 800], [1180, 820], [1000, 800], [768, 1024], [390, 844]];
async function look(b, routes, how = "", setup, expected, sizes = TWO) {
  for (const [width, height] of sizes) {
    const ctx = await b.newContext({ viewport: { width, height }, reducedMotion: "reduce" });
    await setup?.(ctx);
    const one = async (route) => {
      const p = await ctx.newPage();
      const errors = [];
      p.on("console", (m) => m.type() === "error" && !expected?.test(m.text()) && errors.push(m.text()));
      p.on("pageerror", (e) => errors.push(e.message));
      await p.goto(route.startsWith("http") ? route : BASE + route, { waitUntil: "load" });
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
      const at = `${String(width).padEnd(4)} ${route.replace(/^http:..orak.localhost:\d+/, "hosted ")}${how}`;
      const cut = [...(await p.evaluate(cutOff)), ...(await p.evaluate(onTop))]; // onTop: only where the Orak lies on its table
      if (cut.length) fail(`${at}  ${cut.slice(0, 4).join(", ")}`);
      if (r.wide > 0) fail(`${at}  scrolls sideways by ${r.wide}px`);
      if (r.h1 !== 1) fail(`${at}  has ${r.h1} h1 headings`);
      if (r.small.length) fail(`${at}  small targets: ${r.small.join(", ")}`);
      if (errors.length) fail(`${at}  console: ${[...new Set(errors)].slice(0, 3).join(" | ")}`);
      if (!cut.length && r.wide <= 0 && r.h1 === 1 && !r.small.length && !errors.length) console.log(`ok    ${at}`);
      await p.close();
    };
    const left = [...routes]; // three at a time
    await Promise.all([0, 1, 2].map(async () => { while (left.length) await one(left.shift()); }));
    await ctx.close();
  }
}
if (does("pages")) {
  const b = await chrome();
  await look(b, ROUTES, "", undefined, undefined, SIX);
  await b.close();
}
if (["call", "race", "holds", "hosted", "flat"].some(does)) {
  // the landing page's three calls: a quantum computer that has the old key, a laptop that lies, and an honest one
  const up = (p) => p.getByRole("button", { name: "Pick up", exact: true }), says = (p, h1, ms = 10_000) => p.getByRole("heading", { name: h1 }).waitFor({ timeout: ms });
  const ends = (p, how, h1, what) => says(p, h1).then(() => console.log(`ok    ${how} ${what}`), async () => {
    fail(`${how}: no "${h1}". It shows ${JSON.stringify(await p.evaluate(() => ({ h1: document.querySelector("h1")?.innerText, at: document.querySelector(".table")?.dataset.at, screen: document.querySelector(".ck")?.dataset.screen, focus: document.hasFocus(), keys: [...document.querySelectorAll(".ck button")].map((x) => { const r = x.getBoundingClientRect(); return [x.innerText.replace(/\s+/g, " "), Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; }) })))}, pressed at ${JSON.stringify(pressed)}`);
    if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, `failed-${how.replace(/[^a-z]+/gi, "-")}.png`) });
  });
  const nothing = (p, how) => ends(p, how, "Nothing was signed.", "hangs up, and nothing is signed");
  const refused = (p, how) => ends(p, how, "One key is not enough.", "turns the quantum computer away, and nothing is signed");
  // the first stands there for 2.4 s, then the phone folds and the second comes: a busy computer may only see that one
  const signed = (p, how) => ends(p, how, /^(Signed twice|Two signatures)\./, "signs with ed25519 and ML-DSA-65, both verified in the page");
  let pressed;
  const press = async (p, name, ms) => {
    const r = await p.getByRole("button", { name }).last().boundingBox();
    pressed = [String(name), Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)];
    await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await p.mouse.down();
    await p.waitForTimeout(ms);
    await p.mouse.up();
  };
  /** Picks up, and waits until the phone stands there with this request on its screen. */
  const CALLS = { thief: "quantum computer asks", lie: "won’t sign", honest: "send 5 XLM to Sena" };
  const take = async (p, who) => (await up(p).click(), await picked(p, CALLS[who]), await p.waitForTimeout(1300));
  /** From a page just opened to the honest call: the quantum computer turned away one way, the lying laptop another. */
  const honest = async (p, one, two, how) => {
    await p.goto(BASE + "/");
    await take(p, "thief");
    await one();
    await refused(p, how[0]);
    await p.getByRole("button", { name: "Next call" }).click();
    await take(p, "lie");
    await two();
    await nothing(p, how[1]);
    await p.getByRole("button", { name: "Take an honest call" }).click();
    await take(p, "honest");
  };
  // whoever answers at once is heard: a Reject pressed while the phone still opens waits for the request, and then counts
  if (does("race")) {
    const b = await chrome();
    const soon = async (slow, how, ms) => {
      const late = slow > 1 || !!process.env.CI; // late is not lost: CI has no graphics card, and some of these are slowed down six times more
      const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }), p = await ctx.newPage(), says = `Reject ${how}, ${ms} ms after Pick up${slow > 1 ? `, on a computer ${slow} times slower` : ""}`;
      if (late) p.setDefaultTimeout(90_000); // the press itself too, not only what it waits for
      if (slow > 1) await (await ctx.newCDPSession(p)).send("Emulation.setCPUThrottlingRate", { rate: slow });
      await p.goto(BASE + "/");
      await up(p).waitFor({ timeout: 60_000 });
      const pick = await up(p).boundingBox(); // a plain press: Playwright's own click first waits for two quiet frames, which a slow computer with three pages open may not draw
      await p.mouse.click(pick.x + pick.width / 2, pick.y + pick.height / 2);
      await p.waitForTimeout(ms);
      if (how === "beside the phone") await press(p, /Reject/, 120);
      else if (how === "on the keyboard") await p.keyboard.press("*");
      else for (const end = Date.now() + (late ? 60_000 : 4_000); Date.now() < end && !(await p.getByRole("heading", { name: "One key is not enough." }).count()); ) { // impatient taps on its glass, from the first moment
        const r = await p.locator(".table-glass").boundingBox({ timeout: 300 }).catch(() => null);
        if (r) await p.mouse.click(r.x + 0.2 * r.width, r.y + 0.91 * r.height, { delay: 90 });
        await p.waitForTimeout(250);
      }
      const ok = await p.getByRole("heading", { name: "One key is not enough." }).waitFor({ timeout: late ? 90_000 : 12_000 }).then(() => true, () => false);
      ok ? console.log(`ok    ${says}`) : fail(`${says}: lost. ${JSON.stringify(await p.evaluate(() => ({ at: document.querySelector(".table")?.dataset.at, screen: document.querySelector(".ck")?.dataset.screen, said: document.querySelector(".answer")?.dataset.said, h1: document.querySelector("h1")?.innerText })))}`);
      if (!ok && process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, `race-${how.replace(/ /g, "-")}-${ms}-${slow}.png`) });
      await ctx.close();
    };
    const presses = (slow) => [...["beside the phone", "on the keyboard"].flatMap((how) => [0, 200, 600, 1500].map((ms) => [slow, how, ms])), [slow, "on its glass", 0]];
    const left = [...Array.from({ length: Number(process.env.TIMES ?? 1) }, () => presses(1)).flat(), ...presses(6)]; // TIMES=10: ten of each at full speed
    await Promise.all([0, 1, 2].map(async () => { while (left.length) await soon(...left.shift()); }));
    // no graphics card: each frame keeps the page busy for most of a second, and the call can be over before its words have come. What
    // follows is shown all the same. And a # or a finger that was down before the lid stood open signs nothing, however long it is held
    const heavy = async (key, ms, tries = 6) => {
      const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(), says = `${key === "*" ? "Reject on the keyboard" : key === "#" ? "# held down" : "a finger on Hold to sign"}, at once after Pick up, ${ms} ms a frame`;
      await p.addInitScript((ms) => {
        const raf = window.requestAnimationFrame.bind(window);
        let last = 0;
        window.requestAnimationFrame = (f) => raf((t) => {
          if (window.heavy_ && t !== last) for (const end = performance.now() + ms; performance.now() < end; );
          last = t;
          f(t);
        });
      }, ms);
      // did the lid stand open already when # or the finger went down? Then holding it is a yes like any other
      await p.addInitScript(() => {
        const lid = (e) => (e.type === "keydown" ? e.key === "#" : e.target.closest?.(".table-glass")) && (window.lid_ ??= document.querySelector(".table")?.dataset.lid);
        for (const t of ["keydown", "pointerdown"]) addEventListener(t, lid, true);
      });
      await p.goto(BASE + "/");
      await up(p).waitFor({ timeout: 60_000 });
      const pick = await up(p).boundingBox();
      await p.waitForTimeout(400);
      await p.evaluate(() => (window.heavy_ = true));
      await p.mouse.click(pick.x + pick.width / 2, pick.y + pick.height / 2);
      let spot;
      if (key === "finger") {
        const r = await p.locator(".table-glass").boundingBox();
        spot = { x: r.x + 0.66 * r.width, y: r.y + 0.91 * r.height };
        await p.mouse.move(spot.x, spot.y);
        await p.mouse.down();
      } else await p.keyboard.down(key);
      try {
        if (key !== "*") {
          if ((await p.evaluate(() => window.lid_)) === "open") {
            if (!tries) throw new Error("this computer was never quick enough to press before the lid stood open");
            await p.context().close();
            return heavy(key, ms, tries - 1);
          }
          await p.locator('.ck[data-screen="review"]').waitFor({ timeout: 60_000 });
          for (let i = 0; i < 12; i++) await p.waitForTimeout(500), key === "finger" && (await p.mouse.move(spot.x + (i % 2), spot.y)); // five times as long as a hold takes
          const on = await p.evaluate(() => `${document.querySelector(".table")?.dataset.at} ${document.querySelector(".ck")?.dataset.screen}`);
          if (on !== "open review") throw new Error(`the phone went on to "${on}"`);
          await (key === "finger" ? p.mouse.up() : p.keyboard.up(key));
          await p.keyboard.down("*");
        }
        await p.keyboard.up("*");
        await p.getByRole("heading", { name: "One key is not enough." }).waitFor({ timeout: 60_000 });
        console.log(`ok    ${says}`);
      } catch (e) {
        fail(`${says}: ${e.message.split("\n")[0]} ${JSON.stringify(await p.evaluate(() => ({ at: document.querySelector(".table")?.dataset.at, words: [...document.querySelector(".first-in").children].map((x) => x.className) })))}`);
      }
      await p.context().close();
    };
    for (const ms of [650, 700, 750, 800, 850, 900]) await heavy("*", ms);
    for (const ms of [0, 300]) await heavy("#", ms);
    await heavy("finger", 0);
    // the narrowest moment, every time: the phone's program comes late, and * is pressed once the call is drawn, before its keys listen
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(), how = "Reject the instant the call is drawn";
    await p.route(/\.wasm/, async (r) => (await new Promise((ok) => setTimeout(ok, 1500)), r.continue()));
    await p.addInitScript(() => addEventListener("DOMContentLoaded", () => new MutationObserver((_, o) => {
      if (!document.querySelector(".ck")) return;
      o.disconnect();
      for (const t of ["keydown", "keyup"]) dispatchEvent(new KeyboardEvent(t, { key: "*", code: "Digit8" }));
    }).observe(document.body, { childList: true, subtree: true })));
    await p.goto(BASE + "/");
    await up(p).click();
    await says(p, "One key is not enough.", 20_000).then(() => console.log(`ok    ${how}`), () => fail(`${how}: lost`));
    await b.close();
  }
  if (does("holds")) {
    const b = await chrome();
    // what is let go early signs nothing, however late the page hears of it; and a tap counts on a page that draws two frames in three seconds
    const glass = async (p, x, ms) => {
      const r = await p.locator(".table-glass").boundingBox();
      await p.mouse.move(r.x + x * r.width, r.y + 0.91 * r.height);
      await p.mouse.down();
      await p.waitForTimeout(ms);
      await p.mouse.up();
    };
    const lets = [
      ["# let go by Shift first", 0, async (p) => { for (const k of ["Shift", "Digit3"]) await p.keyboard.down(k); await p.waitForTimeout(500); for (const k of ["Shift", "Digit3"]) await p.keyboard.up(k); }],
      ["a held button when the window loses the focus", 0, async (p) => { const r = await p.getByRole("button", { name: /Hold to sign/ }).boundingBox(); await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await p.mouse.down(); await p.waitForTimeout(500); await p.evaluate(() => dispatchEvent(new Event("blur"))); await p.waitForTimeout(2500); await p.mouse.up(); }],
      ["a finger that lifts early, 1.5 s a frame", 1500, (p) => glass(p, 0.66, 500)],
      ["a finger that lifts at once, 1.5 s a frame", 1500, (p) => glass(p, 0.66, 30)],
      ...["glass", "button", "#"].map((what) => [`a hold on the ${what === "#" ? "# key" : what} that outlasts the phone`, 0, async (p) => {
        const spot = await p.locator(what === "glass" ? ".table-glass" : ".ck-sign").boundingBox();
        await p.mouse.move(spot.x + (what === "glass" ? 0.66 : 0.5) * spot.width, spot.y + (what === "glass" ? 0.91 : 0.5) * spot.height);
        await (what === "#" ? p.keyboard.down("#") : p.mouse.down());
        await p.getByRole("button", { name: "Try again" }).waitFor({ timeout: 20_000 }); // signed, folded shut, and still held
        await (what === "#" ? p.keyboard.up("#") : p.mouse.up());
        await p.waitForTimeout(500);
        await p.getByRole("button", { name: "Try again" }).click();
        await take(p, "thief");
      }]),
      ["# held for half a second, 1.5 s a frame", 1500, async (p) => { await p.keyboard.down("#"); await p.waitForTimeout(500); await p.keyboard.up("#"); }],
    ];
    const one = async ([how, frame, act]) => {
      const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
      await p.goto(BASE + "/");
      await take(p, "thief");
      if (frame) await p.evaluate((ms) => void (window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), ms)), frame), await p.waitForTimeout(200);
      await act(p);
      await p.waitForTimeout(3600);
      const on = await p.evaluate(() => document.querySelector(".table")?.dataset.at + " " + document.querySelector(".ck")?.dataset.screen);
      if (on !== "open review") fail(`${how}: the phone went on to "${on}"`);
      else {
        await glass(p, 0.2, 60);
        await says(p, "One key is not enough.", 12_000).then(() => console.log(`ok    ${how}: nothing is signed, and Reject on the glass counts`), () => fail(`${how}: a tap on Reject was lost`));
      }
      await p.context().close();
    };
    await Promise.all([0, 1, 2].map(async () => { while (lets.length) await one(lets.shift()); })); // three at a time: nine would starve each other of frames
    await b.close();
  }
  if (does("call")) {
  const b = await chrome();
  // it makes no sound before somebody switched it on, and a mute stays a mute
  {
    const q = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(), bell = q.getByRole("button", { name: "Sound", exact: true });
    await q.addInitScript(() => { const n = AudioContext.prototype.createOscillator; window.notes = 0; AudioContext.prototype.createOscillator = function () { return window.notes++, n.call(this); }; });
    const notes = async (ms) => { const from = await q.evaluate(() => window.notes); await q.waitForTimeout(ms); return (await q.evaluate(() => window.notes)) - from; };
    await q.goto(BASE + "/");
    await q.mouse.click(700, 700);
    const before = await notes(2500);
    await bell.click();
    const loud = await notes(2500);
    await q.reload();
    await bell.waitFor();
    const untouched = await notes(2500), kept = await bell.getAttribute("aria-pressed");
    await bell.click();
    const muted = await notes(2500);
    await q.reload();
    const off = await bell.getAttribute("aria-pressed");
    !before && loud && !untouched && kept === "true" && !muted && off === "false" ? console.log("ok    silent until its sound is switched on, and after a reload until the first press; a mute stays") : fail(`sound: ${JSON.stringify({ before, loud, untouched, kept, muted, off })}`);
    await q.context().close();
  }
  if (process.env.SHOTS) for (const [width, height] of [[1440, 900], [390, 844]]) {
    const q = await (await b.newContext({ viewport: { width, height } })).newPage();
    await q.goto(BASE + "/");
    await up(q).waitFor();
    await q.waitForTimeout(2500);
    await q.screenshot({ path: path.join(process.env.SHOTS, `landing-${width}.png`) });
    await q.context().close();
  }
  const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await p.goto(BASE + "/", { waitUntil: "commit" });
  (await p.locator(".table.first[data-lamp]").getAttribute("data-lamp")) === "ask" ? console.log("ok    a shut phone rings amber, whoever calls") : fail("the shut phone already knows it is a lie");
  await up(p).click(); // at once, before its firmware is there
  await picked(p, "quantum computer asks").then(() => console.log("ok    a press before the Orak is awake is kept, and opens it"), () => fail("a press before the Orak is awake is lost"));
  await p.waitForTimeout(1300);
  const { hold, reject, letGoEarly } = finger(p), open = '.table[data-at="open"] .ck[data-screen="review"]';
  if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, "first-call-1440.png") });
  // the quantum computer: its one signature is genuine, the other is missing, and the real refusal is one click away
  const pair = await p.evaluate(() => [...document.querySelectorAll(".claim .kp figure")].map((x) => x.innerText.replace(/\s+/g, " "))), link = await p.locator('.claim a[href*="/tx/"]').getAttribute("href");
  /ed25519: genuine/.test(pair[0]) && /ML-DSA-65: missing/.test(pair[1]) ? console.log("ok    it has the ed25519 key, and ML-DSA-65 is missing") : fail(`the two keys say ${JSON.stringify(pair)}`);
  const tx = await fetch(`https://horizon-testnet.stellar.org/transactions/${link.split("/").pop()}`).then((r) => r.json());
  tx.successful === false ? console.log("ok    and testnet has the payment it tried: refused") : fail(`the refusal the page links to: ${JSON.stringify(tx).slice(0, 120)}`);
  await letGoEarly();
  await p.waitForTimeout(700);
  (await p.locator(open).count()) ? console.log("ok    letting go early signs nothing for it") : fail("letting go early did something");
  await reject();
  await refused(p, "Reject on its screen");
  await p.getByRole("button", { name: "Next call" }).click();
  await take(p, "lie");
  await p.keyboard.down("#");
  await p.waitForTimeout(1500);
  await p.keyboard.up("#");
  (await p.locator(open).count()) ? console.log("ok    holding # signs nothing when the address was changed") : fail("holding # did something to a payment whose address was changed");
  const two = await p.evaluate(() => document.querySelector(".claim .lines14 .sr").textContent);
  const lamp = await p.locator(".table.first").getAttribute("data-lamp");
  lamp === "bad" ? console.log("ok    it turns red once it has read the lie") : fail(`the lamp is "${lamp}" beside a payment that was changed`);
  two.length === 56 ? console.log("ok    the address the laptop gave stands beside the phone, whole") : fail(`the laptop's address is not there: "${two}"`);
  await p.keyboard.press("*");
  await nothing(p, "* on the computer's keyboard");
  await p.getByRole("button", { name: "Take an honest call" }).click();
  await take(p, "honest");
  await letGoEarly();
  await p.waitForTimeout(700);
  (await p.locator(open).count()) ? console.log("ok    letting go early signs nothing") : fail("letting go early signed the practice payment");
  await hold();
  await signed(p, "a full hold on the screen");
  await p.locator('.table[data-at="still"]').waitFor({ timeout: 5000 }).then(() => console.log("ok    the phone folds shut when it is done"), () => fail("the phone did not fold shut"));
  const sizes = (await p.locator(".first-tape b").allInnerTexts()).map((x) => x.split(/\s/)[0]);
  sizes.join(" ") === "64 3,309" ? console.log("ok    and the page draws the 64 and the 3,309 bytes it made") : fail(`the two signatures it made: ${sizes.join(" ")}`);

  // the keys beside it, with a mouse; then this computer's own # and *
  await honest(p, () => press(p, /Reject/, 120), () => press(p, /Reject/, 120), ["the key beside the phone", "the key beside the phone, on a lie,"]);
  await press(p, /Hold to sign/, 1500);
  await signed(p, "holding # beside the phone");
  await honest(p, () => p.keyboard.press("*"), reject, ["* on the computer's keyboard", "Reject on its screen, on a lie,"]);
  await p.keyboard.down("#");
  await p.waitForTimeout(1500);
  await p.keyboard.up("#");
  await signed(p, "holding # on the computer's keyboard");
  await honest(p, reject, () => p.keyboard.press("*"), ["Reject on its screen, once more,", "* on a lie"]);
  await p.keyboard.press("*");
  await nothing(p, "* on an honest call");
  // whoever holds to the end does sign for it: the page says so, and that these were practice keys
  await p.goto(BASE + "/");
  await take(p, "thief");
  await hold();
  await ends(p, "holding to the end", "You signed for a thief.", "signs even for a quantum computer, and the page says so");
  await b.close();
  }

  // a copy hosted elsewhere, as vercel.json has it
  if (does("hosted")) {
  const { url: away, close } = await hostedCopy(), h = await chrome(), calls = [];
  {
    await look(h, ROUTES.map((x) => away + x), "", (ctx) => void ctx.on("request", (q) => new URL(q.url()).pathname.startsWith("/api/") && calls.push(q.url())));
    calls.length ? fail(`hosted: it asked for the bridge: ${calls[0]}`) : console.log("ok    hosted: no page asks for a bridge");
    const w = await (await h.newContext({ viewport: { width: 1440, height: 900 } })).newPage(), links = new Set();
    for (const x of ROUTES) {
      await w.goto(away + x);
      await w.locator("h1").first().waitFor();
      await w.waitForTimeout(600);
      for (const l of await w.evaluate(() => [...document.querySelectorAll("a[href]")].map((a) => a.href))) l.startsWith(away) && links.add(l);
    }
    const dead = [];
    for (const l of links) {
      if (l.endsWith(".bin")) {
        const note = JSON.parse(fs.readFileSync(new URL("../src/flash/image.json", import.meta.url), "utf8"));
        const r = await fetch(l);
        if (!r.ok || createHash("sha256").update(new Uint8Array(await r.arrayBuffer())).digest("hex") !== note.sha256) dead.push(l);
        continue;
      }
      if (l.endsWith(".zip")) { // a file to download, not a page: it has to be there, and be one
        const r = await fetch(l), two = Buffer.from(await r.arrayBuffer()).subarray(0, 2).toString();
        if (!r.ok || two !== "PK") dead.push(l);
        continue;
      }
      await w.goto(l);
      await w.locator("h1").first().waitFor();
      const id = new URL(l).hash.slice(1);
      if ((await w.locator(".lost").count()) || (id && !(await w.locator(`[id="${id}"]`).waitFor({ state: "attached", timeout: 5000 }).then(() => true, () => false)))) dead.push(l);
    }
    dead.length ? fail(`hosted: links to nowhere: ${dead.join(", ")}`) : console.log(`ok    hosted: ${links.size} links, and each leads to a page of the site`);
    // a web site has no business asking for 24 words: no control of the page offers it, and where the Orak's own screen takes them the page warns
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const p = await (await h.newContext({ viewport: { width, height } })).newPage(), at = `${width} hosted, the 24 words`;
      try {
        await p.goto(away + "/try");
        await p.getByText(/^Free: test money pays the/).waitFor({ timeout: 45_000 });
        await p.waitForTimeout(1500);
        const offers = await p.evaluate(() => [...document.querySelectorAll("a, button, h1, h2, label, input")].map((x) => x.innerText || x.getAttribute("aria-label") || x.placeholder || "").filter((x) => /24 words|seed|phrase/i.test(x)));
        if (offers.length) throw new Error(`the page offers: ${offers.join(", ")}`);
        await p.keyboard.press("#", { delay: 60 });
        await seesWarning(p);
        if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/words-hosted-${width}.png` });
        console.log(`ok    ${at}: not offered by the page, and a warning while the Orak takes them`);
      } catch (e) {
        fail(`${at}: ${e.message.split("\n")[0]}`);
      }
      await p.context().close();
    }
    // the open phone follows its window: changed as the table appears, and while the phone is open. Its screen stays whole and readable
    const f = await (await h.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await f.addInitScript(() => {
      new MutationObserver((_, me) => {
        const q = document.querySelector(".table.first[data-at]"); // not the empty table that stands there until the phone's code has come
        if (q) me.disconnect(), (window.early = true), Object.assign(q.style, { width: "1100px", height: "700px" });
      }).observe(document, { childList: true, subtree: true });
    });
    const lid = () => f.evaluate(() => ["l", "r", "t", "b"].map((x) => Math.round(parseFloat(document.querySelector(".table").style.getPropertyValue(`--lid-${x}`)))).join());
    await f.goto(away + "/");
    await f.waitForFunction(() => window.early, null, { timeout: 30_000 });
    await f.waitForTimeout(1500);
    const early = await lid();
    for (const height of ["900px", "700px"]) await f.evaluate((x) => void (document.querySelector(".table").style.height = x), height), await f.waitForTimeout(500); // away and back: this is its size there
    const there = await lid();
    early === there ? console.log("ok    the phone finds its place when the window changes as it appears") : fail(`the phone's screen stays at ${early} when the window changes as it appears, not ${there}`);
    await f.evaluate(() => Object.assign(document.querySelector(".table").style, { width: "", height: "" }));
    await up(f).click();
    await picked(f, "quantum computer asks");
    await f.setViewportSize({ width: 390, height: 844 });
    await f.waitForTimeout(800);
    const [l, r, t, b2] = (await lid()).split(",").map(Number);
    l >= 0 && r <= 390 && t >= 60 && b2 < 640 && r - l > 320 ? console.log("ok    and when it changes with the phone open: its screen fills the narrow one") : fail(`the phone didn't follow the window: its screen is at ${[l, r, t, b2]}`);
  }
  await h.close();
  close();
  }

  // no 3D: a still of the same phone, and it signs all the same
  if (does("flat")) {
  const flat = await chrome(["--disable-3d-apis"]);
  await look(flat, ["/", "/try", "/try/attack"], "  (no WebGL)");
  const q = await (await flat.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await q.goto(BASE + "/");
  (await q.locator(".table .table-flat").waitFor({ timeout: 15_000 }).then(() => true, () => false)) ? console.log("ok    without WebGL a still of the phone stands in") : fail("without WebGL there is no still");
  await honest(q, finger(q).reject, finger(q).reject, ["without WebGL, Reject on its screen", "without WebGL, Reject on a lie"]);
  await finger(q).hold();
  await signed(q, "without WebGL, a full hold");
  await flat.close();
  }
}
if (!PARTS.slice(5).some(does)) finish();
// ------------------------------------------------------------------ testnet can't be written to, or can't be reached
// The app must open all the same, and /try must show the shared demo vault instead of an account nobody could open.
const t = await chrome();
const cut = /Failed to load resource|net::ERR_/; // Chrome's own note about a request this test cut
const TESTNET = /stellar\.org/;
/** Opening an account is known by what the transaction does, not by its price: on Dec 23 2026 that was 0.52 XLM, the day before over 1,000. */
const opens = (body) => TransactionBuilder.fromXDR(JSON.parse(body).params.transaction, Networks.TESTNET).operations[0]?.func?.type === "hostFunctionTypeCreateContractV2";
/** Real answers from testnet, with every write cut: no friendbot, no sendTransaction. `price` replaces what opening an account costs in its reply, so these checks don't depend on the day's price. */
const noWrites = (price) => (ctx) =>
  ctx.route(TESTNET, async (route) => {
    const req = route.request(), body = req.postData() ?? "";
    if (/friendbot/.test(req.url()) || /"sendTransaction"/.test(body)) return route.abort();
    if (!/"simulateTransaction"/.test(body)) return route.continue();
    const res = await route.fetch(), j = await res.json();
    if (j.result?.minResourceFee && opens(body)) j.result.minResourceFee = String(price);
    return route.fulfill({ response: res, json: j });
  });
const offline = (ctx) => ctx.route(TESTNET, (route) => route.abort());

// ------------------------------------------------------------------ the connection goes while a part of the app loads
// Approvals: every story of the recorded runs, with the screen the phone showed for each step that has one
if (does("approvals")) {
  const b = await chrome();
  for (const [width, height] of TWO) {
    const p = await (await b.newContext({ viewport: { width, height } })).newPage(), pics = new Map(), at = `${width} approvals`;
    p.on("response", (r) => /\/device\/.*\.png/.test(r.url()) && pics.set(r.url().split("/").pop(), r.status()));
    await p.goto(BASE + "/app/approvals");
    await p.locator('.table[data-at="open"]').waitFor({ timeout: 20_000 });
    const says = () => p.locator(".table > p[role=status]").textContent(), seen = new Set();
    /** What it says once it isn't `was` any more; the same step twice is given a second. */
    const then = async (was) => {
      for (let i = 0; i < 20 && (await says()) === was; i++) await p.waitForTimeout(50);
      return says();
    };
    if (!/Recorded$/.test(await says())) fail(`${at}: the first one has no picture: ${await says()}`);
    if (width > height) {
      for (const story of await p.locator(".ap-names button").all()) {
        await story.click();
        for (const step of await p.locator(".ap-steps button").all()) {
          const what = await step.getAttribute("title"), before = await says();
          await step.click();
          const s = before.startsWith(`${what}. `) ? before : await then(before), link = await step.locator("xpath=..").locator("a").count(), end = await step.locator("small").innerText();
          if (!/(Recorded|No picture|Not asked)$/.test(s) || !!link === (end === "Never signed")) fail(`${at}: "${s}" ended as "${end}", ${link} links`);
          seen.add(s);
        }
      }
      await p.getByRole("button", { name: "Stopped", exact: true }).click();
      const ends = await p.locator(".ap-names .ticks i").evaluateAll((x) => x.filter((e) => e.classList.contains("landed")).length);
      if (ends) fail(`${at}: "Stopped" lists ${ends} that landed`);
    } else {
      const next = p.getByRole("button", { name: "The next one" }), first = await says();
      for (let now = first, i = 0; i < 99; i++) {
        seen.add(now);
        await next.click();
        if ((now = await then(now)) === first) break;
      }
      await p.getByRole("button", { name: /All$/ }).click();
      const last = await says();
      await p.getByRole("button", { name: "Hacked laptop" }).click();
      const was = await then(last);
      await p.getByRole("button", { name: "25 XLM to Alice" }).click();
      await then(was);
      if (await p.locator("dialog[open]").count()) fail(`${at}: the list stays open over the phone`);
      if (!/25 XLM to Alice/.test(await says())) fail(`${at}: picked 25 XLM to Alice, shows ${await says()}`);
    }
    await p.waitForTimeout(600);
    const lost = [...pics].filter(([, s]) => s !== 200);
    if (lost.length || pics.size < 12 || seen.size < 40) fail(`${at}: ${seen.size} steps, ${pics.size} pictures, missing ${lost.join()}`);
    else console.log(`ok    ${at}: ${seen.size} steps, and the phone's own screen for ${pics.size} of them`);
    await p.context().close();
  }
  await b.close();
}
if (does("offline")) {
for (const [width, height] of TWO) {
  const ctx = await t.newContext({ viewport: { width, height }, reducedMotion: "reduce" }), p = await ctx.newPage(), at = `${width} a page that can't be loaded`;
  try {
    await p.goto(BASE + "/costs");
    await ctx.route(/\/assets\/Try-/, (r) => r.abort());
    await p.evaluate(() => (history.pushState({}, "", "/try"), dispatchEvent(new PopStateEvent("popstate"))));
    await p.getByRole("heading", { name: "This page stopped." }).waitFor({ timeout: 10_000 });
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/stopped-${width}.png` });
    await ctx.unroute(/\/assets\/Try-/);
    await p.getByRole("button", { name: "Load it again" }).click();
    await p.getByRole("button", { name: /Make my keys/ }).waitFor({ timeout: 30_000 });
    console.log(`ok    ${at}: it says so, and loads again`);
  } catch (e) {
    fail(`${at}  ${e.message.split("\n")[0]}`);
  }
  await ctx.close();
}
// a line that comes late moves the words up: the phone has made way in the same frame. Every painted frame is looked at, on a slow computer
for (const [width, height] of TWO) {
  const ctx = await t.newContext({ viewport: { width, height } }), at = `${width} /app/agent, its late lines  (testnet cut off)`;
  await offline(ctx);
  const p = await ctx.newPage();
  await p.addInitScript(`(() => {
    const over = ${onTop}, line = new MessageChannel(), frame = () => requestAnimationFrame(() => line.port2.postMessage(0));
    window.frames_ = 0, window.over_ = new Set();
    line.port1.onmessage = () => { if (document.querySelector(".table[data-rest]")) window.frames_++, over().forEach((x) => window.over_.add(x)); frame(); };
    frame();
  })()`);
  await (await ctx.newCDPSession(p)).send("Emulation.setCPUThrottlingRate", { rate: 6 });
  await p.goto(BASE + "/app/agent");
  const came = await p.locator(".talk [role=alert], .talk-setup").first().waitFor({ timeout: 30_000 }).then(() => true, () => false);
  await p.waitForTimeout(4000);
  const [frames, over] = await p.evaluate(() => [window.frames_, [...window.over_]]);
  if (!came || frames < 10 || over.length) fail(`${at}: ${came ? "" : "no late line came; "}${over.join(", ") || `${frames} frames`}`);
  else console.log(`ok    ${at}: nothing on the phone in ${frames} frames`);
  await ctx.close();
}
await look(t, ROUTES, "  (testnet cut off)", offline, cut);
}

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
      if (live) await p.waitForFunction(() => /\d/.test(document.querySelector(".recorded .holds strong")?.textContent ?? ""), null, { timeout: 30_000 });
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
if (does("vault")) {
// at 4,000 XLM per KB a new account still opens, on four top-ups, and the page says what it costs before the button
for (const [width, height] of [[1440, 900], [390, 844]]) {
  const ctx = await t.newContext({ viewport: { width, height } });
  await noWrites(429_080_000_000)(ctx);
  const p = await ctx.newPage(), at = `${width} opening at 42,909 XLM`;
  await p.goto(BASE + "/try");
  await p.getByText("Free: test money pays the 42,909 XLM fee.").waitFor({ timeout: 45_000 }).then(() => p.getByRole("button", { name: /Make my keys/ }).click({ trial: true, timeout: 5000 })).then(() => console.log(`ok    ${at}: said first, and it can be pressed`), (e) => fail(`${at}: ${e.message.split("\n")[0]}`));
  await ctx.unrouteAll({ behavior: "ignoreErrors" });
  await ctx.close();
}
await vault("opening over what the faucet can give", noWrites(600_000_000_000), /Testnet is too dear now: 60,001 XLM\. We can get 49,995/, { live: true });
await vault("testnet cut off", offline, /Testnet didn’t answer/);
await vault("writes blocked", noWrites(400_000_000), /Can’t reach testnet/, {
  live: true,
  act: async (p) => {
    await p.getByRole("button", { name: /Make my keys/ }).click({ timeout: 45_000 });
    await picked(p, "24 new backup words", "words");
    await finger(p).hold();
  },
});
}
// How long a new Orak waits is picked before an account opens. /start is for an Orak on a cable: here a stand-in for one answers on the browser's
// port, with a public key and no signature. That the contract gets what was picked is read from testnet in friends.mjs and testnet.mjs.
const cable = (keys) => {
  let out;
  const says = (m) => out.enqueue(new TextEncoder().encode(JSON.stringify(m) + "\n")), hello = { t: "hello", fw: "stand-in", signer: "device", board: "none", has_keys: !!keys, address: keys?.address ?? "", pq_fp: keys?.pq_fp ?? "", context: "" };
  const port = {
    readable: new ReadableStream({ start: (c) => void (out = c) }),
    writable: new WritableStream({ write: (b) => { for (const l of new TextDecoder().decode(b).split("\n")) { const t = l.trim() && JSON.parse(l).t; if (t === "hello") says(hello); if (t === "screen") says({ t, screen: keys ? "home" : "no_keys" }); if (t === "keys") says({ t, ...keys }); } } }),
    open: async () => {}, close: async () => {}, setSignals: async () => {}, getInfo: () => ({}),
  };
  Object.defineProperty(navigator, "serial", { configurable: true, value: { requestPort: async () => port, getPorts: async () => [], addEventListener() {} } });
};
if (does("wait")) for (const [width, height] of [[1440, 900], [390, 844], [360, 640]]) {
  const ed = Keypair.random(), pq = Buffer.alloc(1952, 7), keys = { address: ed.publicKey(), ed: Buffer.from(ed.rawPublicKey()).toString("hex"), pq: pq.toString("base64"), pq_fp: "0000-0000" };
  const TRY = ["60 secondsto try", "1 day", "3 days"], KEEP = ["1 day", "3 days", "60 secondsto try"];
  const seen = async (p, says, want, on) => {
    const all = p.getByRole("radiogroup", { name: "Time to stop a new Orak" }).getByRole("radio");
    await all.first().waitFor({ timeout: 25_000 });
    await p.waitForTimeout(700);
    const got = await all.evaluateAll((x) => x.map((e) => [e.textContent, e.getAttribute("aria-checked") === "true", e.getBoundingClientRect().height]));
    if (JSON.stringify(got.map(([t]) => t)) !== JSON.stringify(want)) throw new Error(`${says} offers ${got.map(([t]) => t).join(", ")}`);
    if (got.filter(([, is]) => is).map(([t]) => t).join() !== on) throw new Error(`${says} has ${got.filter(([, is]) => is).map(([t]) => t)} picked, not ${on}`);
    if (got.some(([, , h]) => h < 44)) throw new Error(`${says} has a choice under 44 px`);
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/wait-${says.replace(/\W+/g, "-")}-${width}.png` });
    const wrong = [...(await p.evaluate(cutOff)), ...(await p.evaluate(onTop))], wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (wrong.length || wide > 0) throw new Error(`${says}: ${wrong.join(", ")}${wide > 0 ? ` scrolls sideways by ${wide}px` : ""}`);
    return all;
  };
  const run = async (name, init, f) => {
    const ctx = await t.newContext({ viewport: { width, height } }), at = `${width} ${name}`;
    await noWrites(400_000_000)(ctx);
    if (init) await ctx.addInitScript(cable, init.keys);
    try {
      await f(await ctx.newPage());
      console.log(`ok    ${at}`);
    } catch (e) {
      fail(`${at}: ${e.message.split("\n")[0]}`);
    }
    await ctx.unrouteAll({ behavior: "ignoreErrors" });
    await ctx.close();
  };
  await Promise.all([
    run("the wait on /try: a minute first, and a reload keeps what was picked", null, async (p) => {
      await p.goto(BASE + "/try");
      await (await seen(p, "try", TRY, TRY[0])).nth(2).click();
      await p.reload();
      await seen(p, "try again", TRY, "3 days");
    }),
    run("the wait of an Orak without keys, on /start: a day first", {}, async (p) => {
      await p.goto(BASE + "/start");
      await p.getByRole("button", { name: "Connect", exact: true }).click();
      await seen(p, "start no keys", KEEP, "1 day");
    }),
    run("the wait of an Orak with keys, on /start: a day first, and that is what its account is opened with", { keys }, async (p) => {
      await p.goto(BASE + "/start");
      await p.getByRole("button", { name: "Connect", exact: true }).click();
      await seen(p, "start", KEEP, "1 day");
      await p.getByRole("button", { name: "Open its account" }).click();
      await p.waitForFunction(() => Object.values(localStorage).some((v) => v.startsWith("{") && JSON.parse(v).wait === 86_400), null, { timeout: 5000 });
    }),
  ]);
}
// 24 words typed on the Orak: SEP-0005's published test phrase, as digits on its keys (packages/sdk/test/backup-words.ts works them out)
const PHRASE = "2360#48700#5800#3450#2840#94700#74250#32200#46780#77700#3900#7587#8480#28840#2272#228#3378000#7542#33700#72820#2626#2336#3769#2388#", STANDS_FOR = "FQ3546sQ8/jxQo1yOmU5Zi4YHsh4E1U5bOxfws4I12A=";
/** Are these the 32 bytes in this page's stand-in for flash? The vault's record starts with "OVK1" (vault.c). */
const keptIs = (want) => {
  const v = atob(localStorage.getItem("orak.soft.a.v1") ?? "");
  const at = v.indexOf("OVK1") + 56;
  return at > 56 && btoa(v.slice(at, at + 32)) === want;
};
if (does("words")) for (const [width, height] of [[1440, 900], [390, 844]]) {
  const ctx = await t.newContext({ viewport: { width, height } });
  await noWrites(400_000_000)(ctx);
  const p = await ctx.newPage(), at = `${width} the 24 words, typed on the Orak`, shot = (n) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/words-${n}-${width}.png` });
  try {
    await p.goto(BASE + "/try");
    await p.getByText(/^Free: test money pays the/).waitFor({ timeout: 45_000 });
    await p.waitForTimeout(1500);
    await shot("first");
    // the first presses are on its screen
    const f = finger(p), glass = (k) => ((i) => f.tap(62 + (i % 3) * 98, 275 + Math.floor(i / 3) * 56))("123456789*0#".indexOf(k));
    await p.getByRole("button", { name: "I have my 24 words" }).click();
    await p.getByRole("heading", { name: "Type your 24 words." }).waitFor({ timeout: 5000 });
    await seesWarning(p);
    for (const [i, k] of [...PHRASE].entries()) {
      if (i >= 12) await p.keyboard.press(k, { delay: 20 }); // the rest on this computer's
      else await glass(k);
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
if (does("pin")) for (const [width, height] of [[1440, 900], [390, 844]]) {
  const ctx = await t.newContext({ viewport: { width, height } });
  await noWrites(400_000_000)(ctx);
  await ctx.addInitScript((v) => localStorage.getItem("orak.soft.account.v1") || localStorage.setItem("orak.soft.account.v1", v), JSON.stringify({ v: 1, payer: Keypair.random().secret(), current: "a", account: ACCOUNT, log: [{ kind: "open", what: "Opened your account", by: "fee payer", result: "landed", at: 1 }] }));
  const p = await ctx.newPage(), at = `${width} the PIN`, shot = async (n) => process.env.SHOTS && (await p.waitForTimeout(1200), await p.screenshot({ path: `${process.env.SHOTS}/pin-${n}-${width}.png` }));
  const type = async (keys) => { for (const k of keys) await p.keyboard.press(k, { delay: 20 }); };
  const says = (name) => p.getByRole("heading", { name }).waitFor({ timeout: 15_000 });
  const phone = (what) => p.locator(`.ck[data-screen="${what}"]`).waitFor({ timeout: 15_000 }), ready = () => p.getByRole("button", { name: "Ask the Orak" }).waitFor({ timeout: 15_000 });
  try {
    await p.goto(BASE + "/try");
    await says("No keys on it.");
    await type("#" + PHRASE);
    await phone("restore");
    await p.waitForTimeout(1300);
    await finger(p).hold();
    await ready();
    await p.getByRole("button", { name: "PIN", exact: true }).click();
    await says("Your PIN.");
    await shot("none-yet");
    await type("#" + PIN.slice(0, 4));
    await shot("choose");
    await type(PIN.slice(4) + PIN);
    for (const t0 = Date.now(); (await p.evaluate(readable, STANDS_FOR)) !== "1,false"; await p.waitForTimeout(200)) if (Date.now() - t0 > 15_000) throw new Error("the keys can still be read");
    await shot("on");
    await p.reload();
    await phone("pin");
    await says("Your PIN.");
    await shot("locked");
    await type("000000");
    await p.waitForTimeout(1500);
    await shot("wrong");
    await phone("pin");
    await type(PIN);
    await ready();
    await p.goto(BASE + "/try/attack"); // a new load: locked again
    await says("Your PIN.");
    await p.waitForTimeout(1500);
    await type(PIN);
    await p.getByRole("radio", { name: /Steal today/ }).click();
    await p.getByRole("button", { name: "Attack" }).click();
    await p.getByText("Your PIN kept this page out.").first().waitFor({ timeout: 15_000 });
    await shot("steal");
    if (width === 390) {
      await p.setViewportSize({ width: 375, height: 667 });
      await p.waitForTimeout(900);
      const covers = await p.evaluate(onTop);
      await shot("steal-375");
      if (covers.length) throw new Error(`at 375 x 667: ${covers.join(", ")}`);
    }
    console.log(`ok    ${at}: nothing readable in storage, a reload asks for it, and the thief reads nothing`);
  } catch (e) {
    await shot("failed");
    fail(`${at}: ${e.message.split("\n")[0]}`);
  }
  await ctx.unrouteAll({ behavior: "ignoreErrors" });
  await ctx.close();
}
// A shop's payment link (SEP-0007): pasted, opened, and shown to the camera. The Orak shows what is in it; nothing is sent
if (does("link")) {
const SHOP = Keypair.random(), PAYEE = JSON.parse(fs.readFileSync(new URL("../../../demos/results/2-address-swap.json", import.meta.url))).steps[1].device[0].review.to; // Alice, on testnet; the shop's domain is a stand-in, below
const link = (rest) => `web+stellar:pay?destination=${PAYEE}&network_passphrase=${encodeURIComponent("Test SDF Network ; September 2015")}&${rest}`;
const signedBy = (k, uri) => {
  const u = `${uri}&origin_domain=shop.example`, head = Buffer.alloc(36);
  head[35] = 4;
  return `${u}&signature=${encodeURIComponent(Buffer.from(k.sign(Buffer.concat([head, Buffer.from("stellar.sep.7 - URI Scheme" + u)]))).toString("base64"))}`;
};
const COFFEE = signedBy(SHOP, link("amount=2.5&memo=1042&memo_type=MEMO_ID&msg=Two%20coffees"));
fs.writeFileSync(path.join(os.tmpdir(), "orak-code.y4m"), camera(COFFEE));
const LINK_PAYER = Keypair.random(); // a throwaway fee key: testnet has to know it before the page can build a payment
const gave = await fetch(`https://friendbot.stellar.org/?addr=${LINK_PAYER.publicKey()}`);
if (!gave.ok) fail(`friendbot didn't fund the link checks' fee key: ${gave.status}`);
const c = await chrome(["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${path.join(os.tmpdir(), "orak-code.y4m")}`]);
for (const [width, height] of [[1440, 900], [390, 844]]) {
  const ctx = await c.newContext({ viewport: { width, height } });
  await noWrites(400_000_000)(ctx);
  let key = SHOP.publicKey();
  await ctx.route("https://shop.example/**", (r) => r.fulfill({ contentType: "text/plain", headers: { "access-control-allow-origin": "*" }, body: `URI_REQUEST_SIGNING_KEY="${key}"\n` }));
  await ctx.addInitScript((v) => localStorage.getItem("orak.soft.account.v1") || localStorage.setItem("orak.soft.account.v1", v), JSON.stringify({ v: 1, payer: LINK_PAYER.secret(), current: "a", account: ACCOUNT, log: [{ kind: "open", what: "Opened your account", by: "fee payer", result: "landed", at: 1 }] }));
  const p = await ctx.newPage(), at = `${width} a shop's link`, shot = async (n) => process.env.SHOTS && (await p.waitForTimeout(900), await p.screenshot({ path: `${process.env.SHOTS}/link-${n}-${width}.png` }));
  const to = () => p.getByRole("textbox", { name: "To", exact: true }), sees = (text) => p.getByText(text, { exact: true }).first().waitFor({ timeout: 15_000 });
  const forget = () => p.getByRole("button", { name: "Forget this payment link" }).click();
  try {
    await p.goto(BASE + "/try");
    await p.getByRole("heading", { name: "No keys on it." }).waitFor({ timeout: 15_000 });
    for (const k of "#" + PHRASE) await p.keyboard.press(k, { delay: 20 });
    await p.locator('.ck[data-screen="restore"]').waitFor({ timeout: 15_000 });
    await p.waitForTimeout(1300);
    await finger(p).hold();
    await p.getByRole("button", { name: "Ask the Orak" }).waitFor({ timeout: 30_000 });
    // opened as a link, signed by a shop it hasn't paid before
    await p.goto(`${BASE}/app/send#${COFFEE}`);
    await sees("shop.example");
    await sees("Two coffees");
    await sees("1042");
    await sees("Never before");
    if (new URL(p.url()).hash) throw new Error("the link stayed in the address bar");
    await shot("signed");
    await p.getByRole("button", { name: "Ask the Orak" }).click();
    await picked(p, "Send 2\\.5 XLM");
    await p.waitForTimeout(1300);
    // the memo travels inside the address (M…); beside the phone stands what the phone shows: the account, and the memo
    const beside = await p.evaluate(() => [...document.querySelectorAll(".claim .lines14 .sr, .claim .memo")].map((e) => e.textContent).sort().join(" | "));
    if (beside !== `${PAYEE} | Memo 1042`) throw new Error(`beside the phone stands "${beside}"`);
    const over = await p.evaluate(onTop);
    if (over.length) throw new Error(over.join(", "));
    await shot("asked");
    await finger(p).reject();
    await sees("Nothing signed.");
    await p.getByRole("button", { name: "Send another" }).click();
    // pasted, and signed by nobody
    await to().fill(link("amount=7"));
    await sees("Nobody signed it");
    await shot("unsigned");
    await forget();
    // a shop whose key isn't the one it was, and a link somebody changed
    await p.evaluate(() => localStorage.setItem("orak.shops.v1", JSON.stringify({ "shop.example": "GA7QYNF7SOWQ3GLR2BGMZEHXAVIRZA4KVWLTJJFC7MGXUA74P7UJVSGZ" })));
    await to().fill(COFFEE);
    await sees("Changed since last time");
    await shot("new-key");
    await forget();
    for (const [what, text, says] of [["an amount changed after it was signed", COFFEE.replace("amount=2.5", "amount=9.5"), /shop\.example didn’t make this link/], ["a written memo", link("amount=1&memo=table%204"), /can only send a number/], ["another network's link", link("amount=1").replace("Test%20SDF%20Network%20%3B%20September%202015", "Public%20Global%20Stellar%20Network%20%3B%20September%202015"), /another Stellar network/]]) {
      await to().fill(text);
      await p.getByRole("alert").filter({ hasText: says }).waitFor({ timeout: 10_000 }).catch(async () => { throw new Error(`${what}: it says "${await p.getByRole("alert").first().textContent().catch(() => "nothing")}"`); });
      await to().fill("");
    }
    // the same code, held up to the camera
    await p.getByRole("button", { name: "Scan a payment code" }).click();
    await sees("Two coffees");
    await p.getByRole("dialog").waitFor({ state: "detached", timeout: 5000 });
    console.log(`ok    ${at}: opened, pasted and scanned; the Orak shows the real amount, and changed or odd ones are refused`);
  } catch (e) {
    await shot("failed");
    fail(`${at}: ${e.message.split("\n")[0]}`);
  }
  await ctx.unrouteAll({ behavior: "ignoreErrors" });
  await ctx.close();
}
await c.close();
}
await t.close();
finish();

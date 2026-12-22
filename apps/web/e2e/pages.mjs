#!/usr/bin/env node
// Every page in a real Chrome, at 1440 and 390: no sideways scroll, no console errors, nothing to press under 44 px.
// Then the landing page's live Orak: a short hold signs nothing, a full hold gives two signatures that verify.
//   pnpm start          (in one terminal)
//   pnpm test:browser   (in another). No keys and no payments: see test:browser:testnet for those.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { BASE, chrome, finger, reachable } from "./lib.mjs";

await reachable();
const ROUTES = ["/", "/try", "/try/attack", "/try/rotate", "/start", "/app", "/app/send", "/app/approvals", "/costs", "/device", "/docs", "/no-such-page"];
const b = await chrome();
let bad = 0;
const fail = (m) => {
  bad++;
  console.log(`FAIL  ${m}`);
};
/** One h1, no sideways scroll, no small targets, no console errors. */
async function look(b, routes, how = "") {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const ctx = await b.newContext({ viewport: { width, height }, reducedMotion: "reduce" });
    for (const route of routes) {
      const p = await ctx.newPage();
      const errors = [];
      p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      p.on("pageerror", (e) => errors.push(e.message));
      await p.goto(BASE + route, { waitUntil: "load" });
      await p.locator("h1").first().waitFor({ timeout: 15_000 });
      await p.waitForTimeout(1200);
      const r = await p.evaluate(() => {
        const small = [...document.querySelectorAll("button, a[href], input, summary, [role=radio], [role=tab]")].filter((e) => {
          const x = e.getBoundingClientRect(), s = getComputedStyle(e);
          // links inside a sentence are exempt (WCAG 2.5.8); everything that looks like a control is not
          const inline = e.tagName === "A" && s.display === "inline";
          return x.width > 0 && s.visibility !== "hidden" && !inline && x.height < 43.5;
        });
        return { wide: document.documentElement.scrollWidth - innerWidth, h1: document.querySelectorAll("h1").length, small: small.slice(0, 4).map((e) => `${e.tagName.toLowerCase()} "${(e.textContent || e.getAttribute("aria-label") || "").trim().slice(0, 24)}" ${Math.round(e.getBoundingClientRect().height)}px`) };
      });
      const at = `${String(width).padEnd(4)} ${route}${how}`;
      if (r.wide > 0) fail(`${at}  scrolls sideways by ${r.wide}px`);
      if (r.h1 !== 1) fail(`${at}  has ${r.h1} h1 headings`);
      if (r.small.length) fail(`${at}  small targets: ${r.small.join(", ")}`);
      if (errors.length) fail(`${at}  console: ${[...new Set(errors)].slice(0, 3).join(" | ")}`);
      if (r.wide <= 0 && r.h1 === 1 && !r.small.length && !errors.length) console.log(`ok    ${at}`);
      await p.close();
    }
    await ctx.close();
  }
}
await look(b, ROUTES);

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
console.log(bad ? `\n${bad} problem${bad === 1 ? "" : "s"}` : "\nall pages pass");
process.exit(bad ? 1 : 0);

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
for (const [width, height] of [[1440, 900], [390, 844]]) {
  const ctx = await b.newContext({ viewport: { width, height }, reducedMotion: "reduce" });
  for (const route of ROUTES) {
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
    const at = `${String(width).padEnd(4)} ${route}`;
    if (r.wide > 0) fail(`${at}  scrolls sideways by ${r.wide}px`);
    if (r.h1 !== 1) fail(`${at}  has ${r.h1} h1 headings`);
    if (r.small.length) fail(`${at}  small targets: ${r.small.join(", ")}`);
    if (errors.length) fail(`${at}  console: ${[...new Set(errors)].slice(0, 3).join(" | ")}`);
    if (r.wide <= 0 && r.h1 === 1 && !r.small.length && !errors.length) console.log(`ok    ${at}`);
    await p.close();
  }
  await ctx.close();
}

const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await p.goto(BASE + "/");
await p.waitForFunction(() => /Send 25 XLM/.test(document.querySelector(".orak-glass")?.getAttribute("aria-label") ?? ""), null, { timeout: 20_000 });
await p.waitForTimeout(500);
const { hold, letGoEarly } = finger(p);
await letGoEarly();
await p.waitForTimeout(700);
(await p.locator(".hero-said").count()) ? fail("letting go early signed the practice payment") : console.log("ok    letting go early signs nothing");
await hold();
await p.getByText(/Signed twice/).waitFor({ timeout: 10_000 }).then(() => console.log("ok    a full hold signs with ed25519 and ML-DSA-65, both verified in the page"), () => fail("a full hold did not sign the practice payment"));
await b.close();
console.log(bad ? `\n${bad} problem${bad === 1 ? "" : "s"}` : "\nall pages pass");
process.exit(bad ? 1 : 0);

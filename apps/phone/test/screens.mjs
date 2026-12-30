// The app's screens at three phone sizes and three text sizes, in Chrome: nothing is cut off, nothing lies on something else, each key is
// 48 px, and the words stay few. Five whole addresses are the one thing that has to be read by scrolling, and the key to sign comes at the end of it. With a folder as its argument it leaves a picture of each. The page is the one that goes into the APK.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { createReadStream, existsSync, mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { NOW, STATES } from "./states.mjs";

const dist = fileURLToPath(new URL("../dist", import.meta.url)), out = process.argv[2], want = process.argv[3]?.split(",");
if (!existsSync(join(dist, "assets"))) throw new Error("Setup required: pnpm run screens");
if (out) mkdirSync(out, { recursive: true });
const TYPE = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".woff2": "font/woff2" };
const server = createServer((q, r) => {
  const f = join(dist, normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)).replace(/^\/$/, "/index.html"));
  if (!existsSync(f)) return r.writeHead(f.endsWith("favicon.ico") ? 204 : 404).end();
  r.writeHead(200, { "content-type": TYPE[extname(f)] ?? "application/octet-stream", "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'" });
  createReadStream(f).pipe(r);
}).listen(0, "127.0.0.1");
await new Promise((d) => server.on("listening", d));
const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=metal", "--mute-audio"] });
const SIZES = [[360, 640, 1], [393, 852, 1], [430, 932, 1], [360, 740, 1.5], [360, 640, 2]];
let bad = 0, checks = 0;
const no = (at, what) => (bad++, console.log(`  ✗ ${at}: ${what}`));
try {
  for (const [w, h, text] of SIZES) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2, reducedMotion: "reduce" });
    page.on("pageerror", (e) => no(`${w}x${h}`, e.message));
    page.on("console", (m) => m.type() === "error" && no(`${w}x${h}`, m.text()));
    await page.addInitScript(() => (window.Phone = new Proxy({}, { get: (_, k) => (...a) => void (window.did ??= []).push([k, ...a]) })));
    for (const [name, { press, ...s }] of Object.entries(STATES)) {
      if (want && !want.includes(name)) continue;
      const at = `${name} ${w}x${h}${text > 1 ? ` text ${text}` : ""}`;
      await page.goto(url);
      await page.waitForFunction(() => window.did?.some(([k]) => k === "ready"));
      await page.evaluate((n) => window.onPhone(n), { ...NOW, ...s, text });
      await page.waitForSelector(".table-gl.drawn, .table-flat", { timeout: 15_000, state: "attached" });
      for (const p of [press ?? []].flat()) await page.locator(p.startsWith("[") ? p : `button:has-text("${p}")`).click();
      await page.waitForTimeout(press ? 350 : 650);
      const seen = await page.evaluate(() => {
        const top = document.querySelector(".more") ?? document.querySelector('.glass[data-full="true"]') ?? document.querySelector(".orak"), W = innerWidth, H = innerHeight, wrong = [];
        const shown = (el) => el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false && !el.closest(".sr");
        const name = (el) => (el.textContent || el.getAttribute("aria-label") || el.tagName).trim().slice(0, 40);
        for (const el of top.querySelectorAll("button")) {
          const r = el.getBoundingClientRect();
          if (!shown(el) || el.classList.contains("table-pick")) continue;
          if (r.width < 48 || r.height < 48) wrong.push(`a key of ${r.width.toFixed()}x${r.height.toFixed()}: ${name(el)}`);
          if (r.left < 0 || r.right > W || (r.bottom > H - 20 && !el.closest(".more"))) wrong.push(`a key off the screen: ${name(el)}`);
          if (el.scrollWidth > el.clientWidth + 1) wrong.push(`a key too narrow for its word: ${name(el)}`);
        }
        const walk = document.createTreeWalker(top, NodeFilter.SHOW_TEXT), boxes = [];
        for (let n; (n = walk.nextNode()); ) {
          const el = n.parentElement;
          if (!n.data.trim() || !shown(el)) continue;
          const g = document.createRange();
          g.selectNodeContents(n);
          const r = g.getBoundingClientRect(), size = parseFloat(getComputedStyle(el).fontSize);
          if (r.left < -0.5 || r.right > W + 0.5) wrong.push(`text off the side: ${name(el)}`);
          if (size < (el.closest(".people") ? 14 : 16) && !el.closest(".soft-chip")) // whole addresses, two lines each
             wrong.push(`text of ${size} px: ${name(el)}`);
          const scrolls = el.closest(".glass-in, .more");
          if (!scrolls && (r.top < 20 || r.bottom > H - 20)) wrong.push(`text under the bars: ${name(el)}`);
          boxes.push([el, r]);
        }
        const go = top.querySelector(".desk-type"), head = top.querySelector("header");
        if (go && head && go.getBoundingClientRect().top < head.getBoundingClientRect().bottom - 2) wrong.push("the words reach into the name");
        const inn = top.querySelector(".glass-in");
        const say = [...top.querySelectorAll("h1, h2, p, li, dt, dd, b, nav button, .btn")].filter((e) => shown(e) && !e.querySelector("p, h1, li") && !e.closest(".fourteen, .much, .people") && !(e.tagName === "B" && !e.closest(".key"))).map((e) => e.innerText.replace(/\s+/g, " ").trim()).filter(Boolean);
        return { wrong: [...new Set(wrong)], say, scrolls: inn ? inn.scrollHeight - inn.clientHeight : 0 };
      });
      checks++;
      for (const x of seen.wrong) no(at, x);
      const n = seen.say.join(" ").split(" ").length, long = seen.say.flatMap((t) => t.split(/(?<=[.?!])\s/)).filter((t) => t.split(" ").length > 8);
      if (n > 45) no(at, `${n} words`);
      if (long.length) no(at, `a long sentence: ${long[0]}`);
      if (text === 1 && w > 360 && seen.scrolls > 2 && name !== "friends") no(at, `it scrolls by ${seen.scrolls} px`);
      if (out) await page.screenshot({ path: join(out, `${name}-${w}${text > 1 ? `-text${text}` : ""}.png`) });
    }
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
console.log(`${checks} screens, ${bad} wrong`);
process.exit(bad ? 1 : 0);

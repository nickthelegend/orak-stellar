#!/usr/bin/env node
// The store's pictures. What is in them was photographed by the two tests while they ran on testnet; here it is only laid out: five at 1280 x 800,
// the small tile at 440 x 280, and the picture for the site's own page. Copyright (c) 2026 Nivesh Gajengi. MIT License.
//   SHOTS=dir DSF=2 pnpm --filter orak-stellar-extension test:testnet && SHOTS=dir DSF=2 … test:browser && SHOTS=dir … pictures
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { CHROMIUM, here } from "./lib.mjs";

const from = process.env.SHOTS, out = path.resolve(here, "../store"), web = path.resolve(here, "../../web/public/art");
if (!from) throw new Error("SHOTS=dir: where the tests saved their pictures");
const data = (f, type) => `data:${type};base64,${fs.readFileSync(f).toString("base64")}`, shot = (n) => data(path.join(from, `${n}.png`), "image/png");
const font = (f) => data(path.resolve(here, "../node_modules", f), "font/woff2"), table = (n) => data(path.resolve(here, "../../web/public/table", `${n}.webp`), "image/webp");
const css = `@font-face{font-family:Tektur;font-weight:400 900;src:url(${font("@fontsource-variable/tektur/files/tektur-latin-wght-normal.woff2")})}
*{box-sizing:border-box;margin:0}body{width:1280px;height:800px;overflow:hidden;position:relative;background:#0a1c17;color:#f1f6f2;font-family:Tektur}
h1{position:absolute;font-weight:470;font-size:66px;line-height:.98;letter-spacing:-.042em}
.w{position:absolute;display:block;border-radius:14px;box-shadow:0 0 0 1px rgba(227,236,230,.17),0 44px 80px -30px #000}
.light .w{box-shadow:0 0 0 1px rgba(14,21,18,.2),0 40px 80px -30px rgba(11,35,29,.75)}
.bg{position:absolute;inset:0;width:1280px;height:800px}`;
const w = (n, left, top, width) => `<img class="w" src="${shot(n)}" style="left:${left}px;top:${top}px;width:${width}px">`;
const SHOTS = [
  `<h1 style="left:72px;top:292px">A site asks.<br>Your Orak<br>answers.</h1>${w("ask", 492, 128, 356)}${w("ask-hand", 890, 72, 340)}`,
  `<div class="light"><img class="bg" src="${shot("shop")}">${w("ask", 846, 94, 400)}</div>`,
  `<h1 style="left:72px;top:292px">You allow<br>each site.</h1>${w("allow", 452, 104, 372)}${w("popup", 862, 104, 361)}`,
  `<h1 style="left:72px;top:260px">Can’t read it?<br>Won’t sign it.</h1>${w("mainnet", 560, 128, 330)}${w("unknown-call", 914, 128, 330)}`,
  `<img class="bg" src="${shot("home")}">`,
];
const b = await chromium.launch({ executablePath: CHROMIUM, headless: true }), p = await b.newPage({ viewport: { width: 1280, height: 800 } });
fs.mkdirSync(path.join(out, "shots"), { recursive: true });
const draw = async (html, file) => {
  await p.setContent(`<style>${css}</style>${html}`);
  await p.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())]));
  await p.screenshot({ path: file });
};
for (const [i, html] of SHOTS.entries()) await draw(html, path.join(out, "shots", `${i + 1}.png`));
await p.setViewportSize({ width: 440, height: 280 });
await draw(`<style>body{width:440px;height:280px}</style><img src="${table("tall-ring")}" style="position:absolute;width:390px;left:128px;top:-128px"><h1 style="left:30px;top:26px;font-size:46px;font-weight:500;letter-spacing:-.03em">Orak</h1><h1 style="left:30px;bottom:28px;font-size:23px;line-height:1.12;letter-spacing:-.02em">A site asks.<br>Your Orak answers.</h1>`, path.join(out, "tile-440x280.png"));
await b.close();
execFileSync("cwebp", ["-quiet", "-q", "88", path.join(from, "ask.png"), "-o", path.join(web, "extension-ask.webp")]);

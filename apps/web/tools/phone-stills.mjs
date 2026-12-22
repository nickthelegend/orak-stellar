#!/usr/bin/env node
// Draws the flip phone's stills with the page's own scene: open and shut, which match the live model to the pixel, and two
// pictures for the landing page and the one links are shared with. Needs `pnpm --filter orak-stellar-web dev` and cwebp.   node tools/phone-stills.mjs
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "../public/orak");
const base = process.env.ORAK_WEB ?? "http://localhost:5173";
const b = await chromium.launch({ channel: "chrome" });
const p = await b.newPage({ viewport: { width: 1500, height: 1500 } });
for (const name of ["open", "shut", "wont-sign", "review", "og"]) {
  await p.goto(`${base}/tools/phone-still.html?${name}`);
  const [width, height] = (await (await p.waitForSelector("[data-ready]", { timeout: 60_000 })).getAttribute("data-ready")).split("x").map(Number);
  await p.waitForTimeout(600);
  if (name === "og") {
    await p.screenshot({ path: path.join(out, "../art/og.jpg"), type: "jpeg", quality: 88, clip: { x: 0, y: 0, width, height } });
    continue;
  }
  const png = path.join(os.tmpdir(), `orak-${name}.png`);
  fs.writeFileSync(png, await p.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width, height } }));
  execFileSync("cwebp", ["-quiet", "-q", "84", "-alpha_q", "90", png, "-o", path.join(out, `phone-${name}.webp`)]);
  fs.rmSync(png);
  console.log(`phone-${name}.webp`, fs.statSync(path.join(out, `phone-${name}.webp`)).size);
}
await b.close();

#!/usr/bin/env node
// Draws the flip phone's stills with the page's own scene: open and shut, which match the live model to the pixel, and two
// pictures for the landing page, the one links are shared with, and the two keys, lying and on their cord. Needs `pnpm --filter orak-stellar-web dev` and cwebp.   node tools/phone-stills.mjs
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "../public/orak");
const base = process.env.ORAK_WEB ?? "http://localhost:5173";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "orak-stills-")); // a folder of its own: nobody else can have put a file there
const b = await chromium.launch({ channel: "chrome" });
const p = await b.newPage({ viewport: { width: 1500, height: 1500 } });
const KEYS = ["ring", "lattice"].flatMap((k) => ["wait", "ok", "bad"].map((s) => `key-${k}-${s}`)).concat("key-hung-wait", "key-hung-ok");
for (const name of process.argv.length > 2 ? process.argv.slice(2) : ["open", "shut", "wont-sign", "review", "og", ...KEYS]) {
  await p.goto(`${base}/tools/phone-still.html?${name}`);
  const [width, height] = (await (await p.waitForSelector("[data-ready]", { timeout: 60_000 })).getAttribute("data-ready")).split("x").map(Number);
  await p.waitForTimeout(600);
  if (name === "og") {
    await p.screenshot({ path: path.join(out, "../art/og.jpg"), type: "jpeg", quality: 88, clip: { x: 0, y: 0, width, height } });
    continue;
  }
  const png = path.join(tmp, `orak-${name}.png`);
  fs.writeFileSync(png, await p.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width, height } }));
  const to = path.join(out, `${name.startsWith("key-") ? "" : "phone-"}${name}.webp`);
  execFileSync("cwebp", ["-quiet", "-q", "84", "-alpha_q", "90", png, "-o", to]);
  fs.rmSync(png);
  console.log(path.basename(to), fs.statSync(to).size);
}
await b.close();
fs.rmSync(tmp, { recursive: true });

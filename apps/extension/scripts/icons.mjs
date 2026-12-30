#!/usr/bin/env node
// Draws the extension's icons from one shape: the site's own sign (apps/web/public/favicon.svg). The smallest one has fewer parts, or it would be
// a smudge; the largest leaves the free edge that the Chrome Web Store asks for. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { CHROMIUM } from "../e2e/lib.mjs";

const at = (f) => fileURLToPath(new URL(`../${f}`, import.meta.url));
const tile = (inside, box = "0 0 64 64") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}"><rect width="64" height="64" rx="15" fill="#0b231d"/>${inside}</svg>`;
const full = '<rect x="19" y="9" width="26" height="40" rx="7" fill="none" stroke="#e3ece6" stroke-width="3.2"/><rect x="24" y="15" width="16" height="17" rx="2.5" fill="#e3ece6"/><path d="M32 42v11" stroke="#e39a68" stroke-width="3" stroke-linecap="round"/><circle cx="32" cy="41" r="4" fill="#e39a68"/>';
const small = '<rect x="15" y="7" width="34" height="50" rx="9" fill="#e3ece6"/><rect x="23" y="15" width="18" height="18" rx="2" fill="#0b231d"/><circle cx="32" cy="45" r="6" fill="#c8703f"/>';
const DRAW = { 16: tile(small), 32: tile(full), 48: tile(full), 128: tile(full, "-10.667 -10.667 85.333 85.333") };
const b = await chromium.launch({ executablePath: CHROMIUM, headless: true }), p = await b.newPage();
fs.mkdirSync(at("public/icons"), { recursive: true }), fs.mkdirSync(at("store/icons"), { recursive: true });
for (const [n, svg] of Object.entries(DRAW)) {
  await p.setViewportSize({ width: Number(n), height: Number(n) });
  await p.setContent(`<style>*{margin:0}svg{display:block;width:${n}px;height:${n}px}</style>${svg}`);
  await p.screenshot({ path: at(`public/icons/${n}.png`), omitBackground: true });
  fs.copyFileSync(at(`public/icons/${n}.png`), at(`store/icons/${n}.png`));
}
await b.close();

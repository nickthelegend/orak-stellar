// Shared by the browser tests: start Chrome, and a finger for the Orak's screen (panel coordinates, 320 x 480).
// Uses the Chrome on this computer (or PLAYWRIGHT_CHROME=/path); nothing is downloaded.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { xdr } from "@stellar/stellar-sdk";
import { chromium } from "playwright-core";
import qrcode from "qrcode-generator";

/** A picture of the page. New backup words on the Orak's screen are covered: a picture can end up anywhere, and anybody with the words has the keys. */
export const picture = (p, opts) => p.screenshot({ ...opts, mask: [p.locator('.orak-glass[aria-label*="24 new backup words"], .table:has(.ck[data-screen="words"]) .table-glass')], maskColor: "#0b0f0e" });
export const BASE = process.env.ORAK_WEB ?? "http://localhost:7457";
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".glb": "model/gltf-binary", ".json": "application/json" };
/** The built site (apps/web/dist, or ORAK_DIST=a copy of it, so that a new build can go on meanwhile) as Vercel serves it by vercel.json: the headers, the two forwards, and index.html for the app's own paths. It is on
 *  this computer under another name than "localhost", so the site takes itself for a hosted copy without a bridge (apps/web/src/api.ts). */
export async function hostedCopy({ relay } = {}) {
  const here = path.dirname(fileURLToPath(import.meta.url)), dist = path.resolve(process.env.ORAK_DIST ?? path.join(here, "../dist")), v = JSON.parse(fs.readFileSync(path.resolve(here, "../../../vercel.json"), "utf8"));
  const own = new RegExp(`^${v.rewrites[0].source}$`), headers = Object.fromEntries(v.headers.find((h) => h.source === "/(.*)").headers.map((h) => [h.key, h.value]));
  const srv = http.createServer(async (q, a) => {
    const at = decodeURIComponent(new URL(q.url, "http://x").pathname), to = v.routes.find((x) => new RegExp(x.src).test(at) && x.methods.includes(q.method));
    if (to && at === "/relay") { // `relay`: one on this computer instead of the server's
      const parts = [], cut = new AbortController();
      a.on("close", () => cut.abort());
      for await (const x of q) parts.push(x);
      const r = await fetch(relay ?? to.dest, { method: "POST", headers: { "content-type": "application/json" }, body: Buffer.concat(parts), signal: cut.signal }).catch(() => null);
      return r ? a.writeHead(r.status, { "content-type": "application/json" }).end(Buffer.from(await r.arrayBuffer())) : a.writeHead(502).end();
    }
    if (to) {
      const paid = q.headers["payment-signature"], r = await fetch(to.dest, { headers: paid ? { "payment-signature": paid } : {} }).catch(() => null);
      if (!r) return a.writeHead(502).end();
      a.writeHead(r.status, Object.fromEntries([...r.headers].filter(([k]) => /^(content-type|payment-)/.test(k))));
      return a.end(Buffer.from(await r.arrayBuffer()));
    }
    let f = path.join(dist, at);
    if (!f.startsWith(dist)) return a.writeHead(400).end();
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = own.test(at) ? path.join(dist, "index.html") : "";
    if (!f) return a.writeHead(404).end();
    a.writeHead(200, { ...headers, "content-type": TYPES[path.extname(f)] ?? "application/octet-stream" });
    a.end(fs.readFileSync(f));
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  return { url: `http://orak.localhost:${srv.address().port}`, close: () => (srv.close(), srv.closeAllConnections()) };
}
export async function chrome(args = []) {
  const at = process.env.PLAYWRIGHT_CHROME;
  try {
    const b = await chromium.launch({ args, ...(at ? { executablePath: at } : { channel: "chrome" }) }), open = b.newContext.bind(b);
    if (process.env.DSF) b.newContext = (o) => open({ deviceScaleFactor: Number(process.env.DSF), ...o }); // DSF=2: the pictures of SHOTS at double size
    return b;
  } catch (e) {
    const why = e.message.split("\n")[0];
    console.error(/doesn't exist|is not found|not installed/i.test(why) ? `Setup required: Google Chrome, or PLAYWRIGHT_CHROME=/path/to/chrome\n${why}` : `Chrome is there and didn't start. Try again.\n${why}`);
    process.exit(1);
  }
}
export async function reachable() {
  const r = await fetch(BASE).catch(() => null);
  if (!r?.ok) {
    console.error(`Setup required: nothing answers at ${BASE}. Run \`pnpm start\` in another terminal, or set ORAK_WEB.`);
    process.exit(1);
  }
}
export function finger(page) {
  const press = async (x, y, ms) => {
    if (x >= 120) await page.waitForFunction(() => document.querySelector(".table")?.dataset.lid !== "shut", null, { timeout: 30_000 }); // nobody signs what they can't see yet, and it wouldn't count
    const glass = page.locator(".orak-glass, .table-glass").first(); // on the table its glass lies a little askew: well inside its large buttons all the same
    let r = await glass.boundingBox(), was;
    do {
      was = r; // the phone moves on springs: wait until it stands
      await page.waitForTimeout(150);
      r = await glass.boundingBox();
    } while (!r || Math.hypot(r.x - was.x, r.y - was.y, r.width - was.width) > 0.5);
    await page.mouse.move(r.x + (x / 320) * r.width, r.y + (y / 480) * r.height);
    await page.mouse.down();
    await (typeof ms === "number" ? page.waitForTimeout(ms) : ms());
    await page.mouse.up();
    await page.waitForTimeout(60); // its screen reads the finger every 33 ms
  };
  // as a person does: until the phone has taken it. On a computer that stutters its 1.2 seconds take longer than a clock's
  const shows = () => page.evaluate(() => document.querySelector(".ck")?.dataset.screen);
  const taken = async () => {
    const was = await shows();
    for (const t0 = Date.now(); Date.now() - t0 < 1500 || ((await shows()) === was && Date.now() - t0 < 8000); ) await page.waitForTimeout(100);
  };
  return { hold: () => press(212, 437, taken), reject: () => press(64, 437, 120), letGoEarly: () => press(212, 437, 500), tap: (x, y) => press(x, y, 90) };
}
/** The Orak on the table (src/table), once it is picked up: open, with this on its screen. Its firmware's own word for that screen is on the keys beside it. */
export const picked = (page, says, screen = "review", ms = 45_000) =>
  page.waitForFunction(([re, screen]) => document.querySelector(".table")?.dataset.at === "open" && document.querySelector(".table").dataset.lid === "open" && new RegExp(re).test(document.querySelector(".table > p[role=status]")?.textContent ?? "") && document.querySelector(".ck")?.dataset.screen === screen && document.querySelector(".table-glass"), [says, screen], { timeout: ms });
/** Runs in the page: words that are cut off by the window or by a box that hides them, and buttons too small for their label. */
export function cutOff() {
  const out = new Set(), walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const note = (e, why) => out.add(`"${e.textContent.trim().slice(0, 28)}" ${why}`);
  for (let n; (n = walk.nextNode()); ) {
    if (!n.data.trim() || !n.parentElement.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (r.width < 2) continue;
    let scrolls = false;
    for (let e = n.parentElement; e && e !== document.body; e = e.parentElement) {
      const s = getComputedStyle(e), b = e.getBoundingClientRect();
      if (b.width <= 2 || s.clipPath !== "none") { scrolls = true; break; } // only for screen readers, or masked on purpose
      if (/auto|scroll/.test(s.overflowX) && e.scrollWidth > e.clientWidth) { scrolls = true; break; }
      if (/hidden|clip/.test(s.overflowX) && (r.right > b.right + 1.5 || r.left < b.left - 1.5)) note(n, `is cut by ${e.className || e.tagName}`);
      if (/hidden|clip/.test(s.overflowY) && s.maxHeight !== "0px" && r.top < b.bottom && r.bottom > b.bottom + r.height * 0.3) note(n, `is cut below by ${e.className || e.tagName}`);
      if (/^(BUTTON|A)$/.test(e.tagName) && s.display !== "inline" && (r.right > b.right + 1.5 || r.left < b.left - 1.5)) note(n, "spills out of its button");
    }
    if (!scrolls && (r.right > innerWidth + 1.5 || r.left < -1.5)) note(n, "runs out of the window");
  }
  return [...out];
}
/** Runs in the page, where the Orak lies on its table (src/table): words and buttons that lie on the shut phone, on the open one's screen, on its label or on each other. */
export function onTop() {
  const seen = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }), table = document.querySelector(".table[data-rest]");
  if (!table) return [];
  const at = table.getBoundingClientRect(), open = table.dataset.at === "open", px = (k) => parseFloat(getComputedStyle(table).getPropertyValue(k));
  const [l, t, r, b] = open ? ["l", "t", "r", "b"].map((k) => px(`--lid-${k}`)) : table.dataset.rest.split(",").map(Number);
  // the shut phone lies askew in its box: its outline there, as the renders have it (model/), clockwise
  const lid = open ? [[0, 0], [1, 0], [1, 1], [0, 1]] : innerWidth / innerHeight < 1.12 ? [[0, 0.16], [0.1, 0.06], [0.47, 0], [0.56, 0.03], [0.9, 0.56], [1, 0.68], [0.99, 0.76], [0.38, 1], [0.31, 0.93], [0, 0.29]] : [[0.03, 0.11], [0.37, 0], [0.42, 0.02], [0.88, 0.5], [1, 0.67], [1, 0.77], [0.55, 1], [0.45, 0.93], [0, 0.35], [0, 0.23]];
  const phone = lid.map(([x, y]) => [at.left + l + x * (r - l), at.top + t + y * (b - t)]);
  // words for screen readers take no place
  const lines = (e, range) => {
    if (!e.querySelector(".sr")) return [...range.getClientRects()];
    const out = [], walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode()); ) if (!n.parentElement.closest(".sr")) range.selectNodeContents(n), out.push(...range.getClientRects());
    return out;
  };
  const things = [];
  for (const e of table.querySelectorAll(":is(h1, h2, p, b, strong, label, li, a, button, input, dt, dd, figcaption, .soft-chip)")) {
    if (!seen(e) || e.closest(".sr, .keyglyph") || e.matches(".table-pick") || (e.matches(":not(button, a, input)") && !e.textContent.trim())) continue;
    const range = document.createRange(), button = e.matches("input, .btn, .bell, .soft-chip, .ck button, [role=radio]");
    range.selectNodeContents(e);
    // a line of type is lower than its line box: a fifth off at the top and at the bottom
    const rects = (button ? [e.getBoundingClientRect()] : lines(e, range)).filter((q) => q.width > 2 && q.height > 6).map((q) => { const c = button ? 1 : q.height * 0.2; return { left: q.left + 1, right: q.right - 1, top: q.top + c, bottom: q.bottom - c }; });
    if (rects.length) things.push({ e, rects, name: `"${(e.innerText || e.value || e.getAttribute("aria-label") || e.textContent).trim().replace(/\s+/g, " ").slice(0, 30)}"` });
  }
  const touch = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top, out = new Set();
  // two shapes with straight sides and no dents touch, unless a line fits between them
  const lies = (q) => { const box = [[q.left, q.top], [q.right, q.top], [q.right, q.bottom], [q.left, q.bottom]]; return [box, phone].every((s) => s.every(([x, y], i) => { const [u, v] = s[(i + 1) % s.length], n = [v - y, x - u], on = (w) => w.map((c) => c[0] * n[0] + c[1] * n[1]), p = on(box), o = on(phone); return Math.min(Math.max(...p), Math.max(...o)) - Math.max(Math.min(...p), Math.min(...o)) > 0; })); };
  for (const [i, a] of things.entries()) {
    if (a.rects.some(lies)) out.add(`${a.name} on the phone`);
    for (const c of things.slice(i + 1)) if (!a.e.contains(c.e) && !c.e.contains(a.e) && a.rects.some((x) => c.rects.some((y) => touch(x, y)))) out.add(`${a.name} on ${c.name}`);
  }
  return [...out];
}
/** Runs in the page: the words beside the phone show while its lid still sweeps through their place. */
export const early = () =>
  [...document.querySelectorAll('.table[data-at="open"][data-lid="shut"] .beside:not(.shut) > *')].some((e) => getComputedStyle(e).opacity * getComputedStyle(e.parentElement).opacity > 0.05);
/** The Orak's own frame buffer, as a PNG. On the table that is a canvas of its own only in a Chrome without WebGL: chrome(FLAT). */
export const FLAT = ["--disable-3d-apis"];
export const screen = (page) =>
  page.locator(".table-plain").first().evaluate((c) => c.toDataURL("image/png")).then((d) => Buffer.from(d.split(",")[1], "base64"));
/** The instruction budget a transaction declared. A fee bump declares none itself: it is on the transaction inside. */
export function budget(envelope) {
  const e = xdr.TransactionEnvelope.fromXdr(envelope, "base64"), ext = (e.v1 ?? e.feeBump?.tx?.innerTx?.v1)?.tx?.ext;
  return ext?.sorobanData && Number(ext.sorobanData.resources.instructions);
}
/** A few frames of a QR code, as the video file Chrome can show as a camera (640 x 480, Y4M). */
export function camera(text) {
  const code = qrcode(0, "M"), W = 640, H = 480;
  code.addData(text);
  code.make();
  const n = code.getModuleCount(), px = Math.floor(400 / n), x0 = (W - n * px) >> 1, y0 = (H - n * px) >> 1;
  const luma = Buffer.alloc(W * H, 235), at = (x, y) => x >= 0 && y >= 0 && x < n && y < n && code.isDark(y, x);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (at(Math.floor((x - x0) / px), Math.floor((y - y0) / px))) luma[y * W + x] = 16;
  const frame = Buffer.concat([Buffer.from("FRAME\n"), luma, Buffer.alloc((W * H) / 2, 128)]);
  return Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420jpeg\n`), ...Array(10).fill(frame)]);
}

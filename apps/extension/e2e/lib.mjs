// A browser with the packed extension in it, exactly the files a person downloads, and our site beside it: the built copy (apps/web/dist) answers
// for https://orak-stellar.vercel.app. Branded Chrome takes no --load-extension, so this needs Playwright's Chromium or Chrome for Testing:
// ORAK_CHROMIUM=/path/to/it, or the one in Playwright's own folder. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { finger, hostedCopy, picture } from "../../web/e2e/lib.mjs";
import { RELAY } from "../manifest.mjs";

export { finger, picture };
export const SITE = "https://orak-stellar.vercel.app", here = path.dirname(fileURLToPath(import.meta.url));
export const ZIP = path.resolve(here, "../../web/public/orak/orak-extension.zip");
export const ID = fs.readFileSync(path.resolve(here, "../../../packages/wallet/src/extension.ts"), "utf8").match(/EXTENSION_IDS = \["([a-p]{32})"/)[1];
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "orak-ext-"));

function find() {
  if (process.env.ORAK_CHROMIUM) return process.env.ORAK_CHROMIUM;
  for (const dir of [process.env.PLAYWRIGHT_BROWSERS_PATH, "/Volumes/Extreme SSD/.playwright", path.join(os.homedir(), "Library/Caches/ms-playwright"), path.join(os.homedir(), ".cache/ms-playwright")].filter((d) => d && fs.existsSync(d)))
    for (const v of fs.readdirSync(dir).filter((x) => /^chromium-\d+$/.test(x)).sort().reverse())
      for (const at of ["chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing", "chrome-mac/Chromium.app/Contents/MacOS/Chromium", "chrome-linux64/chrome", "chrome-linux/chrome"]) if (fs.existsSync(path.join(dir, v, at))) return path.join(dir, v, at);
  console.error("Setup required: Chrome for Testing. Run `npx playwright install chromium`, or set ORAK_CHROMIUM=/path/to/it.");
  process.exit(1);
}
export const CHROMIUM = find();

/** `relay`: one on this computer instead of the server's. `down.relay = true` cuts it off. */
export async function browser({ relay, width = 1280, height = 800, scale = 1 } = {}) {
  const ext = temp(), profile = temp(), copy = await hostedCopy({ relay }), down = { relay: false };
  execFileSync("unzip", ["-q", ZIP, "-d", ext]);
  const root = fs.existsSync(path.join(ext, "manifest.json")) ? ext : path.join(ext, fs.readdirSync(ext)[0]);
  const ctx = await chromium.launchPersistentContext(profile, { executablePath: CHROMIUM, headless: true, viewport: { width, height }, deviceScaleFactor: scale, args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`, "--mute-audio"] });
  const pass = async (route, to) => {
    const q = route.request();
    try {
      const r = await fetch(to, { method: q.method(), headers: q.method() === "POST" ? { "content-type": "application/json" } : {}, body: q.method() === "POST" ? q.postData() : undefined });
      await route.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) });
    } catch {
      await route.abort().catch(() => {});
    }
  };
  await ctx.route(`${SITE}/**`, (route) => (down.relay && route.request().url() === `${SITE}/relay` ? route.abort() : pass(route, copy.url + route.request().url().slice(SITE.length))));
  await ctx.route(`${RELAY}/**`, (route) => (down.relay ? route.abort() : relay ? pass(route, relay) : route.continue()));
  const errors = [];
  ctx.on("page", (p) => (p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message}`)), p.on("console", (m) => m.type() === "error" && !/net::ERR_FAILED|Failed to load resource/.test(m.text()) && errors.push(`${p.url()}: ${m.text()}`))));
  const page = (f) => `chrome-extension://${ID}/${f}`;
  return {
    ctx, down, errors, copy, page, manifest: JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8")),
    async open(f, w = 1280, h = 800) {
      const p = await ctx.newPage();
      await p.setViewportSize({ width: w, height: h });
      await p.goto(f.startsWith("http") ? f : page(f));
      return p;
    },
    /** the window that opens because of `f` */
    async next(f, like = /./, ms = 20_000) {
      const got = ctx.waitForEvent("page", { predicate: (p) => like.test(p.url()) || p.waitForURL(like, { timeout: 5_000 }).then(() => true, () => false), timeout: ms });
      const [p] = await Promise.all([got, f()]);
      await p.waitForLoadState();
      return p;
    },
    async close() {
      await ctx.close();
      copy.close();
      for (const d of [ext, profile]) fs.rmSync(d, { recursive: true, force: true });
    },
  };
}
export const ASK = /ask\.html/, HAND = /\/ring/;
/** An ask's window at the size Chrome gives it: 400 x 640 with its title bar. */
export const asWindow = (p) => p.setViewportSize({ width: 400, height: 612 });
export const head = (p, name, ms = 60_000) => p.getByRole("heading", { name }).first().waitFor({ timeout: ms });
export const button = (p, name) => p.getByRole("button", { name });

/** From nothing to an account on testnet, with the practice Orak. */
export async function practiceOrak(b, snap = async () => {}) {
  const home = b.ctx.pages().find((p) => p.url() === b.page("home.html")) ?? (await b.open("home.html"));
  await head(home, /Scan it/);
  await snap("code", home);
  const hand = await b.next(() => button(home, "No phone? Practice.").click(), HAND);
  await hand.setViewportSize({ width: 400, height: 752 });
  await head(home, /switch it on/);
  await snap("tap", home);
  await button(hand, "Switch it on").click();
  await head(home, /own keys/);
  await snap("keys", home);
  await button(home, "Make them on it").click();
  await head(home, /24 words/);
  await hand.waitForFunction(() => document.querySelector(".table")?.dataset.at === "open" && document.querySelector(".ck")?.dataset.screen === "words");
  await finger(hand).hold();
  await head(home, /connected/);
  await snap("open", home);
  await button(home, "Open its account").click();
  await head(home, /Opening/);
  await snap("opening", home);
  await home.getByRole("heading", { name: "Last asks" }).waitFor({ timeout: 120_000 });
  const account = await home.locator(".copy").getAttribute("title");
  return { home, hand, account };
}

/** Pages of nobody: a server on this computer for sites that ask in every wrong way. */
export async function strangers() {
  const html = `<!doctype html><title>A site</title><h1>A site</h1><script>
    window.ask = (q, name = "orak-wallet/v1") => new Promise((r) => { const p = (window.line = chrome.runtime.connect("${ID}", { name })); p.onMessage.addListener(r); p.onDisconnect.addListener(() => r({ t: "gone" })); p.postMessage(q); });
    window.start = (q) => { window.heard = undefined; ask(q).then((x) => (window.heard = x)); };
  </script>`;
  const srv = http.createServer((q, a) => a.writeHead(200, { "content-type": "text/html" }).end(q.url === "/frame" ? `<!doctype html><h1>Outside</h1><iframe src="/" width="600" height="300"></iframe>` : html));
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const { port } = srv.address();
  return { a: `http://localhost:${port}`, b: `http://other.localhost:${port}`, close: () => (srv.close(), srv.closeAllConnections()) };
}

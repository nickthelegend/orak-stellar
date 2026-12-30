// A browser with the packed extension in it, exactly the files a person downloads, and our site beside it: the built copy (apps/web/dist) answers
// for https://orak-stellar.vercel.app, from a server on this computer. Nothing of a test reaches the real one. Branded Chrome takes no --load-extension, so this needs Playwright's Chromium or Chrome for Testing:
// ORAK_CHROMIUM=/path/to/it, or the one in Playwright's own folder. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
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
/** What a person has to read there: at most 45 words on the first screen, no sentence over 8, nothing under 13 pixels, nothing cut off. Addresses,
 *  numbers and sites' names aren't counted. Returns what is wrong. */
export const reads = (p) => p.evaluate(() => {
  const blocks = new Map(), walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), wrong = [];
  for (let n; (n = walk.nextNode()); ) {
    const el = n.parentElement, s = el && getComputedStyle(el), q = el?.getBoundingClientRect();
    if (!n.data.trim() || !el || el.closest("script,style,noscript,nav,footer,[aria-hidden=true],.sr-only") || s.visibility === "hidden" || q.width < 2 || q.height < 2 || q.top >= innerHeight) continue;
    if (parseFloat(s.fontSize) < 13) wrong.push(`${s.fontSize}: "${n.data.trim().slice(0, 30)}"`);
    if (q.right > innerWidth + 1 || (el.scrollWidth > el.clientWidth + 1 && s.overflow !== "visible" && s.display !== "inline")) wrong.push(`cut off: "${n.data.trim().slice(0, 30)}"`);
    let k = el;
    while (k.parentElement && getComputedStyle(k).display.startsWith("inline")) k = k.parentElement;
    blocks.set(k, `${blocks.get(k) ?? ""} ${n.data}`);
  }
  const words = (t) => t.split(/\s+/).filter((x) => /[a-z]{2,}/i.test(x) && !/[.:/][a-z0-9]|^[A-Z0-9]{4,}/.test(x)).length, all = [...blocks.values()];
  const sum = all.reduce((n, t) => n + words(t), 0);
  if (sum > 45) wrong.push(`${sum} words`);
  for (const t of all) for (const one of t.split(/(?<=[.?!])\s/)) if (words(one) > 8) wrong.push(`a long sentence: "${one.replace(/\s+/g, " ").trim()}"`);
  if (document.documentElement.scrollWidth > innerWidth) wrong.push("it scrolls sideways");
  return { words: sum, wrong };
});
/** A picture of a state, and what is wrong with its text. */
export const shooter = (prefix = "", wait = 500) => async (name, p) => {
  if (!process.env.SHOTS) return;
  await p.waitForTimeout(wait);
  // while it rings, the picture is taken in the moment when it's lit
  const ring = (go) => p.evaluate((go) => document.getAnimations().filter((a) => ["ring", "beat"].includes(a.animationName)).forEach((a) => go ? a.play() : (a.pause(), (a.currentTime = a.animationName === "ring" ? 300 : 0))), go).catch(() => {});
  await ring(false);
  await picture(p, { path: path.join(process.env.SHOTS, `${prefix}${name}.png`) });
  await ring(true);
  if (!/^chrome-extension:|\/(shop|extension|privacy)$/.test(p.url())) return;
  const { words, wrong } = await reads(p);
  console.log(`        ${wrong.length ? "LOOK" : "look"}  ${prefix}${name}: ${[`${words} words`, ...wrong].join(", ")}`);
};
/** A message to the relay, past those that wait there. Node's own fetch would keep them all in one line. */
export const relayed = (to, body, signal) => new Promise((ok) => {
  const q = (to.startsWith("https") ? https : http).request(to, { method: "POST", headers: { "content-type": "application/json" }, signal }, (r) => {
    const parts = [];
    r.on("data", (d) => parts.push(d)).on("end", () => ok({ status: r.statusCode, contentType: "application/json", body: Buffer.concat(parts) })).on("error", () => ok(null));
  });
  q.on("error", () => ok(null)).end(body);
});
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

/** The built site under its own https address, for a browser started with these `args`. Its certificate is made for this run and thrown away. */
export async function site({ relay, down = { relay: false } } = {}) {
  const copy = await hostedCopy(), dir = temp(), [key, cert] = ["key.pem", "cert.pem"].map((f) => path.join(dir, f)), { hostname } = new URL(SITE);
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", `/CN=${hostname}`, "-keyout", key, "-out", cert], { stdio: "ignore" });
  const srv = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, async (q, a) => {
    if (q.url !== "/relay") return void q.pipe(http.request(copy.url + q.url, { method: q.method, headers: { "content-type": q.headers["content-type"] ?? "" } }, (r) => (a.writeHead(r.statusCode, r.headers), r.pipe(a))).on("error", () => a.destroy()));
    const parts = [], cut = new AbortController();
    a.on("close", () => cut.abort()); // the page is gone, so nobody waits there any more
    for await (const x of q) parts.push(x);
    const r = down.relay ? null : await relayed(relay ?? `${RELAY}/relay`, Buffer.concat(parts), cut.signal);
    r ? a.writeHead(r.status, { "content-type": r.contentType }).end(r.body) : a.destroy();
  });
  fs.rmSync(dir, { recursive: true });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  return { args: [`--host-resolver-rules=MAP ${hostname}:443 127.0.0.1:${srv.address().port}`, "--ignore-certificate-errors"], close: () => (srv.close(), srv.closeAllConnections(), copy.close()) };
}

/** `relay`: one on this computer instead of the server's. `down.relay = true` cuts it off. */
export async function browser({ relay, width = 1280, height = 800, scale = 1 } = {}) {
  const ext = temp(), profile = temp(), down = { relay: false }, ours = await site({ relay, down });
  execFileSync("unzip", ["-q", ZIP, "-d", ext]);
  const root = fs.existsSync(path.join(ext, "manifest.json")) ? ext : path.join(ext, fs.readdirSync(ext)[0]);
  const ctx = await chromium.launchPersistentContext(profile, { executablePath: CHROMIUM, headless: true, viewport: { width, height }, deviceScaleFactor: scale, args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`, "--mute-audio", ...ours.args] });
  const say = async (route) => {
    const r = down.relay ? null : await relayed(relay ?? `${RELAY}/relay`, route.request().postData());
    await (r ? route.fulfill(r) : route.abort()).catch(() => {});
  };
  await ctx.route(`${RELAY}/**`, (route) => (down.relay || relay ? say(route) : route.continue()));
  const errors = [];
  ctx.on("page", (p) => (p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message}`)), p.on("console", (m) => m.type() === "error" && !/net::ERR_FAILED|Failed to load resource/.test(m.text()) && errors.push(`${p.url()}: ${m.text()}`))));
  const page = (f) => `chrome-extension://${ID}/${f}`;
  // it opens its own tab when it is installed. A second one would take the line from it
  for (let i = 0; i < 100 && !ctx.pages().some((p) => p.url() === page("home.html")); i++) await new Promise((r) => setTimeout(r, 100));
  const home = ctx.pages().find((p) => p.url() === page("home.html"));
  if (!home) throw new Error("the extension's tab didn't open when it was installed");
  await home.setViewportSize({ width, height });
  return {
    home,
    ctx, down, errors, page, ours, manifest: JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8")),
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
      ours.close();
      for (const d of [ext, profile]) fs.rmSync(d, { recursive: true, force: true });
    },
  };
}
export const ASK = /ask\.html/, HAND = /\/ring/;
/** An ask's window at the size Chrome gives it: 400 x 640 with its title bar. */
export const asWindow = (p) => p.setViewportSize({ width: 400, height: 612 });
export const head = (p, name, ms = 60_000) => p.getByRole("heading", { name }).first().waitFor({ timeout: ms });
export const button = (p, name) => p.getByRole("button", { name });

/** A finger on "Switch it on". On a small screen the Orak lies over that button and takes the press for it; both do the same. The button slides
 *  in, so the finger waits until it has come to rest: a press beside it does nothing. */
export async function switchOn(hand) {
  const it = button(hand, "Switch it on");
  await it.waitFor();
  for (let was = "", at; (at = JSON.stringify(await it.boundingBox())) !== was; was = at) await hand.waitForTimeout(150);
  await it.click({ force: true });
  await it.waitFor({ state: "hidden" });
}

/** The practice Orak's window that opens because of `f`. */
export async function handOf(b, f) {
  const hand = await b.next(f, HAND);
  await hand.setViewportSize({ width: 400, height: 752 });
  return hand;
}

/** Waits for the account. Testnet's faucet has bad minutes; whoever sits there presses the button again, so this does too. */
export async function opened(home) {
  for (let i = 0; ; i++) {
    const at = await Promise.race([home.getByRole("heading", { name: "Last asks" }).waitFor({ timeout: 240_000 }).then(() => "open"), home.locator('[role="alert"]').waitFor({ timeout: 240_000 }).then(() => "failed", () => "open")]);
    if (at === "open") break;
    const said = await home.locator('[role="alert"]').textContent();
    if (i === 2) throw new Error(`the account didn't open: ${said}`);
    console.log(`        it said "${said}", so it is asked again`);
    await button(home, "Open its account").click();
    await home.locator('[role="alert"]').waitFor({ state: "detached" });
  }
}

/** The popup at its own height, as Chrome opens it: as high as what is in it, 600 at most. */
export async function popup(b) {
  const p = await b.open("popup.html", 380, 600);
  return Object.assign(p, { fit: async () => p.setViewportSize({ width: 380, height: Math.min(600, await p.evaluate(() => document.querySelector("main").offsetHeight)) }) });
}

/** From nothing to an account on testnet, with the practice Orak. */
export async function practiceOrak(b, snap = async () => {}) {
  const { home } = b;
  await head(home, /Scan it/);
  await snap("code", home);
  const hand = await handOf(b, () => button(home, "No phone? Practice.").click());
  await head(home, /switch it on/);
  await snap("tap", home);
  await switchOn(hand);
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
  await opened(home);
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

// A person's hand and eye on the virtual phone: it reads the screen as a screen reader does and presses where the words are. It never prints
// what stands on a secret screen. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import qrcode from "qrcode-generator";
import { SDK, adb, sh } from "./emulator.mjs";

export const APP = process.env.ORAK_APP ?? "io.github.nickthelegend.orak.stellar", PIN = "1357";
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const plain = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n)).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** What stands on the page, asked of the page: Android 12's reader sees half of a WebView. The debug build has a door for it, the signed one hasn't. */
let page;
async function drawn() {
  const pid = (await sh(`pidof ${APP}`)).trim();
  if (page?.pid !== pid || page.ws.readyState !== 1) {
    page?.ws.close();
    await adb("forward", "tcp:9333", `localabstract:webview_devtools_remote_${pid}`);
    const [{ webSocketDebuggerUrl }] = await (await fetch("http://127.0.0.1:9333/json")).json(), ws = new WebSocket(webSocketDebuggerUrl);
    await new Promise((ok, no) => ((ws.onopen = ok), (ws.onerror = () => no(new Error("the page's door is shut")))));
    page = { pid, ws, n: 0 };
  }
  const { ws } = page, id = ++page.n, expression = `document.visibilityState === "visible" ? [...document.querySelectorAll(${JSON.stringify("h1, h2, p, button, .soft-chip, [aria-label]")})].filter((e) => { for (let p = e; p; p = p.parentElement) { const c = getComputedStyle(p); if (c.opacity < 0.5 || c.visibility === "hidden" || c.display === "none") return false; } return true; }).map((e) => { const r = e.getBoundingClientRect(), d = devicePixelRatio, w = e.getAttribute("aria-label") || [...e.childNodes].filter((c) => c.nodeType === 3 || (c.getAttribute("aria-hidden") !== "true" && !c.closest?.(".sr"))).map((c) => c.textContent).join(" "); return { text: w.replace(/\\s+/g, " ").trim(), l: r.left * d, t: r.top * d, r: r.right * d, b: r.bottom * d }; }) : []`;
  const said = await new Promise((ok, no) => {
    const late = setTimeout(() => no(new Error("the page said nothing")), 5000);
    ws.onmessage = (m) => { const r = JSON.parse(m.data); if (r.id === id) clearTimeout(late), ok(r.result?.result?.value ?? []); };
    ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, returnByValue: true } }));
  });
  return said.map((n) => ({ text: n.text, cls: "page", app: APP, on: true, x: Math.round((n.l + n.r) / 2), y: Math.round((n.t + n.b) / 2), w: n.r - n.l, h: n.b - n.t })).filter((n) => n.w > 0 && n.h > 0);
}
const DOOR = APP.endsWith(".test");
/** Everything on the screen that has words, with its place. */
export async function see() {
  const all = await read();
  // the page is asked when nothing of Android's lies over it
  if (!DOOR || !all.some((n) => n.app === APP && /WebView/.test(n.cls)) || all.some((n) => n.app === APP && /TextView/.test(n.cls) && n.press)) return all;
  return [...all, ...(await drawn().catch(() => []))];
}
async function read() {
  const F = "/data/local/tmp/orak.xml", x = (await sh(`rm -f ${F}; uiautomator dump ${F} >/dev/null 2>&1; cat ${F}; rm -f ${F}`).catch(() => "")) || "";
  return [...x.matchAll(/<node ([^>]*)>/g)].map(([, a]) => {
    const at = Object.fromEntries([...a.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, plain(v)])), [l, t, r, b] = at.bounds.match(/-?\d+/g).map(Number);
    return { text: at.text || at["content-desc"], desc: at["content-desc"], cls: at.class, app: at.package, on: at.enabled === "true", press: at.clickable === "true", x: (l + r) >> 1, y: (t + b) >> 1, w: r - l, h: b - t };
  }).filter((n) => n.w > 0 && n.h > 0);
}
const fits = (n, what) => (what instanceof RegExp ? what.test(n.text) : n.text.replace(/^[*#] /, "") === what);
export async function find(what, ms = 20_000) {
  for (const t0 = Date.now(); ; await wait(250)) {
    const all = await see(), n = all.findLast((x) => x.text && fits(x, what));
    if (n) return n;
    if (Date.now() - t0 > ms) throw new Error(`"${what}" never came. There was: ${all.some((x) => /^\d+, /.test(x.desc ?? "")) ? "(a secret screen)" : [...new Set(all.map((x) => x.text).filter(Boolean))].join(" | ").slice(0, 400)}`);
  }
}
export const tapAt = (n) => sh(`input tap ${n.x} ${n.y}`);
export const tap = async (what, ms) => tapAt(await find(what, ms));
/** `ms` long: 1.2 seconds are a yes. */
export const holdOn = async (what, ms = 1500) => {
  const n = await find(what);
  await sh(`input swipe ${n.x} ${n.y} ${n.x} ${n.y} ${ms}`);
};
/** Android's own window: the phone's lock. On a slow computer it is there before it takes digits, so they are typed again if it stays. */
export async function unlock() {
  const there = async () => /BiometricPrompt|ConfirmDevice|ConfirmLock|AuthContainer/.test(await sh("dumpsys window windows | grep -E 'Window #|mCurrentFocus'"));
  const until = async (is, ms) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await wait(200)) if ((await there()) === is) return true; return false; };
  if (!(await until(true, 25_000))) throw new Error("Android’s window never came");
  for (let i = 0; i < 4; i++) {
    await wait(900);
    await sh(`input keyevent 67 67 67 67; input text ${PIN}; input keyevent 66`);
    if (await until(false, 6000)) return void (await wait(500));
  }
  throw new Error("Android’s window never went");
}
/** The phone itself was locked. */
export async function wake() {
  await sh("input keyevent KEYCODE_WAKEUP");
  await wait(600);
  await sh("wm dismiss-keyguard");
  await letIn();
}
const locked = async () => /(isKeyguardShowing|mShowingLockscreen|KeyguardShowing)=true/.test(await sh("dumpsys window | grep -E 'isKeyguardShowing|mShowingLockscreen'; dumpsys activity activities | grep KeyguardShowing; true"));
/** Types the phone's PIN where it was asked for. A slow computer draws that page later than it takes the digits: again, until it opens. */
export async function letIn() {
  for (let i = 0; i < 8; i++) {
    await wait(900 + 700 * i);
    if (!(await locked())) return;
    await sh(`input keyevent 67 67 67 67; input text ${PIN}; input keyevent 66`);
    for (let n = 0; n < 12; n++) if ((await wait(250), !(await locked()))) return void (await wait(900));
  }
  throw new Error("the phone stayed locked");
}
export const picture = async (file) => writeFileSync(file, await adb("exec-out", "screencap", "-p"));
/** The 24 words of a throwaway Orak, for the check that follows. They stay in this process. */
export const words = async () => (await see()).map((n) => /^(\d+), ([a-z]+)$/.exec(n.desc ?? "")).filter(Boolean).sort((a, b) => a[1] - b[1]).map((m) => m[2]);

/** A picture of a code, as a laptop's page draws it: black on white, with a white edge. */
export function codePicture(text, file) {
  const q = qrcode(0, "M");
  q.addData(text), q.make();
  const n = q.getModuleCount(), px = 12, w = (n + 8) * px, rows = Buffer.alloc(w * (w + 1), 255);
  for (let y = 0; y < w; y++) {
    rows[y * (w + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const r = Math.floor(y / px) - 4, c = Math.floor(x / px) - 4;
      if (r >= 0 && c >= 0 && r < n && c < n && q.isDark(r, c)) rows[y * (w + 1) + 1 + x] = 0;
    }
  }
  const part = (type, data) => {
    const b = Buffer.concat([Buffer.from(type), data]), len = Buffer.alloc(4), crc = Buffer.alloc(4);
    return len.writeUInt32BE(data.length), crc.writeUInt32BE(crc32(b)), Buffer.concat([len, b, crc]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0), head.writeUInt32BE(w, 4), head.set([8, 0, 0, 0, 0], 8);
  writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part("IHDR", head), part("IDAT", deflateSync(rows)), part("IEND", Buffer.alloc(0))]));
}
/** Hangs a picture on the wall of the virtual camera's room, and walks there. Twelve seconds. */
export async function lookAt(file) {
  await adb("emu", "virtualscene-image", "wall", file);
  await adb("emu", "automation", "play", path.join(SDK, "emulator/resources/macros/Walk_to_image_room"));
}

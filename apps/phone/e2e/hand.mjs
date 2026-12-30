// A person's hand and eye on the virtual phone: it reads the screen as a screen reader does and presses where the words are. It never prints
// what stands on a secret screen. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { writeFileSync } from "node:fs";
import { adb, sh } from "./emulator.mjs";

export const APP = "io.github.nickthelegend.orak.stellar", PIN = "1357";
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const plain = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n)).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** Everything on the screen that has words, with its place. */
export async function see() {
  const F = "/data/local/tmp/orak.xml", x = (await sh(`rm -f ${F}; uiautomator dump ${F} >/dev/null 2>&1; cat ${F}; rm -f ${F}`).catch(() => "")) || "";
  return [...x.matchAll(/<node ([^>]*)>/g)].map(([, a]) => {
    const at = Object.fromEntries([...a.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, plain(v)])), [l, t, r, b] = at.bounds.match(/-?\d+/g).map(Number);
    return { text: at.text || at["content-desc"], desc: at["content-desc"], cls: at.class, app: at.package, on: at.enabled === "true", press: at.clickable === "true", x: (l + r) >> 1, y: (t + b) >> 1, w: r - l, h: b - t };
  }).filter((n) => n.w > 0 && n.h > 0);
}
const fits = (n, what) => (what instanceof RegExp ? what.test(n.text) : n.text === what);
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
/** Android's own window: the phone's lock. */
export async function unlock() {
  for (const t0 = Date.now(); !/BiometricPrompt|ConfirmDevice|ConfirmLock|AuthContainer/.test(await sh("dumpsys window windows | grep -E 'Window #|mCurrentFocus'")); await wait(200)) if (Date.now() - t0 > 12_000) throw new Error("Android’s window never came");
  await wait(900);
  await sh(`input text ${PIN}`);
  await sh("input keyevent 66");
  await wait(700);
}
/** The phone itself was locked. */
export async function wake() {
  await sh("input keyevent KEYCODE_WAKEUP");
  await wait(600);
  await sh("wm dismiss-keyguard");
  await wait(900);
  if (/isKeyguardShowing=true|mShowingLockscreen=true/.test(await sh("dumpsys window | grep -E 'isKeyguardShowing|mShowingLockscreen'"))) await sh(`input text ${PIN}`), await sh("input keyevent 66"), await wait(1500);
}
export const picture = async (file) => writeFileSync(file, await adb("exec-out", "screencap", "-p"));
/** The 24 words of a throwaway Orak, for the check that follows. They stay in this process. */
export const words = async () => (await see()).map((n) => /^(\d+), ([a-z]+)$/.exec(n.desc ?? "")).filter(Boolean).sort((a, b) => a[1] - b[1]).map((m) => m[2]);

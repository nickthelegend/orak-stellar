// This phone as the Orak: the firmware runs in this page, makes its keys here and keeps them here; a laptop that showed the code may
// ask it things over the sealed channel, and nothing it can ask goes past a finger held on this screen.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useSyncExternalStore } from "react";
import { Ring, answer, isCode, newPass, type Review, type RingState } from "orak-stellar-sdk/browser";
import { soundOnce } from "../table/sound";
import { SoftDevice, browserFlash } from "./engine";
import { keepPass, keptPass, oneTab } from "./pass";

/** The extension's practice Orak (apps/extension): the same page in a window of the same computer, with keys of its own, and marked as practice. */
export const PRACTICE = typeof location !== "undefined" && location.search === "?practice";
/** One phone is one Orak, whichever tab it is in. */
const ME = PRACTICE ? "practice" : "phone";
// the code leaves the address bar before anything is drawn: no history, no shared link and no screenshot keeps it
const code = typeof location !== "undefined" && location.pathname.startsWith("/ring") ? location.hash.slice(1) : "";
if (code) history.replaceState(history.state, "", location.pathname + location.search);

/** `starting`: finding the laptop. `no code`: opened without one. `moved`: another tab of this phone has it. */
export interface Hand { state: RingState | "starting" | "no code" | "moved"; device: SoftDevice | null; waking?: boolean; /** what it was asked last, as it read it */ review?: Review; error?: string }
let state: Hand = { state: "starting", device: null };
const subs = new Set<() => void>();
const set = (p: Partial<Hand>) => {
  state = { ...state, ...p };
  subs.forEach((f) => f());
};
export const useHand = () => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => state);

let ring: Ring | undefined, taking: Promise<void> | undefined;
/** Goes to the laptop whose code this is. */
export const take = () =>
  (taking ??= (async () => {
    let pass = await keptPass(ME);
    if (isCode(code)) {
      const scanned = await newPass(code);
      if (scanned.room !== pass?.room) pass = scanned; // the same code once more: the laptop knows this phone by the pair it has
    }
    if (!pass) return set({ state: "no code" });
    oneTab(PRACTICE ? "orak.hand.practice" : "orak.hand", () => (ring?.stop(), state.device?.stop(), set({ state: "moved", device: null }))); // the older tab is quiet before this one speaks
    const r = (ring = await Ring.start("phone", pass));
    r.on("state", (s: RingState) => set({ state: s }));
    await keepPass(ME, r);
    document.addEventListener("visibilitychange", () => (document.hidden ? r.leave() : (r.back(), void stayAwake())));
    addEventListener("pagehide", () => r.leave());
    addEventListener("pageshow", (e) => e.persisted && r.back());
    addEventListener("hashchange", () => location.reload()); // another code was scanned into this tab
  })().catch((e) => set({ error: (e as Error).message })));

let lock: WakeLockSentinel | undefined;
/** A phone that sleeps can't ring. Browsers without this do sleep, and the laptop says so. */
async function stayAwake() {
  if (!state.device || (lock && !lock.released)) return;
  lock = await navigator.wakeLock?.request("screen").catch(() => undefined);
}

/** From a tap, because only a tap lets a page make a sound. */
export async function switchOn() {
  if (state.device || state.waking) return;
  soundOnce();
  set({ waking: true, error: undefined });
  try {
    await taking; // a tap before the line to the laptop was there counts too
    if (!ring || state.state === "moved") return set({ waking: false });
    const d = await SoftDevice.start(browserFlash(ME));
    d.link.on("message", (m: { t: string } & Review) => m.t === "review" && set({ review: m }));
    answer(ring, d.orak, () => !!d.keys);
    set({ device: d, waking: false });
    void stayAwake();
  } catch (e) {
    set({ waking: false, error: (e as Error).message });
  }
}

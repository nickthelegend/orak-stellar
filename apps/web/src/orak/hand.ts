// This phone as the Orak: the firmware runs in this page, makes its keys here and keeps them here; a laptop that showed the code may
// ask it things over the sealed channel, and nothing it can ask goes past a finger held on this screen.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useSyncExternalStore } from "react";
import { Ring, answer, isCode, newPass, type Review, type RingPass, type RingState } from "orak-stellar-sdk/browser";
import { soundOnce } from "../table/sound";
import { SoftDevice, browserFlash } from "./engine";

/** What this tab keeps to be the same phone after a reload. It goes with the tab. */
const KEEP = "orak.hand.v1";
const kept = (): RingPass | null => {
  try { return JSON.parse(sessionStorage.getItem(KEEP) ?? "null"); } catch { return null; }
};
const keep = (p: RingPass) => {
  try { sessionStorage.setItem(KEEP, JSON.stringify(p)); } catch { /* private window: a reload needs the code again */ }
};
// the code leaves the address bar before anything is drawn: no history, no shared link and no screenshot keeps it
const code = typeof location !== "undefined" && location.pathname.startsWith("/ring") ? location.hash.slice(1) : "";
if (code) history.replaceState(history.state, "", location.pathname);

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
    let pass = kept();
    if (isCode(code) && pass?.code !== code) keep((pass = await newPass(code)));
    if (!pass) return set({ state: "no code" });
    const r = (ring = await Ring.start("phone", pass));
    r.on("state", (s: RingState) => set({ state: s }));
    r.on("fresh", () => keep(r.sealed.pass));
    document.addEventListener("visibilitychange", () => (document.hidden ? r.leave() : (r.back(), void stayAwake())));
    addEventListener("pagehide", () => r.leave());
    addEventListener("pageshow", (e) => e.persisted && r.back());
    addEventListener("hashchange", () => location.reload()); // another code was scanned into this tab
    // one tab at a time: two of them would have the same keys and one laptop each
    if ("BroadcastChannel" in window) {
      const tabs = new BroadcastChannel("orak.hand");
      tabs.postMessage(0);
      tabs.onmessage = () => (void r.close(), state.device?.stop(), set({ state: "moved", device: null }));
    }
  })().catch((e) => set({ error: (e as Error).message })));

let lock: WakeLockSentinel | undefined;
/** A phone that sleeps can't ring. Browsers without this do sleep, and the laptop says so. */
async function stayAwake() {
  if (!state.device || (lock && !lock.released)) return;
  lock = await navigator.wakeLock?.request("screen").catch(() => undefined);
}

/** From a tap, because only a tap lets a page make a sound. */
export async function switchOn() {
  if (!ring || state.device || state.waking) return;
  soundOnce();
  set({ waking: true, error: undefined });
  try {
    const d = await SoftDevice.start(browserFlash("phone"));
    d.link.on("message", (m: { t: string } & Review) => m.t === "review" && set({ review: m }));
    answer(ring, d.orak, () => !!d.keys);
    set({ device: d, waking: false });
    void stayAwake();
  } catch (e) {
    set({ waking: false, error: (e as Error).message });
  }
}

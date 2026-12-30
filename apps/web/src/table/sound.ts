// What the phone sounds like: it rings, clicks open, and says yes or no. Off until you switch it on, and your choice stays. Made
// here, note by note: there are no sound files. Nothing sounds before the page was pressed once, whatever the choice was.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useSyncExternalStore } from "react";

const KEY = "orak.sound", heard = new Set<() => void>();
const kept = () => {
  try { return localStorage.getItem(KEY) === "on"; } catch { return false; }
};
let on = typeof localStorage !== "undefined" && kept(), pressed = false, ctx: AudioContext | null = null, out: GainNode;
if (typeof window !== "undefined") for (const e of ["pointerdown", "keydown"]) addEventListener(e, () => (pressed = true), { once: true, capture: true });

export const useSound = () => useSyncExternalStore((f) => (heard.add(f), () => void heard.delete(f)), () => on, () => false);
export function setSound(to: boolean) {
  on = to;
  try { localStorage.setItem(KEY, to ? "on" : "off"); } catch { /* private window: this visit only */ }
  if (!to) void ctx?.suspend(), navigator.vibrate?.(0);
  else pressed = true, play("yes");
  heard.forEach((f) => f());
}
/** On, unless somebody has switched it off before: for a page whose one button is there to make it ring. */
export function soundOnce() {
  let said: string | null = null;
  try { said = localStorage.getItem(KEY); } catch { /* private window */ }
  if (said !== "off") setSound(true);
}
/** The page can make sound now. */
function ready() {
  if (!on || !pressed || document.hidden) return null;
  if (!ctx) {
    ctx = new AudioContext();
    const soft = ctx.createBiquadFilter(); // a small speaker behind plastic
    soft.type = "bandpass";
    soft.frequency.value = 1500;
    soft.Q.value = 0.5;
    out = ctx.createGain();
    out.gain.value = 0.16;
    out.connect(soft).connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}
function note(c: AudioContext, hz: number, at: number, long: number, loud = 1, kind: OscillatorType = "triangle") {
  const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at;
  o.type = kind;
  o.frequency.value = hz;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(loud, t + 0.006);
  g.gain.setValueAtTime(loud, t + long * 0.6);
  g.gain.exponentialRampToValueAtTime(0.001, t + long);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + long + 0.02);
}
/** One burst of the bell is a warble between two notes, as long as the lamp is lit (Table's `ringing`). */
const burst = (c: AudioContext, from: number) => {
  for (let i = 0; i < 8; i++) note(c, i % 2 ? 1175 : 932, from + i * 0.045, 0.05, 0.8);
};
export function play(what: "ring" | "open" | "shut" | "yes" | "no" | "bad") {
  const c = ready();
  if (!c) return;
  if (what === "ring") burst(c, 0.05), burst(c, 0.52), navigator.vibrate?.([360, 110, 360]);
  else if (what === "open") note(c, 190, 0.5, 0.05, 1, "square"), note(c, 2400, 0.505, 0.018, 0.7, "square");
  else if (what === "shut") note(c, 150, 0.42, 0.07, 1.2, "square");
  else if (what === "yes") note(c, 784, 0, 0.09), note(c, 1175, 0.1, 0.16);
  else if (what === "no") note(c, 440, 0, 0.09), note(c, 330, 0.1, 0.16);
  else note(c, 311, 0, 0.12, 1, "square"), note(c, 311, 0.17, 0.2, 1, "square"), navigator.vibrate?.([90, 60, 160]);
}

// Where the flip phone stands on each stage. Kept out of the 3D code, so the landing page can place the still before
// anything heavy loads. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { SHUT, type PoseFor } from "./phone/pose";

const narrow = (w: number) => w <= 1024;

// landing: the middle of the page, taller than the first screen
export const heroOpen: PoseFor = (w, h) => {
  const top = narrow(w) ? 6 : 26, s = Math.min((h - top - 24) / 243, w / 88);
  return { fold: 56, rx: -46, ry: 0, rz: 0, s, x: w / 2, y: top + 125 * s };
};
export const heroShut: PoseFor = (w, h) => {
  const p = heroOpen(w, h);
  return { ...p, fold: SHUT, rx: -24, ry: -20, rz: -12, y: p.y - 46 * p.s };
};

// /try: standing open beside the form, its keypad turned to your hand; on a phone it waits under the form
export const besideForm: PoseFor = (w, h) =>
  narrow(w) ? { fold: 56, rx: -46, ry: 0, rz: 0, s: Math.min(w / 94, 5.4), x: w / 2, y: 424 + 125 * Math.min(w / 94, 5.4) } : { fold: 30, rx: -22, ry: -19, rz: 6, s: Math.min(h / 250, w / 330), x: w * 0.735, y: h * 0.505 };
export const toRead: PoseFor = (w, h) => {
  const s = narrow(w) ? Math.min(w / 94, 5.4) : Math.min((h - 24) / 209, w / 270), top = narrow(w) ? 204 : 22;
  return { fold: 56, rx: -46, ry: 0, rz: 0, s, x: narrow(w) ? w / 2 : w * 0.735, y: top + 125 * s };
};
export const putDown: PoseFor = (w, h) => {
  const s = narrow(w) ? Math.min(w / 98, 5) : Math.min(h / 205, w / 290);
  return { fold: SHUT, rx: -30, ry: -24, rz: -15, s, x: narrow(w) ? w / 2 + 12 * s : w * 0.765, y: narrow(w) ? 470 : h * 0.21 };
};

// /try/attack: folded between the two keys
export const underAttack: PoseFor = (w, h) => {
  const s = narrow(w) ? Math.min(w / 176, 3.4) : Math.min(h / 262, w / 400);
  return { fold: SHUT, rx: -16, ry: -17, rz: -6, s, x: w / 2 + 3 * s, y: narrow(w) ? 214 : h * 0.255 };
};
export const attackRead: PoseFor = (w, h) => ({ ...toRead(w, h), x: w / 2 });

// inside a box of its own (/try/rotate, /app/send)
export const inBox: PoseFor = (w, h) => {
  const s = Math.min((h - 16) / 258, w / 80);
  return { fold: 38, rx: -28, ry: 0, rz: 0, s, x: w / 2, y: 8 + 125 * s };
};

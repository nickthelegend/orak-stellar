// Where the flip phone stands on each stage. Kept out of the 3D code, so the landing page can place the still before
// anything heavy loads. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { SHUT, type PoseFor } from "./phone/pose";

const narrow = (w: number) => w <= 1024;
/** /try keeps its form and phone side by side a little longer (orak.css, Stage.tsx) */
const bench = (w: number) => w <= 980;

/** Where the phone stands on /try: right of the middle, with the form at its shoulder. */
const ASIDE = 0.685;

// landing: the middle of the page, taller than the first screen
export const heroOpen: PoseFor = (w, h) => {
  const top = narrow(w) ? 6 : 26, s = Math.min((h - top - 24) / 243, w / 88); // on a phone: the lid and its hinge fill what the title and the button leave
  return { fold: 56, rx: -46, ry: 0, rz: 0, s, x: w / 2, y: top + 125 * s };
};
export const heroShut: PoseFor = (w, h) => {
  const p = heroOpen(w, h);
  return { ...p, fold: SHUT, rx: -24, ry: -20, rz: -12, y: p.y - (narrow(w) ? 46 : 92) * p.s }; // high enough for the keys to hang clear below it
};

// /try: standing open beside the form, its keypad turned to your hand; on a phone it waits under the form
export const besideForm: PoseFor = (w, h) =>
  bench(w) ? { fold: 56, rx: -46, ry: 0, rz: 0, s: Math.min(w / 94, 5.4), x: w / 2, y: 476 + 125 * Math.min(w / 94, 5.4) } : { fold: 26, rx: -16, ry: -15, rz: 5, s: Math.min((h - 52) / 262, w / 330), x: w * ASIDE, y: 24 + Math.min((h - 52) / 262, w / 330) * 126 };
/** On a phone, right under the first page's two buttons, while there is nothing else to say. */
export const underKeys: PoseFor = (w, h) => (bench(w) ? { ...besideForm(w, h), y: besideForm(w, h).y - 126 } : besideForm(w, h));
/** The same, further down on a phone, while the form has something extra to say. */
export const underNotice: PoseFor = (w, h) => (bench(w) ? { ...besideForm(w, h), y: besideForm(w, h).y + 84 } : besideForm(w, h));
export const toRead: PoseFor = (w, h) => {
  const s = bench(w) ? Math.min(w / 94, 5.4) : Math.min((h - 24) / 209, w / 270), top = bench(w) ? 204 : 22;
  return { fold: 56, rx: -46, ry: 0, rz: 0, s, x: bench(w) ? w / 2 : w * ASIDE, y: top + 125 * s };
};
export const putDown: PoseFor = (w, h) => {
  const s = bench(w) ? Math.min(w / 98, 5) : Math.min(h / 205, w / 290);
  return { fold: SHUT, rx: -30, ry: -24, rz: -15, s, x: bench(w) ? w / 2 + 12 * s : w * (ASIDE + 0.045), y: bench(w) ? 566 : h * 0.21 };
};

/** The shared vault on a phone: the case lies under the balance, above the list. */
export const sharedShut: PoseFor = (w, h) => (bench(w) ? { ...putDown(w, h), y: 262 } : putDown(w, h));

// /try/attack: folded between the two keys
const between = (notice: number, foot = 0): PoseFor => (w, h) => {
  const y = Math.max(w > 600 ? 262 : 214, foot + 34); // under the title, and under what is said below it
  const room = Math.max(640 + notice, window.innerHeight - 70); // the bench's own height there: this box runs on past it
  const s = bench(w) ? Math.min(w / 176, 3.4, (room - y - 204 - notice) / 137) : Math.min(h / 262, w / 400); // and above the weapons
  return { fold: SHUT, rx: -16, ry: -17, rz: -6, s, x: w / 2 + 3 * s, y: bench(w) ? y : h * 0.255 };
};
export const underAttack = (foot: number) => between(0, foot), attackNotice = (foot: number) => between(60, foot); // with a line above the weapons
export const attackRead: PoseFor = (w, h) => ({ ...toRead(w, h), x: w / 2 });

// inside a box of its own (/app/send): sat up a little, so its screen reads and its keys stay under a finger
export const inBox: PoseFor = (w, h) => {
  const s = Math.min((h - 90) / 239, w / 92);
  return { fold: 54, rx: -44, ry: 0, rz: 0, s, x: w / 2, y: 38 + 124 * s };
};
// /start: lying flat on its side, the USB port towards the cable; on a phone the cable comes from above
export const onItsSide: PoseFor = (w, h) => {
  if (narrow(w)) return { fold: 5, rx: -34, ry: -8, rz: 9, s: 1.25, x: w * 0.54, y: 238 };
  const s = Math.min((w * 0.62) / 260, h / 212);
  return { fold: 5, rx: -34, ry: 0, rz: 84, s, x: w - Math.max(44, w / 2 - 690) - 134 * s, y: h * 0.36 };
};
// /device: held up, for you to turn, all of it in view
export const heldUp: PoseFor = (w, h) => {
  const n = narrow(w), top = n ? 54 : 34, s = Math.min((h - top - (n ? 30 : 48)) / 257, w / (n ? 172 : 190));
  return { fold: 40, rx: -30, ry: n ? -10 : -16, rz: n ? 0 : 5, s, x: n ? w * 0.4 : w * 0.42, y: top + 125 * s };
};
export const heldShut: PoseFor = (w, h) => {
  const p = heldUp(w, h);
  return { ...p, fold: SHUT, rx: -20, ry: -24, rz: -10, y: p.y - 60 * p.s };
};
// /app: put down in the corner of the balance, folded
export const atRest: PoseFor = (w, h) => {
  const s = Math.min(h / 162, w / 142);
  return { fold: SHUT, rx: -34, ry: -20, rz: -26, s, x: w * 0.6, y: h * 0.17 };
};
// /app/approvals: sat on the desk, its lid up, so the recorded screen reads
export const showing: PoseFor = (w, h) => {
  const s = Math.min((h - 62) / 240, w / 100);
  return { fold: 56, rx: -46, ry: -7, rz: 3, s, x: w / 2, y: 30 + 125 * s };
};
export const setDown: PoseFor = (w, h) => {
  const s = Math.min((h - 60) / 150, w / 134);
  return { fold: SHUT, rx: -34, ry: -20, rz: -16, s, x: w * 0.56, y: h * 0.26 };
};

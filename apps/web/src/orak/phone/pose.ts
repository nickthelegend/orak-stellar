// Where the flip phone is, as plain maths: a pose, its projection onto the page, and the transforms that lay the page's
// own screen and keys exactly over the model, so a tap, a focus ring or a screen reader lands on the thing you see.
// The model is in millimetres from the hinge. Nothing here animates or draws, so the first paint can use it.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import geometry from "./geometry.json";

export const GEO = geometry as unknown as { axis: number; screen: { x: number; y: number; z: number; w: number; h: number }; keys: Record<string, [number, number, number]>; width: number; top: number; bottom: number };
export const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"] as const;
export type Key = (typeof KEYS)[number];

const RAD = Math.PI / 180;
/** Angles in degrees, `s` in pixels per millimetre, `x` and `y` = the hinge's middle, in pixels from the box's corner. */
export interface Pose { fold: number; rx: number; ry: number; rz: number; s: number; x: number; y: number }
export type PoseFor = (w: number, h: number) => Pose;
export const SHUT = 180;

/** The camera stands this many millimetres away, so the phone keeps one perspective at every size. */
export const CAMERA = 620;

export type V3 = [number, number, number];
const about = (x: number, y: number, z: number, a: number, axis: 0 | 1 | 2): V3 => {
  const c = Math.cos(a), s = Math.sin(a);
  return axis === 0 ? [x, y * c - z * s, y * s + z * c] : axis === 1 ? [x * c + z * s, y, z * c - x * s] : [x * c - y * s, x * s + y * c, z];
};
/** A point on the phone (mm, on the top or the bottom half), turned as the phone is, from the hinge. Same order as three's Euler "XYZ". */
export function placed(p: Pose, at: V3, half: "top" | "bottom"): V3 {
  let v = half === "top" ? about(...at, p.fold * RAD, 0) : at;
  v = about(...v, p.rz * RAD, 2);
  v = about(...v, p.ry * RAD, 1);
  return about(...v, p.rx * RAD, 0);
}
/** The same point on the page. */
export function project(p: Pose, h: number, w: number, at: V3, half: "top" | "bottom"): [number, number] {
  const v = placed(p, at, half);
  const X = v[0] * p.s + p.x - w / 2, Y = v[1] * p.s + h / 2 - p.y, d = CAMERA * p.s;
  const k = d / (d - v[2] * p.s);
  return [w / 2 + X * k, h / 2 - Y * k];
}

/** The stills: the same model drawn once in two fixed poses, in an 840 x 1560 frame at 5.75 pixels to a millimetre. They
 *  stand in while the model loads and where there is no WebGL (tools/phone-stills.mjs). */
export const STILL = { w: 840, h: 1560, s: 5.75, open: { x: 420, y: 775, fold: 56, rx: -46, ry: 0, rz: 0 }, shut: { x: 440, y: 360, fold: SHUT, rx: -24, ry: -20, rz: -12 } };
const still = (p: Pose) => STILL[p.fold > 110 ? "shut" : "open"];
const angles = ({ fold, rx, ry, rz }: Omit<Pose, "s" | "x" | "y">) => ({ fold, rx, ry, rz });
/** The nearest pose a still can show: the page's place and size, the still's angles. The open still leans back further than
 *  some poses, so it is never smaller than what keeps a 44 px key under a finger; with no keys to press, it fits in `room`. */
export const asStill = (p: Pose, shut: boolean, room?: { w: number; h: number }): Pose => {
  if (room && !shut) {
    const s = Math.min(p.s, (room.h - 44) / 245);
    return { ...p, ...angles(STILL.open), s, x: Math.max(46 * s, Math.min(room.w - 46 * s, p.x)), y: 30 + 125 * s };
  }
  const s = shut ? p.s : Math.max(p.s, 3.9);
  return { ...p, ...angles(STILL[shut ? "shut" : "open"]), s, y: s > p.s ? Math.max(p.y, 125 * s + 8) : p.y };
};
export const stillBox = (p: Pose) => {
  const k = p.s / STILL.s, at = still(p);
  return { left: p.x - at.x * k, top: p.y - at.y * k, width: STILL.w * k, height: STILL.h * k };
};
/** `project`, for a phone drawn as a still: the camera of the still, not of the box. */
export function projectStill(p: Pose, at: V3, half: "top" | "bottom"): [number, number] {
  const b = stillBox(p), [x, y] = project({ ...p, x: p.x - b.left, y: p.y - b.top }, b.height, b.width, at, half);
  return [x + b.left, y + b.top];
}

/** The phone's outline on the page: the corners of its two halves, at their glass and at their back. The hinge is round and sticks out a little. */
export const outline = (p: Pose, h: number, w: number, live = true) =>
  (["top", "bottom"] as const).flatMap((half) => [0, -11].map((z) => {
    const a = GEO.width / 2, end = half === "top" ? GEO.top : GEO.bottom, hinge = half === "top" ? -3 : 3, at: V3[] = [[-a, end, z], [a, end, z], [a, hinge, z], [-a, hinge, z]];
    return at.map((v) => (live ? project(p, h, w, v, half) : projectStill(p, v, half)));
  }));
/** The same pose, moved down until no part of the phone is higher than `top`: it stands under the words, however long they are. */
export function under(p: Pose, top: number, h: number, w: number, live: boolean): Pose {
  const more = (q: Pose) => top - Math.min(...outline(q, h, w, live).flat().map((c) => c[1]));
  if (more(p) > 0) for (let i = 0; i < 3; i++) p = { ...p, y: p.y + more(p) }; // three times: nearer the camera, a step on the page is longer
  return p;
}

/** The account's two keys (keys3d.ts), and the frame their pictures are drawn in: a 120 x 246 board, with room round it for a shadow. */
export type Kind = "ring" | "lattice";
export const KEY_PICTURE = { w: 200, h: 326, left: 40, top: 28 };
/** Both of them hanging from the lid, in millimetres: the lug on its right side, and their picture's frame round it. */
export const PEG: V3 = [32.4, 101, -8.5];
export const HUNG_PICTURE = { w: 40, h: 90, left: 4, top: 6 };

/** The CSS transform that lays a `w` x `h` box on four projected corners (top left, top right, bottom right, bottom left),
 *  or null when that side faces away. */
export function onto(w: number, h: number, q: [number, number][]): string | null {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  if ((x1 - x0) * (y3 - y0) - (x3 - x0) * (y1 - y0) < 60) return null;
  const a1 = x1 - x2, a2 = x3 - x2, a3 = x0 - x1 + x2 - x3, b1 = y1 - y2, b2 = y3 - y2, b3 = y0 - y1 + y2 - y3;
  const det = a1 * b2 - a2 * b1;
  if (Math.abs(det) < 1e-6) return null;
  const g = (a3 * b2 - a2 * b3) / det, k = (a1 * b3 - a3 * b1) / det;
  const m = [(x1 - x0 + g * x1) / w, (y1 - y0 + g * y1) / w, 0, g / w, (x3 - x0 + k * x3) / h, (y3 - y0 + k * y3) / h, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1];
  return `matrix3d(${m.map((v) => +v.toFixed(7)).join(",")})`;
}
const rect = (cx: number, cy: number, z: number, w: number, h: number): V3[] => [[cx - w / 2, cy + h / 2, z], [cx + w / 2, cy + h / 2, z], [cx + w / 2, cy - h / 2, z], [cx - w / 2, cy - h / 2, z]];
const S = GEO.screen;
export const SCREEN_AT = rect(S.x, S.y, S.z, S.w, S.h);
/** A key's cap is 10.8 mm; its target is the whole 15 mm cell around it. */
export const KEY_AT = (k: Key) => rect(GEO.keys[k][0], GEO.keys[k][1], GEO.keys[k][2] + 2, 15, 15);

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
/** A point on the phone (mm, on the top or the bottom half) to the page. Same order as three's Euler "XYZ". */
export function project(p: Pose, h: number, w: number, at: V3, half: "top" | "bottom"): [number, number] {
  let v = half === "top" ? about(...at, p.fold * RAD, 0) : at;
  v = about(...v, p.rz * RAD, 2);
  v = about(...v, p.ry * RAD, 1);
  v = about(...v, p.rx * RAD, 0);
  const X = v[0] * p.s + p.x - w / 2, Y = v[1] * p.s + h / 2 - p.y, d = CAMERA * p.s;
  const k = d / (d - v[2] * p.s);
  return [w / 2 + X * k, h / 2 - Y * k];
}

/** The stills: the same model drawn once in two fixed poses, in an 840 x 1500 frame at six pixels to a millimetre. They
 *  stand in while the model loads and where there is no WebGL (tools/phone-stills.mjs). */
export const STILL = { w: 840, h: 1500, s: 6, open: { x: 420, y: 790, fold: 56, rx: -46, ry: 0, rz: 0 }, shut: { x: 440, y: 360, fold: SHUT, rx: -24, ry: -20, rz: -12 } };
const still = (p: Pose) => STILL[p.fold > 110 ? "shut" : "open"];
/** The nearest pose a still can show: the page's place and size, the still's angles. The open still leans back further than
 *  some poses, so it is never smaller than what keeps a 44 px key under a finger. */
export const asStill = (p: Pose, shut: boolean): Pose => {
  const { fold, rx, ry, rz } = STILL[shut ? "shut" : "open"], s = shut ? p.s : Math.max(p.s, 3.75);
  return { ...p, fold, rx, ry, rz, s, y: s > p.s ? Math.max(p.y, 125 * s + 8) : p.y };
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
/** Where the phone's long middle line falls on the page: its centre, length, tilt and width, for the shadow under it. */
export function lies(p: Pose, h: number, w: number) {
  const [ax, ay] = project(p, h, w, [0, GEO.top, 0], "top"), [hx, hy] = project(p, h, w, [0, 0, 0], "bottom"), [bx, by] = project(p, h, w, [0, GEO.bottom, 0], "bottom");
  const top = p.fold > 110 ? [hx, hy] : [ax, ay], dx = bx - top[0], dy = by - top[1];
  return { x: (bx + top[0]) / 2, y: (by + top[1]) / 2, length: Math.hypot(dx, dy), tilt: Math.atan2(-dx, dy), width: GEO.width * p.s };
}
const rect = (cx: number, cy: number, z: number, w: number, h: number): V3[] => [[cx - w / 2, cy + h / 2, z], [cx + w / 2, cy + h / 2, z], [cx + w / 2, cy - h / 2, z], [cx - w / 2, cy - h / 2, z]];
const S = GEO.screen;
export const SCREEN_AT = rect(S.x, S.y, S.z, S.w, S.h);
/** A key's cap is 10.8 mm; its target is the whole 15 mm cell around it. */
export const KEY_AT = (k: Key) => rect(GEO.keys[k][0], GEO.keys[k][1], GEO.keys[k][2] + 2, 15, 15);

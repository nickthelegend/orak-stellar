// The account's two keys, cut from metal: a ring for today's key (ed25519) and a lattice for the quantum-safe one
// (ML-DSA-65). Bare brushed steel until it has signed; copper rises through it as its signature is made; a missing or forged one
// is only a red edge. On the landing page they hang from the lid on a cord. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Kind } from "./pose";

/** One key light, over your left shoulder. It lights the phone and the keys and throws their shadows. */
export const LIGHT = new THREE.Vector3(-0.22, 0.74, 0.6).normalize();

export const KINDS: Kind[] = ["ring", "lattice"];
/** A key is drawn on a 120 x 246 board, y down, as in the logo. Here its middle is the origin and y is up. */
export const BOARD = { w: 120, h: 246 };
const X = (x: number) => x - 60, Y = (y: number) => 123 - y;
const SHAFT: [number, number][] = [[70, 230], [60, 243], [50, 230], [50, 215], [38, 215], [38, 202], [50, 202], [50, 190], [33, 190], [33, 177], [50, 177]];
const BOW = Y(54), CUT = Math.atan2(-49, 10);

/** A quarter turn from `a` degrees, in `n` straight steps: a curve would be cut as finely as the ring. */
function corner(p: THREE.Path, cx: number, cy: number, r: number, a: number, way: 1 | -1, n: number) {
  for (let i = 0; i <= n; i++) {
    const t = THREE.MathUtils.degToRad(a + (way * 90 * i) / n), x = cx + r * Math.cos(t), y = cy + r * Math.sin(t);
    if (i || p.curves.length || way < 0) p.lineTo(x, y);
    else p.moveTo(x, y);
  }
}
function outline(kind: Kind, milled: boolean): THREE.Shape {
  const s = new THREE.Shape(), join = kind === "ring" ? 103 : 102;
  s.moveTo(X(70), Y(join));
  for (const [x, y] of SHAFT) s.lineTo(X(x), Y(y));
  s.lineTo(X(50), Y(join));
  if (kind === "ring") {
    s.absarc(0, BOW, 50, Math.PI - CUT, CUT, true);
    s.holes.push(new THREE.Path().absarc(0, BOW, 24, 0, Math.PI * 2, false));
  } else {
    for (const [cx, cy, a] of [[22, 92, -90], [22, 16, 180], [98, 16, 90], [98, 92, 0]]) corner(s, X(cx), Y(cy), 10, a, -1, 9);
    for (let i = 0; i < 16; i++) s.holes.push(slot(20 + (i % 4) * 21.5, 16 + Math.floor(i / 4) * 21.5, 15.5, 15.5, 2, 2));
  }
  if (milled) s.holes.push(slot(56.4, 116, 7.2, 108, 3.6, 7));
  return s;
}
function slot(x: number, y: number, w: number, h: number, r: number, n: number): THREE.Path {
  const p = new THREE.Path(), l = X(x), t = Y(y);
  corner(p, l + r, t - r, r, 90, 1, n);
  corner(p, l + r, t - h + r, r, 180, 1, n);
  corner(p, l + w - r, t - h + r, r, 270, 1, n);
  corner(p, l + w - r, t - r, r, 0, 1, n);
  p.closePath();
  return p;
}

/** Copper comes up it (`fill`, 0 to 1); `bad` leaves only its edge. */
export interface Metal { fill: { value: number }; bad: { value: number } }
function metal(u: Metal): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color: "#99a3a2", metalness: 1, roughness: 0.5, envMapIntensity: 0.4 }); // mostly the lamp: a flat face mirrors one spot of the room, bright or dark
  m.onBeforeCompile = (o) => {
    Object.assign(o.uniforms, { uFill: u.fill, uBad: u.bad });
    o.vertexShader = o.vertexShader.replace("void main() {", "varying vec3 vP, vO, vAlong;\nvoid main() {\n  vP = position; vO = normal; vAlong = normalMatrix * vec3(0.0, 1.0, 0.0);");
    o.fragmentShader = o.fragmentShader
      .replace("void main() {", /* glsl */ `
        uniform float uFill, uBad; varying vec3 vP, vO, vAlong;
        // one layer of hairlines, so many to a board unit; gone where they would be finer than a pixel
        float hair(float f) { float x = vP.x * f, i = floor(x); vec2 h = fract(sin(vec2(i, i + 1.0) * 127.1 + f) * 43758.5453); x -= i; return (mix(h.x, h.y, x * x * (3.0 - 2.0 * x)) - 0.5) * (1.0 - smoothstep(0.45, 1.1, fwidth(vP.x) * f)); }
        void main() {`)
      .replace("#include <color_fragment>", /* glsl */ `#include <color_fragment>
        float cu = smoothstep(-0.9, 0.9, 246.0 * uFill - 123.0 - vP.y), face = smoothstep(0.75, 0.98, abs(vO.z)), grain = (hair(0.8) + hair(1.7) + 0.8 * hair(3.6)) * face;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.42, 0.19), cu) * (1.0 + 0.22 * grain);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.05, 0.04), uBad);
        diffuseColor.a = mix(1.0, mix(0.07, 0.95, 1.0 - face), uBad);`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n  roughnessFactor = mix(0.2, roughnessFactor, face);")
      // brushed along its length, so the lamp draws a band of light across it, and that band moves as the key does
      .replace("#include <emissivemap_fragment>", /* glsl */ `#include <emissivemap_fragment>
        float off = dot(normalize(LAMP + normalize(vViewPosition)), normalize(vAlong)) - 0.0024 * (vP.y - 10.0) + 0.05 * grain;
        float band = exp(-off * off / 0.008), sheen = exp(-off * off / 0.16);
        totalEmissiveRadiance += (1.0 - uBad) * face * diffuseColor.rgb * (0.95 * band + 0.1 * sheen) * (1.0 + 0.95 * grain);
        totalEmissiveRadiance += (1.0 - uBad) * (1.0 - face) * diffuseColor.rgb * 1.1 * smoothstep(0.35, 0.95, dot(normalize(LAMP + normalize(vViewPosition)), normal));
        float line = (1.0 - uBad) * step(0.004, uFill) * step(uFill, 0.996) * exp(-abs(246.0 * uFill - 123.0 - vP.y) / 3.0);
        totalEmissiveRadiance += vec3(1.0, 0.52, 0.2) * line * 0.9 + vec3(0.95, 0.2, 0.16) * uBad * (1.0 - face) * 0.8;`)
      .replaceAll("LAMP", `vec3(${LIGHT.toArray().map((v) => v.toFixed(4)).join()})`);
  };
  m.customProgramCacheKey = () => "orak-key";
  return m;
}

/** Its shadow, drawn once: tight where it touches, wide under it. `lift` is how far it is from the page, in board units. */
function shadow(kind: Kind, lift: number): { map: THREE.CanvasTexture; w: number; h: number } {
  const c = document.createElement("canvas"), g = c.getContext("2d")!, pad = 70, w = BOARD.w + 2 * pad, h = BOARD.h + 2 * pad, far = 4 * h;
  c.width = w;
  c.height = h;
  const p = new Path2D(), s = outline(kind, false).extractPoints(24);
  for (const ring of [s.shape, ...s.holes]) {
    ring.forEach((v, i) => (i ? p.lineTo(v.x + w / 2 - far, h / 2 - v.y) : p.moveTo(v.x + w / 2 - far, h / 2 - v.y)));
    p.closePath();
  }
  const cast = (up: number, blur: number, a: number) => {
    g.shadowColor = `rgba(0, 9, 7, ${a})`;
    g.shadowBlur = blur;
    g.shadowOffsetX = far + 0.37 * up; // away from the scene's key light
    g.shadowOffsetY = 1.23 * up;
    g.fill(p, "evenodd");
  };
  if (lift < 12) cast(lift, 6, 0.62);
  cast(lift + 9, 34, 0.58);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, w, h };
}

const cut = new Map<Kind, THREE.BufferGeometry[]>();
/** A core and two faces, each face milled down the shaft. Made once, kept for the page's life. */
function pieces(kind: Kind): THREE.BufferGeometry[] {
  let g = cut.get(kind);
  if (!g) {
    const soft = (x: THREE.BufferGeometry) => toCreasedNormals(x, 0.34); // rounds the ring, keeps each face flat and its cut edges crisp
    const core = soft(new THREE.ExtrudeGeometry(outline(kind, false), { depth: 9, bevelEnabled: false, curveSegments: 48 }));
    core.translate(0, 0, -4.5);
    const face = (z: number) => soft(new THREE.ExtrudeGeometry(outline(kind, true), { depth: 1, bevelEnabled: true, bevelThickness: 1.7, bevelSize: 1.7, bevelOffset: -1.7, bevelSegments: 2, curveSegments: 48 })).translate(0, 0, z - 0.5);
    cut.set(kind, (g = [core, face(5), face(-5)]));
  }
  return g;
}

/** One key in board units, its shadow behind it. */
export class Key3D {
  readonly group = new THREE.Group();
  readonly body = new THREE.Group();
  readonly look: Metal = { fill: { value: 0 }, bad: { value: 0 } };
  readonly shade: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private skin = metal(this.look);
  constructor(readonly kind: Kind, lift: number) {
    for (const g of pieces(kind)) this.body.add(new THREE.Mesh(g, this.skin));
    const s = shadow(kind, lift);
    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), new THREE.MeshBasicMaterial({ map: s.map, transparent: true, depthWrite: false, toneMapped: false }));
    this.shade.position.z = -7 - lift;
    this.shade.renderOrder = -1;
    this.group.add(this.shade, this.body);
  }
  set(fill: number, bad: number) {
    this.look.fill.value = fill;
    this.look.bad.value = bad;
    const clear = bad > 0.001;
    if (this.skin.transparent !== clear) {
      this.skin.transparent = clear;
      this.skin.needsUpdate = true;
    }
    this.shade.material.opacity = 1 - 0.75 * bad;
  }
  dispose() {
    this.skin.dispose();
    this.shade.geometry.dispose();
    this.shade.material.map?.dispose();
    this.shade.material.dispose();
  }
}

/** Both keys on their cord, in millimetres, the lug on the lid's side at the origin: a stiff copper cord bent out and down, a
 *  split ring through the lattice, and today's key a few links below it, so neither hides the other. */
export class Hung {
  readonly group = new THREE.Group();
  readonly keys = [new Key3D("ring", 30), new Key3D("lattice", 30)] as const;
  private cord = new THREE.Group();
  private chain = new THREE.Group();
  private bin: { dispose(): void }[] = [];
  constructor() {
    const keep = <T extends { dispose(): void }>(x: T) => (this.bin.push(x), x);
    const cord = keep(new THREE.MeshStandardMaterial({ color: "#c8743f", roughness: 0.55, metalness: 0.25 }));
    const steel = keep(new THREE.MeshStandardMaterial({ color: "#d9b08c", roughness: 0.22, metalness: 1, envMapIntensity: 1.5 }));
    const add = (to: THREE.Group, g: THREE.BufferGeometry, m: THREE.Material) => {
      const x = new THREE.Mesh(keep(g), m);
      to.add(x);
      return x;
    };
    const strand = (...p: [number, number, number][]) => add(this.cord, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.map((v) => new THREE.Vector3(...v)), false, "centripetal"), 48, 0.72, 10), cord);
    strand([-2, 1.1, 0], [3.5, 1.9, 0.3], [8.6, -0.4, 0.8], [11.4, -6, 0.8], [12, -12.6, 0.2]);
    strand([-2, -1.3, 0], [2.8, -0.8, -0.3], [7.2, -3.2, -0.8], [10.5, -8, -0.8], [11.6, -12.6, -0.2]);
    add(this.cord, new THREE.CylinderGeometry(1.25, 1.25, 2.2, 20), steel).position.set(11.8, -10.6, 0);
    const lug = add(this.cord, new THREE.CylinderGeometry(2.6, 2.6, 1.6, 28), steel);
    lug.rotation.z = Math.PI / 2;
    const split = add(this.cord, new THREE.TorusGeometry(4.8, 0.6, 12, 56), steel);
    split.position.set(11.8, -17, 0);
    split.rotation.y = 0.5;
    // from the split ring's lower right: oval links, every other one edge on, the last round the bow of the key
    for (const [y, r, turn] of [[-1.4, 1.9, 1.25], [-4.6, 1.9, 0.1], [-7.8, 1.9, 1.3], [-12.2, 3.3, 1.45]]) {
      const l = add(this.chain, new THREE.TorusGeometry(r, 0.42, 10, 32), steel);
      l.position.y = y;
      l.rotation.y = turn;
      l.scale.y = 1.16;
    }
    this.group.add(this.cord, this.chain, ...this.keys.map((k) => k.group));
    this.set([0, 0, 0]);
  }
  /** `swing`: the cord, today's key, the quantum-safe key, in radians. `near` keeps today's key in line, for want of room. */
  set([c, a, b]: number[], near = false) {
    const axis = new THREE.Vector3(0, 0, 1), long = 38 / BOARD.h, sway = c * 0.35;
    this.cord.rotation.z = sway;
    const hang = (k: Key3D, at: THREE.Vector3, hole: [number, number], z: number, rz: number, ry: number) => {
      k.group.scale.setScalar(long);
      k.group.rotation.z = rz;
      k.body.rotation.set(-0.26, ry, 0); // leaning back a little, into the light
      k.group.position.set(-hole[0] * long, -hole[1] * long, 0).applyAxisAngle(axis, rz).add(at).setZ(z);
    };
    hang(this.keys[1], new THREE.Vector3(11.6, -21.4, 0).applyAxisAngle(axis, sway), [10.7, 99], 2.8, -0.1 + b, -0.3 + b * 0.6);
    this.chain.position.set(near ? 12.6 : 15, near ? -21.4 : -20.4, -2).applyAxisAngle(axis, sway);
    this.chain.rotation.z = a * 0.7 + 0.03;
    hang(this.keys[0], new THREE.Vector3(0, -12.6, 0).applyAxisAngle(axis, this.chain.rotation.z).add(this.chain.position), [0, 106], -3.2, 0.1 + a, 0.34 + a * 0.6);
  }
  dispose() {
    for (const x of [...this.bin, ...this.keys]) x.dispose();
  }
}

/** A pendulum, pushed when what it hangs from moves. Angles in radians. */
export class Swing {
  at = 0;
  private v = 0;
  constructor(private slow: number, private drag = 0.42) {}
  /** `shove`: how fast its peg changed speed sideways, in millimetres a second. True while it still moves. */
  step(dt: number, shove: number): boolean {
    this.v = THREE.MathUtils.clamp(this.v - shove * 0.012, -2, 2);
    const w = (Math.PI * 2) / this.slow;
    for (let left = Math.min(dt, 0.05); left > 0; left -= 0.008) {
      const h = Math.min(left, 0.008);
      this.v += (-w * w * Math.sin(this.at) - this.drag * this.v) * h;
      this.at = THREE.MathUtils.clamp(this.at + this.v * h, -0.7, 0.7);
    }
    if (Math.abs(this.at) + Math.abs(this.v) / w > 0.0025) return true;
    this.at = this.v = 0;
    return false;
  }
}

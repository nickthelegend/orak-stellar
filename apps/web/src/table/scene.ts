// The table, drawn: path-traced pictures of the Orak lying shut, being picked up and flipped open (model/scene.py), with its
// lamps and its screen as separate light that is added here, so ringing, dimming and what the screen shows are live.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import frames from "./frames.json";

export type View = "wide" | "tall";
type Quad = number[][];
/** How bright each light is right now (1: as rendered), the daylight on the table, and how hard the phone shakes. */
export interface Light { amber: number; red: number; day: number; buzz: number }
export const LAST = frames.wide.screen.length - 1;

const url = (view: View, i: number, lights = false) => `/table/${view}-${String(i).padStart(2, "0")}${lights ? "-l" : ""}.webp`;
const blobs = new Map<string, Promise<Blob>>();
const fetched = (u: string) => {
  let b = blobs.get(u);
  if (!b) {
    b = fetch(u).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`HTTP ${r.status}`))));
    b.catch(() => blobs.delete(u));
    blobs.set(u, b);
  }
  return b;
};

/** Where the shut phone lies, in the pictures' own pixels: left, top, width, height. */
const REST = { wide: [1095, 190, 545, 440], tall: [70, 240, 405, 405] } as const;
interface Spot { x: number; y: number; scale: number }
/** Which framing, and where its pixels land: open, the picture covers the box, centred on the phone. `rest`: where it is while the
 *  phone lies shut, so that all of it is seen. */
export interface Fit extends Spot { view: View; rest: Spot }
/** What the words need above and below the phone, in CSS pixels. Only a tall window has them there. `drop`: how much lower it stands
 *  open in a wide one, where a bar stays above it. */
export type Room = readonly [top: number, bottom: number, drop?: number];
/** Where the words stand above and below the phone instead of beside it. The styles use the same line. */
export const TALL = "(max-width: 1023px), (max-aspect-ratio: 112/100)";
export function fit(w: number, h: number, [top, bottom, drop = 0]: Room = [0, 0]): Fit {
  const view: View = matchMedia(TALL).matches ? "tall" : "wide", f = frames[view], [l, t, pw, ph] = REST[view];
  const scale = view === "tall" ? h / f.h : Math.max(h / f.h, w / f.w), x = (w - f.w * scale) / 2, y = (h - f.h * scale) / 2;
  if (view === "wide") {
    const z = Math.min(scale, (0.38 * w) / pw), right = w - 40 - (l + pw) * z; // a narrow window: the phone gives way to the words beside it
    return { view, scale, x, y: y + drop, rest: { scale: z, x: z < scale ? right : Math.min(x, right), y: y + (t + ph / 2) * (scale - z) } };
  }
  // no room under the label: it lies beside it, up to the bar on top
  const free = h - top - bottom, tight = free < 110, over = h - bottom, size = tight ? Math.max(84, Math.min(110, over - (top < 120 ? 58 : top))) : Math.min(w, free);
  const z = Math.min(1.15 * scale, size / ph), mid = tight ? Math.min(w / 2, w - 189 - size / 2) : w / 2, down = tight ? over - size / 2 : top + free / 2;
  // open in a short window, it gets smaller instead of standing behind the words: its screen and 12 px of its frame end above them
  const at = f.screen[LAST].map((c) => c[1]), high = Math.min(...at), low = Math.max(...at), from = Math.min(high * scale, 78), end = over - 12;
  const s = low * scale <= end ? scale : Math.max(0.78 * scale, Math.min(scale, (end - from) / (low - high)));
  return { view, scale: s, x: (w - f.w * s) / 2, y: s < scale ? from - high * s : y, rest: { scale: z, x: mid - (l + pw / 2) * z, y: down - (t + ph / 2) * z } };
}
const spot = (f: Fit, frame: number): Spot => {
  const k = (1 - Math.min(1, frame / (LAST * 0.6))) ** 2, to = (a: number, b: number) => a + (b - a) * k;
  return { x: to(f.x, f.rest.x), y: to(f.y, f.rest.y), scale: to(f.scale, f.rest.scale) };
};
/** The shut phone, in the box's own CSS pixels. */
export const restAt = ({ view, rest }: Fit) => {
  const [x, y, w, h] = REST[view];
  return { left: rest.x + x * rest.scale, top: rest.y + y * rest.scale, width: w * rest.scale, height: h * rest.scale };
};
/** Without WebGL: the whole picture where the scene would draw it. An edge that ends inside the box fades into the table. */
export function stillAt(f: Fit, open: boolean, [w, h]: readonly [number, number]) {
  const s = open ? f : f.rest, W = frames[f.view].w * s.scale, H = frames[f.view].h * s.scale, soft = (from: number, to: number, end: number, last = 0.88) => `${from > 0 ? "transparent" : "#000"}, #000 ${Math.round(0.12 * end)}px, #000 ${Math.round(last * end)}px, ${to > 0 ? "transparent" : "#000"}`;
  return { left: s.x, top: s.y, width: W, height: H, maskImage: `linear-gradient(90deg, ${soft(s.x, w - s.x - W, W, open ? undefined : 0.76)}), linear-gradient(${soft(s.y, h - s.y - H, H)})` };
}
/** The screen's corners in the box's own CSS pixels, from the top left, clockwise. */
export function screenAt(f: Fit, frame: number): Quad {
  const all = frames[f.view].screen, i = Math.min(LAST - 1, Math.floor(frame)), k = frame - i, p = spot(f, frame);
  return all[i].map(([x, y], n) => [p.x + p.scale * (x + (all[i + 1][n][0] - x) * k), p.y + p.scale * (y + (all[i + 1][n][1] - y) * k)]);
}
/** The projective map from the unit square to a quad, row by row. */
export function square([a, b, c, d]: Quad): number[] {
  const dx1 = b[0] - c[0], dx2 = d[0] - c[0], dx3 = a[0] - b[0] + c[0] - d[0];
  const dy1 = b[1] - c[1], dy2 = d[1] - c[1], dy3 = a[1] - b[1] + c[1] - d[1];
  const det = dx1 * dy2 - dx2 * dy1, g = (dx3 * dy2 - dx2 * dy3) / det, h = (dx1 * dy3 - dx3 * dy1) / det;
  return [b[0] - a[0] + g * b[0], d[0] - a[0] + h * d[0], a[0], b[1] - a[1] + g * b[1], d[1] - a[1] + h * d[1], a[1], g, h, 1];
}
export function inverse([a, b, c, d, e, f, g, h, i]: number[]): number[] {
  const A = e * i - f * h, B = c * h - b * i, C = b * f - c * e, det = a * A + d * B + g * C;
  return [A, B, C, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d].map((v) => v / det);
}

/** A 1 x 1 element onto four corners. */
export const css = ([a, b, c, d, e, f, g, h]: number[]) => `matrix3d(${[a, d, 0, g, b, e, 0, h, 0, 0, 1, 0, c, f, 0, 1].join()})`;

const VERT = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}`;
const FRAG = `#version 300 es
precision highp float;
uniform sampler2D dayA,dayB,litA,litB,glass;
uniform vec2 box,size;uniform vec3 place;uniform float px,part,awake;uniform vec4 light;uniform mat3 toGlass;uniform vec3 mean;uniform vec3 phone;
out vec4 o;
vec3 lin(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));}
vec3 srgb(vec3 c){return mix(c*12.92,1.055*pow(max(c,1e-6),vec3(1./2.4))-.055,step(.0031308,c));}
float one(sampler2D t,vec2 u,float k){float w=1./3.,e=.75/float(textureSize(t,0).x);return texture(t,vec2(clamp((u.x+k)*w,k*w+e,(k+1.)*w-e),u.y)).r;}
vec3 lit(sampler2D t,vec2 u){vec3 c=vec3(one(t,u,0.),one(t,u,1.),one(t,u,2.));return c*c*c*vec3(24.,44.,1.15);}
float grain(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){
  vec2 css=vec2(gl_FragCoord.x,box.y*px-gl_FragCoord.y)/px;
  float near=1.-smoothstep(.55,1.,length((css-phone.xy)/phone.z));
  css.x+=light.w*near;
  vec2 u=(css-place.xy)/(size*place.z);
  // past the picture: its last row, softer and softer, and then the bare table. As it is, that row would be drawn out into lines
  vec2 past=max(max(-u,u-1.),0.);float far=max(past.x,past.y),wide=.05*smoothstep(0.,.01,far)+far;vec3 day=vec3(0),l=vec3(0);
  int n=far>0.?6:1;
  for(int i=0;i<n;i++){
    vec2 v=u+(past.x>past.y?vec2(0,1):vec2(1,0))*wide*(n>1?(float(i)+grain(gl_FragCoord.xy))/3.-1.:0.);
    day+=mix(lin(texture(dayA,v).rgb),lin(texture(dayB,v).rgb),part)/3.;l+=mix(lit(litA,v),lit(litB,v),part);
  }
  // sideways it takes longer: the lamp stands at the picture's right edge, and a phone that lies small leaves room beside it
  day=mix(day/float(n),vec3(.0056,.0125,.01),max(smoothstep(0.,.4,past.y),smoothstep(0.,1.1,past.x)));l/=float(n);
  vec3 q=toGlass*vec3(css,1);vec2 g=q.xy/q.z;
  vec2 off=max(max(-g,g-1.),0.);float in_=1.-smoothstep(.004,.03,max(off.x,off.y));
  float cover=min(l.z,1.);
  vec3 c=day*light.z+vec3(1.,.396,.052)*l.x*light.x+vec3(1.,.035,.019)*l.y*light.y+mean*l.z*(1.-in_)*awake;
  float m=max(c.r,max(c.g,c.b)),y=m<.6?m:.6+.4*(1.-exp(-(m-.6)/.4)),pale=clamp((m-1.)/14.,0.,.8);
  c=mix(c*y/max(m,1e-6),y*vec3(1.,.86,.66),pale);
  vec3 s=lin(texture(glass,clamp(g,0.,1.)).rgb);
  c=mix(c,s+c*.25,cover*in_*awake);
  o=vec4(srgb(clamp(c,0.,1.))+(grain(gl_FragCoord.xy)-.5)/255.,1);
}`;

interface Pic { day: WebGLTexture; lit: WebGLTexture }

export class TableScene {
  private gl: WebGL2RenderingContext;
  private at: Record<string, WebGLUniformLocation | null> = {};
  private pics = new Map<string, Pic>();
  private coming = new Map<string, Promise<void>>();
  private glass: WebGLTexture;
  private mean = [0, 0, 0];
  private box = { w: 1, h: 1, px: 1 };
  private dead = false;
  fit: Fit = fit(1440, 900);
  private to = this.fit;
  private room?: Room;
  frame = 0;
  awake = 0;
  light: Light = { amber: 0, red: 0, day: 1, buzz: 0 };
  /** a picture arrived: draw again */
  onPicture = () => {};

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, powerPreference: "low-power" });
    if (!gl) throw new Error("no WebGL 2");
    this.gl = gl;
    const p = gl.createProgram()!;
    for (const [kind, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const s = gl.createShader(kind)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`the table's shader: ${gl.getProgramInfoLog(p)}`);
    gl.useProgram(p);
    for (const n of ["dayA", "dayB", "litA", "litB", "glass", "box", "size", "place", "px", "part", "awake", "light", "toGlass", "mean", "phone"]) this.at[n] = gl.getUniformLocation(p, n);
    ["dayA", "dayB", "litA", "litB", "glass"].forEach((n, i) => gl.uniform1i(this.at[n], i));
    this.glass = this.texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  }

  private texture() {
    const { gl } = this, t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  private picture(i: number): Promise<void> {
    const { view } = this.fit, key = `${view}${i}`;
    if (this.pics.has(key)) return Promise.resolve();
    if (!this.coming.has(key)) this.coming.set(key, this.fetch(view, i, key).finally(() => this.coming.delete(key)));
    return this.coming.get(key)!;
  }
  private async fetch(view: Fit["view"], i: number, key: string) {
    const o = { premultiplyAlpha: "none", colorSpaceConversion: "none" } as const;
    const [day, lit] = await Promise.all([url(view, i), url(view, i, true)].map(async (u) => createImageBitmap(await fetched(u), o)));
    if (this.dead) return;
    const { gl } = this;
    const up = (b: ImageBitmap, kind: number) => {
      const t = this.texture();
      gl.texImage2D(gl.TEXTURE_2D, 0, kind, kind === gl.R8 ? gl.RED : gl.RGB, gl.UNSIGNED_BYTE, b);
      b.close();
      return t;
    };
    this.pics.set(key, { day: up(day, gl.RGB8), lit: up(lit, gl.R8) });
    this.onPicture();
  }
  /** Gets pictures ready: the two still ones, or the whole move. */
  async load(what: "shut" | "open" | "move") {
    if (what !== "move") return this.picture(what === "shut" ? 0 : LAST);
    // its ends first, one after the other: on a slow line nothing may get in the way of the first; the middle would be missed least
    await this.picture(0);
    await this.picture(LAST);
    await Promise.allSettled(Array.from({ length: LAST - 1 }, (_, i) => this.picture(i + 1))); // one that is missing only makes the move less smooth
  }
  /** The move is over: only its two ends stay in memory. */
  rest() {
    for (const [k, p] of this.pics)
      if (![0, LAST].some((i) => k === this.fit.view + i)) {
        this.gl.deleteTexture(p.day);
        this.gl.deleteTexture(p.lit);
        this.pics.delete(k);
      }
  }

  /** The words around it changed: it moves to its new place, or is there at once. */
  make(room: Room | undefined, slowly: boolean) {
    const now = this.fit.rest;
    this.to = fit(this.box.w, this.box.h, (this.room = room));
    this.fit = slowly && this.fit.view === this.to.view ? { ...this.to, rest: now } : this.to;
  }
  /** One step of the way there. */
  settle(secs: number): boolean {
    const a = this.fit.rest, b = this.to.rest;
    if (a === b) return true;
    const k = 1 - Math.exp(-9 * secs), next = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, scale: a.scale + (b.scale - a.scale) * k };
    this.fit = { ...this.fit, rest: Math.hypot(b.x - next.x, b.y - next.y) < 0.2 ? b : next };
    return false;
  }
  resize(w: number, h: number, px: number) {
    this.box = { w, h, px };
    this.make(this.room, false);
    this.canvas.width = Math.round(w * px);
    this.canvas.height = Math.round(h * px);
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }
  /** What the phone's screen shows. */
  paint(src: Uint8ClampedArray | ImageBitmap | null, w = 320, h = 480) {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, this.glass);
    if (src instanceof ImageBitmap) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    else if (src) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
      const sum = [0, 0, 0], step = 4 * 397;
      for (let i = 0; i < src.length; i += step) for (let k = 0; k < 3; k++) sum[k] += (src[i + k] / 255) ** 2.2;
      this.mean = sum.map((v) => v / (src.length / step));
    }
  }

  draw(): boolean {
    const { gl, at, box, fit: f } = this, all = frames[f.view];
    const have = (i: number, d: number) => {
      for (let n = i; n >= 0 && n <= LAST; n += d) if (this.pics.has(f.view + n)) return n;
      return -1;
    };
    const t = Math.min(LAST, Math.max(0, this.frame)), lo = have(Math.floor(t), -1), hi = have(Math.ceil(t), 1);
    if (lo < 0 && hi < 0) return false;
    const a = lo < 0 ? hi : lo, b = hi < 0 ? lo : hi, A = this.pics.get(f.view + a)!, B = this.pics.get(f.view + b)!;
    [A.day, B.day, A.lit, B.lit, this.glass].forEach((x, i) => (gl.activeTexture(gl.TEXTURE0 + i), gl.bindTexture(gl.TEXTURE_2D, x)));
    const q = screenAt(f, t), m = inverse(square(q)), l = this.light;
    gl.uniform2f(at.box, box.w, box.h);
    gl.uniform2f(at.size, all.w, all.h);
    const p = spot(f, t);
    gl.uniform3f(at.place, p.x, p.y, p.scale);
    gl.uniform1f(at.px, box.px);
    gl.uniform1f(at.part, a === b ? 0 : (t - a) / (b - a));
    gl.uniform1f(at.awake, this.awake);
    gl.uniform4f(at.light, l.amber, l.red, l.day, l.buzz);
    gl.uniformMatrix3fv(at.toGlass, true, m);
    gl.uniform3f(at.mean, this.mean[0], this.mean[1], this.mean[2]);
    const cx = (q[0][0] + q[2][0]) / 2, cy = (q[0][1] + q[2][1]) / 2;
    gl.uniform3f(at.phone, cx, cy, 300 * p.scale);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  stop() {
    this.dead = true;
    for (const p of this.pics.values()) this.gl.deleteTexture(p.day), this.gl.deleteTexture(p.lit);
    this.pics.clear();
    this.gl.deleteTexture(this.glass);
  }
}

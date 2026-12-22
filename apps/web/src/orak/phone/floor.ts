// What the phone lies on: the page itself. A shadow worked out from the phone's own shape and the scene's one key light
// (tight and dark where it touches, wide and faint under the lifted lid), and a soft reflection of its sides that is gone
// a centimetre or two down. Redrawn only when something moved. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import * as THREE from "three";
import { GEO } from "./pose";

/** The outside of the phone: all that shades the page or shows in it. */
const SHELL = { Bottom: ["Bottom_Case", "Bottom_Frame", "Bottom_Tab", "Ear_L", "Ear_R", "Hinge_C", "Neck_C", "Neck_EL", "Neck_ER"], Top: ["Top_Case", "Top_Frame", "Hinge_L", "Hinge_R", "Neck_L", "Neck_R"] };
/** The back of the lower half, in metres from the hinge. */
export const FLOOR = -(15 + GEO.axis) / 1000;

const lit = (h: string) => /* glsl */ `
  uniform float uFloor; varying float vH; varying vec3 vN;
  void main() {
    vec4 p = modelMatrix * vec4(position, 1.0);
    ${h}
  }`;
const pass = (o: THREE.ShaderMaterialParameters) => new THREE.ShaderMaterial({ toneMapped: false, ...o });
const FULL = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const target = (w: number, h: number, o: THREE.RenderTargetOptions = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, ...o });

/** The patch of page that is drawn, half its size and its middle: all round the phone, and along its cable. */
const PATCH = (cable: boolean) => ({ half: new THREE.Vector2(0.15, cable ? 0.45 : 0.225), mid: new THREE.Vector2(0.01, cable ? 0.195 : -0.03), texels: (cable ? [320, 960] : [320, 480]) as [number, number] });

export class Floor {
  /** Lies in the phone's own frame: add it beside the model. */
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private shell = new THREE.Scene();
  private root = new THREE.Group();
  private lid = new THREE.Group();
  private patch: ReturnType<typeof PATCH>;
  private a: THREE.WebGLRenderTarget;
  private b: THREE.WebGLRenderTarget;
  private more?: THREE.Object3D;
  private mirror = target(4, 4, { depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  private lean = new THREE.Vector2();
  private was = "";
  private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  /** how near each point of the phone is to the page, thrown along the light */
  private cast = pass({
    uniforms: { uFloor: { value: FLOOR }, uLean: { value: this.lean }, uMid: { value: new THREE.Vector2() }, uHalf: { value: new THREE.Vector2() } },
    side: THREE.DoubleSide,
    vertexShader: "uniform vec2 uLean, uMid, uHalf;" + lit("vH = p.z - uFloor; vN = vec3(0.0); gl_Position = vec4((p.xy + uLean * vH - uMid) / uHalf, vH / 0.15 * 2.0 - 1.0, 1.0);"),
    fragmentShader: "varying float vH; void main() { gl_FragColor = vec4(exp(-vH / 0.006), exp(-vH / 0.075), 0.0, 1.0); }",
  });
  private blur = pass({
    uniforms: { t: { value: null }, d: { value: new THREE.Vector2() } },
    depthTest: false,
    depthWrite: false,
    vertexShader: FULL,
    fragmentShader: /* glsl */ `
      uniform sampler2D t; uniform vec2 d; varying vec2 vUv;
      void main() {
        vec2 sum = vec2(0.0); float w = 0.0;
        for (int i = -9; i <= 9; i++) {
          float g = exp(-float(i * i) / 32.0);
          sum += g * vec2(texture2D(t, vUv + d * float(i) * 0.55).r, texture2D(t, vUv + d * float(i) * 2.1).g);
          w += g;
        }
        gl_FragColor = vec4(sum / w, 0.0, 1.0);
      }`,
  });
  private sides = pass({
    uniforms: { uFloor: { value: FLOOR }, uBody: { value: new THREE.Color("#dfe6e4") } },
    side: THREE.DoubleSide,
    vertexShader: lit("vH = uFloor - p.z; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * viewMatrix * p;").replace("p.z;", "(uUp * p).z;").replace("uniform float uFloor;", "uniform float uFloor; uniform mat4 uUp;"),
    fragmentShader: "uniform vec3 uBody; varying float vH; varying vec3 vN; void main() { float f = exp(-max(vH, 0.0) / 0.0085); gl_FragColor = vec4(uBody * (0.72 + 0.28 * abs(vN.y)) * f, f); }",
  });

  /** `cable` throws its shadow too. */
  constructor(phone: THREE.Object3D, private cable?: THREE.Object3D) {
    const { half, mid, texels } = (this.patch = PATCH(!!cable));
    this.a = target(...texels, { depthBuffer: true });
    this.b = target(...texels);
    this.cast.uniforms.uHalf.value = half;
    this.cast.uniforms.uMid.value = mid;
    this.sides.uniforms.uUp = { value: new THREE.Matrix4() };
    this.root.position.z = phone.position.z;
    for (const half of ["Bottom", "Top"] as const) {
      const from = phone.getObjectByName(half)!, to = half === "Top" ? this.lid : new THREE.Group();
      to.position.copy(from.position);
      for (const n of SHELL[half]) {
        const m = from.getObjectByName(n);
        m?.traverse((o) => {
          if (!(o as THREE.Mesh).isMesh) return;
          const c = new THREE.Mesh((o as THREE.Mesh).geometry);
          c.position.copy(o.position);
          c.quaternion.copy(o.quaternion);
          c.scale.copy(o.scale);
          to.add(c);
        });
      }
      this.root.add(to);
    }
    this.more = cable?.clone(true);
    const flip = new THREE.Group(); // identity for the shadow, upside down in the page for the reflection
    flip.matrixAutoUpdate = false;
    flip.add(this.root);
    if (this.more) flip.add(this.more);
    this.shell.add(flip);
    this.quad.frustumCulled = false;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(half.x * 2, half.y * 2),
      pass({
        transparent: true,
        depthWrite: false,
        uniforms: { uShadow: { value: this.a.texture }, uMirror: { value: this.mirror.texture }, uRes: { value: new THREE.Vector2() }, uDark: { value: new THREE.Color() }, uSoft: { value: 0 }, uTight: { value: 0 }, uShine: { value: 0 }, uFace: { value: 1 } },
        vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: /* glsl */ `
          uniform sampler2D uShadow, uMirror; uniform vec2 uRes; uniform vec3 uDark; uniform float uSoft, uTight, uShine, uFace; varying vec2 vUv;
          float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
          void main() {
            vec2 s = texture2D(uShadow, vUv).rg;
            vec2 e = smoothstep(0.0, 0.12, 0.5 - abs(vUv - 0.5));
            float dark = (1.0 - (1.0 - uTight * s.r) * (1.0 - uSoft * s.g)) * e.x * e.y;
            vec4 m = textureLod(uMirror, gl_FragCoord.xy / uRes, 2.4);
            float shine = m.a * uShine;
            float a = shine + dark * (1.0 - shine);
            a *= uFace;
            if (a < 0.002) discard;
            vec3 c = (m.rgb / max(m.a, 0.001) * shine + uDark * dark * (1.0 - shine)) / a;
            gl_FragColor = vec4(c, clamp(a + (grain(gl_FragCoord.xy) - 0.5) / 255.0, 0.0, 1.0));
          }`,
      }),
    );
    this.mesh.position.set(mid.x, mid.y, FLOOR);
  }
  /** The page it lies on: pale pages take a green-grey shadow, the deck a near-black one and a clearer reflection. */
  ground(color: string) {
    const c = new THREE.Color(color), pale = c.getHSL({ h: 0, s: 0, l: 0 }).l > 0.5, u = this.mesh.material.uniforms;
    (u.uDark.value as THREE.Color).setRGB(...((pale ? [0.1, 0.16, 0.135] : [0.0, 0.022, 0.016]) as [number, number, number]));
    u.uSoft.value = pale ? 0.34 : 0.62;
    u.uTight.value = pale ? 0.5 : 0.7;
    u.uShine.value = pale ? 0.42 : 0.18;
  }
  /** `light`: towards the key light, in the page's frame. `group` holds the phone. */
  draw(gl: THREE.WebGLRenderer, camera: THREE.Camera, group: THREE.Object3D, fold: number, light: THREE.Vector3) {
    const flip = this.shell.children[0], had = gl.getRenderTarget(), alpha = gl.getClearAlpha();
    group.updateMatrixWorld();
    const up = group.matrixWorld.clone().invert(), l = light.clone().transformDirection(up);
    this.lean.set(-l.x, -l.y).divideScalar(Math.max(l.z, 0.35));
    this.lid.rotation.x = fold;
    if (this.more && this.cable) this.more.position.copy(this.cable.position);
    // turned in the hand it no longer lies on the page
    const facing = new THREE.Vector3(0, 0, 1).transformDirection(group.matrixWorld).z;
    this.mesh.material.uniforms.uFace.value = THREE.MathUtils.smoothstep(facing, 0.45, 0.68);
    gl.setClearAlpha(0);
    const now = [fold, this.lean.x, this.lean.y, ...(this.more?.position.toArray().map((v) => v * 100) ?? [])].map((v) => v.toFixed(3)).join();
    if (now !== this.was) {
      this.was = now;
      flip.matrix.identity();
      flip.updateMatrixWorld(true);
      this.shell.overrideMaterial = this.cast;
      gl.setRenderTarget(this.a);
      gl.clear();
      gl.render(this.shell, this.flat);
      this.quad.material = this.blur;
      const u = this.blur.uniforms;
      for (let i = 0; i < 4; i++) {
        const [from, to] = i % 2 ? [this.b, this.a] : [this.a, this.b];
        u.t.value = from.texture;
        u.d.value.set(i % 2 ? 0 : 1 / this.patch.texels[0], i % 2 ? 1 / this.patch.texels[1] : 0);
        gl.setRenderTarget(to);
        gl.render(this.quad, this.flat);
      }
    }
    const res = gl.getDrawingBufferSize(this.mesh.material.uniforms.uRes.value as THREE.Vector2);
    this.mirror.setSize(Math.ceil(res.x / 2), Math.ceil(res.y / 2));
    flip.matrix.copy(group.matrixWorld).multiply(new THREE.Matrix4().makeTranslation(0, 0, 2 * FLOOR)).multiply(new THREE.Matrix4().makeScale(1, 1, -1));
    flip.updateMatrixWorld(true);
    (this.sides.uniforms.uUp.value as THREE.Matrix4).copy(up);
    this.shell.overrideMaterial = this.sides;
    gl.setRenderTarget(this.mirror);
    gl.clear();
    gl.render(this.shell, camera);
    gl.setRenderTarget(had);
    gl.setClearAlpha(alpha);
  }
  dispose() {
    for (const x of [this.a, this.b, this.mirror, this.cast, this.blur, this.sides, this.quad.geometry, this.mesh.geometry, this.mesh.material]) x.dispose();
  }
}

// The case is frosted, milky plastic: light goes in, spreads and comes out again. The model's own frost is a grey glass with
// a grain, so this takes the grain off and adds what the plastic does: the lamps bloom through it, the screen's colours
// leak into its frame, and its thin edges are the brightest part. Both halves are the same plastic round a hollow: palest at
// the walls, deeper in the middle, and what the lid's lamps give off reaches the lower half through the hinge. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import * as THREE from "three";
import { GEO } from "./pose";

/** Lamps in the lid (build.py): the bar above the screen and the two below it. Half width, x, y, spread, in millimetres. */
const LAMPS = { bar: [15, 0, 112.9], amber: [2.5, -15.5, 17.2], red: [0.6, 14.5, 17.2] } as const;
export interface Lamps { orange: { value: number }; red: { value: number }; screen: { value: THREE.Texture | null } }
export const lamps = (): Lamps => ({ orange: { value: 1 }, red: { value: 1 }, screen: { value: null } });

/** Each case's outside (build.py): its middle, up from the hinge, and its size, in millimetres. `tone`: the lower half lies flatter to
 *  the lamp, and in the photographs it is no brighter than the lid. `deep`: how much darker its hollow is than its walls. */
const CASE = { Top: { y: 65.5, w: 64, h: 113, tone: 1, deep: 0.06 }, Bottom: { y: -68.8, w: 64, h: 119, tone: 0.86, deep: 0.2 } } as const;

/** `rel` takes a point of the mesh to its half of the phone. */
export function milk(from: THREE.Material, half: "Top" | "Bottom", rel: THREE.Matrix4, glow: Lamps): THREE.MeshPhysicalMaterial {
  const m = (from as THREE.MeshPhysicalMaterial).clone(), hinge = from.name === "FrostHinge";
  m.map = m.normalMap = null;
  m.color.set(hinge ? "#cdd4d4" : "#e6ebeb");
  m.transmission = hinge ? 0.34 : 0.6;
  m.roughness = 0.58;
  m.thickness = 0.004;
  m.attenuationColor.set("#e9f3f4");
  m.attenuationDistance = 0.02;
  m.specularIntensity = 0.55;
  const s = GEO.screen, c = CASE[half], f = (v: number) => v.toFixed(2);
  m.onBeforeCompile = (o) => {
    Object.assign(o.uniforms, { uRel: { value: rel }, uOrange: glow.orange, uRed: glow.red, uScreen: glow.screen });
    o.vertexShader = o.vertexShader.replace("void main() {", "uniform mat4 uRel; varying vec3 vAt;\nvoid main() {\n  vAt = (uRel * vec4(position, 1.0)).xyz * 1000.0;");
    o.fragmentShader = o.fragmentShader
      .replace("void main() {", /* glsl */ `
        uniform float uOrange, uRed; uniform sampler2D uScreen; varying vec3 vAt;
        float bloom(vec3 lamp) {
          float d = length(vec2(max(abs(vAt.x - lamp.y) - lamp.x, 0.0), vAt.y - lamp.z));
          return 0.95 * exp(-d * d / 7.0) + 0.42 * exp(-d * d / 60.0) + 0.1 * exp(-d / 16.0);
        }
        void main() {`)
      .replace("#include <emissivemap_fragment>", /* glsl */ `#include <emissivemap_fragment>
        float rim = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 2.2);
        totalEmissiveRadiance += vec3(0.86, 0.95, 0.97) * (0.02 + 0.42 * rim);
        vec2 wall = vec2(${f(c.w / 2 - 9.5)}, ${f(c.h / 2 - 9.5)}), from = abs(vAt.xy - vec2(0.0, ${f(c.y)})) - wall;
        float inside = 9.5 - length(max(from, 0.0)) - min(max(from.x, from.y), 0.0);
        ${hinge ? "" : `diffuseColor.rgb *= ${f(c.tone)} - ${f(c.deep)} * smoothstep(1.0, 11.0, inside);`}
        ${hinge ? "" : half === "Top" ? /* glsl */ `
        float amber = uOrange * (bloom(vec3(${LAMPS.bar.map((v) => v.toFixed(1)).join()})) + 0.8 * bloom(vec3(${LAMPS.amber.map((v) => v.toFixed(1)).join()}))), red = uRed * 0.8 * bloom(vec3(${LAMPS.red.map((v) => v.toFixed(1)).join()}));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.4, 0.04), min(amber * 0.75, 0.9));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.05, 0.04), min(red * 0.75, 0.9));
        totalEmissiveRadiance += vec3(0.78, 0.31, 0.03) * amber + vec3(0.8, 0.03, 0.025) * red;
        vec2 on = (vAt.xy - vec2(${s.x.toFixed(2)}, ${s.y.toFixed(2)})) / vec2(${s.w.toFixed(2)}, ${s.h.toFixed(2)}), at = clamp(on, -0.46, 0.46);
        float off = length((on - clamp(on, -0.5, 0.5)) * vec2(${s.w.toFixed(2)}, ${s.h.toFixed(2)}));
        totalEmissiveRadiance += textureLod(uScreen, vec2(at.x + 0.5, 0.5 - at.y), 5.0).rgb * 1.6 * exp(-off / 3.2);` : /* glsl */ `
        // pale at its walls, some light coming out round the keypad, and the two lamps nearest the hinge a hand's breadth away,
        // spread by the plastic between
        totalEmissiveRadiance += vec3(0.86, 0.95, 0.97) * 0.03 * (1.0 - smoothstep(0.0, 5.0, inside));
        float pad = length(max(abs(vAt.xy - vec2(0.0, -64.2)) - vec2(26.7, 34.7), 0.0));
        totalEmissiveRadiance += vec3(1.0, 0.93, 0.82) * (0.12 * exp(-pad * pad / 9.0) + 0.05 * exp(-pad / 9.0));
        float down = exp(-max(-vAt.y - 9.0, 0.0) / 15.0), ax = (vAt.x + 15.5) / 15.0, rx = (vAt.x - 14.5) / 10.0;
        float amber = uOrange * down * exp(-ax * ax), red = uRed * down * exp(-rx * rx);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.4, 0.04), min(amber * 0.55, 0.7));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.05, 0.04), min(red * 0.32, 0.5));
        totalEmissiveRadiance += vec3(0.78, 0.31, 0.03) * amber * 0.26 + vec3(0.8, 0.03, 0.025) * red * 0.15;`}`);
  };
  m.customProgramCacheKey = () => (hinge ? "milk" : `milk${half}`);
  return m;
}

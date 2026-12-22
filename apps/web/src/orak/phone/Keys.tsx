// Puts the two keys in the phone's scene: hanging from its lid, or lying at either side of it, where the page has left a place
// for them. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useLayoutEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { animate, motionValue, useReducedMotion } from "motion/react";
import * as THREE from "three";
import type { KeyLook } from "../Keys";
import { BOARD, Hung, KINDS, Key3D, Swing } from "./keys3d";
import { PEG, placed } from "./pose";
import type { Rig } from "./rig";

/** `hang`: on a cord from the lid. `beside`: over the elements marked `data-key`, away while the phone stands open. */
export interface KeysAt { looks: [KeyLook, KeyLook]; how: "hang" | "beside"; away?: boolean }
const MM = 0.001, rad = THREE.MathUtils.degToRad;
/** How a key lies on the page beside the phone. The pictures are drawn like this too. */
export const LYING = { rx: -16, ry: 18, rz: 7 };
/** How large they hang on a phone, where there is little room beside the lid. */
const SMALL = 0.6;

export function Keys({ rig, looks, how, away = false }: KeysAt & { rig: Rig }) {
  const { gl, size, invalidate } = useThree();
  const calm = !!useReducedMotion();
  const it = useMemo(() => {
    const hung = how === "hang" ? new Hung() : undefined, keys = hung?.keys ?? KINDS.map((k) => new Key3D(k, 3)), all = hung?.group ?? new THREE.Group();
    if (!hung) all.add(...keys.map((k) => k.group));
    return { all, keys, hung, bad: [motionValue(0), motionValue(0)], show: motionValue(hung ? 1 : 0), swing: [new Swing(1.75, 1.05), new Swing(1.36), new Swing(1.18)], was: { x: NaN, v: 0 } };
  }, [how]);
  useEffect(() => () => (it.hung ? it.hung.dispose() : it.keys.forEach((k) => k.dispose())), [it]);
  const [ring, lattice] = looks;
  useEffect(() => {
    const off = [ring.fill, lattice.fill, ...it.bad, it.show].map((v) => v.on("change", () => invalidate()));
    return () => off.forEach((f) => f());
  }, [ring.fill, lattice.fill, it, invalidate]);
  useLayoutEffect(() => {
    const to = [ring, lattice].map((l) => (l.state === "bad" ? 1 : 0));
    const a = it.bad.map((v, i) => (calm ? void v.jump(to[i]) : animate(v, to[i], { duration: 0.32, ease: "easeOut" })));
    return () => a.forEach((x) => x?.stop());
  }, [ring.state, lattice.state, it, calm]);
  useLayoutEffect(() => {
    if (calm || how === "hang") return it.show.jump(away ? 0 : 1);
    const a = animate(it.show, away ? 0 : 1, { type: "spring", stiffness: 150, damping: away ? 26 : 17, restDelta: 0.001 });
    return () => a.stop();
  }, [away, how, it, calm]);
  useEffect(() => invalidate());

  useFrame((_, dt) => {
    const p = rig.pose(), px = MM / p.s, show = it.show.get();
    it.all.visible = show > 0.01 && !!size.width && !!p.s;
    if (!it.all.visible) return;
    const at = (x: number, y: number): [number, number] => [(x - size.width / 2) * px, (size.height / 2 - y) * px];
    it.keys.forEach((k, i) => k.set(looks[i].fill.get(), it.bad[i].get()));
    if (!it.hung) {
      // lying on the page with the phone, so tilted with it
      const box = gl.domElement.getBoundingClientRect(), root = gl.domElement.closest(".bench");
      it.keys.forEach((k, i) => {
        const el = root?.querySelector(`[data-key=${k.kind}]`), r = el?.getBoundingClientRect();
        k.group.visible = !!r?.height;
        if (!r?.height) return;
        // turned a little towards the phone between them
        const [x, y] = at(r.left - box.left + r.width / 2, r.top - box.top + r.height / 2), side = i ? -1 : 1;
        k.group.position.set(x, y, 0);
        k.group.scale.setScalar(((r.height * px) / BOARD.h) * show);
        k.group.rotation.set(rad(p.rx), rad(rig.leanX.get() + side * (LYING.ry + 50 * (1 - show))), rad(side * LYING.rz));
      });
      return;
    }
    const v = placed(p, PEG, "top"), [hx, hy] = at(p.x, p.y);
    it.all.position.set(hx + v[0] * MM, hy + v[1] * MM, v[2] * MM);
    it.all.scale.setScalar(MM * (size.width <= 1024 ? SMALL : 1));
    // what it hangs from moves: it swings, and comes to rest
    const x = v[0] + hx / MM, h = Math.min(Math.max(dt, 0.004), 0.05), speed = Number.isNaN(it.was.x) || dt > 0.25 ? 0 : (x - it.was.x) / h, shove = speed - it.was.v;
    it.was = { x, v: speed };
    let moving = Math.abs(speed) > 0.01;
    if (!calm) it.swing.forEach((s, i) => (moving = s.step(h, shove * [0.5, 1, 1.12][i]) || moving));
    it.hung.set(it.swing.map((s) => s.at), size.width <= 1024);
    if (moving) invalidate();
  });
  return <primitive object={it.all} />;
}

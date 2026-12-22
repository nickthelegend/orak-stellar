// The flip phone's springs. One set of them drives everything: the 3D scene reads it to place the model, and Phone.tsx
// reads it to place the page's screen and keys. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { animate, motionValue, type MotionValue } from "motion/react";
import { KEYS, SHUT, type Key, type Pose } from "./pose";

export type Light = "idle" | "ask" | "ok" | "bad";
const PARTS = ["fold", "rx", "ry", "rz", "s", "x", "y"] as const;

export class Rig {
  readonly at = Object.fromEntries(PARTS.map((k) => [k, motionValue(0)])) as Record<(typeof PARTS)[number], MotionValue<number>>;
  readonly keys = Object.fromEntries(KEYS.map((k) => [k, motionValue(0)])) as Record<Key, MotionValue<number>>;
  readonly leanX = motionValue(0);
  readonly leanY = motionValue(0);
  readonly orange = motionValue(1);
  readonly red = motionValue(1);
  /** the cable: 0 is plugged in, 1 is a hand's width away */
  readonly plug = motionValue(1);
  w = 0;
  h = 0;
  private live = new Set<() => void>();
  private placed = false;
  constructor() {
    for (const v of [...Object.values(this.at), ...Object.values(this.keys), this.orange, this.red, this.plug, this.leanX, this.leanY]) v.on("change", this.changed);
  }
  changed = () => {
    for (const f of this.live) f();
  };
  onChange(f: () => void) {
    this.live.add(f);
    return () => void this.live.delete(f);
  }
  pose(): Pose {
    const p = Object.fromEntries(PARTS.map((k) => [k, this.at[k].get()])) as unknown as Pose;
    return { ...p, ry: p.ry + this.leanX.get(), rx: p.rx + this.leanY.get() };
  }
  /** Turns a few degrees after the pointer; `firm` is a hand on it. */
  lean(x: number, y: number, firm = false) {
    const spring = firm ? { type: "spring", stiffness: 420, damping: 38 } as const : { type: "spring", stiffness: 60, damping: 18 } as const;
    animate(this.leanX, x, spring);
    animate(this.leanY, y, spring);
  }
  /** Moves there on springs. The first call only places it; `jump` (reduced motion, a resize) places it too. */
  go(p: Pose, jump: boolean) {
    for (const k of PARTS) {
      if (jump || !this.placed) this.at[k].jump(p[k]);
      // the hinge has a stop, so the lid may knock once but never passes shut or its rest
      else if (k === "fold") animate(this.at.fold, p.fold, p.fold >= SHUT ? { type: "spring", stiffness: 95, damping: 19, restDelta: 0.05 } : { type: "spring", stiffness: 120, damping: 15.5, restDelta: 0.05 });
      else animate(this.at[k], p[k], { type: "spring", stiffness: 110, damping: 21, restDelta: 0.01 });
    }
    this.placed = true;
  }
  press(k: Key, down: boolean, still: boolean) {
    if (still) this.keys[k].jump(down ? 1 : 0);
    else animate(this.keys[k], down ? 1 : 0, { type: "spring", stiffness: down ? 1400 : 620, damping: down ? 60 : 24 });
  }
}

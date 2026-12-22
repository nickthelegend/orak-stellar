// The account's two keys, as the brand draws them: a ring for ed25519, a lattice for ML-DSA-65. Each fills with copper as
// its signature is made, stays full when it is genuine, and turns to a red outline when it is missing or forged. The
// fill is the firmware's own hold; the rest follows the real transaction. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useId, useRef } from "react";
import { useMotionValueEvent, useReducedMotion, useSpring, type MotionValue } from "motion/react";
import type { SoftDevice } from "./engine";
import type { Run } from "./store";

export type KeyState = "wait" | "sign" | "ok" | "bad";
export interface KeyLook { fill: MotionValue<number>; state: KeyState; says: string }
type Asked = Pick<Run, "kind" | "phase" | "halves">;

const SHAFT = "M50 98H70V230L60 243L50 230V215H38V202H50V190H33V177H50Z";
const HOLES = Array.from({ length: 16 }, (_, i) => `M${20 + (i % 4) * 21.5} ${16 + Math.floor(i / 4) * 21.5}h15.5v15.5h-15.5z`).join("");
const SHAPE = {
  ring: `M60 4a50 50 0 1 1 0 100a50 50 0 1 1 0-100zM60 30a24 24 0 1 0 0 48a24 24 0 1 0 0-48z${SHAFT}`,
  lattice: `M22 6H98a10 10 0 0 1 10 10V92a10 10 0 0 1-10 10H22a10 10 0 0 1-10-10V16a10 10 0 0 1 10-10z${HOLES}${SHAFT}`,
};
const EDGE = {
  ring: "M60 4a50 50 0 0 1 10 98.9V230L60 243L50 230V215H38V202H50V190H33V177H50V102.9A50 50 0 0 1 60 4z",
  lattice: "M22 6H98a10 10 0 0 1 10 10V92a10 10 0 0 1-10 10H70V230L60 243L50 230V215H38V202H50V190H33V177H50V102H22a10 10 0 0 1-10-10V16a10 10 0 0 1 10-10z",
};

export function KeyGlyph({ kind, look }: { kind: keyof typeof SHAPE; look: KeyLook }) {
  const id = useId();
  const cut = useRef<SVGRectElement>(null);
  const y = (v: number) => (246 * (1 - v)).toFixed(1);
  useMotionValueEvent(look.fill, "change", (v) => cut.current?.setAttribute("y", y(v)));
  return (
    <svg className={`keyglyph ${look.state}`} viewBox="0 0 120 246" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#efb287" /><stop offset=".45" stopColor="#c8733f" /><stop offset="1" stopColor="#8f4522" /></linearGradient>
        <clipPath id={`${id}c`}><rect ref={cut} x="0" y={y(look.fill.get())} width="120" height="246" /></clipPath>
      </defs>
      {look.state === "bad" ? <path className="gone" d={EDGE[kind]} /> : <path className="bed" fillRule="evenodd" d={SHAPE[kind]} />}
      <path className="lit" fillRule="evenodd" d={SHAPE[kind]} fill={`url(#${id}g)`} clipPath={`url(#${id}c)`} />
    </svg>
  );
}

/** What each key looks like for the request at hand: ring first, then lattice. */
export function useKeys(dev: SoftDevice | null, run: Asked | null): [KeyLook, KeyLook] {
  const spring = { stiffness: 260, damping: 34, restDelta: 0.001 };
  const ring = useSpring(0, spring), lattice = useSpring(0, spring);
  const still = useReducedMotion();
  const phase = run?.phase, h = run?.halves;
  const go = (a: number, b: number) => (still ? (ring.jump(a), lattice.jump(b)) : (ring.set(a), lattice.set(b)));
  useEffect(() => {
    if (!h || !phase || phase === "stopped" || phase === "error") go(0, 0);
    else go(h.ed ? 1 : 0, h.pq ? 1 : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, h?.ed, h?.pq]);
  useMotionValueEvent(dev?.hold ?? ring, "change", (v) => {
    if (dev && phase === "review" && !still) go(v, v);
  });
  const [a, b] = says(run);
  return [{ fill: ring, state: a[0], says: a[1] }, { fill: lattice, state: b[0], says: b[1] }];
}

function says(run: Asked | null): [[KeyState, string], [KeyState, string]] {
  const p = run?.phase, h = run?.halves, both = (s: KeyState, w = ""): [[KeyState, string], [KeyState, string]] => [[s, w], [s, w]];
  if (!run || !h || p === "stopped" || p === "error") return both(p === "review" ? "sign" : "wait");
  if (p === "landed") return both("ok");
  if (run.kind === "old" && p === "refused") return both("bad", "Old key");
  if (h.ed && h.pq) return both("sign");
  const pq: [KeyState, string] = ["bad", run.kind === "steal" ? "Missing" : run.kind === "replay" ? "Reused" : "Forged"];
  return [h.ed ? ["ok", "Stolen"] : ["bad", "Reused"], pq];
}

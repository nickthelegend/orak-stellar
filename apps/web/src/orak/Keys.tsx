// The account's two keys, as the brand draws them: a ring for today's key (ed25519), a lattice for the quantum-safe one
// (ML-DSA-65). Each fills with copper as its signature is made, stays full when it is genuine, and is only a red edge when it
// is missing or forged. The fill is the firmware's own hold; the rest follows the real transaction. The keys themselves are
// metal, in the phone's scene: phone/keys3d.ts. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useRef } from "react";
import { useMotionValueEvent, useReducedMotion, useSpring, type MotionValue } from "motion/react";
import type { Device } from "./device";
import { HUNG_PICTURE, KEY_PICTURE, type Kind } from "./phone/pose";
import type { Run } from "./store";

export type KeyState = "wait" | "sign" | "ok" | "bad";
export interface KeyLook { fill: MotionValue<number>; state: KeyState; says: string; /** when it isn't ML-DSA-65 */ is?: string }
type Asked = Pick<Run, "kind" | "phase" | "halves" | "pq">;
export const NAMES: Record<Kind, { says: string; is: string }> = { ring: { says: "Today’s key", is: "ed25519" }, lattice: { says: "Quantum-safe key", is: "ML-DSA-65" } };
/** Where the board lies in the picture, in percent of its height. */
const BOARD_AT = { top: (100 * KEY_PICTURE.top) / KEY_PICTURE.h, high: (100 * 246) / KEY_PICTURE.h };
/** How much of a lit picture shows, from below, with a soft edge: a straight cut draws a line across the key's shadow. */
const upTo = (v: number, top: number, high: number) => (v >= 1 ? "none" : v <= 0 ? "linear-gradient(transparent, transparent)" : `linear-gradient(to bottom, transparent ${(top + high * (1 - v)).toFixed(2)}%, #000 ${(top + high * (1 - v) + 5).toFixed(2)}%)`);

/** A picture of one key, drawn by the phone's own scene (tools/phone-stills.mjs): where a key is small, and wherever there is
 *  no WebGL to draw the real one. It keeps the key's 120 x 246 board; the picture is larger, for the shadow. */
export function KeyGlyph({ kind, look }: { kind: Kind; look: KeyLook }) {
  const lit = useRef<HTMLImageElement>(null), cut = (v: number) => upTo(v, BOARD_AT.top, BOARD_AT.high);
  useMotionValueEvent(look.fill, "change", (v) => void (lit.current && (lit.current.style.maskImage = cut(v))));
  const at = (state: "wait" | "ok" | "bad") => `/orak/key-${kind}-${state}.webp`;
  return (
    <span className={`keyglyph ${look.state}`} data-key={kind} aria-hidden="true">
      {look.state === "bad" ? <img src={at("bad")} alt="" draggable={false} /> : (
        <>
          <img src={at("wait")} alt="" draggable={false} />
          <img ref={lit} src={at("ok")} alt="" draggable={false} style={{ maskImage: cut(look.fill.get()) }} />
        </>
      )}
    </span>
  );
}

/** The same for both on their cord, hung from its corner: on the landing page they fill together. */
export function HungKeys({ look }: { look: KeyLook }) {
  const lit = useRef<HTMLImageElement>(null), from = HUNG_PICTURE.top + 20, long = 48;
  const cut = (v: number) => upTo(v, (100 * from) / HUNG_PICTURE.h, (100 * long) / HUNG_PICTURE.h);
  useMotionValueEvent(look.fill, "change", (v) => void (lit.current && (lit.current.style.maskImage = cut(v))));
  return <><img src="/orak/key-hung-wait.webp" alt="" /><img ref={lit} src="/orak/key-hung-ok.webp" alt="" style={{ maskImage: cut(look.fill.get()) }} /></>;
}

/** What each key looks like for the request at hand: ring first, then lattice. */
export function useKeys(dev: Device | null, run: Asked | null): [KeyLook, KeyLook] {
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
  return [{ fill: ring, state: a[0], says: a[1] }, { fill: lattice, state: b[0], says: b[1], is: run?.pq === "falcon-512" ? "Falcon-512" : undefined }];
}

function says(run: Asked | null): [[KeyState, string], [KeyState, string]] {
  const p = run?.phase, h = run?.halves, both = (s: KeyState, w = ""): [[KeyState, string], [KeyState, string]] => [[s, w], [s, w]];
  if (!run || !h || p === "stopped" || p === "error") return both(p === "review" ? "sign" : "wait");
  if (p === "landed") return both("ok");
  if (run.kind === "old" && p === "refused") return both("bad", "Old key");
  if (h.ed && h.pq) return both("ok"); // checked against its public keys the moment they were made
  const pq: [KeyState, string] = ["bad", run.kind === "steal" ? "Missing" : run.kind === "replay" ? "Reused" : "Forged"];
  return [h.ed ? ["ok", "Stolen"] : ["bad", "Reused"], pq];
}

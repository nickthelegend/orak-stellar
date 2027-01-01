// Two signatures as light, to scale: one cell is one byte, and its value is how bright it shines. The bytes are real ones, from testnet
// (data/signatures.json) or from the phone on this page. A signature that is missing leaves its cells dark.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useRef, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import { FALCON512_SIG, fromB64 } from "orak-stellar-sdk/browser";
import real from "../data/signatures.json";

export const PAID = { ...real.paid, ed: fromB64(real.paid.ed), pq: fromB64(real.paid.pq) }, REFUSED = { ...real.refused, ed: fromB64(real.refused.ed) };
const ED = 64, PQ = 3309;

/** Draws `n` bytes, column by column, into a canvas that shares its scale with every other one drawn for a box of w x h pixels: 3,309 cells fill that box. */
function put(c: HTMLCanvasElement, n: number, b: Uint8Array | null, upTo: number, w: number, h: number, px: number) {
  const cell = Math.max(2, Math.floor(Math.sqrt((w * h) / PQ))), rows = Math.ceil(PQ / Math.floor(w / cell)), gap = cell > 5 ? 2 : 1, cols = Math.ceil(n / rows);
  c.width = cols * cell;
  c.height = rows * cell;
  c.style.width = `${c.width / px}px`;
  c.style.height = `${c.height / px}px`;
  const x = c.getContext("2d")!, s = cell - gap;
  for (let i = 0; i < n; i++) {
    const col = Math.floor(i / rows), row = i % rows;
    const v = b && col <= upTo * cols ? b[i] / 255 : -1;
    x.fillStyle = v >= 0 ? `rgb(${120 + 135 * v} ${52 + 136 * v} ${26 + 104 * v})` : b ? "rgb(227 236 230 / 0.07)" : "rgb(255 143 133 / 0.26)";
    if (b || s < 3) x.fillRect(col * cell, row * cell, s, s);
    else {
      x.strokeStyle = x.fillStyle;
      x.strokeRect(col * cell + 0.5, row * cell + 0.5, s - 1, s - 1);
    }
  }
}
/** Lights the cells one column after the other, once; and draws again when the box changes. */
function light(box: HTMLElement, still: boolean, draw: (seen: number, w: number, h: number, px: number) => void) {
  let frame = 0, seen = still ? 1 : 0;
  const now = () => { const px = Math.min(3, devicePixelRatio || 1); draw(seen, box.clientWidth * px, box.clientHeight * px, px); };
  const t0 = performance.now(), run = (t: number) => {
    seen = Math.min(1, Math.max(0, (t - t0 - 350) / 1300));
    now();
    if (seen < 1) frame = requestAnimationFrame(run);
  };
  if (!still) frame = requestAnimationFrame(run);
  const ro = new ResizeObserver(now);
  ro.observe(box);
  return () => (cancelAnimationFrame(frame), ro.disconnect());
}

/** One signature alone, as wide as its box: two of these in boxes of one size are to scale. */
export function Cells({ of, go = true }: { of: Uint8Array; /** light it now */ go?: boolean }) {
  const box = useRef<HTMLDivElement>(null), c = useRef<HTMLCanvasElement>(null), still = useReducedMotion();
  useEffect(() => light(box.current!, !go || !!still, (seen, w, h, px) => put(c.current!, of.length, of, go ? seen : -1, w, h, px)), [of, go, still]);
  return <div className="cells" ref={box}><canvas ref={c} aria-hidden="true" /></div>;
}

export function Tape({ ed, pq, says, first, bad = [false, !pq], className = "" }: { ed: Uint8Array; /** null: missing */ pq: Uint8Array | null; /** what the second is */ says?: ReactNode; /** and the first */ first?: string; /** which of them count for nothing */ bad?: [boolean, boolean]; className?: string }) {
  const box = useRef<HTMLDivElement>(null), one = useRef<HTMLCanvasElement>(null), two = useRef<HTMLCanvasElement>(null), still = useReducedMotion();
  useEffect(() => light(box.current!, !!still || !pq, (seen, w, h, px) => {
    put(one.current!, ED, ed, 1, w, h, px);
    put(two.current!, pq?.length ?? PQ, pq, seen, w, h, px);
  }), [ed, pq, still]);
  return (
    <figure className={"tape " + className}>
      <figcaption className={bad[0] ? "none" : ""}><b>64 <small>bytes</small></b><span>{first ?? (pq ? "ed25519" : "ed25519: genuine")}</span></figcaption>
      <figcaption className={bad[1] ? "none" : ""}><b>{(pq?.length ?? PQ).toLocaleString("en-US")} <small>bytes</small></b><span>{says ?? (pq?.length === FALCON512_SIG ? "Falcon-512" : "ML-DSA-65")}</span></figcaption>
      <canvas ref={one} aria-hidden="true" />
      <div ref={box}><canvas ref={two} aria-hidden="true" /></div>
    </figure>
  );
}

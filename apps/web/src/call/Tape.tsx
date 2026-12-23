// Two signatures as light, to scale: one cell is one byte, and its value is how bright it shines. The bytes are real ones, from testnet
// (data/signatures.json) or from the phone on this page. A signature that is missing leaves its cells dark.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useRef, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import { fromB64 } from "orak-stellar-sdk/browser";
import real from "../data/signatures.json";

export const PAID = { ...real.paid, ed: fromB64(real.paid.ed), pq: fromB64(real.paid.pq) }, REFUSED = { ...real.refused, ed: fromB64(real.refused.ed) };
const ED = 64, PQ = 3309;

export function Tape({ ed, pq, says, className = "" }: { ed: Uint8Array; /** null: missing */ pq: Uint8Array | null; says?: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null), one = useRef<HTMLCanvasElement>(null), two = useRef<HTMLCanvasElement>(null), still = useReducedMotion();
  useEffect(() => {
    let frame = 0, seen = still || !pq ? 1 : 0;
    const draw = () => {
      const px = Math.min(3, devicePixelRatio || 1), w = box.current!.clientWidth * px, h = box.current!.clientHeight * px;
      const cell = Math.max(2, Math.floor(Math.sqrt((w * h) / PQ))), rows = Math.ceil(PQ / Math.floor(w / cell)), gap = cell > 5 ? 2 : 1;
      const put = (c: HTMLCanvasElement, n: number, b: Uint8Array | null, upTo: number) => {
        const cols = Math.ceil(n / rows);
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
      };
      put(one.current!, ED, ed, 1);
      put(two.current!, PQ, pq, seen);
    };
    const t0 = performance.now(), run = (t: number) => {
      seen = Math.min(1, Math.max(0, (t - t0 - 350) / 1300));
      draw();
      if (seen < 1) frame = requestAnimationFrame(run);
    };
    if (seen < 1) frame = requestAnimationFrame(run);
    const ro = new ResizeObserver(draw);
    ro.observe(box.current!);
    return () => (cancelAnimationFrame(frame), ro.disconnect());
  }, [ed, pq, still]);
  return (
    <figure className={"tape " + className}>
      <figcaption><b>64 <small>bytes</small></b><span>ed25519{pq ? "" : ": genuine"}</span></figcaption>
      <figcaption className={pq ? "" : "none"}><b>3,309 <small>bytes</small></b><span>{says ?? "ML-DSA-65"}</span></figcaption>
      <canvas ref={one} aria-hidden="true" />
      <div ref={box}><canvas ref={two} aria-hidden="true" /></div>
    </figure>
  );
}

// The small kit: the hold (the device's own 1.2 seconds, as an arc that fills under the thumb), the comparison table of
// the docs, the mark and the icons. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useRef, useState, type ReactNode } from "react";
import "./kit.css";

export function HoldButton({ onDone, label = "Hold to sign", ms = 1200, disabled }: { onDone: () => void; label?: string; ms?: number; disabled?: boolean }) {
  const [p, setP] = useState(0);
  const raf = useRef(0);
  const t0 = useRef(0);
  const done = useRef(false);
  const stop = () => {
    cancelAnimationFrame(raf.current);
    if (!done.current) setP(0);
  };
  const start = () => {
    if (disabled) return;
    done.current = false;
    t0.current = performance.now();
    const step = (now: number) => {
      const v = Math.min(1, (now - t0.current) / ms);
      setP(v);
      if (v >= 1) {
        done.current = true;
        onDone();
        setTimeout(() => setP(0), 600);
        return;
      }
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const C = 2 * Math.PI * 16;
  return (
    <button
      className={"hold" + (p > 0 ? " holding" : "")}
      disabled={disabled}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onKeyDown={(e) => (e.key === " " || e.key === "Enter") && !e.repeat && (e.preventDefault(), start())}
      onKeyUp={(e) => (e.key === " " || e.key === "Enter") && stop()}
      aria-label={`${label} (press and hold for ${ms / 1000} seconds)`}
    >
      <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r="16" fill="none" stroke="rgba(255,255,255,.22)" strokeWidth="3.5" />
        <circle cx="20" cy="20" r="16" fill="none" stroke="#ffe3cf" strokeWidth="3.5" strokeDasharray={C} strokeDashoffset={C * (1 - p)} strokeLinecap="round" transform="rotate(-90 20 20)" />
        <circle cx="20" cy="20" r="6" fill="#ffe3cf" opacity={0.35 + p * 0.65} />
      </svg>
      <span>{p >= 1 ? "Sent to the Orak" : label}</span>
    </button>
  );
}








export function CompareTable({ cols, rows }: { cols: string[]; rows: { label: string; cells: ("yes" | "no" | "part")[]; notes: string[] }[] }) {
  const icon = (c: string) =>
    c === "yes" ? <span className="ci yes" aria-label="yes">{Icons.check}</span> : c === "no" ? <span className="ci no" aria-label="no">{Icons.cross}</span> : <span className="ci part" aria-label="partly">{Icons.dash}</span>;
  return (
    <div className="scroll-x compare-wrap">
      <table className="compare">
        <thead>
          <tr>
            <th />
            {cols.map((c, i) => <th key={c} className={i === 0 ? "us" : ""}>{i === 0 ? <span className="us-h"><Mark size={18} /> {c}</span> : c}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <th scope="row">{r.label}</th>
              {r.cells.map((c, i) => (
                <td key={i} className={i === 0 ? "us" : ""}><span className="cell">{icon(c)}<span className="note">{r.notes[i]}</span></span></td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The Orak, open: lid, hinge, keypad. */
export function Mark({ size = 26, tone = "ink" }: { size?: number; tone?: "ink" | "deck" }) {
  const c = tone === "deck" ? "#e3ece6" : "currentColor";
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="mark">
      <rect x="9" y="1.6" width="14" height="13.4" rx="3" fill="none" stroke={c} strokeWidth="2" />
      <rect x="12" y="4.8" width="8" height="7" rx="1" fill={c} />
      <path d="M8 16.6h16" stroke="var(--copper)" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="9" y="18.2" width="14" height="12.2" rx="3" fill="none" stroke={c} strokeWidth="2" />
      <path d="M13 22.6h.01M16 22.6h.01M19 22.6h.01M13 26.2h.01M16 26.2h.01M19 26.2h.01" stroke={c} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export const Icons = {
  send: <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 16V4M5 9l5-5 5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  receive: <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M5 11l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  check: <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10.5l3.5 3.5 7.5-8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  cross: <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 5.5l9 9M14.5 5.5l-9 9" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>,
  dash: <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 10h9" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>,
  dots: <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true"><circle cx="5" cy="10" r="1.6" fill="currentColor" /><circle cx="10" cy="10" r="1.6" fill="currentColor" /><circle cx="15" cy="10" r="1.6" fill="currentColor" /></svg>,
  explorer: <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M13 13l4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>,
  scan: <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path d="M3 7.5V5a2 2 0 0 1 2-2h2.5M14.5 3H17a2 2 0 0 1 2 2v2.5M19 14.5V17a2 2 0 0 1-2 2h-2.5M7.5 19H5a2 2 0 0 1-2-2v-2.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /><path d="M7.5 7.5h3v3h-3zM12.5 7.5h2v2M7.5 12.5h2v2M12.5 12.5h2v2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>,
  plus: <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4.5v11M4.5 10h11" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>,
  swap: <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 8l5-5 5 5M5 12l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  copy: <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="5" y="5" width="9" height="9" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" /><path d="M3 11V4a1 1 0 0 1 1-1h7" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>,
  arrow: <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  ext: <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2h6v6M10 2L3 9" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>,
  overview: <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="3" width="6" height="6" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.6" /><rect x="11" y="3" width="6" height="6" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.6" /><rect x="3" y="11" width="6" height="6" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.6" /><rect x="11" y="11" width="6" height="6" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>,
  queue: <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 5h12M4 10h12M4 15h7" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>,
  cost: <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 16V9M10 16V4M16 16v-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>,
  screen: <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><rect x="5" y="2.5" width="10" height="15" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M8.5 14.5h3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>,
};

/** XLM the way a fee is read: 0.0031, 2.45, 133. */
export const feeXlm = (x: number) => (x < 1 ? String(Number(x.toPrecision(2))) : x < 10 ? x.toFixed(2) : Math.ceil(x).toLocaleString("en-US"));
/** What the network asks for a signed transaction, then what it really charged. A separate fee key pays, never the account. */
export function Fee({ xlm, paid }: { xlm?: number; paid?: number }) {
  if (paid === undefined && xlm === undefined) return null;
  return <p className="fee" title="Paid by a separate testnet fee key, not by the account">{paid === undefined ? "Network fee" : "Fee paid"} {feeXlm(paid ?? xlm!)} XLM</p>;
}

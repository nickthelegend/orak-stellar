// Orak Stellar UI kit: the signature components, each taken from a reference (see design-references/picks/orak-stellar.md).
//  HoldButton    iverson's loader ring + the Orak's own 1.2 s hold ring
//  StepRail      bem's numbered pipeline rail with a travelling dot
//  DecodedBytes  bem's "STRUCTURED OUT" mono table: what the Orak read from the bytes
//  VaultCard     the mobile wallet shot's balance card with round actions notched into its edge
//  ApprovalCard  the governance shot's card: meta, status pill, title, action row
//  CompareTable  Ledger's "why settle for less" check/cross table
//  DeviceScreen  the Orak's real screen (QEMU frame buffer) in a gold-trim frame, always labelled
//  ProofStat     Ledger's 3-stat proof row, numbers from recorded testnet runs
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { shortAddr } from "../data";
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
  const C = 2 * Math.PI * 15;
  return (
    <button
      className="hold"
      disabled={disabled}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onKeyDown={(e) => (e.key === " " || e.key === "Enter") && !e.repeat && (e.preventDefault(), start())}
      onKeyUp={(e) => (e.key === " " || e.key === "Enter") && stop()}
      aria-label={`${label} (press and hold for ${ms / 1000} seconds)`}
    >
      <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
        <circle cx="18" cy="18" r="15" fill="none" stroke="rgba(23,19,10,.25)" strokeWidth="3" />
        <circle cx="18" cy="18" r="15" fill="none" stroke="var(--gold-ink)" strokeWidth="3" strokeDasharray={C} strokeDashoffset={C * (1 - p)} strokeLinecap="round" transform="rotate(-90 18 18)" />
      </svg>
      <span>{p >= 1 ? "Sent to the Orak" : label}</span>
    </button>
  );
}

export interface RailStep { n: string; title: string; detail: string; where: string }
export function StepRail({ steps }: { steps: RailStep[] }) {
  return (
    <ol className="rail">
      {steps.map((s, i) => (
        <li key={s.n} className="rail-step">
          <span className="rail-node" aria-hidden="true">{i === steps.length - 1 ? <i className="rail-dot" /> : null}</span>
          <span className="rail-n mono">{s.n}</span>
          <div>
            <h3>{s.title}</h3>
            <p className="muted">{s.detail}</p>
          </div>
          <span className="chip">{s.where}</span>
        </li>
      ))}
    </ol>
  );
}

export function DecodedBytes({ title, rows, foot, tone }: { title: string; rows: [string, ReactNode, ("ok" | "bad")?][]; foot?: ReactNode; tone?: "bad" }) {
  return (
    <div className={"decoded" + (tone === "bad" ? " bad" : "")}>
      <div className="decoded-head mono">
        <span>{title}</span>
        <span className="faint">from the bytes</span>
      </div>
      {rows.map(([k, v, t]) => (
        <div className="decoded-row" key={k}>
          <span className="k mono">{k}</span>
          <span className={"v mono " + (t ?? "")}>{v}</span>
        </div>
      ))}
      {foot && <div className="decoded-foot">{foot}</div>}
    </div>
  );
}

export function VaultCard({ label, id, balance, sub, actions }: { label: string; id: string; balance: ReactNode; sub?: ReactNode; actions: { label: string; icon: ReactNode; onClick?: () => void; href?: string }[] }) {
  return (
    <div className="vault">
      <div className="vault-body lattice-soft">
        <div className="vault-top">
          <span className="eyebrow">{label}</span>
          <span className="chip gold"><span className="dot" /> Testnet</span>
        </div>
        <div className="vault-bal">{balance}</div>
        {sub && <div className="muted vault-sub">{sub}</div>}
        <div className="vault-id">
          <span className="addr" title={id}>{id}</span>
          <button className="copy" aria-label="Copy account address" onClick={() => navigator.clipboard?.writeText(id)}>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="5" y="5" width="9" height="9" rx="2" fill="none" stroke="currentColor" /><path d="M3 11V3h8" fill="none" stroke="currentColor" /></svg>
          </button>
        </div>
      </div>
      <div className="vault-actions">
        {actions.map((a) =>
          a.href ? (
            <a key={a.label} className="vault-act" href={a.href}><span className="ring">{a.icon}</span>{a.label}</a>
          ) : (
            <button key={a.label} className="vault-act" onClick={a.onClick}><span className="ring">{a.icon}</span>{a.label}</button>
          ),
        )}
      </div>
    </div>
  );
}

export function ApprovalCard({ meta, status, tone, title, children, actions }: { meta: ReactNode; status: string; tone: "ok" | "bad" | "wait"; title: ReactNode; children?: ReactNode; actions?: ReactNode }) {
  return (
    <article className="approval">
      <header>
        <span className="faint mono approval-meta">{meta}</span>
        <span className={"pill " + tone}>{status}</span>
      </header>
      <h3>{title}</h3>
      {children && <div className="approval-body">{children}</div>}
      {actions && <footer>{actions}</footer>}
    </article>
  );
}

export function CompareTable({ cols, rows }: { cols: string[]; rows: { label: string; cells: ("yes" | "no" | "part")[]; notes: string[] }[] }) {
  const icon = (c: string) =>
    c === "yes" ? <span className="ci yes" aria-label="yes">✓</span> : c === "no" ? <span className="ci no" aria-label="no">✕</span> : <span className="ci part" aria-label="partly">–</span>;
  return (
    <div className="scroll-x">
      <table className="compare">
        <thead>
          <tr>
            <th />
            {cols.map((c, i) => <th key={c} className={i === 0 ? "us" : ""}>{c}</th>)}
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

export function DeviceScreen({ src, alt, caption, live }: { src: string; alt: string; caption?: string; live?: boolean }) {
  return (
    <figure className="dev">
      <div className="dev-case">
        <img src={src} alt={alt} width={320} height={480} loading="lazy" />
      </div>
      <figcaption className="mono">
        <span className={"chip " + (live ? "ok" : "")}><span className="dot" /> {live ? "Live" : "Recorded"} · Espressif QEMU, not the device</span>
        {caption && <span className="faint">{caption}</span>}
      </figcaption>
    </figure>
  );
}

export function ProofStat({ value, label, sub }: { value: ReactNode; label: string; sub?: ReactNode }) {
  return (
    <div className="stat">
      <div className="stat-v">{value}</div>
      <div className="stat-l">{label}</div>
      {sub && <div className="stat-s mono faint">{sub}</div>}
    </div>
  );
}

export function Addr({ a, full }: { a: string; full?: boolean }) {
  return <span className="addr" title={a}>{full ? a : shortAddr(a)}</span>;
}

export const Icons = {
  send: <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 16V4M5 9l5-5 5 5" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>,
  receive: <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M5 11l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>,
  check: <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5l4 4 8-9" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>,
  ext: <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2h6v6M10 2L3 9" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>,
};

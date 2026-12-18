// Orak Stellar UI kit, v2. The signature components, each taken from a reference (design-references/picks/orak-stellar-v2.md):
//  DeviceScreen  the Orak's real screen (QEMU frame buffer) in a cast casing (w151-04's hardware frame), always labelled
//  HoldButton    the device's 1.2 s hold as a copper arc that fills under the thumb (m07-02's one decision at the thumb)
//  TrackRail     how a payment gets out: one copper track with a via per step, Orak steps filled
//  DecodedBytes  what the Orak read from the bytes: mono fields joined by a copper track, mismatch rows in red
//  VaultCard     w130-02's balance card: big figure with a dimmed unit, link chips, stat cards nested in its lower edge
//  ApprovalCard  Safe{Wallet}'s queue row: meta, status, title, decoded fields, the action at the right
//  SignerList    the account's Orak slots with both keys (Trezor Suite's device chip, Safe's owners list)
//  LimitMeter    a segmented copper bar for the daily limit and the agent cap, real spend over cap
//  CostTable     who approved, median instructions as a share of the 100 M budget, median fee, an example tx
//  ProofStat     Ledger's proof figures, from the recorded testnet runs
//  CompareTable  Ledger's "why settle for less" table
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { fmtXlm, shortAddr } from "../data";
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

export interface RailStep { n: string; title: string; detail: string; where: string; art?: { src: string; alt: string } }
export function TrackRail({ steps }: { steps: RailStep[] }) {
  const ref = useRef<HTMLOListElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || !("IntersectionObserver" in window)) return setOn(true);
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && (setOn(true), io.disconnect()), { rootMargin: "0px 0px -15% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <ol ref={ref} className={"track" + (on ? " on" : "") + (steps.some((s) => s.art) ? " has-art" : "")}>
      {steps.map((s, i) => {
        const orak = s.where === "Orak";
        return (
          <li key={s.n} className={"track-step" + (orak ? " orak" : "")} style={{ transitionDelay: `${i * 120}ms` }}>
            <span className="track-via" aria-hidden="true" />
            <span className="track-n">{s.n}</span>
            {s.art && <img className="track-art float" src={s.art.src} alt={s.art.alt} width={64} height={64} loading="lazy" />}
            <div className="track-body">
              <h3>{s.title}</h3>
              <p className="muted">{s.detail}</p>
            </div>
            <span className={"where" + (orak ? " orak" : "")}>{s.where}</span>
          </li>
        );
      })}
    </ol>
  );
}
/** Kept for older imports. */
export const StepRail = TrackRail;

export function DecodedBytes({ title, rows, foot, tone }: { title: string; rows: [string, ReactNode, ("ok" | "bad")?][]; foot?: ReactNode; tone?: "bad" }) {
  return (
    <div className={"decoded" + (tone === "bad" ? " bad" : "")}>
      <div className="decoded-head">
        <span>{title}</span>
        <span className="decoded-src">read from the bytes</span>
      </div>
      <div className="decoded-rows">
        {rows.map(([k, v, t]) => (
          <div className={"decoded-row " + (t ?? "")} key={k}>
            <span className="via" aria-hidden="true" />
            <span className="k">{k}</span>
            <span className={"v mono " + (t ?? "")}>{v}</span>
          </div>
        ))}
      </div>
      {foot && <div className="decoded-foot">{foot}</div>}
    </div>
  );
}

export function VaultCard({ label, id, balance, unit, sub, actions, children }: {
  label: string; id: string; balance: ReactNode; unit?: string; sub?: ReactNode;
  actions: { label: string; icon: ReactNode; onClick?: () => void; href?: string }[]; children?: ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="vault">
      <div className="vault-top">
        <span className="vault-glyph" aria-hidden="true"><Mark size={22} /></span>
        <b>{label}</b>
        <span className="chip"><span className="dot" style={{ background: "var(--up)" }} /> Testnet</span>
      </div>
      <div className="vault-bal">
        <span className="fig">{balance}</span>
        {unit && <span className="unit">{unit}</span>}
      </div>
      {sub && <div className="vault-sub">{sub}</div>}
      <div className="vault-acts">
        {actions.map((a) =>
          a.href ? (
            <a key={a.label} className="act" href={a.href} target="_blank" rel="noreferrer">{a.icon}{a.label}</a>
          ) : (
            <button key={a.label} className="act" onClick={a.onClick}>{a.icon}{a.label}</button>
          ),
        )}
      </div>
      <div className="vault-id">
        <span className="addr" title={id}>{id}</span>
        <button className="copy" aria-label="Copy account address" onClick={() => { navigator.clipboard?.writeText(id); setCopied(true); setTimeout(() => setCopied(false), 1400); }}>
          {copied ? Icons.check : Icons.copy}
        </button>
      </div>
      {children && <div className="vault-cells">{children}</div>}
    </div>
  );
}

export function StatCell({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="cell">
      <span className="cell-l">{label}</span>
      {children}
    </div>
  );
}

export function ApprovalCard({ meta, status, tone, title, children, actions, shot }: {
  meta: ReactNode; status: string; tone: "ok" | "bad" | "wait"; title: ReactNode; children?: ReactNode; actions?: ReactNode; shot?: ReactNode;
}) {
  return (
    <article className={"approval " + tone}>
      <span className="approval-ic" aria-hidden="true">{tone === "ok" ? Icons.check : tone === "bad" ? Icons.cross : Icons.dots}</span>
      <div className="approval-main">
        <header>
          <span className="approval-meta">{meta}</span>
          <span className={"pill " + tone}>{status}</span>
        </header>
        <h3>{title}</h3>
        {children && <div className="approval-body">{children}</div>}
        {actions && <footer>{actions}</footer>}
      </div>
      {shot && <div className="approval-shot">{shot}</div>}
    </article>
  );
}

export interface SignerSlot { slot: number; address: string; pqFingerprint: string }
export function SignerList({ slots, threshold, connected }: { slots: SignerSlot[]; threshold: number; connected?: string | null }) {
  return (
    <div className="signers">
      <div className="signers-head">
        <span className="thr"><b>{threshold}</b> of {slots.length}</span>
        <span className="muted">Orak{slots.length > 1 ? "s" : ""} must sign a large payment, each with ed25519 and ML-DSA-65.</span>
      </div>
      <ul>
        {slots.map((o) => {
          const here = connected && connected === o.address;
          return (
            <li key={o.slot} className={here ? "here" : ""}>
              <span className="slot-ic" aria-hidden="true"><Mark size={20} /></span>
              <div className="slot-main">
                <b>Slot {o.slot}{here ? " · connected" : ""}</b>
                <span className="mono" title={o.address}>ed25519 {shortAddr(o.address)}</span>
                <span className="mono" title={o.pqFingerprint}>ML-DSA-65 {o.pqFingerprint}</span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function LimitMeter({ used, cap, label, segments = 12 }: { used: number; cap: number; label: string; segments?: number }) {
  const ratio = cap > 0 ? Math.min(1, used / cap) : 0;
  const lit = Math.round(ratio * segments);
  return (
    <div className="meter">
      <div className="meter-top">
        <span className="muted">{label}</span>
        <span className="meter-v"><b>{fmtXlm(used)}</b> / {fmtXlm(cap)} XLM</span>
      </div>
      <div className="meter-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={cap} aria-valuenow={used}>
        {Array.from({ length: segments }, (_, i) => <i key={i} className={i < lit ? "on" : ""} />)}
      </div>
    </div>
  );
}

export interface CostRow { k: string; n: number; ins: number; fee: number; href: string; hash: string; art?: string }
export function CostTable({ rows, budget = 100_000_000 }: { rows: CostRow[]; budget?: number }) {
  if (!rows.length) return <div className="state center"><h3>No approvals recorded yet</h3><p className="muted">Run <code>pnpm demo</code> to fill this table from testnet.</p></div>;
  return (
    <div className="scroll-x">
      <table className="table cost">
        <thead><tr><th>Who approved</th><th className="num">Txs</th><th>Median instructions</th><th className="num">Median fee</th><th>Example</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.k}>
              <td>{r.art ? <span className="cost-who"><img src={r.art} alt="" width={40} height={40} loading="lazy" /><b>{r.k}</b></span> : <b>{r.k}</b>}</td>
              <td className="num">{r.n}</td>
              <td>
                <div className="cost-ins">
                  <span className="cost-v">{r.ins.toLocaleString("en-US")}</span>
                  <span className="cost-bar" style={{ width: `${Math.max(2, (r.ins / budget) * 100)}%` }} title={`${((r.ins / budget) * 100).toFixed(1)}% of the ${budget / 1e6} M budget`} />
                  <span className="sub">{((r.ins / budget) * 100).toFixed(1)}% of the {budget / 1e6} M per-tx budget</span>
                </div>
              </td>
              <td className="num">{fmtXlm(r.fee)} XLM</td>
              <td><a className="mono" href={r.href} target="_blank" rel="noreferrer">{r.hash} {Icons.ext}</a></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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

export function DeviceScreen({ src, alt, caption, live, size, fig }: { src: string; alt: string; caption?: string; live?: boolean; size?: "sm"; fig?: string }) {
  return (
    <figure className={"dev" + (size === "sm" ? " sm" : "")}>
      <div className="dev-case">
        <span className="dev-port" aria-hidden="true" />
        <span className="dev-key" aria-hidden="true" />
        <div className="dev-bezel">
          <img src={src} alt={alt} width={320} height={480} loading="lazy" />
        </div>
      </div>
      <figcaption>
        {fig && <span className="fig-tag">{fig}</span>}
        <span className={"chip " + (live ? "ok" : "qemu")}><span className="dot" /> {live ? "Live" : "Recorded"}, Espressif QEMU, not the device</span>
        {caption && <span className="faint dev-cap">{caption}</span>}
      </figcaption>
    </figure>
  );
}

export function ProofStat({ value, label, sub }: { value: ReactNode; label: string; sub?: ReactNode }) {
  return (
    <div className="stat">
      <div className="stat-v">{value}</div>
      <div className="stat-l">{label}</div>
      {sub && <div className="stat-s">{sub}</div>}
    </div>
  );
}

export function Addr({ a, full }: { a: string; full?: boolean }) {
  return <span className="addr" title={a}>{full ? a : shortAddr(a)}</span>;
}

/** The Orak mark: the pocket signer seen from the front, a copper via on its track. */
export function Mark({ size = 26, tone = "ink" }: { size?: number; tone?: "ink" | "deck" }) {
  const c = tone === "deck" ? "#e3ece6" : "currentColor";
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="mark">
      <rect x="7" y="2.5" width="18" height="27" rx="5" fill="none" stroke={c} strokeWidth="2.2" />
      <rect x="10.5" y="6.5" width="11" height="12" rx="1.8" fill={c} opacity=".9" />
      <path d="M16 22.2v3.3" stroke="var(--copper)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="16" cy="22.4" r="2.5" fill="var(--copper)" />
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
  copy: <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="5" y="5" width="9" height="9" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" /><path d="M3 11V4a1 1 0 0 1 1-1h7" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>,
  arrow: <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>,
  ext: <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2h6v6M10 2L3 9" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>,
  overview: <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="3" width="6" height="6" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.6" /><rect x="11" y="3" width="6" height="6" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.6" /><rect x="3" y="11" width="6" height="6" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.6" /><rect x="11" y="11" width="6" height="6" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>,
  queue: <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 5h12M4 10h12M4 15h7" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>,
  cost: <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 16V9M10 16V4M16 16v-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>,
  screen: <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><rect x="5" y="2.5" width="10" height="15" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M8.5 14.5h3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>,
};

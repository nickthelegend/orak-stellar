// A transfer slip: how much, to whom, and what became of it. Used for the Orak in this browser and for one on USB.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { lazy, Suspense, useState, type FormEvent, type ReactNode } from "react";
import { Icons } from "./kit";
import { isLink, type Asked } from "./pay-link";
import { fmtXlm, shortAddr } from "../data";
import "./slip.css";

const Scan = lazy(() => import("./Scan"));

export interface SlipProps {
  to: string;
  amount: string;
  onTo: (to: string) => void;
  onAmount: (a: string) => void;
  /** a known address, offered as one tap */
  friend?: { name: string; address: string };
  /** it goes there and nowhere else */
  pinned?: boolean;
  /** which Oraks sign, for an account that takes more than one */
  signs?: ReactNode;
  /** which quantum-safe signature, for an account that takes two */
  pq?: ReactNode;
  /** a shop's payment link: pasted here, scanned, or opened. It fills the slip */
  asked?: Asked | null;
  onLink: (text: string) => void;
  onForget: () => void;
  onSubmit: () => void;
  /** the request is out of the laptop's hands */
  busy?: boolean;
  ready?: boolean;
  label: string;
  /** another way to pay the same; `checks`: the slip has to be filled in for it */
  second?: { label: string; checks?: boolean; run: () => void };
  error?: ReactNode;
  /** what became of it, in place of the button */
  outcome?: ReactNode;
}
export function Slip({ to, amount, onTo, onAmount, friend, pinned, signs, pq, asked, onLink, onForget, onSubmit, busy, ready = true, label, second, error, outcome }: SlipProps) {
  const [scan, setScan] = useState(false);
  const known = !!friend && to === friend.address, locked = busy || !!outcome, unit = asked?.asset ?? "XLM", fixed = locked || !!asked?.req.amount;
  const send = (e: FormEvent) => (e.preventDefault(), onSubmit());
  const typed = (text: string) => (isLink(text) ? onLink(text) : onTo(text.trim()));
  const forget = !locked && <button type="button" className="slip-x" onClick={onForget} aria-label="Forget this payment link">{Icons.cross}</button>;
  return (
    <form className="slip" onSubmit={send}>
      {asked?.req.msg && <p className="slip-msg">{asked.req.msg}</p>}
      <label className="slip-amount">
        <span className="sr">Amount in {unit}</span>
        <input value={amount} onChange={(e) => onAmount(e.target.value.replace(/[^\d.]/g, ""))} placeholder="0" inputMode="decimal" autoComplete="off" required pattern="\d+(\.\d{1,7})?" readOnly={fixed} style={{ "--fit": Math.min(1, 4.4 / Math.max(1, amount.length + (unit.length > 3 ? 0.6 : 0))) } as React.CSSProperties} />
        <b>{unit}</b>
      </label>
      <div className="slip-to">
        <span id="slip-to">To</span>
        {asked?.shop ? (
          <span className="slip-shop" title={asked.to}><i>{Icons.check}</i>{asked.shop.domain}{forget}</span>
        ) : asked ? (
          <span className="slip-shop bare" title={asked.to}>{shortAddr(asked.req.destination)}{forget}</span>
        ) : known ? (
          <button type="button" className="slip-who" onClick={() => onTo("")} disabled={locked || pinned} title={to} aria-label={pinned ? friend!.name : `${friend!.name}, change`}><i>{friend!.name[0]}</i>{friend!.name}{!locked && !pinned && Icons.cross}</button>
        ) : (
          <>
            <input aria-labelledby="slip-to" value={to} onChange={(e) => typed(e.target.value)} placeholder="Address or pay link" spellCheck={false} autoComplete="off" required pattern="[GC][A-Z2-7]{55}|M[A-Z2-7]{68}" readOnly={locked} />
            {friend && !locked && !to && <button type="button" className="slip-who" onClick={() => onTo(friend.address)} title={friend.address}><i>{friend.name[0]}</i>{friend.name}</button>}
            {to.length === 56 && <span className="sr">{shortAddr(to)}</span>}
          </>
        )}
        {!locked && !asked && !pinned && <button type="button" className="slip-scan" onClick={() => setScan(true)} aria-label="Scan a payment code">{Icons.scan}</button>}
      </div>
      {signs}
      {pq}
      {asked && (
        <dl className="slip-facts">
          {asked.req.memo && <div><dt>Memo</dt><dd>{asked.req.memo.value}</dd></div>}
          {asked.swap !== undefined && <div><dt>From you</dt><dd>{fmtXlm(asked.swap)} XLM</dd></div>}
          {!asked.shop ? <div className="warn"><dt>Who asks</dt><dd>Nobody signed it</dd></div>
            : asked.shop.met === "changed" ? <div className="warn"><dt>Its key</dt><dd>Changed since last time</dd></div>
            : asked.shop.met === "new" ? <div><dt>You paid it</dt><dd>Never before</dd></div> : null}
        </dl>
      )}
      {error && <p className="note-err" role="alert">{error}</p>}
      <div className={"slip-end" + (second && !outcome ? " two" : "")} aria-live="polite">
        {outcome ?? <button className="btn primary big" disabled={busy || !ready}>{label}</button>}
        {second && !outcome && <button type="button" className="btn on-deck big" disabled={busy || !ready} onClick={(e) => (!second.checks || e.currentTarget.form!.reportValidity()) && second.run()}>{second.label}</button>}
      </div>
      {scan && <Suspense fallback={null}><Scan onLink={(text) => (setScan(false), typed(text))} onClose={() => setScan(false)} /></Suspense>}
    </form>
  );
}

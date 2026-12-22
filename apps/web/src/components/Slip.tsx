// A transfer slip: how much, to whom, and what became of it. Used for the Orak in this browser and for one on USB.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import type { FormEvent, ReactNode } from "react";
import { Icons } from "./kit";
import { shortAddr } from "../data";
import "./slip.css";

export interface SlipProps {
  to: string;
  amount: string;
  onTo: (to: string) => void;
  onAmount: (a: string) => void;
  /** a known address, offered as one tap */
  friend?: { name: string; address: string };
  onSubmit: () => void;
  /** the request is out of the laptop's hands */
  busy?: boolean;
  ready?: boolean;
  label: string;
  error?: string | null;
  /** what became of it, in place of the button */
  outcome?: ReactNode;
}
export function Slip({ to, amount, onTo, onAmount, friend, onSubmit, busy, ready = true, label, error, outcome }: SlipProps) {
  const known = !!friend && to === friend.address, locked = busy || !!outcome;
  const send = (e: FormEvent) => (e.preventDefault(), onSubmit());
  return (
    <form className="slip" onSubmit={send}>
      <label className="slip-amount">
        <span className="sr">Amount in XLM</span>
        <input value={amount} onChange={(e) => onAmount(e.target.value.replace(/[^\d.]/g, ""))} placeholder="0" inputMode="decimal" autoComplete="off" required pattern="\d+(\.\d{1,7})?" readOnly={locked} style={{ "--fit": Math.min(1, 4.4 / Math.max(1, amount.length)) } as React.CSSProperties} />
        <b>XLM</b>
      </label>
      <div className="slip-to">
        <span id="slip-to">To</span>
        {known ? (
          <button type="button" className="slip-who" onClick={() => onTo("")} disabled={locked} title={to} aria-label={`${friend!.name}, change`}><i>{friend!.name[0]}</i>{friend!.name}{!locked && Icons.cross}</button>
        ) : (
          <>
            <input aria-labelledby="slip-to" value={to} onChange={(e) => onTo(e.target.value.trim())} placeholder="G… or C… address" spellCheck={false} autoComplete="off" required pattern="[GC][A-Z2-7]{55}" readOnly={locked} />
            {friend && !locked && !to && <button type="button" className="slip-who" onClick={() => onTo(friend.address)} title={friend.address}><i>{friend.name[0]}</i>{friend.name}</button>}
            {to.length === 56 && <span className="sr">{shortAddr(to)}</span>}
          </>
        )}
      </div>
      {error && <p className="note-err" role="alert">{error}</p>}
      <div className="slip-end" aria-live="polite">
        {outcome ?? <button className="btn primary big" disabled={busy || !ready}>{label}</button>}
      </div>
    </form>
  );
}

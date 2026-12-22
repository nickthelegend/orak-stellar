// The slip for an agent's allowance: how much each time, how much a day, the one address it may pay, and whose key it is.
// The same slip once it is set: what is left today. Used for the Orak in this browser and for one on USB.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useState, type FormEvent, type ReactNode } from "react";
import type { AccountInfo } from "../live";
import { Icons } from "./kit";
import { fmtLeft, fmtXlm, shortAddr } from "../data";
import "./slip.css";

export interface AllowDraft { to: string; each: string; day: string; asset: "XLM" | "USDC"; key: string }
interface Known { name: string; address: string }
const number = (v: string) => v.replace(/[^\d.]/g, "");
const fit = (n: string, unit: string) => ({ "--fit": Math.min(1, 4.4 / Math.max(1, n.length + (unit.length > 3 ? 0.6 : 0))) }) as React.CSSProperties;

/** An address somebody types, or one tap on a known one. */
function Who({ id, label, value, known, locked, onChange, pattern }: { id: string; label: string; value: string; known?: Known; locked: boolean; onChange: (v: string) => void; pattern: string }) {
  const isKnown = !!known && value === known.address;
  return (
    <div className="slip-to">
      <span id={id}>{label}</span>
      {isKnown ? (
        <button type="button" className="slip-who" onClick={() => onChange("")} disabled={locked} title={value} aria-label={`${label} ${known.name}, change`}><i>{known.name[0]}</i>{known.name}{!locked && Icons.cross}</button>
      ) : (
        <>
          <input aria-labelledby={id} value={value} onChange={(e) => onChange(e.target.value.trim())} placeholder="Address" spellCheck={false} autoComplete="off" required pattern={pattern} readOnly={locked} />
          {known && !locked && !value && <button type="button" className="slip-who" onClick={() => onChange(known.address)} title={known.address}><i>{known.name[0]}</i>{known.name}</button>}
        </>
      )}
    </div>
  );
}

export function AllowForm({ draft, set, friend, agent, onSubmit, busy, ready = true, label, error, outcome }: {
  draft: AllowDraft; set: (p: Partial<AllowDraft>) => void; friend?: Known; agent?: Known; onSubmit: () => void; busy?: boolean; ready?: boolean; label: string; error?: ReactNode; outcome?: ReactNode;
}) {
  const locked = !!busy || !!outcome, other = draft.asset === "XLM" ? "USDC" : "XLM";
  const send = (e: FormEvent) => (e.preventDefault(), onSubmit());
  return (
    <form className="slip" onSubmit={send}>
      <p className="slip-msg">Each time, up to</p>
      <label className="slip-amount">
        <span className="sr">The most for one payment, in {draft.asset}</span>
        <input value={draft.each} onChange={(e) => set({ each: number(e.target.value) })} placeholder="0" inputMode="decimal" autoComplete="off" required pattern="\d+(\.\d{1,7})?" readOnly={locked} style={fit(draft.each, draft.asset)} />
        <button type="button" className="slip-unit" onClick={() => set({ asset: other })} disabled={locked} aria-label={`${draft.asset}, change to ${other}`}>{draft.asset}{!locked && Icons.swap}</button>
      </label>
      <label className="slip-to">
        <span>A day</span>
        <input className="slip-n" value={draft.day} onChange={(e) => set({ day: number(e.target.value) })} placeholder="0" inputMode="decimal" autoComplete="off" required pattern="\d+(\.\d{1,7})?" readOnly={locked} />
        <b className="slip-of">{draft.asset}</b>
      </label>
      <Who id="allow-to" label="Only to" value={draft.to} known={friend} locked={locked} onChange={(to) => set({ to })} pattern="[GC][A-Z2-7]{55}" />
      <Who id="allow-key" label="Agent" value={draft.key} known={agent} locked={locked} onChange={(key) => set({ key })} pattern="G[A-Z2-7]{55}" />
      {error && <p className="note-err" role="alert">{error}</p>}
      <div className="slip-end" aria-live="polite">{outcome ?? <button className="btn primary big" disabled={busy || !ready}>{label}</button>}</div>
    </form>
  );
}

/** An allowance that is set. `onPay`: this browser is the agent, so it can spend some of it by itself. */
export function AllowSet({ info, friend, mine, onPay, onOff, busy, ready = true, says, error, outcome }: {
  info: AccountInfo; friend?: Known; mine?: boolean; onPay?: (amount: string) => void; onOff: () => void; busy?: boolean; ready?: boolean; says?: string; error?: ReactNode; outcome?: ReactNode;
}) {
  const a = info.agent!, left = Math.max(0, a.perDay - info.spentToday.agent), shown = fmtLeft(left);
  const [amount, setAmount] = useState("1");
  const name = (x: string) => (x === friend?.address ? friend.name : shortAddr(x));
  const pay = (e: FormEvent) => (e.preventDefault(), onPay?.(amount));
  return (
    <form className="slip" onSubmit={pay}>
      <p className="slip-msg">Left today</p>
      <div className="slip-amount"><strong title={`${fmtXlm(left)} ${a.asset}`} style={fit(shown, a.asset)}>{shown}</strong><b>{a.asset}</b></div>
      <dl className="slip-facts first">
        <div><dt>A day</dt><dd>{fmtXlm(a.perDay)} {a.asset}</dd></div>
        <div><dt>Each time</dt><dd>{fmtXlm(a.perPayment)} {a.asset}</dd></div>
        <div><dt>Only to</dt><dd title={a.recipients.join(", ")}>{a.recipients.length > 1 ? `${a.recipients.length} addresses` : name(a.recipients[0])}</dd></div>
      </dl>
      {onPay && mine && (
        <label className="slip-to">
          <span>Agent pays</span>
          <input className="slip-n" value={amount} onChange={(e) => setAmount(number(e.target.value))} placeholder="0" inputMode="decimal" autoComplete="off" required pattern="\d+(\.\d{1,7})?" readOnly={busy || !!outcome} />
          <b className="slip-of">{a.asset}</b>
        </label>
      )}
      {error && <p className="note-err" role="alert">{error}</p>}
      <div className="slip-end two" aria-live="polite">
        {outcome ?? <>
          {onPay && mine && <button className="btn primary big" disabled={busy || !ready}>{says ?? "Let it pay"}</button>}
          {!(busy && mine) && <button type="button" className={"btn big" + (onPay && mine ? "" : " primary")} onClick={onOff} disabled={busy || !ready}>{!mine && says ? says : "Turn it off"}</button>}
        </>}
      </div>
    </form>
  );
}

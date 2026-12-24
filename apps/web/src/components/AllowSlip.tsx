// The slip for an agent's allowance: how much each time, how much a day, the one address it may pay, and whose key it is.
// The same slip once it is set: what is left today. Used for the Orak in this browser and for one on USB.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { AccountInfo } from "../live";
import { Icons } from "./kit";
import { fmtLeft, fmtXlm, shortAddr } from "../data";
import "./slip.css";

export interface AllowDraft { to: string; each: string; day: string; asset: "XLM" | "USDC"; key: string }
/** An address with a name, and what choosing it fills in. */
export interface Known { name: string; address: string; fills?: Partial<AllowDraft> }
const number = (v: string) => v.replace(/[^\d.]/g, "");
export const fit = (n: string, unit: string) => ({ "--fit": Math.min(1, 4.4 / Math.max(1, n.length + (unit.length > 3 ? 0.6 : 0))) }) as React.CSSProperties;

/** Until the chain has said what is there: the slip's own lines, empty. Guessing would show somebody the wrong form. */
export const SlipWait = ({ error }: { error?: ReactNode }) => (
  <div className="slip slip-wait" aria-busy={!error}>
    <div className="slip-amount"><strong>{!error && <i className="skeleton" />}</strong></div>
    <div className="slip-facts first">{[96, 72, 84].map((w) => <div key={w}><i className="skeleton" style={{ width: w }} /></div>)}</div>
    {error ? <p className="note-err" role="alert">{error}</p> : <span className="sr" role="status">Reading your account</span>}
  </div>
);

/** An address somebody types, or one tap on a known one. */
function Who({ id, label, value, known, locked, onChange, pattern }: { id: string; label: string; value: string; known: Known[]; locked: boolean; onChange: (v: string, k?: Known) => void; pattern: string }) {
  const is = known.find((k) => k.address === value);
  return (
    <div className="slip-to">
      <span id={id}>{label}</span>
      {is ? (
        <button type="button" className="slip-who" onClick={() => onChange("")} disabled={locked} title={value} aria-label={`${label} ${is.name}, change`}><i>{is.name[0]}</i>{is.name}{!locked && Icons.cross}</button>
      ) : (
        <>
          <input aria-labelledby={id} value={value} onChange={(e) => onChange(e.target.value.trim())} placeholder="Address" spellCheck={false} autoComplete="off" required pattern={pattern} readOnly={locked} />
          {!locked && !value && known.map((k) => <button key={k.address} type="button" className="slip-who" onClick={() => onChange(k.address, k)} title={k.address}><i>{k.name[0]}</i>{k.name}</button>)}
        </>
      )}
    </div>
  );
}

export function AllowForm({ draft, set, friends, agent, onSubmit, busy, ready = true, label, error, outcome }: {
  draft: AllowDraft; set: (p: Partial<AllowDraft>) => void; friends: Known[]; agent?: Known; onSubmit: () => void; busy?: boolean; ready?: boolean; label: string; error?: ReactNode; outcome?: ReactNode;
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
      <Who id="allow-to" label="Only to" value={draft.to} known={friends} locked={locked} onChange={(to, k) => set({ to, ...k?.fills })} pattern="[GC][A-Z2-7]{55}" />
      <Who id="allow-key" label="Agent" value={draft.key} known={agent ? [agent] : []} locked={locked} onChange={(key) => set({ key })} pattern="G[A-Z2-7]{55}" />
      {error && <p className="note-err" role="alert">{error}</p>}
      <div className="slip-end" aria-live="polite">{outcome ?? <button className="btn primary big" disabled={busy || !ready}>{label}</button>}</div>
    </form>
  );
}

/** An allowance that is set. `onPay`: this browser is the agent, so it can spend some of it by itself. */
export function AllowSet({ info, friends, mine, works, onPay, onOff, busy, ready = true, says, error, outcome }: {
  info: AccountInfo; friends: Known[]; mine?: boolean; /** it buys something by itself: where to give it a task */ works?: string; onPay?: (amount: string) => void; onOff: () => void; busy?: boolean; ready?: boolean; says?: string; error?: ReactNode; outcome?: ReactNode;
}) {
  const a = info.agent!, left = Math.max(0, a.perDay - info.spentToday.agent), shown = fmtLeft(left);
  const [amount, setAmount] = useState("1");
  const name = (x: string) => friends.find((k) => k.address === x)?.name ?? shortAddr(x), hand = !!onPay && !!mine && !works;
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
      {hand && (
        <label className="slip-to">
          <span>Agent pays</span>
          <input className="slip-n" value={amount} onChange={(e) => setAmount(number(e.target.value))} placeholder="0" inputMode="decimal" autoComplete="off" required pattern="\d+(\.\d{1,7})?" readOnly={busy || !!outcome} />
          <b className="slip-of">{a.asset}</b>
        </label>
      )}
      {error && <p className="note-err" role="alert">{error}</p>}
      <div className="slip-end two" aria-live="polite">
        {outcome ?? <>
          {works && mine && <Link to={works} className="btn primary big">Give it a task</Link>}
          {hand && <button className="btn primary big" disabled={busy || !ready}>{says ?? "Let it pay"}</button>}
          {!(busy && mine) && <button type="button" className={"btn big" + (mine && (hand || works) ? "" : " primary")} onClick={onOff} disabled={busy || !ready}>{!mine && says ? says : "Turn it off"}</button>}
        </>}
      </div>
    </form>
  );
}

// Whatever an Orak is asked for happens the same way: you write it down on the table, the phone rings, opens and reads it back,
// you hold, and both keys fill beside it. Sending, an agent's allowance and the treasury each bring their own words.
// With a real Orak the phone that rings is the one in your hand. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Address } from "../call/Address";
import { CallKeys } from "../call/keys";
import { Pair } from "../call/Pair";
import { Tape } from "../call/Tape";
import { useCall } from "../call/useCall";
import { feeXlm } from "../components/kit";
import { AnimatePresence, m } from "../components/motion";
import { drawn, type Device } from "../orak/device";
import { useKeys } from "../orak/Keys";
import { OnChain } from "../orak/Stage";
import { clearRun, useOrak, why } from "../orak/store";
import type { Call } from "../table/Table";

export type OnCall = (call: Call, pick?: () => void) => void;
export interface AskProps {
  onCall: OnCall;
  /** whose hold it takes right now */
  front: Device | null | undefined;
  /** it wants its PIN first */
  locked?: boolean;
  chip?: string;
  /** it is busy with something of its own, like making its keys: open, with these words beside it */
  own?: { says: string; name: string; what: string; todo: string } | null;
  /** at rest: what you ask for. `pick` opens the phone */
  slip: (pick: () => void) => ReactNode;
  /** what was asked, beside the phone: large, and one line under it */
  sum: [big: ReactNode, line: ReactNode, address?: string];
  /** who asked */
  by?: string;
  /** what to compare it with */
  same?: string;
  /** who has held for it already, when it takes more than one */
  crew?: ReactNode;
  /** what became of it, in words */
  end: { landed: string; refused?: string; stopped?: string; line?: ReactNode; go: ReactNode; /** the two signatures aren't what matters */ plain?: boolean };
}
export const RISE = { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -10 }, transition: { duration: 0.4, ease: [0.2, 0.7, 0.2, 1] } } as const;
/** How high the words at rest are, so that in a tall window the phone lies above them; with the bar at the foot. */
export function useTall(): [(el: HTMLElement | null) => void, room: number] {
  const [room, setRoom] = useState(424), ro = useRef<ResizeObserver>(undefined);
  const seen = useCallback((el: HTMLElement | null) => {
    ro.current?.disconnect();
    if (el) (ro.current = new ResizeObserver(() => setRoom(el.offsetHeight + 106))).observe(el);
  }, []);
  return [seen, room];
}
/** What the words of a call need under the phone, in a tall window. */
const ROOM = { call: 236, own: 236, sending: 236, done: 376, landed: 448, fee: 376 };

export function Ask({ onCall, front, locked, chip, own, slip, sum: [big, line, address], by = "You asked for", same = "Same on the phone?", crew, end }: AskProps) {
  const [slipped, room] = useTall();
  const o = useOrak(), r = o.run, soft = drawn(front);
  const { call, up, pick } = useCall(r, front), looks = useKeys(front ?? null, r), lie = !!r?.review?.mismatch, pair = !locked && !lie;
  const busy = !!r && ["asking", "review", "signed", "sent"].includes(r.phase), rose = o.feeAsk;
  const over = !up && !busy && !!r && ["landed", "stopped", "refused"].includes(r.phase);
  const at = rose ? "fee" : own ? "own" : over ? "done" : up || r?.phase === "review" ? "call" : busy ? "sending" : "slip";
  const tape = !end.plain && r?.phase === "landed" && r.tx && r.made, open = up || !!own;
  useEffect(() => () => (onCall({ at: "still" }), void clearRun()), []);
  useEffect(
    () => onCall({ ...call, ...(own && { at: "open" as const, lamp: "ask" as const, says: own.says }), chip: chip ?? (soft ? "Software" : undefined), room: [84, at === "slip" ? room : ROOM[at === "done" && tape ? "landed" : at]] }, !own && call.at === "ringing" && soft ? pick : undefined),
    [call.at, call.lamp, call.dev, call.says, call.end, chip, at, room, !!tape, own?.says],
  );
  return (
    <>
      <AnimatePresence mode="wait" initial={false}>
        {at === "fee" ? (
          <m.div key="fee" className="desk-type" role="alertdialog" aria-labelledby="fee-h" {...RISE}>
            <h1 id="fee-h">{feeXlm(rose!.xlm)} XLM fee</h1>
            {rose!.was !== undefined && <p>It was {feeXlm(rose!.was)}.</p>}
            <div className="desk-go"><button type="button" className="btn primary big" onClick={() => rose!.answer(true)}>Pay it</button><button type="button" className="btn on-deck big" onClick={() => rose!.answer(false)}>Stop</button></div>
          </m.div>
        ) : at === "own" ? (
          <m.div key={own!.name} className="claim" {...RISE} aria-live="polite">
            <strong className="word">{own!.name}</strong>
            <b>{own!.what}</b>
            <h2>{own!.todo}</h2>
          </m.div>
        ) : at === "done" ? (
          <m.div key="done" className={`desk-type done ${r!.phase}`} {...RISE} role="status">
            <h1 title={r!.error && why(r!.error)}>{r!.phase === "landed" ? end.landed : r!.phase === "refused" ? end.refused ?? "Refused on chain." : end.stopped ?? "Nothing signed."}</h1>
            {r!.phase !== "stopped" && (end.line || r!.tx?.fee !== undefined) && <p>{end.line}{r!.phase === "landed" && r!.tx?.fee !== undefined && <span>{end.line && " · "}fee {feeXlm(r!.tx.fee)}</span>}</p>}
            <div className="desk-go">{end.go}{r!.tx && !tape && <OnChain tx={r!.tx} />}</div>
            {tape && <Tape ed={tape.ed} pq={tape.pq} says={<OnChain tx={r!.tx!}>ML-DSA-65 on chain</OnChain>} />}
          </m.div>
        ) : at === "call" || at === "sending" ? (
          <m.div key="call" className={"claim" + (at === "call" && pair ? " paired" : "")} {...RISE} aria-live="polite">
            <span>{at === "sending" ? (r!.phase !== "asking" ? "Sending" : by === "You asked for" ? "Asking your Orak" : by) : r?.of ? `${by}, ${r.of[0]} of 2` : by}</span>
            <strong>{big}</strong>
            {line && <b title={address}>{line}</b>}
            {at === "call" && crew}
            {at === "call" && address && <Address of={address} />}
            {at === "call" && <h2>{lie ? "The phone read something else." : soft ? (busy && r?.phase !== "review" ? "Signed twice." : same) : "Same on your Orak?"}</h2>}
            {at === "sending" && <i className="run" aria-hidden="true" />}
          </m.div>
        ) : (
          <m.div key="slip" ref={slipped} className="desk-slip" {...RISE}>{slip(pick)}</m.div>
        )}
      </AnimatePresence>
      {(open || (!soft && r?.phase === "review")) && (
        <m.div className="beside" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: r?.phase === "review" || own ? 0.6 : 0, duration: 0.3 }}>
          {locked ? <p className="desk-pin">Type your PIN on the phone.</p>
          : own ? <CallKeys dev={front ?? null} hold="I wrote them" hang="Cancel" />
          : <>{pair && <Pair looks={looks} />}<div className="answer" data-said={r && r.phase !== "review" ? "" : undefined}><CallKeys dev={front ?? null} lie={lie} /></div></>}
        </m.div>
      )}
    </>
  );
}

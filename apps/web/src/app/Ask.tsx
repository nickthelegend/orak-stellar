// Whatever an Orak is asked for happens the same way: you write it down on the table, the phone rings, opens and reads it back,
// you hold, and both keys fill beside it. Sending, an agent's allowance and the treasury each bring their own words.
// With a real Orak the phone that rings is the one in your hand. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { MuxedAccount } from "@stellar/stellar-sdk";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Address } from "../call/Address";
import { CallKeys, CallTyping } from "../call/keys";
import { Pair } from "../call/Pair";
import { Tape } from "../call/Tape";
import { useCall } from "../call/useCall";
import { Big } from "../components/Big";
import { feeXlm } from "../components/kit";
import { Later, Turns, m } from "../components/motion";
import { drawn, type Device } from "../orak/device";
import { useKeys } from "../orak/Keys";
import { OnChain } from "../orak/Stage";
import { clearRun, useOrak, why } from "../orak/store";
import { DEMO, RENDER, YOURS, type Call } from "../table/Table";
import type { Room } from "../table/scene";
import { SHORT, useMedia, useTall } from "../table/useTall";

/** As the Orak shows it: an address that carries a number (M…) is the account itself, and that number beside it. */
export const asShown = (to: string) => {
  if (!to.startsWith("M")) return { to };
  const m = MuxedAccount.fromAddress(to, "0");
  return { to: m.baseAccount().accountId(), memo: m.id() };
};

export type OnCall = (call: Call, pick?: () => void) => void;
export interface AskProps {
  onCall: OnCall;
  /** whose hold it takes right now */
  front: Device | null | undefined;
  /** it wants its PIN first */
  locked?: boolean;
  chip?: string;
  /** it is busy with something of its own, like making its keys: open, with these words beside it */
  own?: { says: string; name: string; what: ReactNode; todo: string; /** what its two keys do */ hold?: string; hang?: string; /** this is typed on it instead */ typed?: string } | null;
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
  end: { landed: string; refused?: string; stopped?: string; line?: ReactNode; go: ReactNode; /** the two signatures aren't what matters */ plain?: boolean; /** what the two are, when they are not simply yours */ tape?: { first?: string; says?: string; bad?: [boolean, boolean] }; /** a refusal is what you hoped for */ win?: boolean };
  /** once it has landed the words at rest go on, instead of a last word of its own */
  through?: boolean;
  /** the slip doesn't know yet what is there: what follows comes in as its own words */
  waits?: boolean;
  /** beside what was asked, while it is on its way without the phone */
  mid?: ReactNode;
  /** in a tall window: where the phone may begin, and what the words leave free under them */
  edge?: [top: number, foot: number];
}
/** Words go faster than they come: the phone needs their place. */
export const RISE = { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -10, transition: { duration: 0.16 } }, transition: { duration: 0.4, ease: [0.2, 0.7, 0.2, 1] } } as const;
/** What the words of a call need under the phone, in a tall window; a form and a result are measured. */
const ROOM = { call: 236, own: 236, sending: 236, fee: 376 };

export function Ask({ onCall, front, locked, chip, own, slip, sum: [big, line, address], by = "You asked for", same = "Same on the phone?", crew, end, through, waits, mid, edge: [top, foot] = [104, 106] }: AskProps) {
  const [slipped, room] = useTall(foot), short = useMedia(SHORT);
  const o = useOrak(), r = o.run, soft = drawn(front);
  const { call, up, pick } = useCall(r, front), looks = useKeys(front ?? null, r), lie = !!r?.review?.mismatch, pair = !!soft && !locked && !lie; // the two keys fill beside the open phone; one in your hand stays shut here
  const busy = !!r && ["asking", "review", "signed", "sent"].includes(r.phase), rose = o.feeAsk;
  const over = !up && !busy && !!r && ["landed", "stopped", "refused"].includes(r.phase) && !(through && r.phase === "landed");
  const at = rose ? "fee" : own ? "own" : over ? "done" : up || r?.phase === "review" ? "call" : busy ? "sending" : "slip";
  const reads = address ? asShown(address) : null;
  const tape = !end.plain && (r?.phase === "landed" || r?.phase === "refused") && r.tx && r.made, open = up || !!own, mine = soft || !front; // its own screen is here to be read
  useEffect(() => () => (onCall({ at: "still" }), void clearRun()), []);
  // it rings: whoever had scrolled away from it sees it
  const rings = open || busy, came = useRef(false); // the phone makes room first, then its words come
  useEffect(() => void (came.current = true), []);
  useEffect(() => {
    if (rings && scrollY) scrollTo(0, 0);
  }, [rings]);
  // the phone grows only once the words at rest have left their place
  const rest = at === "slip" || at === "done", [left, setLeft] = useState(!rest), want: Room = at === "call" || at === "own" ? [top, short ? 228 : ROOM[at]] : [top, at === "slip" ? room : at === "done" ? room + 18 : ROOM[at as "fee"] + foot - 106], place = useRef(want);
  const phone = front?.kind === "phone" || (!front && !!o.usb.phone && o.real), dark = phone && !!front?.away;
  const label = chip ?? (phone ? YOURS : soft || !o.real ? DEMO : RENDER), says = useRef(label); // a longer one waits for its room
  if (rest || left) (place.current = want), (says.current = label);
  useEffect(() => void (rest && setLeft(false)), [rest]);
  useEffect(
    () => onCall({ ...call, ...(own && mine && { at: "open" as const, lamp: "ask" as const, says: own.says }), chip: says.current, room: place.current }, !own && call.at === "ringing" && soft ? pick : undefined),
    [call.at, call.lamp, call.dev, call.says, call.end, label, at, room, left, short, own?.says, top, foot],
  );
  return (
    <>
      <Turns onExitComplete={() => setLeft(!rest)}>
        {at === "fee" ? (
          <m.div key="fee" className="desk-type" role="alertdialog" aria-labelledby="fee-h" {...RISE}>
            <h1 id="fee-h">{feeXlm(rose!.xlm)} XLM fee</h1>
            {rose!.was !== undefined && <p>It was {feeXlm(rose!.was)}.</p>}
            <div className="desk-go"><button type="button" className="btn primary big" onClick={() => rose!.answer(true)}>Pay it</button><button type="button" className="btn on-deck big" onClick={() => rose!.answer(false)}>Stop</button></div>
          </m.div>
        ) : at === "own" ? (
          <m.div key={own!.name} className="claim" {...RISE} aria-live="polite">
            <strong className="word" role="heading" aria-level={1}>{own!.name}</strong>
            <b>{own!.what}</b>
            <h2>{dark ? "Wake your phone." : own!.todo}</h2>
          </m.div>
        ) : at === "done" ? (
          <m.div key="done" ref={slipped} className={`desk-type done ${r!.phase}${end.win ? " win" : ""}`} {...RISE} role="status">
            <h1 title={r!.error && why(r!.error)}>{r!.phase === "landed" ? end.landed : r!.phase === "refused" ? end.refused ?? "Refused on chain." : end.stopped ?? "Nothing signed."}</h1>
            {r!.phase !== "stopped" && (end.line || r!.tx?.fee !== undefined) && <p>{end.line}{r!.phase === "landed" && r!.tx?.fee !== undefined && <span>{end.line && " · "}fee {feeXlm(r!.tx.fee)} XLM</span>}</p>}
            <div className="desk-go">{end.go}{r!.tx && !tape && <OnChain tx={r!.tx} />}</div>
            {tape && <Tape ed={tape.ed} pq={tape.pq} first={end.tape?.first} bad={end.tape?.bad} says={<OnChain tx={r!.tx!}>{end.tape?.says ?? `${r!.pq === "falcon-512" ? "Falcon-512" : "ML-DSA-65"} on chain`}</OnChain>} />}
          </m.div>
        ) : at === "call" || at === "sending" ? (
          <m.div key="call" className={"claim" + (at === "call" && pair ? " paired" : "")} {...RISE} aria-live="polite">
            <span>{at === "sending" ? (o.toppingUp ? "Getting more test XLM" : r!.phase !== "asking" ? "Sending" : by === "You asked for" ? "Asking your Orak" : by) : r?.of ? `${by}, ${r.of[0]} of 2` : by}</span>
            <Big>{big}</Big>
            {line && <b title={address}>{line}</b>}
            {at === "call" && crew}
            {at === "call" && reads?.memo && <span className="memo">Memo {reads.memo}</span>}
            {at === "call" && reads && <Address of={reads.to} />}
            {at === "call" && <h2>{dark ? "Wake your phone." : lie ? "The phone read something else." : soft ? (busy && r?.phase !== "review" ? "Signed twice." : same) : phone ? "Same on your phone?" : "Same on your Orak?"}</h2>}
            {at === "sending" && mid}
            {at === "sending" && <i className="run" aria-hidden="true" />}
          </m.div>
        ) : (
          <m.div key={waits ? "waits" : "slip"} ref={slipped} className="desk-slip" {...RISE} transition={{ ...RISE.transition, delay: came.current ? 0.12 : 0.3 }}>{slip(pick)}</m.div>
        )}
      </Turns>
      {(open || (!soft && r?.phase === "review")) && (
        <Later>
          <m.div className={"beside" + (mine ? "" : " shut")} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: r?.phase === "review" || own ? 0.6 : 0, duration: 0.3 }}>
            {locked ? <CallTyping dev={front ?? null}>Type your PIN on the phone.</CallTyping>
            : own?.typed ? <CallTyping dev={front ?? null}>{own.typed}</CallTyping>
            : own ? <CallKeys dev={front ?? null} hold={own.hold ?? "I wrote them"} hang={own.hang ?? "Cancel"} />
            : <>{pair && <Pair looks={looks} />}<div className="answer" data-said={r && r.phase !== "review" ? "" : undefined}><CallKeys dev={front ?? null} lie={lie} /></div></>}
          </m.div>
        </Later>
      )}
    </>
  );
}

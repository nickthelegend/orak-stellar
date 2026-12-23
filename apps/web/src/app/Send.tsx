// Send from your account. The slip is the laptop; asking makes the phone on the table ring, it opens, you read what it read, and
// hold. With a real Orak the phone that rings is the one in your hand. `team`: from the treasury, where any two of three hold, one
// after the other. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useState } from "react";
import { Address } from "../call/Address";
import { CallKeys } from "../call/keys";
import { Pair } from "../call/Pair";
import { Tape } from "../call/Tape";
import { useCall } from "../call/useCall";
import { feeXlm } from "../components/kit";
import { AnimatePresence, m } from "../components/motion";
import { remember, usePayLink } from "../components/pay-link";
import { Slip } from "../components/Slip";
import { fmtXlm, shortAddr } from "../data";
import { drawn } from "../orak/device";
import { useKeys } from "../orak/Keys";
import { Cost, OnChain } from "../orak/Stage";
import { ALICE, boot, clearRun, oraks, pay, price, useOrak, why } from "../orak/store";
import type { Call } from "../table/Table";

const RISE = { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -10 }, transition: { duration: 0.4, ease: [0.2, 0.7, 0.2, 1] } } as const;

/** What the words need under the phone, in a tall window. */
const ROOM = { slip: 424, call: 236, sending: 236, done: 376, landed: 448, fee: 376 };

export default function Send({ team, onCall }: { team?: boolean; onCall: (call: Call, pick?: () => void) => void }) {
  const o = useOrak();
  const held = oraks(), have = [0, 1, 2].filter((i) => held[i]?.keys);
  const [picked, setPicked] = useState<number[]>([]);
  const two = [...(picked.length === 2 ? picked : have.slice(0, 2))].sort();
  const info = team ? o.treasuryInfo : o.info;
  const [to, setTo] = useState(ALICE);
  const [amount, setAmount] = useState("10");
  const [err, setErr] = useState<string | null>(null);
  const link = usePayLink(), asked = link.asked;
  const [swap, setSwap] = useState<number>();
  const locked = team ? held.find((d, i) => two.includes(i) && d?.locked) : o.device?.locked ? o.device : undefined;
  const front = locked ?? (team ? held[o.run?.on ?? two[0] ?? 0] : o.device);
  const r = o.run, soft = drawn(front);
  const { call, up, pick } = useCall(r, front), looks = useKeys(front, r), pair = !locked && !r?.review?.mismatch;
  useEffect(() => {
    void boot();
    return () => (onCall({ at: "still" }), void clearRun());
  }, []);
  useEffect(() => {
    if (link.error) setTo(""), setAmount(""); // never the slip's own 10 XLM to Alice in place of what a bad link asked for
    if (!asked) return;
    setTo(asked.to);
    setAmount(asked.req.amount ?? "");
  }, [asked, link.error]);
  // a shop that wants USDC: what it takes in XLM, before anybody presses anything
  useEffect(() => {
    let on = true;
    setSwap(undefined);
    setErr(null);
    if (asked?.asset === "USDC" && o.account && Number(amount) > 0) price(asked.to, amount, "USDC", team ? o.treasury : undefined).then((x) => on && setSwap(x), (x) => on && setErr((x as Error).message));
    return () => void (on = false);
  }, [asked, amount, o.account, o.treasury, team]);

  const forget = () => (link.clear(), setTo(""), setAmount(""));
  const busy = !!r && ["asking", "review", "signed", "sent"].includes(r.phase);
  const submit = () => {
    setErr(null);
    if (locked) return pick();
    pay(to, amount, asked?.shop?.domain ?? (to === ALICE ? "Alice" : undefined), asked?.asset, team ? two : undefined)
      .then((tx) => void (tx && asked && remember(asked)))
      .catch((x) => setErr((x as Error).message));
  };
  const again = () => (void clearRun(), asked && forget());
  const who = asked?.shop?.domain ?? (r?.to === ALICE ? "Alice" : r?.to ? shortAddr(r.to) : "");
  const rose = o.feeAsk, done = !up && !busy && !!r && ["landed", "stopped", "refused"].includes(r.phase);
  const at = rose ? "fee" : done ? "done" : up || r?.phase === "review" ? "call" : busy ? "sending" : "slip";
  const tape = r?.phase === "landed" && r.tx && r.made;
  const chip = !soft ? undefined : team ? `Orak ${held.indexOf(front) + 1}, software` : "Software";
  useEffect(() => onCall({ ...call, chip, room: [84, ROOM[at === "done" && tape ? "landed" : at]] }, call.at === "ringing" && soft ? pick : undefined), [call.at, call.lamp, call.dev, call.says, call.end, chip, at, !!tape]);
  const sum = <><strong>{r?.amount} <small>{r?.asset ?? "XLM"}</small></strong><b title={r?.to}>{r?.kind === "swap" ? r.title : `to ${who}`}</b></>;
  return (
    <>
      <AnimatePresence mode="wait" initial={false}>
        {at === "fee" ? (
          <m.div key="fee" className="desk-type" role="alertdialog" aria-labelledby="fee-h" {...RISE}>
            <h1 id="fee-h">{feeXlm(rose!.xlm)} XLM fee</h1>
            {rose!.was !== undefined && <p>It was {feeXlm(rose!.was)}.</p>}
            <div className="desk-go"><button type="button" className="btn primary big" onClick={() => rose!.answer(true)}>Pay it</button><button type="button" className="btn on-deck big" onClick={() => rose!.answer(false)}>Stop</button></div>
          </m.div>
        ) : at === "done" ? (
          <m.div key="done" className={`desk-type done ${r!.phase}`} {...RISE} role="status">
            <h1 title={r!.error && why(r!.error)}>{r!.phase === "landed" ? "Landed." : r!.phase === "refused" ? "Refused on chain." : team ? "Nothing sent." : "Nothing signed."}</h1>
            {r!.phase !== "stopped" && <p>{r!.amount} {r!.asset ?? "XLM"} to {who}{r!.phase === "landed" && r!.tx?.fee !== undefined && <span> · fee {feeXlm(r!.tx.fee)}</span>}</p>}
            <div className="desk-go"><button type="button" className="btn primary big" onClick={again}>Send another</button>{r!.tx && !tape && <OnChain tx={r!.tx} />}</div>
            {tape && <Tape ed={tape.ed} pq={tape.pq} says={<OnChain tx={r!.tx!}>ML-DSA-65 on chain</OnChain>} />}
          </m.div>
        ) : at === "call" || at === "sending" ? (
          <m.div key="call" className={"claim" + (at === "call" && pair ? " paired" : "")} {...RISE} aria-live="polite">
            <span>{at === "sending" ? (r!.phase === "asking" ? "Asking your Orak" : "Sending") : r?.of ? `You asked for, ${r.of[0]} of 2` : "You asked for"}</span>
            {sum}
            {at === "call" && r?.to && <Address of={r.to} />}
            {at === "call" && <h2>{r?.review?.mismatch ? "The phone read somebody else." : soft ? (busy && r?.phase !== "review" ? "Signed twice." : "Same on the phone?") : "Same on your Orak?"}</h2>}
            {at === "sending" && <i className="run" aria-hidden="true" />}
          </m.div>
        ) : (
          <m.div key="slip" className="desk-slip" {...RISE}>
            <Slip
              to={to}
              amount={amount}
              onTo={(t) => (link.error && link.clear(), setTo(t))}
              onAmount={setAmount}
              signs={team && (
                <div className="slip-to" role="group" aria-label="Which two sign">
                  <span>Who signs</span>
                  <span className="slip-two">{held.map((d, i) => <button key={i} type="button" aria-pressed={two.includes(i)} aria-label={`Orak ${i + 1}`} disabled={!d?.keys || two.includes(i)} onClick={() => setPicked([two[1], i])}>{i + 1}</button>)}</span>
                </div>
              )}
              friend={ALICE ? { name: "Alice", address: ALICE } : undefined}
              asked={asked && { ...asked, swap }}
              onLink={link.open}
              onForget={forget}
              onSubmit={submit}
              ready={!!locked || ((team ? two.length === 2 : !!o.device?.keys) && !link.reading && !(asked && err))}
              label={locked ? "Type your PIN" : o.usb.state === "gone" ? "Plug in your Orak" : !front?.keys ? "Starting the Orak" : link.reading ? "Reading the link" : swap ? "Swap, then pay" : team ? `Ask Oraks ${two.map((i) => i + 1).join(" and ")}` : "Ask the Orak"}
              error={link.error ?? err ?? o.bootError ?? (r?.phase === "error" ? <>{r.error}{r.tx && <> <OnChain tx={r.tx} /></>}</> : null)}
            />
            {o.toppingUp ? <Cost topping /> : info && <p className="fee">{fmtXlm(info.balanceXlm)} XLM to spend</p>}
          </m.div>
        )}
      </AnimatePresence>
      {(up || (!soft && r?.phase === "review")) && (
        <m.div className="beside" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: r?.phase === "review" ? 0.6 : 0, duration: 0.3 }}>
          {locked ? <p className="desk-pin">Type your PIN on the phone.</p> : <>{pair && <Pair looks={looks} />}<div className="answer" data-said={r && r.phase !== "review" ? "" : undefined}><CallKeys dev={front} lie={r?.review?.mismatch} /></div></>}
        </m.div>
      )}
    </>
  );
}

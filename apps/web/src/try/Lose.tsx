// Lose it: a passkey as the way back, a new Orak with keys of its own, a clock during which the old one can still say no, and then the
// account answers to the new one only. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Ask, type OnCall } from "../app/Ask";
import { Icons } from "../components/kit";
import { passkeysWork } from "../orak/passkey";
import { useScreen } from "../orak/phone/Phone";
import { Cost, OnChain } from "../orak/Stage";
import { ALICE, TIMELOCK, addPasskey, cancelSwap, clearRun, finishSwap, newOrak, pay, priceSwap, proposeSwap, tryOldOrak, useOrak } from "../orak/store";
import { EDGE, Wrong, useAct, working } from "./parts";

function useNow(on: boolean) {
  const [now, set] = useState(() => Date.now() / 1000);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => set(Date.now() / 1000), 500);
    return () => clearInterval(t);
  }, [on]);
  return now;
}
const DONE: Record<string, string> = { passkey: "Passkey added.", propose: "The wait has begun.", cancel: "Swap cancelled." };
const Main = ({ onClick, children, second, disabled }: { onClick: () => void; children: ReactNode; second?: boolean; disabled?: boolean }) => <button type="button" className={"btn big " + (second ? "on-deck" : "primary")} disabled={disabled} onClick={onClick}>{children}</button>;

export default function Lose({ onCall }: { onCall: OnCall }) {
  const o = useOrak(), r = o.run, [err, act] = useAct();
  const rot = o.info?.rotation ?? null, now = useNow(!!rot), other = useScreen(o.other), [skip, setSkip] = useState(false), busy = working(o);
  const swapped = o.otherIs === "old", finished = o.log.find((x) => x.kind === "finish")?.at ?? Infinity;
  const paidNew = swapped && o.log.some((l) => l.kind === "pay" && l.result === "landed" && l.at > finished), oldRefused = swapped && o.log.some((l) => l.kind === "old" && l.at > finished);
  const step = swapped ? 4 : rot ? 3 : o.other?.keys && other !== "words" ? 2 : o.passkey || skip || o.other ? 1 : 0;
  const left = rot ? Math.max(0, Math.ceil(rot.eta - now)) : 0;
  const settled = !!o.info && !rot && !swapped && !busy;
  useEffect(() => {
    if (settled) void priceSwap();
  }, [settled]);

  const own = swapped ? null
    : other === "words" ? { says: "The new Orak shows its 24 new words", name: "New Orak", what: "made its own keys", todo: "Test keys: no need to write them." }
    : other === "entry" ? { says: "Type 24 words on the new Orak", name: "New Orak", what: "takes your words", todo: "Type your 24 words.", typed: "On the phone, or with your number keys." }
    : other === "restore" ? { says: "Use these keys on the new Orak", name: "New Orak", what: "takes your words", todo: "Use these keys?", hold: "Hold to use them" }
    : null;
  const front = own || r?.kind === "old" ? o.other : o.device, name = own ? "New Orak" : swapped ? (r?.kind === "old" ? "Old Orak" : "New Orak") : o.other ? "Old Orak" : null;

  const send = () => act(() => pay(ALICE, "5", "Alice"));
  let head: string, body: ReactNode;
  if (step === 0) {
    head = "Add a way back.";
    const pals = o.info?.friends && <Link to="/app/friends" className="btn big primary">Pick friends</Link>; // an account from before them has none
    body = <>{pals}{passkeysWork() ? <Main second={!!pals} onClick={() => act(addPasskey)}>Add a passkey</Main> : !pals && <p className="note-err" role="alert">Passkeys need https or localhost.</p>}<Main second onClick={() => setSkip(true)}>Skip</Main></>;
  } else if (step === 1) {
    head = "Unbox a new Orak.";
    body = <Main onClick={() => act(newOrak)}>Start the new Orak</Main>;
  } else if (step === 2) {
    head = "Ask to switch.";
    body = <>{o.passkey && <Main onClick={() => act(() => proposeSwap("passkey"))}>Use my passkey</Main>}<Main second={!!o.passkey} onClick={() => act(() => proposeSwap("orak"))}>Use the old Orak</Main></>;
  } else if (step === 3) {
    head = left > 0 ? "The clock is running." : "The wait is over.";
    body = left > 0 ? <Main second onClick={() => act(cancelSwap)}>Cancel with the old Orak</Main> : <Main onClick={() => act(finishSwap)}>Finish the swap</Main>;
  } else {
    head = oldRefused ? "Same money. New keys." : "The new Orak is in.";
    body = (
      <>
        {!oldRefused && <Main onClick={() => act(tryOldOrak)}>Let the old one try</Main>}
        {!paidNew ? <Main second={!oldRefused} onClick={send}>Pay with the new one</Main> : oldRefused && <Link to="/app" className="btn primary big has-disc">Your account <span className="btn-disc">{Icons.arrow}</span></Link>}
      </>
    );
  }
  const pays = r?.kind === "pay" || r?.kind === "old", said = r?.phase === "landed" && step < 4 ? DONE[r.kind] : null, named = !!name && (!!own || busy);
  return (
    <Ask
      onCall={onCall}
      front={front}
      chip={named ? `${name}, software demo` : undefined}
      own={own}
      edge={named ? [EDGE[0] + 34, EDGE[1]] : EDGE} // on a phone the longer label takes a line of its own
      through={!pays}
      by={r?.kind === "old" ? "The old Orak tries" : r?.kind === "finish" ? "Finishing the swap" : r?.kind === "propose" && /passkey/.test(r.title) ? "Your passkey asks" : undefined}
      sum={pays ? [<>5 <small>XLM</small></>, "to Alice", ALICE] : [<span className="word">{r?.kind === "finish" ? "New Orak in" : r?.kind === "propose" ? "Switch to the new Orak" : r?.review?.title ?? r?.title}</span>, null]}
      same={pays ? undefined : "Did you ask for this?"}
      end={{
        landed: "Landed.",
        win: r?.kind === "old",
        refused: "Refused on chain.",
        line: r?.kind === "old" ? "Your account only knows the new one" : "5 XLM to Alice, from the new Orak",
        tape: r?.kind === "old" ? { first: "ed25519: old key", says: "ML-DSA-65: old key", bad: [true, true] } : undefined,
        go: r?.phase === "stopped" ? <Main onClick={clearRun}>Go on</Main> : body,
      }}
      slip={() => (
        <div className="losing">
          <ol className="swaps" aria-label={`Step ${step + 1} of 5`}>{Array.from({ length: 5 }, (_, i) => <li key={i} className={i < step ? "done" : i === step ? "now" : ""} />)}</ol>
          <h1 className={step === 3 ? "small" : ""} aria-live="polite">{head}</h1>
          {step === 3 && <div className="count" role="timer" aria-label={`${left} seconds left`}><strong>{left}</strong><b>seconds</b><i style={{ transform: `scaleX(${Math.max(0, 1 - left / Math.max(1, o.info?.timelockSecs ?? TIMELOCK))})` }} /></div>}
          <Wrong o={o} err={err} />
          <div className="desk-go">{body}</div>
          {r?.tx && r.phase === "landed" && step < 4 && <p className="trace">{said}{r.tx.fee !== undefined && <Cost paid={r.tx.fee} />}<OnChain tx={r.tx} /></p>}
        </div>
      )}
    />
  );
}

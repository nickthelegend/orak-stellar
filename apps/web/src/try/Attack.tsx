// Attack it: five things a thief can try on your own account, with what the thief has shown as the two keys. Three never reach the
// phone, and testnet itself refuses them; two make it ring. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useState } from "react";
import { motionValue } from "motion/react";
import { Link } from "react-router-dom";
import { Ask, type OnCall } from "../app/Ask";
import { Pair } from "../call/Pair";
import { Icons } from "../components/kit";
import { useKeys, type KeyLook } from "../orak/Keys";
import { ALICE, attackFakePq, attackReplay, attackStolenKey, attackSwap, clearRun, hasLast, useOrak } from "../orak/store";
import { EDGE, Wrong, useAct, working } from "./parts";

const ico = (d: string) => <svg viewBox="0 0 40 40" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const FULL = motionValue(1), NONE = motionValue(0);
const safe: KeyLook = { fill: NONE, state: "wait", says: "On the phone" }, stolen: KeyLook = { fill: FULL, state: "ok", says: "Stolen" }, bad = (says: string): KeyLook => ({ fill: NONE, state: "bad", says });
/** `has`: what the thief holds of the two keys. `end`: why it isn't enough. */
const ATTACKS = [
  { k: "swap", t: "Swap", h: "Swap the address.", run: () => attackSwap(false), has: [safe, safe], end: "", i: ico("M6 13h24M24 6l7 7-7 7M34 27H10M16 20l-7 7 7 7") },
  { k: "steal", t: "Steal", h: "Steal today’s key.", run: attackStolenKey, has: [stolen, bad("Missing")], end: "One key is not enough.", tape: { first: "ed25519: genuine", says: "ML-DSA-65: missing" }, i: ico("M27 5a8 8 0 1 1-6.6 12.6L7 31v4h6v-4h4v-4h3l3.6-3.6M28.5 11.5h.01") },
  { k: "fake", t: "Forge", h: "Forge the quantum-safe key.", run: attackFakePq, has: [stolen, bad("Forged")], end: "Random bytes are not a signature.", tape: { first: "ed25519: genuine", says: "ML-DSA-65: forged", bad: [false, true] as [boolean, boolean] }, i: ico("M8 6h24v18H8zM16 6v18M24 6v18M8 15h24M20 24v11M20 30h5") },
  { k: "replay", t: "Replay", h: "Reuse your last signature.", run: attackReplay, has: [bad("Reused"), bad("Reused")], end: "They signed another payment.", tape: { first: "ed25519: reused", says: "ML-DSA-65: reused", bad: [true, true] as [boolean, boolean] }, i: ico("M33 20a13 13 0 1 1-4-9.4M33 5v8h-8M20 13v8l5 3") },
  { k: "lie", t: "Lie", h: "Lie to the Orak too.", run: () => attackSwap(true), has: [safe, safe], end: "", i: ico("M6 8h28v19H20l-8 7v-7H6zM14 15v3M26 15v3M15 22.5c3-2 7-2 10 0") },
] as const;
type AttackKey = (typeof ATTACKS)[number]["k"];

export default function Attack({ onCall }: { onCall: OnCall }) {
  const o = useOrak(), [sel, set] = useState<AttackKey>("swap"), [err, act] = useAct();
  const a = ATTACKS.find((x) => x.k === sel)!, r = o.run?.kind === sel ? o.run : null, busy = working(o);
  const rings = sel === "swap" || sel === "lie", needLast = sel === "replay" && !hasLast(), looks = useKeys(o.device, r);
  const outcome = (k: string) => o.log.find((l) => l.kind === k)?.result, next = ATTACKS.find((y) => y.k !== sel && !outcome(y.k));
  const pick = (k: AttackKey) => !busy && (set(k), void clearRun());
  const fire = () => !busy && !needLast && act(a.run);
  return (
    <Ask
      onCall={onCall}
      front={o.device}
      edge={EDGE}
      by={rings ? "Your laptop says" : "The thief asks Stellar for"}
      sum={rings ? [<>25 <small>XLM</small></>, "to Alice", ALICE] : [<>5,000 <small>XLM</small></>, "of yours"]}
      same="Is that Alice?"
      mid={!rings && <Pair looks={looks} />}
      end={{
        landed: "You paid the thief.",
        stopped: "Nothing was signed.",
        refused: "Refused on chain.",
        line: r?.phase === "landed" ? "The Orak showed the thief’s address" : a.end,
        plain: rings,
        win: true,
        tape: "tape" in a ? a.tape : undefined,
        go: next ? <button type="button" className="btn primary big has-disc" onClick={() => pick(next.k)}>Next attack <span className="btn-disc">{Icons.arrow}</span></button>
          : <Link to="/try/rotate" className="btn primary big has-disc" onClick={clearRun}>Now lose it <span className="btn-disc">{Icons.arrow}</span></Link>,
      }}
      slip={() => (
        <div className="attack">
          <h1>{a.h}</h1>
          <Pair looks={a.has as unknown as [KeyLook, KeyLook]} />
          <div className="weapons" role="radiogroup" aria-label="Attacks">
            {ATTACKS.map((y) => (
              <button key={y.k} type="button" role="radio" aria-checked={sel === y.k} aria-label={y.h} onClick={() => pick(y.k)}>
                {y.i}
                <span>{outcome(y.k) && <em className={outcome(y.k) === "landed" ? "bad" : ""} role="img" aria-label={outcome(y.k) === "landed" ? "worked" : "stopped"}>{outcome(y.k) === "landed" ? Icons.cross : Icons.check}</em>}{y.t}</span>
              </button>
            ))}
          </div>
          <Wrong o={o} err={err} />
          <div className="desk-go">
            <button type="button" className="btn primary big" disabled={needLast || !o.device} onClick={fire}>Attack</button>
            {needLast && <Link className="on-chain" to="/try">Send one payment first</Link>}
          </div>
        </div>
      )}
    />
  );
}

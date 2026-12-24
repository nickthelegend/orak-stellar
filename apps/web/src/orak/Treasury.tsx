// A treasury: an account of its own with three Oraks, where any two pay. Yours is the first; the other two run in this browser too,
// each with its own 24 words. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useState } from "react";
import { Ask, type OnCall } from "../app/Ask";
import Send from "../app/Send";
import { feeXlm, Icons } from "../components/kit";
import { Slip } from "../components/Slip";
import { SlipWait } from "../components/AllowSlip";
import { fmtLeft } from "../data";
import { Cost } from "./Stage";
import { boot, clearRun, makeCrew, openTreasury, oraks, pay, priceTreasury, useOrak } from "./store";

export default function Treasury({ onOpened, onCall }: { onOpened: () => void; onCall: OnCall }) {
  const o = useOrak();
  useEffect(() => void boot(), []);
  useEffect(() => {
    if (o.treasury) onOpened();
  }, [o.treasury]);
  const between = o.run?.kind === "treasury" || (o.run && !["landed", "stopped", "refused", "error"].includes(o.run.phase) && o.treasuryInfo?.balanceXlm === 0) || (o.run?.to === o.treasury && !!o.treasury);
  if (!o.run && (!o.ready || (o.treasury && !o.treasuryInfo))) return <Ask onCall={onCall} front={o.device} sum={["", null]} end={{ landed: "", go: null }} slip={() => <SlipWait error={o.bootError ?? o.infoError} />} />;
  if (!o.treasury || (o.run?.kind === "treasury")) return <Open onCall={onCall} />;
  if (o.treasuryInfo && o.treasuryInfo.balanceXlm > 0 && !between) return <Send team onCall={onCall} />;
  return <MoveIn onCall={onCall} />;
}

/** The two missing Oraks make their keys, then the account opens. One button, three rows. */
function Open({ onCall }: { onCall: OnCall }) {
  const o = useOrak(), held = oraks(), r = o.run;
  const [making, setMaking] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const next = held.findIndex((d) => !d?.keys), busy = !!r && ["asking", "signed", "sent"].includes(r.phase);
  useEffect(() => {
    if (o.ready && !o.treasury) void priceTreasury();
  }, [o.ready, o.treasury]);
  const go = async () => {
    setErr(null);
    try {
      if (next > 0) {
        setMaking(next);
        await makeCrew((next - 1) as 0 | 1);
      } else await openTreasury();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setMaking(null);
    }
  };
  const error = err ?? o.teamDear ?? (r?.phase === "error" ? r.error : null);
  return (
    <Ask
      onCall={onCall}
      front={making === null ? o.device : held[making]}
      chip={making === null ? undefined : `Orak ${making + 1}, software demo`}
      own={making === null || !held[making] ? null : { says: `Orak ${making + 1} shows its 24 new words`, name: `Orak ${making + 1}`, what: "makes its own keys", todo: "Write its words down." }}
      by="Opening the treasury"
      sum={[<>2 <small>of 3 sign</small></>, null]}
      end={{ landed: "It’s open.", line: "Any two of three pay", plain: true, go: <button type="button" className="btn primary big" onClick={() => void clearRun()}>Move money in</button> }}
      slip={() => (
        <>
          <form className="slip" onSubmit={(e) => (e.preventDefault(), void go())}>
            <div className="slip-amount"><strong>2</strong><b>of 3 sign</b></div>
            {held.map((d, i) => (
              <div key={i} className={"slip-to crew" + (d?.keys ? " has" : "")}>
                <i>{i + 1}</i>
                <b>{i === 0 ? "Your Orak" : `Orak ${i + 1}`}</b>
                <span>{d?.keys ? Icons.check : making === i ? "On its screen" : "No keys yet"}</span>
              </div>
            ))}
            {error && <p className="note-err" role="alert">{error}</p>}
            <div className="slip-end" aria-live="polite">
              <button className="btn primary big" disabled={!o.device?.keys || making !== null || busy || !!o.teamDear}>{next > 0 ? `Make Orak ${next + 1}` : "Open the treasury"}</button>
            </div>
          </form>
          {o.toppingUp ? <Cost topping /> : typeof o.teamCost === "number" && <p className="fee">Opening costs {feeXlm(o.teamCost)} test XLM</p>}
        </>
      )}
    />
  );
}

/** Your own Orak holds for the money that goes in, with the treasury's address on its screen. */
function MoveIn({ onCall }: { onCall: OnCall }) {
  const o = useOrak(), r = o.run, locked = !!o.device?.locked;
  const [amount, setAmount] = useState("100");
  const [err, setErr] = useState<string | null>(null);
  return (
    <Ask
      onCall={onCall}
      front={o.device}
      locked={locked}
      sum={[<>{r?.amount} <small>XLM</small></>, "to your treasury", r?.to]}
      end={{ landed: "It’s in.", line: `${r?.amount} XLM to your treasury`, go: <button type="button" className="btn primary big" onClick={() => void clearRun()}>{r?.phase === "landed" ? "Pay from it" : "Again"}</button> }}
      slip={(pick) => (
        <>
          <Slip to={o.treasury!} amount={amount} onTo={() => {}} onAmount={setAmount} friend={{ name: "Treasury", address: o.treasury! }} pinned onLink={() => {}} onForget={() => {}} ready={locked || (!!o.device?.keys && !!o.info)}
            label={locked ? "Type your PIN" : "Ask the Orak"} error={err ?? o.infoError ?? (r?.phase === "error" ? r.error : null)}
            onSubmit={() => (setErr(null), locked ? pick() : void pay(o.treasury!, amount, "Treasury").catch((x) => setErr((x as Error).message)))} />
          {o.toppingUp ? <Cost topping /> : <p className="fee">{o.info ? `${fmtLeft(o.info.balanceXlm)} XLM to spend` : "\u00a0"}</p>}
        </>
      )}
    />
  );
}

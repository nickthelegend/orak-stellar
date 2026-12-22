// A treasury: an account of its own with three Oraks, where any two pay. Yours is the first; the other two run in this browser too,
// each with its own 24 words. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useState } from "react";
import { feeXlm, Icons } from "../components/kit";
import { Slip } from "../components/Slip";
import { fmtXlm } from "../data";
import { Phone } from "./phone/Phone";
import { inBox } from "./poses";
import SoftSend from "./SoftSend";
import { Cost, OnChain, lightOf, useBringUp, useWaiting } from "./Stage";
import { boot, clearRun, makeCrew, openTreasury, oraks, pay, priceTreasury, useOrak, why } from "./store";

const SAY: Record<string, string> = { asking: "Building it", review: "Hold on the Orak", signed: "Sending", sent: "Sending" };

export default function Treasury({ onOpened }: { onOpened: () => void }) {
  const o = useOrak();
  useEffect(() => {
    void boot();
    return () => void clearRun();
  }, []);
  useEffect(() => {
    if (o.treasury) onOpened();
  }, [o.treasury]);
  const between = o.run?.kind === "treasury" || (o.run && !["landed", "stopped", "refused", "error"].includes(o.run.phase) && o.treasuryInfo?.balanceXlm === 0) || (o.run?.to === o.treasury && !!o.treasury);
  if (!o.treasury || (o.run?.kind === "treasury")) return <Open />;
  if (o.treasuryInfo && o.treasuryInfo.balanceXlm > 0 && !between) return <SoftSend team />;
  return <MoveIn />;
}

/** The two missing Oraks make their keys, then the account opens. One button, three rows. */
function Open() {
  const o = useOrak(), held = oraks(), r = o.run;
  const [making, setMaking] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const next = held.findIndex((d) => !d?.keys), front = held[making ?? 0] ?? o.device, waiting = useWaiting(front);
  useBringUp(waiting);
  const busy = !!r && ["asking", "signed", "sent"].includes(r.phase);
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
  const rose = o.feeAsk;
  return (
    <div className="sending on-bone">
      <Phone className="sending-orak soft-edge" dev={front} chip={`Orak ${(making ?? 0) + 1}, software`} open={inBox} closed={inBox} ground="#e4e9e3" light={lightOf(r, waiting)} />
      <div className="sending-slip">
        <form className="slip" onSubmit={(e) => (e.preventDefault(), void go())}>
          <div className="slip-amount"><strong>2</strong><b>of 3 sign</b></div>
          {held.map((d, i) => (
            <div key={i} className={"slip-to crew" + (d?.keys ? " has" : "")}>
              <i>{i + 1}</i>
              <b>{i === 0 ? "Your Orak" : `Orak ${i + 1}`}</b>
              <span>{d?.keys ? Icons.check : making === i ? "On its screen" : "No keys yet"}</span>
            </div>
          ))}
          {(err ?? o.teamDear ?? (r?.phase === "error" && r.error)) && <p className="note-err" role="alert">{err ?? o.teamDear ?? r?.error}</p>}
          <div className="slip-end" aria-live="polite">
            {rose ? <div className="slip-out"><b>{feeXlm(rose.xlm)} XLM fee</b>{rose.was !== undefined && <span>It was {feeXlm(rose.was)}</span>}<button type="button" className="btn primary big" onClick={() => rose.answer(true)}>Pay it</button><button type="button" className="btn big" onClick={() => rose.answer(false)}>Stop</button></div>
            : r?.phase === "landed" && r.tx ? <div className="slip-out ok"><b>It’s open</b><OnChain tx={r.tx} /><button type="button" className="btn primary big" onClick={() => void clearRun()}>Move money in</button></div>
            : <button className="btn primary big" disabled={!o.device?.keys || making !== null || busy || !!o.teamDear}>{making !== null ? `Hold on Orak ${making + 1}` : busy ? "Opening it" : next > 0 ? `Make Orak ${next + 1}` : "Open the treasury"}</button>}
          </div>
        </form>
        {o.toppingUp || r?.cost !== undefined || r?.tx?.fee !== undefined ? <Cost topping={o.toppingUp} xlm={r?.cost} paid={busy ? undefined : r?.tx?.fee} /> : typeof o.teamCost === "number" && <p className="sending-left">Opening costs {feeXlm(o.teamCost)} test XLM</p>}
      </div>
    </div>
  );
}

/** Your own Orak holds for the money that goes in, with the treasury's address on its screen. */
function MoveIn() {
  const o = useOrak(), r = o.run, waiting = useWaiting(o.device);
  useBringUp(waiting);
  const [amount, setAmount] = useState("100");
  const [err, setErr] = useState<string | null>(null);
  const busy = !!r && ["asking", "review", "signed", "sent"].includes(r.phase), locked = !!o.device?.locked;
  const again = <button type="button" className="btn primary big" onClick={() => void clearRun()}>{r?.phase === "landed" ? "Pay from it" : "Again"}</button>;
  const rose = o.feeAsk;
  const outcome =
    rose ? <div className="slip-out"><b>{feeXlm(rose.xlm)} XLM fee</b><button type="button" className="btn primary big" onClick={() => rose.answer(true)}>Pay it</button><button type="button" className="btn big" onClick={() => rose.answer(false)}>Stop</button></div>
    : r?.phase === "landed" && r.tx ? <div className="slip-out ok"><b>It’s in</b><OnChain tx={r.tx} />{again}</div>
    : r?.phase === "stopped" ? <div className="slip-out"><b>Nothing signed</b>{again}</div>
    : r?.phase === "refused" ? <div className="slip-out bad"><b title={r.error && why(r.error)}>Refused on chain</b>{r.tx && <OnChain tx={r.tx} />}{again}</div>
    : undefined;
  return (
    <div className="sending on-bone">
      <Phone className="sending-orak soft-edge" dev={o.device} open={inBox} closed={inBox} ground="#e4e9e3" light={lightOf(r, waiting)} describe={r?.review ? `${r.review.title} to ${r.review.to}` : undefined} />
      <div className="sending-slip">
        <Slip to={o.treasury!} amount={amount} onTo={() => {}} onAmount={setAmount} friend={{ name: "Treasury", address: o.treasury! }} pinned onLink={() => {}} onForget={() => {}} busy={busy} ready={!!o.device?.keys && !locked && !!o.info}
          label={locked ? "Type your PIN on it" : busy ? SAY[r!.phase] : "Ask the Orak"} error={err ?? o.infoError ?? (r?.phase === "error" ? r.error : null)} outcome={outcome}
          onSubmit={() => (setErr(null), void pay(o.treasury!, amount, "Treasury").catch((x) => setErr((x as Error).message)))} />
        {o.toppingUp || r?.cost !== undefined || r?.tx?.fee !== undefined ? <Cost topping={o.toppingUp} xlm={r?.cost} paid={busy ? undefined : r?.tx?.fee} /> : o.info && <p className="sending-left">{fmtXlm(o.info.balanceXlm)} XLM to spend</p>}
      </div>
    </div>
  );
}

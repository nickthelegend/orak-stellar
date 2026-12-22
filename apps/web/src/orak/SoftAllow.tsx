// An allowance for an agent, from the account this browser opened: the Orak holds for it once, then the agent pays alone and the
// account contract keeps it to its caps. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useState } from "react";
import { AllowForm, AllowSet, type AllowDraft } from "../components/AllowSlip";
import { feeXlm } from "../components/kit";
import { fmtXlm } from "../data";
import { Phone } from "./phone/Phone";
import { inBox, setDown } from "./poses";
import { Cost, OnChain, lightOf, useBringUp, useWaiting } from "./Stage";
import { ALICE, agentAddress, agentIs, agentPay, boot, clearRun, removeAllowance, setAllowance, useOrak, why } from "./store";

const SAY: Record<string, string> = { asking: "Building it", review: "Hold on the Orak", signed: "Sending", sent: "Sending" };

export default function SoftAllow() {
  const o = useOrak();
  const [draft, setDraft] = useState<AllowDraft>({ to: ALICE, each: "5", day: "12", asset: "XLM", key: "" });
  const [me, setMe] = useState<string>();
  const [err, setErr] = useState<string | null>(null);
  const waiting = useWaiting(o.device);
  useBringUp(waiting);
  useEffect(() => {
    void boot().then(() => {
      const key = agentAddress();
      setMe(key);
      setDraft((d) => ({ ...d, key: d.key || key }));
    }, () => {});
    return () => void clearRun();
  }, []);
  const r = o.run, a = o.info?.agent, busy = !!r && ["asking", "review", "signed", "sent"].includes(r.phase);
  const mine = !!a && !!me && agentIs(a.key), alone = r?.kind === "agent";
  const go = (f: () => Promise<unknown>) => (setErr(null), void f().catch((x) => setErr((x as Error).message)));
  const friend = ALICE ? { name: "Alice", address: ALICE } : undefined;
  const again = <button type="button" className="btn big" onClick={() => void clearRun()}>{alone ? "Again" : "Done"}</button>;
  const rose = o.feeAsk;
  const outcome =
    rose ? <div className="slip-out"><b>{feeXlm(rose.xlm)} XLM fee</b>{rose.was !== undefined && <span>It was {feeXlm(rose.was)}</span>}<button type="button" className="btn primary big" onClick={() => rose.answer(true)}>Pay it</button><button type="button" className="btn big" onClick={() => rose.answer(false)}>Stop</button></div>
    : r?.phase === "landed" && r.tx ? <div className="slip-out ok"><b>{alone ? "Paid" : r.kind === "allow" ? "It’s set" : "It’s off"}</b><OnChain tx={r.tx} />{again}</div>
    : r?.phase === "stopped" ? <div className="slip-out"><b>Nothing signed</b>{again}</div>
    : r?.phase === "refused" ? <div className="slip-out bad"><b title={r.error && why(r.error)}>{/OverAgentCap/.test(why(r.error)) ? "Over its limit" : "Refused on chain"}</b>{r.tx && <OnChain tx={r.tx} />}{again}</div>
    : undefined;
  const says = o.device?.locked ? "Type your PIN on it" : busy ? (alone ? "Paying" : SAY[r!.phase]) : undefined;
  const error = err ?? o.bootError ?? o.infoError ?? (r?.phase === "error" ? <>{r.error}{r.tx && <> <OnChain tx={r.tx} /></>}</> : null);
  const ready = !!o.device?.keys && !o.device.locked, shut = !!a && !waiting && !(busy && !alone);
  return (
    <div className="sending on-bone">
      <Phone className="sending-orak soft-edge" dev={o.device} shut={shut} open={inBox} closed={setDown} ground="#e4e9e3" light={lightOf(r, waiting)} describe={r?.review ? `${r.review.title}${r.review.to && `, only to ${r.review.to}`}` : undefined} />
      <div className="sending-slip">
        {a && !(r?.kind === "allow") ? (
          <AllowSet info={o.info!} friend={friend} mine={mine} busy={busy} ready={ready} says={says} error={error} outcome={outcome} onPay={(amount) => go(() => agentPay(a.recipients[0], amount, a.asset, a.recipients[0] === ALICE ? "Alice" : undefined))} onOff={() => go(removeAllowance)} />
        ) : (
          <AllowForm draft={draft} set={(p) => setDraft((d) => ({ ...d, ...p }))} friend={friend} agent={me ? { name: "This browser", address: me } : undefined} busy={busy} ready={ready && !!o.info} label={says ?? (!o.device?.keys ? "Starting the Orak" : "Ask the Orak")} error={error} outcome={outcome} onSubmit={() => go(() => setAllowance({ ...draft, label: draft.to === ALICE ? "Alice" : undefined }))} />
        )}
        {o.toppingUp || r?.cost !== undefined || r?.tx?.fee !== undefined ? <Cost topping={o.toppingUp} xlm={r?.cost} paid={busy ? undefined : r?.tx?.fee} /> : o.info && <p className="sending-left">{fmtXlm(o.info.balanceXlm)} XLM in the account</p>}
      </div>
    </div>
  );
}

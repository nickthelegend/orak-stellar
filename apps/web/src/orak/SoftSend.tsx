// Send from the account this browser opened: the slip is the laptop, the software Orak beside it does the approving.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useState } from "react";
import { feeXlm } from "../components/kit";
import { Slip } from "../components/Slip";
import { fmtXlm } from "../data";
import { Phone } from "./phone/Phone";
import { inBox } from "./poses";
import { Cost, OnChain, lightOf, useWaiting } from "./Stage";
import { ALICE, boot, clearRun, pay, useOrak, why } from "./store";

const SAY: Record<string, string> = { asking: "Building it", review: "Hold on the Orak", signed: "Sending", sent: "Sending" };

export default function SoftSend() {
  const o = useOrak();
  const [to, setTo] = useState(ALICE);
  const [amount, setAmount] = useState("10");
  const [err, setErr] = useState<string | null>(null);
  const waiting = useWaiting(o.device);
  useEffect(() => {
    void boot();
    return () => void clearRun();
  }, []);
  const r = o.run;
  const busy = !!r && ["asking", "review", "signed", "sent"].includes(r.phase);
  const submit = () => {
    setErr(null);
    pay(to, amount, to === ALICE ? "Alice" : undefined).catch((x) => setErr((x as Error).message));
  };
  const again = <button type="button" className="btn big" onClick={() => void clearRun()}>Send another</button>;
  const rose = o.feeAsk;
  const outcome =
    rose ? <div className="slip-out"><b>{feeXlm(rose.xlm)} XLM fee</b>{rose.was !== undefined && <span>It was {feeXlm(rose.was)}</span>}<button type="button" className="btn primary big" onClick={() => rose.answer(true)}>Pay it</button><button type="button" className="btn big" onClick={() => rose.answer(false)}>Stop</button></div>
    : r?.phase === "landed" && r.tx ? <div className="slip-out ok"><b>Landed</b><OnChain tx={r.tx} />{again}</div>
    : r?.phase === "stopped" ? <div className="slip-out"><b>Nothing signed</b>{again}</div>
    : r?.phase === "refused" ? <div className="slip-out bad"><b title={r.error && why(r.error)}>Refused on chain</b>{r.tx && <OnChain tx={r.tx} />}{again}</div>
    : undefined;
  return (
    <div className="sending on-bone">
      <Phone className="sending-orak soft-edge" dev={o.device} open={inBox} closed={inBox} ground="#e4e9e3" light={lightOf(r, waiting)} describe={r?.review ? `${r.review.title} to ${r.review.to}` : undefined} />
      <div className="sending-slip">
        <Slip
          to={to}
          amount={amount}
          onTo={setTo}
          onAmount={setAmount}
          friend={ALICE ? { name: "Alice", address: ALICE } : undefined}
          onSubmit={submit}
          busy={busy}
          ready={!!o.device?.keys && !o.device.locked}
          label={o.device?.locked ? "Type your PIN on it" : !o.device?.keys ? "Starting the Orak" : busy ? SAY[r!.phase] : "Ask the Orak"}
          error={err ?? o.bootError ?? (r?.phase === "error" ? <>{r.error}{r.tx && <> <OnChain tx={r.tx} /></>}</> : null)}
          outcome={outcome}
        />
        {o.toppingUp || r?.cost !== undefined || r?.tx?.fee !== undefined ? <Cost topping={o.toppingUp} xlm={r?.cost} paid={busy ? undefined : r?.tx?.fee} /> : o.info && <p className="sending-left">{fmtXlm(o.info.balanceXlm)} XLM to spend</p>}
      </div>
    </div>
  );
}

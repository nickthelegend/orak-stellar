// Send from the account this browser opened: the form is the laptop, the software Orak beside it does the approving.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useState } from "react";
import { Icons } from "../components/kit";
import { fmtXlm } from "../data";
import { Phone } from "./phone/Phone";
import { inBox } from "./poses";
import { OnChain, lightOf, useWaiting } from "./Stage";
import { ALICE, boot, clearRun, pay, useOrak, why } from "./store";

const SAY: Record<string, string> = { asking: "Building it…", review: "Now hold on the Orak", signed: "Sending…", sent: "Sending…" };

export default function SoftSend() {
  const o = useOrak();
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const waiting = useWaiting(o.device);
  useEffect(() => {
    void boot();
    return () => void clearRun();
  }, []);
  const r = o.run;
  const busy = !!r && ["asking", "review", "signed", "sent"].includes(r.phase);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    pay(to.trim(), amount.trim(), to.trim() === ALICE ? "Alice" : undefined).catch((x) => setErr((x as Error).message));
  };
  return (
    <div className="soft-send">
      <form className="card pad send" onSubmit={submit}>
        <h2 className="h-card">Send XLM</h2>
        {o.info && <p className="muted"><b>{fmtXlm(o.info.balanceXlm)} XLM</b> to spend</p>}
        <label>
          <span>To</span>
          <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="G… or C… address" spellCheck={false} autoComplete="off" required pattern="[GC][A-Z2-7]{55}" disabled={busy} />
        </label>
        <button type="button" className="fill" onClick={() => { setTo(ALICE); if (!amount) setAmount("10"); }} disabled={busy}>Use Alice</button>
        <label>
          <span>Amount</span>
          <input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="10" inputMode="decimal" required pattern="\d+(\.\d{1,7})?" disabled={busy} />
        </label>
        {(err ?? o.bootError) && <p className="form-err" role="alert">{err ?? o.bootError}</p>}
        <button className="btn primary has-disc" disabled={busy || !o.device?.keys}>
          {!o.device?.keys ? "Starting the Orak…" : busy ? SAY[r!.phase] : "Ask the Orak"} <span className="btn-disc">{Icons.arrow}</span>
        </button>
        <div aria-live="polite">
          {r?.phase === "landed" && r.tx && <div className="soft-done ok"><b>{fmtXlm(Number(r.amount))} XLM landed</b><OnChain tx={r.tx} /></div>}
          {r?.phase === "stopped" && <div className="soft-done"><b>Nothing was signed</b></div>}
          {r?.phase === "refused" && <div className="soft-done bad"><b>Refused on chain:</b> {why(r.error)}.{r.tx && <OnChain tx={r.tx} />}</div>}
          {r?.phase === "error" && <p className="form-err">{r.error}</p>}
        </div>
      </form>
      <Phone className="soft-orak on-bone" dev={o.device} open={inBox} closed={inBox} ground="#e4e9e3" light={lightOf(r, waiting)} describe={r?.review ? `${r.review.title} to ${r.review.to}` : undefined} />
    </div>
  );
}

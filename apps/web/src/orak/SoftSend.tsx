// Send from the account this browser opened: the slip is the laptop, the software Orak beside it does the approving.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useState } from "react";
import { feeXlm } from "../components/kit";
import { remember, usePayLink } from "../components/pay-link";
import { Slip } from "../components/Slip";
import { fmtXlm } from "../data";
import { Phone } from "./phone/Phone";
import { inBox } from "./poses";
import { Cost, OnChain, lightOf, useBringUp, useWaiting } from "./Stage";
import { ALICE, boot, clearRun, oraks, pay, price, useOrak, why } from "./store";

const SAY: Record<string, string> = { asking: "Building it", review: "Hold on the Orak", signed: "Sending", sent: "Sending" };

/** `team`: from the treasury, where any two of three Oraks hold, one after the other. */
export default function SoftSend({ team }: { team?: boolean }) {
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
  const front = team ? held[o.run?.on ?? two[0] ?? 0] : o.device;
  const waiting = useWaiting(front);
  const shut = team ? two.some((i) => held[i]?.locked) : !!o.device?.locked;
  useBringUp(waiting || o.run?.phase === "review"); // two Oraks: it stays there between their holds
  useEffect(() => {
    void boot();
    return () => void clearRun();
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
  const r = o.run;
  const busy = !!r && ["asking", "review", "signed", "sent"].includes(r.phase);
  const submit = () => {
    setErr(null);
    pay(to, amount, asked?.shop?.domain ?? (to === ALICE ? "Alice" : undefined), asked?.asset, team ? two : undefined)
      .then((tx) => void (tx && asked && remember(asked)))
      .catch((x) => setErr((x as Error).message));
  };
  const again = <button type="button" className="btn big" onClick={() => (void clearRun(), asked && forget())}>Send another</button>;
  const rose = o.feeAsk;
  const outcome =
    rose ? <div className="slip-out"><b>{feeXlm(rose.xlm)} XLM fee</b>{rose.was !== undefined && <span>It was {feeXlm(rose.was)}</span>}<button type="button" className="btn primary big" onClick={() => rose.answer(true)}>Pay it</button><button type="button" className="btn big" onClick={() => rose.answer(false)}>Stop</button></div>
    : r?.phase === "landed" && r.tx ? <div className="slip-out ok"><b>Landed</b><OnChain tx={r.tx} />{again}</div>
    : r?.phase === "stopped" ? <div className="slip-out"><b>{team ? "Nothing sent" : "Nothing signed"}</b>{again}</div>
    : r?.phase === "refused" ? <div className="slip-out bad"><b title={r.error && why(r.error)}>Refused on chain</b>{r.tx && <OnChain tx={r.tx} />}{again}</div>
    : undefined;
  return (
    <div className="sending on-bone">
      <Phone className="sending-orak soft-edge" dev={front} chip={team ? `Orak ${held.indexOf(front) + 1}, software` : undefined} open={inBox} closed={inBox} ground="#e4e9e3" light={lightOf(r, waiting)} describe={r?.review ? `${r.review.title} to ${r.review.to}` : undefined} />
      <div className="sending-slip">
        <Slip
          to={to}
          amount={amount}
          onTo={(t) => (link.error && link.clear(), setTo(t))}
          onAmount={setAmount}
          signs={team && (
            <div className="slip-to" role="group" aria-label="Which two sign">
              <span>{busy || outcome ? "Signed by" : "Who signs"}</span>
              <span className="slip-two">{held.map((d, i) => {
                const signed = (busy || !!outcome) && !!r?.signedBy?.includes(i), wait = busy && !signed && r!.phase === "review" && r!.on === i, chosen = two.includes(i);
                return <button key={i} type="button" className={signed ? "signed" : wait ? "wait" : undefined} aria-pressed={chosen} aria-label={`Orak ${i + 1}${signed ? ", signed" : wait ? ", waiting for your hold" : ""}`} disabled={busy || !!outcome || !d?.keys || chosen} onClick={() => setPicked([two[1], i])}>{i + 1}</button>;
              })}</span>
            </div>
          )}
          friend={ALICE ? { name: "Alice", address: ALICE } : undefined}
          asked={asked && { ...asked, swap }}
          onLink={link.open}
          onForget={forget}
          onSubmit={submit}
          busy={busy}
          ready={(team ? two.length === 2 : !!o.device?.keys) && !shut && !link.reading && !(asked && err)}
          label={shut ? "Type your PIN on it" : !front?.keys ? "Starting the Orak" : link.reading ? "Reading the link" : busy ? (r!.of ? `${r!.of[0]} of 2. ` : "") + (r!.phase === "review" && r!.on !== undefined ? `Hold on Orak ${r!.on + 1}` : SAY[r!.phase]) : swap ? "Swap, then pay" : team ? `Ask Oraks ${two.map((i) => i + 1).join(" and ")}` : "Ask the Orak"}
          error={link.error ?? err ?? o.bootError ?? (r?.phase === "error" ? <>{r.error}{r.tx && <> <OnChain tx={r.tx} /></>}</> : null)}
          outcome={outcome}
        />
        {o.toppingUp || r?.cost !== undefined || r?.tx?.fee !== undefined ? <Cost topping={o.toppingUp} xlm={r?.cost} paid={busy ? undefined : r?.tx?.fee} /> : info && <p className="sending-left">{fmtXlm(info.balanceXlm)} XLM to spend</p>}
      </div>
    </div>
  );
}

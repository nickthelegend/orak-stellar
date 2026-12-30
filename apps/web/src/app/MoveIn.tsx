// Your old account's XLM moves into your Orak account: find it, read what moves and what stays, approve once with the old key. Nothing
// rings, because receiving takes no approval. Whoever has no wallet here takes a sample: a new faucet account whose key this page holds.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fit } from "../components/AllowSlip";
import { feeXlm } from "../components/kit";
import { fmtXlm, shortAddr } from "../data";
import { OnChain } from "../orak/Stage";
import { boot, clearRun, findOld, lookAgain, moveIn, useOrak, type Old } from "../orak/store";
import { LAPTOP } from "../try/parts";
import { Ask, type OnCall } from "./Ask";

const xlm = (n: bigint) => fmtXlm(Number(n) / 1e7);
/** To a tenth: the fee is only known once it landed. */
const about = (n: number) => fmtXlm(Math.round(n * 10) / 10);
const rest = (x: Old["move"]["others"]) => (x.length > 2 ? `, ${x.length} other assets` : x.map((a) => `, ${fmtXlm(Number(a.amount))} ${a.code}`).join(""));

export default function MoveIn({ onCall }: { onCall: OnCall }) {
  const o = useOrak(), r = o.run, [old, setOld] = useState<Old | null>(null), [asks, setAsks] = useState<"wallet" | "sample" | null>(null), [err, setErr] = useState<string | null>(null);
  useEffect(() => void boot(), []);
  const find = (who: "wallet" | "sample") => {
    setErr(null);
    setAsks(who);
    findOld(who === "sample").then(setOld, (e) => setErr((e as Error).message)).finally(() => setAsks(null));
  };
  // whatever stopped it, the numbers may be old by now
  const go = (x: Old) => void moveIn(x).then((ok) => (ok ? undefined : lookAgain(x).then(setOld, () => {})));
  const other = () => (void clearRun(), setErr(null), setOld(null));
  const wrong = err ?? o.bootError ?? (r?.phase === "error" ? <>{r.error}{r.tx && <> <OnChain tx={r.tx} /></>}</> : null), says = wrong && <p className="note-err" role="alert">{wrong}</p>;
  return (
    <Ask
      onCall={onCall}
      front={o.device}
      by={old?.sample ? "Moving in" : "Approve it in Freighter"}
      sum={[<>{r?.amount} <small>XLM</small></>, "into your Orak account"]}
      end={{
        landed: "Moved in.",
        line: r?.stays !== undefined && `${about(r.stays)} XLM stays with the old key`,
        go: r?.phase === "landed" ? <Link to="/app" className="btn primary big">See your account</Link> : <button type="button" className="btn primary big" onClick={() => void clearRun()}>Back</button>,
      }}
      slip={() =>
        old ? (
          <>
            <div className="slip">
              <p className="slip-msg">{old.sample ? "Sample old account" : "Your old account"}</p>
              <div className="slip-amount"><strong style={fit(xlm(old.move.amount), "XLM")}>{xlm(old.move.amount)}</strong><b>XLM</b></div>
              <dl className="slip-facts first">
                <div><dt>From</dt><dd title={old.move.from}>{shortAddr(old.move.from)}</dd></div>
                <div><dt>Stays with the old key</dt><dd title={`${xlm(old.move.stays)} XLM${old.move.others.map((a) => `, ${a.amount} ${a.code}`).join("")}`}>{about(Number(old.move.stays) / 1e7)} XLM{rest(old.move.others)}</dd></div>
                <div><dt>Network fee</dt><dd>{feeXlm(Number(old.move.fee) / 1e7)} XLM</dd></div>
              </dl>
              {says}
              <div className="slip-end"><button type="button" className="btn primary big" onClick={() => go(old)}>Move it in</button></div>
            </div>
            <button type="button" className="quiet" onClick={other}>Another account</button>
          </>
        ) : (
          <div className="desk-type">
            <h2 className="h1">Your old account has one key.</h2>
            <p>Move its XLM behind two.</p>
            <div className="desk-go">
              {LAPTOP && <button type="button" className="btn primary big" disabled={!!asks || !o.account} onClick={() => find("wallet")}>{asks === "wallet" ? "Look at Freighter" : "Connect Freighter"}</button>}
              <button type="button" className={"btn big " + (LAPTOP ? "on-deck" : "primary")} disabled={!!asks || !o.account} onClick={() => find("sample")}>{asks === "sample" ? "Making one" : "Use a sample old account"}</button>
            </div>
            {says}
          </div>
        )
      }
    />
  );
}

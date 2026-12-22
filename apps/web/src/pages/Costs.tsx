// What an approval costs on testnet, from the recorded transactions only: the figure, the scale it hangs on, and every
// transaction behind it. Signing on the phone is BLOCKED and says so, until it has been measured there. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useState } from "react";
import { Page } from "../components/Shell";
import { Icons } from "../components/kit";
import { ALL_STEPS, PHONE, TXS, fmtXlm, nameOf, stepName, type Run, type Step } from "../data";
import "../orak/orak.css";
import "./costs.css";

function proofOf(s: Step) {
  if (/passkey/i.test(s.signer)) return /propos|key swap/i.test(s.what) ? "Passkey asks for a swap" : "Passkey";
  if (/agent/i.test(s.signer)) return "AI agent";
  if (/WebAssembly|QEMU/.test(s.signer) && /allowance|passkey|rotation|key swap/i.test(s.what)) return "Orak, new settings";
  if (/WebAssembly|QEMU/.test(s.signer)) return /T1 and T3|two virtual/.test(s.what) ? "Two Oraks" : "Orak";
  return "other";
}
const ORDER = ["AI agent", "Passkey", "Orak", "Orak, new settings", "Two Oraks", "Passkey asks for a swap"];
const med = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : 0);
const LIMIT = 100_000_000; // instructions one Stellar transaction may use

export default function Costs() {
  const rows = TXS.map((s) => {
    const { run, ...step } = s as Step & { run: Run }, i = run.steps.findIndex((x) => x.tx?.hash === step.tx!.hash);
    return { s, run, name: stepName(run, i), proof: proofOf(s), ins: s.tx!.instructions ?? 0, fee: Number(s.tx!.horizonChecked?.feeCharged ?? s.tx!.feeCharged ?? 0) / 1e7 };
  });
  const kinds = ORDER.map((k) => {
    const of = rows.filter((r) => r.proof === k && r.s.tx!.status === "SUCCESS");
    return { k, n: of.length, ins: med(of.map((r) => r.ins)), fee: med(of.map((r) => r.fee)), tx: of[0]?.s.tx };
  }).filter((x) => x.n);
  const orak = kinds.find((x) => x.k === "Orak");
  const ms = med(ALL_STEPS.flatMap((s) => (Array.isArray(s.device) ? s.device : []).map((d: any) => d.qemuSignMs as number)).filter(Boolean));
  const [all, setAll] = useState(false);
  return (
    <Page>
      <section className="price">
        <img src="/art/cost-scale.webp" alt="A balance scale: a block of circuit board on one side, one small copper coin on the other" width={1536} height={1024} />
        <h1><span>One approval</span><strong>{orak ? orak.fee.toFixed(4) : "–"}<small> XLM</small></strong></h1>
      </section>
      <section className="load">
        <div className="wrap">
          <h2>{orak ? (orak.ins / LIMIT * 100).toFixed(1) : "–"}% of a transaction.</h2>
          <table>
            <thead className="sr"><tr><th>Who approved</th><th>Share of a transaction’s limit</th><th>Fee</th></tr></thead>
            <tbody>
              {kinds.map((x) => (
                <tr key={x.k} className={x.k === "Orak" ? "us" : ""}>
                  <th scope="row">{x.k}</th>
                  <td><i style={{ width: `${(x.ins / LIMIT) * 100 * 9}%` }} /><b title={`${x.ins.toLocaleString("en-US")} instructions, median of ${x.n}`}>{((x.ins / LIMIT) * 100).toFixed(1)}%</b></td>
                  <td>{x.fee < 0.1 ? x.fee.toFixed(4) : x.fee.toFixed(2)} XLM</td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="timing">
            <div><dt>Signing, in QEMU</dt><dd>{ms || "–"}<small> ms</small></dd></div>
            <div><dt>Signing, on the phone</dt>{PHONE.sign ? <dd title={`${PHONE.sign.p99} ms or less in 99 of 100, from ${PHONE.sign.runs} signatures`}>{Math.round(PHONE.sign.p50)}<small> ms</small></dd> : <dd className="blocked">BLOCKED</dd>}</div>
          </dl>
        </div>
      </section>
      <section className="ledger">
        <div className="wrap">
          <h2>Every transaction.</h2>
          <table className="table">
            <thead><tr><th>What</th><th>Run</th><th>Result</th><th className="num">Fee</th><th><span className="sr">Link</span></th></tr></thead>
            <tbody>
              {(all ? rows : rows.slice(0, 6)).map(({ s, run, name, fee, ins }) => (
                <tr key={s.tx!.hash} title={s.what}>
                  <td><b>{name}</b></td>
                  <td>{nameOf(run)}</td>
                  <td className={s.tx!.status === "SUCCESS" ? "up" : "down"}>{s.tx!.status === "SUCCESS" ? "Landed" : "Refused"}</td>
                  <td className="num" title={ins ? `${ins.toLocaleString("en-US")} instructions` : undefined}>{fmtXlm(+fee.toFixed(4))}</td>
                  <td><a className="on-chain" href={s.tx!.explorer} target="_blank" rel="noreferrer" title={s.tx!.hash}>On chain {Icons.ext}</a></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!all && rows.length > 6 && <button className="btn" onClick={() => setAll(true)}>All {rows.length}</button>}
        </div>
      </section>
    </Page>
  );
}

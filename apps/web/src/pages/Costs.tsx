// The cost table: what each kind of approval costs on testnet, from the recorded transactions only, plus the gate's
// measured numbers. On-device timing is BLOCKED and says so. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useState } from "react";
import { Page, Reveal } from "../components/Shell";
import { CostTable, Icons, ProofStat } from "../components/kit";
import { TXS, fmtXlm, shortHash, type Step } from "../data";
import "./landing.css";

function proofOf(s: Step) {
  if (/passkey/i.test(s.signer)) return /propos|key swap/i.test(s.what) ? "Passkey proposes a key swap (new storage entry, rent)" : "Passkey (P-256 WebAuthn)";
  if (/agent/i.test(s.signer)) return "Agent key (ed25519 allowance)";
  if (/WebAssembly|QEMU/.test(s.signer) && /allowance|passkey|rotation|key swap/i.test(s.what)) return "Orak changing the account’s settings";
  if (/WebAssembly|QEMU/.test(s.signer)) return /T1 and T3|two virtual/.test(s.what) ? "Two Oraks (2 × ed25519 + ML-DSA-65)" : "Orak (ed25519 + ML-DSA-65)";
  if (/attacker/i.test(s.signer)) return "Attacker (refused)";
  return /friendbot/i.test(s.signer) ? "Friendbot" : "Plain G-account transaction";
}
/** A small 3D render per kind of approver (renders, not the device). */
const ART_OF: Record<string, string> = {
  "Passkey (P-256 WebAuthn)": "/art/signer-passkey.webp",
  "Passkey proposes a key swap (new storage entry, rent)": "/art/recovery.webp",
  "Agent key (ed25519 allowance)": "/art/agent-puck.webp",
  "Orak (ed25519 + ML-DSA-65)": "/art/step-two-keys.webp",
  "Two Oraks (2 × ed25519 + ML-DSA-65)": "/art/multisig.webp",
  "Orak changing the account’s settings": "/art/step-check.webp",
};
const med = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : 0);

export default function Costs() {
  const rows = TXS.map((s) => ({ s, proof: proofOf(s), ins: s.tx!.instructions ?? 0, fee: Number(s.tx!.horizonChecked?.feeCharged ?? s.tx!.feeCharged ?? 0) / 1e7 }));
  const groups = new Map<string, typeof rows>();
  for (const r of rows) if (r.s.tx!.status === "SUCCESS" && !/^(Plain|Friendbot)/.test(r.proof)) groups.set(r.proof, [...(groups.get(r.proof) ?? []), r]);
  const order = ["Passkey (P-256 WebAuthn)", "Passkey proposes a key swap (new storage entry, rent)", "Agent key (ed25519 allowance)", "Orak (ed25519 + ML-DSA-65)", "Orak changing the account’s settings", "Two Oraks (2 × ed25519 + ML-DSA-65)"];
  const summary = order.filter((k) => groups.has(k)).map((k) => ({ k, rs: groups.get(k)! }));
  const qemuMs = TXS.flatMap((s) => (Array.isArray(s.device) ? s.device : []).map((d: any) => d.qemuSignMs as number)).filter(Boolean);
  const orakRow = ((rs) => rs && { fee: med(rs.map((r) => r.fee)), ins: med(rs.map((r) => r.ins)) })(groups.get("Orak (ed25519 + ML-DSA-65)"));
  const [all, setAll] = useState(false);
  return (
    <Page>
      <section className="cost-hero">
        <div className="wrap">
          <Reveal className="cost-copy">
            <h1>A post-quantum approval costs {orakRow ? orakRow.fee.toFixed(4) : "–"} XLM.</h1>
            <p className="lede">
              It uses {orakRow ? (orakRow.ins / 1e6).toFixed(1) : "–"}% of what one Stellar transaction may compute. These are medians
              over the recorded testnet transactions, with fees as Horizon charged them.
            </p>
          </Reveal>
        </div>
      </section>
      <section style={{ paddingTop: 0 }}>
        <div className="wrap">
          <div className="cost-stats">
            <ProofStat value={<>2.77<small>M</small></>} label="instructions to check one ML-DSA-65 signature" sub="of 100M a transaction may use" />
            <ProofStat value={<>{qemuMs.length ? med(qemuMs) : "-"}<small>ms</small></>} label="median time to sign, in Espressif QEMU" sub="QEMU’s clock, not the board’s" />
            <ProofStat value={<span className="blocked-v">BLOCKED</span>} label="time to sign on the ESP32" sub="no board plugged in; estimate 60 to 125 ms" />
          </div>
          <Reveal className="card">
            <CostTable
              rows={summary.map(({ k, rs }) => ({
                k,
                n: rs.length,
                ins: med(rs.map((r) => r.ins)),
                fee: med(rs.map((r) => r.fee)),
                href: rs[0].s.tx!.explorer,
                hash: shortHash(rs[0].s.tx!.hash),
                art: ART_OF[k],
              }))}
            />
          </Reveal>
          <h2 style={{ fontSize: 40, margin: "80px 0 24px" }}>Every transaction</h2>
          <div className="card scroll-x">
            <table className="table">
              <thead><tr><th>What</th><th>Result</th><th className="num">Instructions</th><th className="num">Fee (XLM)</th><th>Tx</th></tr></thead>
              <tbody>
                {(all ? rows : rows.slice(0, 10)).map(({ s, proof, ins, fee }) => (
                  <tr key={s.tx!.hash}>
                    <td>{s.what}<span className="sub">{s.run.id}, {proof}</span></td>
                    <td><span className={"pill " + (s.tx!.status === "SUCCESS" ? "ok" : "bad")}>{s.tx!.status === "SUCCESS" ? "landed" : "refused"}</span></td>
                    <td className="num">{ins ? ins.toLocaleString("en-US") : "-"}</td>
                    <td className="num">{fmtXlm(fee)}</td>
                    <td><a className="mono" href={s.tx!.explorer} target="_blank" rel="noreferrer">{shortHash(s.tx!.hash)} {Icons.ext}</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!all && rows.length > 10 && <button className="btn" style={{ marginTop: 18 }} onClick={() => setAll(true)}>Show all {rows.length}</button>}
          <p className="faint" style={{ marginTop: 18 }}>
            Deploy fees include the contract’s rent for its storage TTL. Refused transactions still pay their fee: the network ran __check_auth and said no.
          </p>
        </div>
      </section>
    </Page>
  );
}

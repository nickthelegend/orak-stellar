// The cost table: what each kind of approval costs on testnet, from the recorded transactions only, plus the gate's
// measured numbers. On-device timing is BLOCKED and says so. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Page, Reveal } from "../components/Shell";
import { ProofStat } from "../components/kit";
import { TXS, fmtXlm, shortHash, type Step } from "../data";
import "./landing.css";

function proofOf(s: Step) {
  if (/passkey/i.test(s.signer)) return /propos/i.test(s.what) ? "Passkey proposes a key swap (new storage entry, rent)" : "Passkey (P-256 WebAuthn)";
  if (/agent/i.test(s.signer)) return "Agent key (ed25519 allowance)";
  if (/QEMU/.test(s.signer)) return /T1 and T3|two virtual/.test(s.what) ? "Two Oraks (2 × ed25519 + ML-DSA-65)" : "Orak (ed25519 + ML-DSA-65)";
  if (/attacker/i.test(s.signer)) return "Attacker (refused)";
  return "Plain G-account transaction";
}
const med = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : 0);

export default function Costs() {
  const rows = TXS.map((s) => ({ s, proof: proofOf(s), ins: s.tx!.instructions ?? 0, fee: Number(s.tx!.horizonChecked?.feeCharged ?? s.tx!.feeCharged ?? 0) / 1e7 }));
  const groups = new Map<string, typeof rows>();
  for (const r of rows) if (r.s.tx!.status === "SUCCESS" && r.proof !== "Plain G-account transaction") groups.set(r.proof, [...(groups.get(r.proof) ?? []), r]);
  const order = ["Passkey (P-256 WebAuthn)", "Passkey proposes a key swap (new storage entry, rent)", "Agent key (ed25519 allowance)", "Orak (ed25519 + ML-DSA-65)", "Two Oraks (2 × ed25519 + ML-DSA-65)"];
  const summary = order.filter((k) => groups.has(k)).map((k) => ({ k, rs: groups.get(k)! }));
  const qemuMs = TXS.flatMap((s) => (Array.isArray(s.device) ? s.device : []).map((d: any) => d.qemuSignMs as number)).filter(Boolean);
  return (
    <Page>
      <section>
        <div className="wrap">
          <Reveal className="sec-head">
            <div>
              <span className="eyebrow">Demo 8 · cost table</span>
              <h1 className="h-page" style={{ fontSize: "clamp(40px,5vw,64px)" }}>What a post-quantum approval costs.</h1>
            </div>
            <p className="lede">Medians over the recorded testnet transactions. Instructions are the CPU budget each transaction declared after simulation; fees are what Horizon says was charged, rent included.</p>
          </Reveal>
          <div className="hero-stats" style={{ marginBottom: 40 }}>
            <ProofStat value={<>2.77<small>M</small></>} label="instructions for one ML-DSA-65 verify in Wasm" sub="of a 100 M per-tx budget" />
            <ProofStat value={<>{qemuMs.length ? med(qemuMs) : "-"}<small>ms</small></>} label="median sign time in Espressif QEMU" sub="QEMU wall clock, not the device" />
            <ProofStat value={<span className="down" style={{ fontSize: 26 }}>BLOCKED</span>} label="sign time on the ESP32" sub="board not plugged in · est. 60–125 ms p50" />
          </div>
          <Reveal className="card scroll-x">
            <table className="table">
              <thead><tr><th>Who approved</th><th className="num">Txs</th><th className="num">Median instructions</th><th className="num">Median fee</th><th>Example</th></tr></thead>
              <tbody>
                {summary.map(({ k, rs }) => (
                  <tr key={k}>
                    <td><b>{k}</b></td>
                    <td className="num">{rs.length}</td>
                    <td className="num">{med(rs.map((r) => r.ins)).toLocaleString("en-US")}</td>
                    <td className="num">{fmtXlm(med(rs.map((r) => r.fee)))} XLM</td>
                    <td><a className="mono" href={rs[0].s.tx!.explorer} target="_blank" rel="noreferrer">{shortHash(rs[0].s.tx!.hash)} ↗</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Reveal>
          <h2 style={{ fontSize: 30, margin: "64px 0 20px" }}>Every transaction</h2>
          <div className="card scroll-x">
            <table className="table">
              <thead><tr><th>What</th><th>Result</th><th className="num">Instructions</th><th className="num">Fee</th><th>Tx</th></tr></thead>
              <tbody>
                {rows.map(({ s, proof, ins, fee }) => (
                  <tr key={s.tx!.hash}>
                    <td>{s.what}<span className="sub">{s.run.id} · {proof}</span></td>
                    <td><span className={"pill " + (s.tx!.status === "SUCCESS" ? "ok" : "bad")}>{s.tx!.status === "SUCCESS" ? "landed" : "refused"}</span></td>
                    <td className="num">{ins ? ins.toLocaleString("en-US") : "-"}</td>
                    <td className="num">{fmtXlm(fee)}</td>
                    <td><a className="mono" href={s.tx!.explorer} target="_blank" rel="noreferrer">{shortHash(s.tx!.hash)} ↗</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="faint mono" style={{ marginTop: 18, fontSize: 12 }}>
            Deploy fees include the contract’s rent for its storage TTL. Refused transactions still pay their fee: the network ran __check_auth and said no.
          </p>
        </div>
      </section>
    </Page>
  );
}

// The cost table: what each kind of approval costs on testnet, from the recorded transactions only, plus the gate's
// measured numbers. On-device timing is BLOCKED and says so. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Page, Reveal } from "../components/Shell";
import { CostTable, Icons, ProofStat } from "../components/kit";
import { TXS, fmtXlm, shortHash, type Step } from "../data";
import "./landing.css";

function proofOf(s: Step) {
  if (/passkey/i.test(s.signer)) return /propos/i.test(s.what) ? "Passkey proposes a key swap (new storage entry, rent)" : "Passkey (P-256 WebAuthn)";
  if (/agent/i.test(s.signer)) return "Agent key (ed25519 allowance)";
  if (/QEMU/.test(s.signer)) return /T1 and T3|two virtual/.test(s.what) ? "Two Oraks (2 × ed25519 + ML-DSA-65)" : "Orak (ed25519 + ML-DSA-65)";
  if (/attacker/i.test(s.signer)) return "Attacker (refused)";
  return "Plain G-account transaction";
}
/** A small 3D render per kind of approver (renders, not the device). */
const ART_OF: Record<string, string> = {
  "Passkey (P-256 WebAuthn)": "/art/signer-passkey.webp",
  "Passkey proposes a key swap (new storage entry, rent)": "/art/recovery.webp",
  "Agent key (ed25519 allowance)": "/art/agent-puck.webp",
  "Orak (ed25519 + ML-DSA-65)": "/art/step-two-keys.webp",
  "Two Oraks (2 × ed25519 + ML-DSA-65)": "/art/multisig.webp",
};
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
      <section className="page-head">
        <div className="wrap page-head-grid">
          <Reveal className="sec-head" >
            <h1 className="h-page">What a post-quantum approval costs.</h1>
            <p className="lede">Demo 8. Medians over the recorded testnet transactions. Instructions are the CPU budget each transaction declared after simulation; fees are what Horizon says was charged, rent included.</p>
          </Reveal>
          <figure className="page-head-art">
            <img className="float" src="/art/costs.webp" alt="A 3D render of an aluminium balance scale weighing a small board against a coin" width={150} height={150} />
            <figcaption><span className="fig-tag">FIG. C</span> 3D render</figcaption>
          </figure>
        </div>
      </section>
      <section style={{ paddingTop: 0 }}>
        <div className="wrap">
          <div className="cost-stats">
            <ProofStat value={<>2.77<small>M</small></>} label="instructions for one ML-DSA-65 verify in Wasm" sub="of a 100 M per-tx budget" />
            <ProofStat value={<>{qemuMs.length ? med(qemuMs) : "-"}<small>ms</small></>} label="median sign time in Espressif QEMU" sub="QEMU wall clock, not the device" />
            <ProofStat value={<span className="blocked-v">BLOCKED</span>} label="sign time on the ESP32" sub="board not plugged in; estimate 60 to 125 ms p50" />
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
          <p className="faint render-note">Row art is 3D renders, not photos of the device.</p>
          <h2 style={{ fontSize: 30, margin: "64px 0 20px" }}>Every transaction</h2>
          <div className="card scroll-x">
            <table className="table">
              <thead><tr><th>What</th><th>Result</th><th className="num">Instructions</th><th className="num">Fee (XLM)</th><th>Tx</th></tr></thead>
              <tbody>
                {rows.map(({ s, proof, ins, fee }) => (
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
          <p className="faint" style={{ marginTop: 18, fontSize: 14 }}>
            Deploy fees include the contract’s rent for its storage TTL. Refused transactions still pay their fee: the network ran __check_auth and said no.
          </p>
        </div>
      </section>
    </Page>
  );
}

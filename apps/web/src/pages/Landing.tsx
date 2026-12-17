// Landing, in the hardware-signer leaders' order (Ledger / Trezor): claim + device, proof row, how it works,
// the comparison table, product cards (the four policies), proof from testnet, the device, FAQ, closing CTA.
// Every number comes from the recorded testnet runs. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Link } from "react-router-dom";
import { Page, Reveal } from "../components/Shell";
import { CompareTable, DecodedBytes, DeviceScreen, Icons, ProofStat, StepRail } from "../components/kit";
import { DEMOS, RUNS, STATS, fmtXlm, shortAddr, shortHash, shotUrl, type Run } from "../data";
import "./landing.css";

const run = (id: string) => RUNS.find((r) => r.id.startsWith(id));
const firstTx = (r: Run | undefined, status: "SUCCESS" | "FAILED") => r?.steps.find((s) => s.tx?.status === status)?.tx;

function TxLink({ r, status }: { r?: Run; status: "SUCCESS" | "FAILED" }) {
  const tx = firstTx(r, status);
  if (!tx) return <span className="faint mono">not run yet</span>;
  return (
    <a className="txl mono" href={tx.explorer} target="_blank" rel="noreferrer">
      <span className={"pill " + (status === "SUCCESS" ? "ok" : "bad")}>{status === "SUCCESS" ? "landed" : "refused on chain"}</span>
      {shortHash(tx.hash)} {Icons.ext}
    </a>
  );
}

export default function Landing() {
  const swap = run("2-");
  const swapped = swap?.steps[0];
  const honest = swap?.steps[1];
  const hd = (Array.isArray(honest?.device) ? honest?.device[0] : null) as any;
  const sd = swapped?.device as any;
  return (
    <Page>
      {/* hero */}
      <section className="hero">
        <div className="beam" aria-hidden="true" />
        <div className="wrap hero-grid">
          <div className="hero-copy">
            <span className="eyebrow">Stellar testnet · ed25519 + ML-DSA-65</span>
            <h1>A hacked laptop can’t move your money.</h1>
            <p className="lede">
              Orak is a pocket signer for a Stellar smart account. Every large payment needs two signatures from the device,
              ed25519 and the post-quantum ML-DSA-65, over bytes the Orak decodes and shows itself. Small ones go with your
              passkey, under a daily limit the contract enforces.
            </p>
            <div className="hero-cta">
              <Link to="/start" className="btn gold">Plug in your Orak</Link>
              <a href="#proof" className="btn">See the testnet runs</a>
            </div>
            <div className="hero-stats">
              <ProofStat value={STATS.txs} label="testnet transactions recorded" sub="each checked on Horizon" />
              <ProofStat value={STATS.refusedOnChain} label="attacks refused on chain" sub="FAILED, with real hashes" />
              <ProofStat value={<>2.77<small>M</small></>} label="instructions per ML-DSA-65 verify" sub="Soroban, Protocol 30" />
            </div>
          </div>
          <div className="hero-art">
            <img className="hero-render float" src="/art/hero-beam.webp" alt="The Orak: a black pocket signer with a gold edge, lit from above" width={1536} height={1024} />
            {honest?.screenshots?.[0] && (
              <div className="hero-screen">
                <DeviceScreen src={shotUrl(honest.screenshots[0])} alt="The Orak's review screen: you send 20 XLM to Alice's address, read from the bytes" caption="the real review screen, demo 2" />
              </div>
            )}
          </div>
        </div>
        <div className="wrap">
          <p className="honest mono">
            <span className="chip bad"><span className="dot" /> Board: BLOCKED</span> The firmware builds for the HW-951 board (ESP32, 3.5″ touch),
            but the board is not plugged in yet. Every Orak signature on this site came from the same firmware running in Espressif QEMU, and says so.
          </p>
        </div>
      </section>

      {/* how it works */}
      <section id="how" className="hair">
        <div className="wrap">
          <Reveal className="sec-head">
            <div>
              <span className="eyebrow">How a payment gets out</span>
              <h2>Six steps. Two of them only the Orak can do.</h2>
            </div>
            <p className="lede">
              The laptop never holds a key that can move money alone. It builds the payment and asks; the Orak reads the same
              bytes the network will hash, shows them, and signs only while you hold.
            </p>
          </Reveal>
          <Reveal>
            <StepRail
              steps={[
                { n: "01", title: "The laptop builds the payment", detail: "A Soroban call (here an XLM transfer) and its authorization entry, simulated on testnet RPC.", where: "laptop" },
                { n: "02", title: "The Orak decodes the auth bytes", detail: "It parses the HashIdPreimage itself: network, nonce, expiry, contract, function, amount, destination. If what the laptop said differs, it won’t sign.", where: "Orak" },
                { n: "03", title: "You hold Sign for 1.2 seconds", detail: "A ring fills under your thumb. Let go early and nothing happens. Reject is always one tap.", where: "Orak" },
                { n: "04", title: "ed25519 and ML-DSA-65, both", detail: "Keys come from your 24 words. ML-DSA-65 runs as a big job in its own 20 KB task, then the secret is wiped.", where: "Orak" },
                { n: "05", title: "__check_auth verifies both halves", detail: "The account contract checks the ed25519 signature and calls ml_dsa_65_verify with the context “orak-stellar/v1”. Missing either: refused.", where: "Soroban" },
                { n: "06", title: "The ledger has it", detail: "The bridge waits for the result and checks the same hash on Horizon before it says done.", where: "testnet" },
              ]}
            />
          </Reveal>
        </div>
      </section>

      {/* decoded bytes */}
      <section className="hair stage">
        <div className="wrap">
          <Reveal className="sec-head">
            <div>
              <span className="eyebrow">Clear signing</span>
              <h2>Malware swapped the address. The Orak said so.</h2>
            </div>
            <p className="lede">
              Demo 2 on testnet: the laptop showed 20 XLM to Alice, the bytes paid the attacker. The Orak compares what it
              decoded with what the laptop claimed, turns the screen red and offers only Reject.
            </p>
          </Reveal>
          <div className="decoded-grid">
            <Reveal className="decoded-col">
              {sd ? (
                <DecodedBytes
                  tone="bad"
                  title="Swapped by malware"
                  rows={[
                    ["action", sd.title],
                    ["to", sd.to, "bad"],
                    ["amount", `${sd.amount} XLM`],
                    ["laptop said", "Alice, 20 XLM"],
                    ["result", "WON'T SIGN · rejected", "bad"],
                  ]}
                  foot="No transaction exists for this one: the Orak answered with a refusal, not a signature."
                />
              ) : (
                <div className="state">Demo 2 has not been run yet.</div>
              )}
              {swapped?.screenshots?.[0] && <DeviceScreen src={shotUrl(swapped.screenshots[0])} alt="The Orak's red WON'T SIGN screen showing the attacker's address" caption="the swapped review" />}
            </Reveal>
            <Reveal className="decoded-col" delay={120}>
              {hd ? (
                <DecodedBytes
                  title="The real payment"
                  rows={[
                    ["action", hd.review.title],
                    ["to", hd.review.to, "ok"],
                    ["amount", `${hd.review.amount} ${hd.review.asset}`],
                    ["signatures", "ed25519 + ML-DSA-65"],
                    ["tx", honest?.tx ? <a href={honest.tx.explorer} target="_blank" rel="noreferrer">{shortHash(honest.tx.hash)} ↗</a> : "-"],
                  ]}
                  foot={<>Signed in {hd.qemuSignMs} ms of QEMU time ({hd.attempts} ML-DSA attempts). Not device time.</>}
                />
              ) : (
                <div className="state">Demo 2 has not been run yet.</div>
              )}
              {honest?.screenshots?.[1] && <DeviceScreen src={shotUrl(honest.screenshots[1])} alt="The Orak's Signed screen" caption="after the hold" />}
            </Reveal>
          </div>
        </div>
      </section>

      {/* comparison */}
      <section className="hair">
        <div className="wrap">
          <Reveal className="sec-head">
            <div>
              <span className="eyebrow">Why a device</span>
              <h2>What each setup stops.</h2>
            </div>
            <p className="lede">An honest table. A passkey smart wallet is a big step up from a hot key; it still trusts the screen of the machine that asks.</p>
          </Reveal>
          <Reveal>
            <CompareTable
              cols={["Orak account", "Software wallet", "Passkey-only smart wallet"]}
              rows={[
                { label: "Laptop malware alone can’t pay", cells: ["yes", "no", "part"], notes: ["keys never leave the Orak", "the key is on the laptop", "the passkey can’t leak, but it signs what the page asks"] },
                { label: "You see what you sign, from the bytes", cells: ["yes", "no", "no"], notes: ["the Orak decodes the XDR", "the app’s screen can be faked", "the OS prompt names the site, not the payment"] },
                { label: "Holds if ed25519 / P-256 break", cells: ["yes", "no", "no"], notes: ["ML-DSA-65 is required too", "one classical key", "one classical key"] },
                { label: "Limits enforced on chain", cells: ["yes", "no", "part"], notes: ["daily limit and agent caps in __check_auth", "none", "if the contract has them"] },
                { label: "A lost device isn’t lost money", cells: ["yes", "yes", "part"], notes: ["24 words, or a timelocked key swap", "seed phrase", "depends on passkey sync"] },
              ]}
            />
          </Reveal>
        </div>
      </section>

      {/* policies */}
      <section className="hair stage" id="policies">
        <div className="wrap">
          <Reveal className="sec-head">
            <div>
              <span className="eyebrow">One account, four rules</span>
              <h2>The contract decides who may sign what.</h2>
            </div>
            <p className="lede">Each rule lives in the account’s __check_auth and each one ran on testnet. The links open the real transactions.</p>
          </Reveal>
          <div className="bento">
            {[
              { img: "/art/gauge.webp", t: "Daily limit", d: "Your passkey alone may send up to 50 XLM a day. Above that, the contract asks for the Orak.", r: run("3-") },
              { img: "/art/agent.webp", t: "Agent allowance", d: "An AI agent’s key may pay only allowlisted addresses: 5 XLM a payment, 12 a day. Anything else waits for you.", r: run("4-") },
              { img: "/art/multisig.webp", t: "2-of-3 treasury", d: "Three Oraks, any two. One approval is refused on chain with BelowThreshold.", r: run("6-") },
              { img: "/art/hourglass.webp", t: "Lost Orak", d: "Restore the same keys from 24 words, or swap in a new device under a timelock your old Orak can cancel.", r: run("5-") },
            ].map((c, i) => (
              <Reveal key={c.t} className="bento-cell" delay={i * 80}>
                <img src={c.img} alt="" width={280} height={280} loading="lazy" />
                <h3>{c.t}</h3>
                <p className="muted">{c.d}</p>
                <div className="bento-tx">
                  <TxLink r={c.r} status="SUCCESS" />
                  <TxLink r={c.r} status="FAILED" />
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* proof */}
      <section className="hair" id="proof">
        <div className="wrap">
          <Reveal className="sec-head">
            <div>
              <span className="eyebrow">Proof, not promises</span>
              <h2>Every demo, on testnet.</h2>
            </div>
            <p className="lede">
              {STATS.demosPassed} of {STATS.demos} demos passed in the latest recorded runs
              {STATS.lastRun ? `, ${new Date(STATS.lastRun).toUTCString().slice(5, 22)} UTC` : ""}. Refusals were put on chain on purpose, so you can see the account say no.
            </p>
          </Reveal>
          <Reveal className="card scroll-x">
            <table className="table">
              <thead>
                <tr><th>Demo</th><th>Result</th><th>Signer</th><th className="num">Txs</th><th>Latest</th></tr>
              </thead>
              <tbody>
                {DEMOS.map((r) => {
                  const txs = r.steps.filter((s) => s.tx);
                  const last = txs[txs.length - 1]?.tx;
                  return (
                    <tr key={r.id}>
                      <td><b>{r.title}</b><span className="sub">{r.steps.length} steps · {txs.filter((s) => s.tx!.status === "FAILED").length} refused on chain</span></td>
                      <td><span className={"pill " + (r.passed ? "ok" : "bad")}>{r.passed ? "pass" : "fail"}</span></td>
                      <td className="muted">{r.steps.some((s) => /QEMU/.test(s.signer)) ? "Espressif QEMU firmware" : "software keys"}</td>
                      <td className="num">{txs.length}</td>
                      <td>{last ? <a className="mono" href={last.explorer} target="_blank" rel="noreferrer">{shortHash(last.hash)} ↗</a> : <span className="faint">-</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Reveal>
          <div className="proof-links">
            <Link to="/costs" className="btn sm">Cost of each approval</Link>
            <Link to="/docs#verify" className="btn sm">Verify it in one command</Link>
            {STATS.vault && <a className="btn sm" href={`https://stellar.expert/explorer/testnet/contract/${STATS.vault}`} target="_blank" rel="noreferrer">Vault {shortAddr(STATS.vault)} ↗</a>}
          </div>
        </div>
      </section>

      {/* the device */}
      <section className="hair stage device-sec">
        <div className="wrap device-grid">
          <Reveal className="device-art">
            <img src="/art/exploded.webp" alt="The Orak taken apart: glass, screen, ESP32 board, battery, back shell" width={1024} height={1536} loading="lazy" />
          </Reveal>
          <Reveal className="device-copy">
            <span className="eyebrow">The device</span>
            <h2>A $15 board, read like a contract.</h2>
            <dl className="specs">
              <div><dt>Board</dt><dd>HW-951: ESP32-WROOM-32, no PSRAM, 3.5″ ST7796 touch</dd></div>
              <div><dt>Keys</dt><dd>24 words → BIP39 seed → ed25519 (SEP-0005, m/44′/148′/0′) and ML-DSA-65 (FIPS 204 from a 32-byte seed)</dd></div>
              <div><dt>Signing</dt><dd>ML-DSA-65 hedged, in its own 20 KB task; 14.2 KB peak stack in QEMU</dd></div>
              <div><dt>Firmware</dt><dd>715 KB device build, 625 KB QEMU build; arduino-cli, ESP32 core 3.3.10</dd></div>
              <div><dt>On the board</dt><dd><span className="chip bad"><span className="dot" /> BLOCKED</span> flashing and timing wait for the board to be plugged in</dd></div>
            </dl>
            <Link to="/device" className="btn">Every screen of the Orak</Link>
          </Reveal>
        </div>
      </section>

      {/* faq */}
      <section className="hair">
        <div className="wrap faq">
          <div>
            <span className="eyebrow">Questions</span>
            <h2>Asked by people who hold keys.</h2>
          </div>
          <div className="faq-list">
            {[
              ["Is this on mainnet?", "No. Orak Stellar is testnet only. The account contract, the firmware and the bridge are hackathon software, unaudited."],
              ["Why ML-DSA-65 and not only ed25519?", "A large enough quantum computer could recover an ed25519 secret from its public key. The account then still refuses: it needs an ML-DSA-65 signature too, which Shor’s algorithm doesn’t break. Demo 1 shows the ed25519 key alone being refused on chain."],
              ["Does the laptop ever see my words?", "New words are made on the Orak and shown only on its screen; no message sends them out. Restoring is different in this version: the words go in over USB from the laptop (the demos restore virtual Oraks that way). Typing them on the Orak itself is not built yet."],
              ["What did the board run?", "Nothing yet: it isn’t plugged in. The firmware is built for it; every signature so far came from the same code in Espressif QEMU, labelled on screen and in every record."],
              ["What does a passkey do here?", "Small payments under the daily limit, and starting a key swap that only lands after the timelock. Your Orak can cancel that swap."],
            ].map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p className="muted">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* closing */}
      <section className="closing">
        <div className="wrap closing-inner">
          <img src="/art/plug.webp" alt="" width={320} height={320} loading="lazy" />
          <div>
            <h2>Plug it in. Hold to sign.</h2>
            <p className="lede">The bridge finds the Orak on USB and refuses to sign without it. No board? Run the QEMU Orak, labelled as such.</p>
            <div className="hero-cta">
              <Link to="/start" className="btn gold">Plug in your Orak</Link>
              <Link to="/docs" className="btn">Read the docs</Link>
            </div>
            <p className="faint mono" style={{ marginTop: 18 }}>vault balance and limits are live in the app · {fmtXlm(50)} XLM daily passkey limit on the demo vault</p>
          </div>
        </div>
      </section>
    </Page>
  );
}

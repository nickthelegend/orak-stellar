// Landing, in the hardware-signer leaders' order (Ledger Live / Trezor Suite / Keystone): claim + device, proof right
// after the hero (every demo on testnet), how a payment gets out, clear signing on the device, the comparison table,
// the four account rules, the device, FAQ, closing CTA. Every number comes from the recorded testnet runs.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Link } from "react-router-dom";
import { Page, Reveal } from "../components/Shell";
import { CompareTable, DecodedBytes, DeviceScreen, Icons, ProofStat, TrackRail } from "../components/kit";
import { DEMOS, RUNS, STATS, fmtXlm, shortAddr, shortHash, shotUrl, type Run } from "../data";
import "./landing.css";
import { CountUp } from "../components/motion";

const run = (id: string) => RUNS.find((r) => r.id.startsWith(id));
const firstTx = (r: Run | undefined, status: "SUCCESS" | "FAILED") => r?.steps.find((s) => s.tx?.status === status)?.tx;

function TxLink({ r, status }: { r?: Run; status: "SUCCESS" | "FAILED" }) {
  const tx = firstTx(r, status);
  if (!tx) return <span className="txl faint">{status === "SUCCESS" ? "No landed tx recorded" : "No refusal recorded"}</span>;
  return (
    <a className="txl" href={tx.explorer} target="_blank" rel="noreferrer">
      <span className={"pill " + (status === "SUCCESS" ? "ok" : "bad")}>{status === "SUCCESS" ? "landed" : "refused on chain"}</span>
      <span className="mono">{shortHash(tx.hash)}</span> {Icons.ext}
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
        <div className="wrap hero-grid">
          <div className="hero-copy">
            <span className="chip"><span className="dot" style={{ background: "var(--copper)" }} /> ed25519 + ML-DSA-65 on Stellar testnet</span>
            <h1>A hacked laptop can’t move your money.</h1>
            <p className="lede">
              A pocket signer for your Stellar smart account. Large payments need its ed25519 and post-quantum ML-DSA-65
              signatures, over bytes it decodes itself.
            </p>
            <div className="hero-cta">
              <Link to="/start" className="btn primary has-disc">Plug in your Orak <span className="btn-disc">{Icons.arrow}</span></Link>
              <a href="#proof" className="btn">See the testnet runs</a>
            </div>
            <div className="hero-stats">
              <ProofStat value={<CountUp value={STATS.txs} format={(n) => String(Math.round(n))} />} label="testnet transactions recorded" sub="each one checked on Horizon" />
              <ProofStat value={<CountUp value={STATS.refusedOnChain} format={(n) => String(Math.round(n))} />} label="attacks refused on chain" sub="FAILED, with real hashes" />
              <ProofStat value={<><CountUp value={2.77} format={(n) => n.toFixed(2)} /><small>M</small></>} label="instructions per ML-DSA-65 verify" sub="Soroban, Protocol 30" />
            </div>
          </div>
          <div className="hero-art">
            <figure className="hero-fig">
              <img className="hero-render" src="/art/hero.webp" alt="A 3D render of the Orak: a palm-size signer in a cast grey casing with a copper-braided USB-C cable" width={1236} height={1024} />
              {honest?.screenshots?.[0] && (
                <div className="hero-screen">
                  <DeviceScreen size="sm" src={shotUrl(honest.screenshots[0])} alt="The Orak's review screen: you send 20 XLM to Alice's address, read from the bytes" />
                </div>
              )}
            </figure>
            <p className="hero-cap">3D render of the Orak. Inset: the firmware’s real review screen, recorded in Espressif QEMU, not the device.</p>
          </div>
        </div>
        <div className="wrap">
          <p className="honest">
            <span className="chip bad"><span className="dot" /> Board: BLOCKED</span>
            <span>The firmware builds for the HW-951 board (ESP32, 3.5″ touch), but the board is not plugged in yet. Every Orak signature on this site came from the same firmware in Espressif QEMU, and is labelled that way.</span>
          </p>
        </div>
      </section>

      {/* proof right after the hero */}
      <section id="proof" className="proof">
        <div className="wrap">
          <Reveal className="sec-head row">
            <div className="grid" style={{ gap: 14 }}>
              <h2>Every demo, on testnet.</h2>
              <p className="lede">
                {STATS.demosPassed} of {STATS.demos} demos passed in the latest recorded runs
                {STATS.lastRun ? `, ${new Date(STATS.lastRun).toUTCString().slice(5, 22)} UTC` : ""}. Refusals were put on chain on purpose, so you can watch the account say no.
              </p>
            </div>
            <div className="proof-links">
              <img className="proof-art float" src="/art/proof.webp" alt="A 3D render of seven test boards in an aluminium rack, one per demo" width={120} height={120} loading="lazy" />
              <Link to="/docs#verify" className="btn sm">Verify it in one command</Link>
              {STATS.vault && <a className="btn sm" href={`https://stellar.expert/explorer/testnet/contract/${STATS.vault}`} target="_blank" rel="noreferrer">Vault {shortAddr(STATS.vault)} {Icons.ext}</a>}
            </div>
          </Reveal>
          {DEMOS.length === 0 ? (
            <div className="state center"><img src="/art/empty.webp" alt="" width={120} height={120} /><h3>No runs recorded yet</h3><p className="muted">Run <code>pnpm demo</code> to put the seven demos on testnet.</p></div>
          ) : (
            <Reveal className="runs">
              {DEMOS.map((r) => {
                const txs = r.steps.filter((s) => s.tx);
                const refused = txs.filter((s) => s.tx!.status === "FAILED").length;
                const last = txs[txs.length - 1]?.tx;
                const n = r.id.split("-")[0];
                return (
                  <article key={r.id} className="run">
                    <div className="run-top">
                      <span className="run-n">{n.padStart(2, "0")}</span>
                      <span className={"pill " + (r.passed ? "ok" : "bad")}>{r.passed ? "passed" : "failed"}</span>
                    </div>
                    <h3>{r.title}</h3>
                    <dl className="run-facts">
                      <div><dt>Steps</dt><dd>{r.steps.length}</dd></div>
                      <div><dt>Txs</dt><dd>{txs.length}</dd></div>
                      <div><dt>Refused</dt><dd className={refused ? "down" : ""}>{refused}</dd></div>
                    </dl>
                    <div className="run-foot">
                      <span className="faint">{r.steps.some((s) => /QEMU/.test(s.signer)) ? "Orak firmware in QEMU" : "software keys"}</span>
                      {last ? <a className="mono" href={last.explorer} target="_blank" rel="noreferrer">{shortHash(last.hash)} {Icons.ext}</a> : <span className="faint">no tx</span>}
                    </div>
                  </article>
                );
              })}
            </Reveal>
          )}
        </div>
      </section>

      {/* how it works */}
      <section id="how" className="how">
        <div className="wrap how-grid">
          <Reveal className="sec-head how-head">
            <h2>Six steps. Two only the Orak can do.</h2>
            <p className="lede">
              The laptop never holds a key that can move money alone. It builds the payment and asks; the Orak reads the same
              bytes the network will hash, shows them, and signs only while you hold.
            </p>
            <Link to="/docs#account" className="btn sm" style={{ justifySelf: "start" }}>How the account checks it</Link>
          </Reveal>
          <div className="card how-card">
            <TrackRail
              steps={[
                { n: "01", title: "The laptop builds the payment", detail: "A Soroban call (here an XLM transfer) and its authorization entry, simulated on testnet RPC.", where: "laptop", art: { src: "/art/step-build.webp", alt: "A 3D render of a laptop with a small solder-mask board on its keyboard" } },
                { n: "02", title: "The Orak decodes the auth bytes", detail: "It parses the HashIdPreimage itself: network, nonce, expiry, contract, function, amount, destination. If the laptop said otherwise, it won’t sign.", where: "Orak", art: { src: "/art/step-decode.webp", alt: "A 3D render of a cast aluminium reader taking in a ribbon of circuit board" } },
                { n: "03", title: "You hold Sign for 1.2 seconds", detail: "An arc fills under your thumb. Let go early and nothing happens. Reject is always one tap.", where: "Orak", art: { src: "/art/step-hold.webp", alt: "A 3D render of a round aluminium button ringed by a copper arc" } },
                { n: "04", title: "ed25519 and ML-DSA-65, both", detail: "Keys come from your 24 words. ML-DSA-65 runs as a big job in its own 20 KB task, then the secret is wiped.", where: "Orak", art: { src: "/art/step-two-keys.webp", alt: "A 3D render of two copper keys on one ring, one plain and one lattice" } },
                { n: "05", title: "__check_auth verifies both halves", detail: "The account contract checks the ed25519 signature and calls ml_dsa_65_verify with the context “orak-stellar/v1”. Missing either: refused.", where: "Soroban", art: { src: "/art/step-check.webp", alt: "A 3D render of two copper keys standing in a solder-mask lock block" } },
                { n: "06", title: "The ledger has it", detail: "The bridge waits for the result and checks the same hash on Horizon before it says done.", where: "testnet", art: { src: "/art/step-ledger.webp", alt: "A 3D render of a stack of aluminium plates with copper edges" } },
              ]}
            />
            <p className="faint render-note">Step art is 3D renders, not photos of the device.</p>
          </div>
        </div>
      </section>

      {/* clear signing, on the deck */}
      <section className="deck">
        <div className="wrap">
          <Reveal className="sec-head">
            <h2>Malware swapped the address. The Orak said so.</h2>
            <p className="lede">
              Demo 2 on testnet: the laptop showed 20 XLM to Alice, the bytes paid the attacker. The Orak compares what it decoded
              with what the laptop claimed, turns the screen red and offers only Reject.
            </p>
          </Reveal>
          <div className="clear-grid">
            <Reveal className="clear-col">
              {swapped?.screenshots?.[0] && <DeviceScreen size="sm" src={shotUrl(swapped.screenshots[0])} alt="The Orak's red WON'T SIGN screen showing the attacker's address" />}
              {sd ? (
                <DecodedBytes
                  tone="bad"
                  title="Swapped by malware"
                  rows={[
                    ["action", sd.title],
                    ["to", sd.to, "bad"],
                    ["amount", `${sd.amount} XLM`],
                    ["laptop said", "Alice, 20 XLM"],
                    ["result", "WON'T SIGN, rejected", "bad"],
                  ]}
                  foot="No transaction exists for this one: the Orak answered with a refusal, not a signature."
                />
              ) : (
                <div className="state center"><h3>Demo 2 has not been run yet</h3><p className="muted">Run <code>pnpm demo</code>.</p></div>
              )}
            </Reveal>
            <Reveal className="clear-col" delay={120}>
              {honest?.screenshots?.[1] && <DeviceScreen size="sm" src={shotUrl(honest.screenshots[1])} alt="The Orak's Signed screen" />}
              {hd ? (
                <DecodedBytes
                  title="The real payment"
                  rows={[
                    ["action", hd.review.title],
                    ["to", hd.review.to, "ok"],
                    ["amount", `${hd.review.amount} ${hd.review.asset}`],
                    ["signatures", "ed25519 + ML-DSA-65"],
                    ["tx", honest?.tx ? <a href={honest.tx.explorer} target="_blank" rel="noreferrer">{shortHash(honest.tx.hash)} {Icons.ext}</a> : "-"],
                  ]}
                  foot={<>Signed in {hd.qemuSignMs} ms of QEMU time ({hd.attempts} ML-DSA attempts). Not device time.</>}
                />
              ) : (
                <div className="state center"><h3>Demo 2 has not been run yet</h3><p className="muted">Run <code>pnpm demo</code>.</p></div>
              )}
            </Reveal>
          </div>
        </div>
      </section>

      {/* comparison */}
      <section className="compare-sec">
        <div className="wrap">
          <Reveal className="sec-head">
            <h2>What each setup stops.</h2>
            <p className="lede">A passkey smart wallet is a big step up from a hot key. It still trusts the screen of the machine that asks.</p>
          </Reveal>
          <img className="compare-art" src="/art/laptop.webp" alt="" width={640} height={544} loading="lazy" />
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
      <section className="rules-sec" id="policies">
        <div className="wrap">
          <Reveal className="sec-head">
            <h2>One account, four rules.</h2>
            <p className="lede">Each rule lives in the account’s __check_auth, and each one ran on testnet. The links open the real transactions.</p>
          </Reveal>
          <div className="policy-grid">
            {[
              { img: "/art/limit.webp", t: "Daily limit", d: "Your passkey alone may send up to 50 XLM a day. Above that, the contract asks for the Orak.", r: run("3-") },
              { img: "/art/agent.webp", t: "Agent allowance", d: "An AI agent’s key may pay only allowlisted addresses: 5 XLM a payment, 12 a day. Anything else waits for you.", r: run("4-") },
              { img: "/art/multisig.webp", t: "2-of-3 treasury", d: "Three Oraks, any two. One approval alone is refused on chain with BelowThreshold.", r: run("6-") },
              { img: "/art/recovery.webp", t: "Lost Orak", d: "Restore the same keys from 24 words, or swap in a new device under a timelock your old Orak can cancel.", r: run("5-") },
            ].map((c, i) => (
              <Reveal key={c.t} className="policy" delay={i * 80}>
                <div className="policy-art"><img src={c.img} alt="" width={320} height={320} loading="lazy" /></div>
                <h3>{c.t}</h3>
                <p className="muted">{c.d}</p>
                <div className="policy-tx">
                  <TxLink r={c.r} status="SUCCESS" />
                  <TxLink r={c.r} status="FAILED" />
                </div>
              </Reveal>
            ))}
          </div>
          <p className="faint render-note">Object art is 3D renders, not photos of the device.</p>
        </div>
      </section>

      {/* the device */}
      <section className="device-sec">
        <div className="wrap device-grid">
          <Reveal className="device-art">
            <figure>
              <img src="/art/exploded.webp" alt="A 3D render of the Orak taken apart: glass, screen, ESP32 board, battery, back shell" width={572} height={1000} loading="lazy" />
              <figcaption><span className="fig-tag">FIG. 1</span> 3D render of the layers, not the board</figcaption>
            </figure>
          </Reveal>
          <Reveal className="device-copy">
            <h2>A $15 board, read like a contract.</h2>
            <dl className="specs">
              <div><dt><span className="fig-tag">BOARD</span></dt><dd>HW-951: ESP32-WROOM-32, no PSRAM, 3.5″ ST7796 touch</dd></div>
              <div><dt><span className="fig-tag">KEYS</span></dt><dd>24 words → BIP39 seed → ed25519 (SEP-0005, m/44′/148′/0′) and ML-DSA-65 (FIPS 204 from a 32-byte seed)</dd></div>
              <div><dt><span className="fig-tag">SIGNING</span></dt><dd>ML-DSA-65 hedged, in its own 20 KB task; 14.2 KB peak stack in QEMU</dd></div>
              <div><dt><span className="fig-tag">FIRMWARE</span></dt><dd>715 KB device build, 625 KB QEMU build; arduino-cli, ESP32 core 3.3.10</dd></div>
              <div><dt><span className="fig-tag">ON BOARD</span></dt><dd><span className="chip bad"><span className="dot" /> BLOCKED</span> flashing and timing wait for the board to be plugged in</dd></div>
            </dl>
            <Link to="/device" className="btn has-disc">Every screen of the Orak <span className="btn-disc dark">{Icons.arrow}</span></Link>
          </Reveal>
        </div>
      </section>

      {/* faq */}
      <section className="faq-sec">
        <div className="wrap faq">
          <h2>Asked by people who hold keys.</h2>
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
        <div className="wrap">
          <div className="closing-card">
            <img src="/art/plug.webp" alt="" width={800} height={632} loading="lazy" />
            <div className="closing-copy">
              <h2>Plug it in. Hold to sign.</h2>
              <p className="lede">The bridge finds the Orak on USB and refuses to sign without it. No board? Run the QEMU Orak, labelled as such.</p>
              <div className="hero-cta">
                <Link to="/start" className="btn primary has-disc">Plug in your Orak <span className="btn-disc">{Icons.arrow}</span></Link>
                <Link to="/docs" className="btn">Read the docs</Link>
              </div>
              <p className="faint" style={{ fontSize: 14 }}>The demo vault’s passkey limit is {fmtXlm(50)} XLM a day; its live balance and limits are in the app.</p>
            </div>
          </div>
        </div>
      </section>
    </Page>
  );
}

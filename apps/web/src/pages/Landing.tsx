// Landing, in the hardware-signer leaders' order (Ledger Live / Trezor Suite / Keystone): claim + device, proof right
// after the hero (every demo on testnet), how a payment gets out, clear signing on the device, the comparison table,
// the four account rules, the device, FAQ, closing CTA. Every number comes from the recorded testnet runs.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { lazy, Suspense } from "react";
import { Link } from "react-router-dom";
import { Page, Reveal } from "../components/Shell";
import { CompareTable, DecodedBytes, DeviceScreen, Icons, ProofStat, TrackRail } from "../components/kit";
import { DEMOS, RUNS, STATS, shortHash, shotUrl, type Run } from "../data";
import "./landing.css";
import { CountUp } from "../components/motion";

const HeroOrak = lazy(() => import("../orak/HeroOrak"));
const whole = (n: number) => String(Math.round(n));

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
      {/* hero: the product itself, live in the dock */}
      <section className="hero">
        <div className="hero-scene">
          <div className="hero-orak on-light">
            <Suspense fallback={<div className="orak"><div className="orak-body"><img src="/art/orak-front.webp" alt="" width={944} height={1384} /></div></div>}>
              <HeroOrak />
            </Suspense>
          </div>
        </div>
        <div className="wrap hero-wrap">
          <div className="hero-copy">
            <h1>A hacked laptop can’t move your money.</h1>
            <p className="lede">
              Orak is a pocket signer for your Stellar account. It reads each payment from the raw bytes and signs only
              while you hold, with ed25519 and a post-quantum key.
            </p>
            <div className="hero-cta">
              <Link to="/try" className="btn primary has-disc">Try it on testnet <span className="btn-disc">{Icons.arrow}</span></Link>
              <Link to="/start" className="btn">Plug in your Orak</Link>
            </div>
            <p className="hero-hint">No board, wallet or sign-up. Or hold the button on the Orak right here.</p>
          </div>
        </div>
      </section>

      {/* proof right after the hero */}
      <section id="proof" className="proof">
        <div className="wrap proof-grid">
          <Reveal className="proof-lead">
            <h2>It already said no, {STATS.refusedOnChain} times, on chain.</h2>
            <p className="lede">
              {DEMOS.length === 8 ? "Eight" : DEMOS.length} recorded demos on Stellar testnet. The attacks were sent on purpose, so you can open each one and watch it fail.
            </p>
            <div className="proof-figs">
              <ProofStat value={<CountUp value={STATS.txs} format={whole} />} label="transactions, each checked on Horizon" />
              <ProofStat value={<CountUp value={STATS.refusedOnChain} format={whole} />} label="attacks refused by the network" />
              <ProofStat value={<><CountUp value={2.77} format={(n) => n.toFixed(2)} /><small>M</small></>} label="instructions to check a post-quantum signature, of 100M" />
            </div>
            <div className="proof-links">
              <Link to="/docs#verify" className="btn">Verify it in one command</Link>
              {STATS.vault && <a className="btn" href={`https://stellar.expert/explorer/testnet/contract/${STATS.vault}`} target="_blank" rel="noreferrer">The demo vault {Icons.ext}</a>}
            </div>
          </Reveal>
          {DEMOS.length === 0 ? (
            <div className="state center"><img src="/art/empty.webp" alt="" width={120} height={120} /><h3>No runs recorded yet</h3><p className="muted">Run <code>pnpm demo</code> to put the seven demos on testnet.</p></div>
          ) : (
            <Reveal className="runs">
              {DEMOS.map((r, i) => {
                const txs = r.steps.filter((s) => s.tx);
                const refused = txs.filter((s) => s.tx!.status === "FAILED").length;
                const last = txs[txs.length - 1]?.tx;
                const body = (
                  <>
                    <span className="run-n">{i + 1}</span>
                    <span className="run-t">
                      <b>{r.title}</b>
                      <small>{txs.length} transaction{txs.length === 1 ? "" : "s"}{refused ? `, ${refused} refused` : ""}. {r.steps.some((s) => /WebAssembly/.test(s.signer)) ? "Orak firmware in a browser" : r.steps.some((s) => /QEMU/.test(s.signer)) ? "Orak firmware in QEMU" : "Software keys"}</small>
                    </span>
                    <span className={"pill " + (r.passed ? "ok" : "bad")}>{r.passed ? "passed" : "failed"}</span>
                    {last ? Icons.ext : <span />}
                  </>
                );
                return last ? <a key={r.id} className="run" href={last.explorer} target="_blank" rel="noreferrer" title={last.hash}>{body}</a> : <div key={r.id} className="run">{body}</div>;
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
          </div>
        </div>
      </section>

      {/* clear signing, on the deck */}
      <section className="deck">
        <div className="attack-band">
          <div className="wrap">
            <Reveal className="attack-copy">
              <h2>Malware swapped the address. The Orak said so.</h2>
              <p className="lede">
                The laptop showed 20 XLM to Alice. The bytes paid the attacker. The Orak compares the two, turns red and offers only Reject.
              </p>
              <Link to="/try/attack" className="btn primary has-disc">Attack it yourself <span className="btn-disc">{Icons.arrow}</span></Link>
            </Reveal>
          </div>
        </div>
        <div className="wrap">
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
              { img: "/art/recovery.webp", t: "Lost Orak", d: "Restore the same keys from 24 words, or swap in a new Orak after a wait that your old one can cancel.", r: run("5-") },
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
        </div>
      </section>

      {/* losing it */}
      <section className="lose-band">
        <div className="wrap">
          <Reveal className="lose-copy">
            <h2>Lose the Orak. Keep the money.</h2>
            <p className="lede">A passkey can ask for a new Orak, but the account makes everyone wait first. If a thief asked, your old Orak cancels it.</p>
            <Link to="/try/rotate" className="btn primary has-disc">Practice losing it <span className="btn-disc">{Icons.arrow}</span></Link>
          </Reveal>
        </div>
      </section>

      {/* the device */}
      <section className="device-sec">
        <div className="wrap device-grid">
          <Reveal className="device-art">
            <figure>
              <img src="/art/exploded.webp" alt="A 3D render of the Orak taken apart: glass, screen, ESP32 board, battery, back shell" width={572} height={1000} loading="lazy" />
              <figcaption>3D render of the layers, not a photo of the board</figcaption>
            </figure>
          </Reveal>
          <Reveal className="device-copy">
            <h2>A $15 board, read like a contract.</h2>
            <dl className="specs">
              <div><dt>Board</dt><dd>HW-951: ESP32-WROOM-32, no PSRAM, 3.5″ ST7796 touch</dd></div>
              <div><dt>Keys</dt><dd>24 words → BIP39 seed → ed25519 (SEP-0005, m/44′/148′/0′) and ML-DSA-65 (FIPS 204 from a 32-byte seed)</dd></div>
              <div><dt>Signing</dt><dd>ML-DSA-65 hedged, in its own 20 KB task; 14.2 KB peak stack in QEMU</dd></div>
              <div><dt>Firmware</dt><dd>715 KB device build, 625 KB QEMU build; arduino-cli, ESP32 core 3.3.10</dd></div>
              <div><dt>On the board</dt><dd><span className="chip bad"><span className="dot" /> BLOCKED</span> The firmware builds for it, but no board has been plugged in yet. Recorded signatures came from the same firmware in Espressif QEMU; the one on this page runs in your browser.</dd></div>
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
              ["Is the Orak in the browser safe to use?", "It’s for trying, not for keeping. It runs the real firmware, but its keys sit in this browser’s storage, where malware could read them. The hardware exists so that they don’t."],
              ["What did the board run?", "Nothing yet: it isn’t plugged in. The firmware is built for it. The recorded signatures came from the same code in Espressif QEMU, and the Orak on this site is that code compiled for the browser. Both say so on their screens."],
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
              <p className="lede">The bridge finds the Orak on USB and won’t sign without it. No board? The same firmware runs in your browser.</p>
              <div className="hero-cta">
                <Link to="/try" className="btn primary has-disc">Try it on testnet <span className="btn-disc">{Icons.arrow}</span></Link>
                <Link to="/start" className="btn">Plug in your Orak</Link>
                <Link to="/docs" className="btn">Read the docs</Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </Page>
  );
}

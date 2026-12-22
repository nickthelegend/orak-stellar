// Docs: run it, verify it, how the keys and checks work, and the honest limits. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Page } from "../components/Shell";
import { CompareTable, Icons } from "../components/kit";
import { RUNS, STATS } from "../data";
import "./docs.css";
import "./landing.css";

const TOC: [string, string][] = [
  ["run", "Run it"],
  ["verify", "Verify it yourself"],
  ["account", "The account contract"],
  ["rules", "Four rules, on testnet"],
  ["compare", "What each setup stops"],
  ["keys", "Keys and backup words"],
  ["software", "The Orak in your browser"],
  ["bridge", "The bridge"],
  ["board", "The board"],
  ["security", "Security notes"],
  ["blocked", "What is BLOCKED"],
  ["questions", "Questions"],
];

const RULES: [string, string, string][] = [
  ["3-", "Daily limit", "A passkey alone may send up to 50 XLM a day. Above that, the contract asks for the Orak."],
  ["4-", "Agent allowance", "An AI agent’s key may pay only allowlisted addresses: 5 XLM a payment, 12 a day. Anything else waits for you."],
  ["6-", "2-of-3 treasury", "Three Oraks, any two. One approval alone is refused with BelowThreshold."],
  ["5-", "Lost Orak", "Restore the same keys from 24 words, or swap in a new Orak after a wait that your old one can cancel."],
];
const QUESTIONS: [string, string][] = [
  ["Is this on mainnet?", "No. Orak Stellar is testnet only. The account contract, the firmware and the bridge are hackathon software, unaudited."],
  ["Why ML-DSA-65 and not only ed25519?", "A large enough quantum computer could recover an ed25519 secret from its public key. The account then still refuses: it needs an ML-DSA-65 signature too, which Shor’s algorithm doesn’t break. Demo 1 shows the ed25519 key alone being refused on chain."],
  ["Does the laptop ever see my words?", "New words are made on the Orak and shown only on its screen; no message sends them out. Restoring is different in this version: the words go in over USB from the laptop (the demos restore virtual Oraks that way). Typing them on the Orak itself is not built yet."],
  ["Is the Orak in the browser safe to use?", "It’s for trying, not for keeping. It runs the real firmware, but its keys sit in this browser’s storage, where malware could read them. The hardware exists so that they don’t."],
  ["What did the board run?", "Nothing yet: it isn’t plugged in. The firmware is built for it. The recorded signatures came from the same code in Espressif QEMU, and the Orak on this site is that code compiled for the browser. Both say so on their screens."],
  ["Do the keypad’s keys work?", "On this site, yes: # holds the button the Orak is showing, * rejects, and the digits type an amount or pick an attack. The site passes them to the firmware as touches. The firmware itself only knows * so far; reading the phone’s own keypad is not built yet."],
  ["What does a passkey do here?", "Small payments under the daily limit, and starting a key swap that only lands after the timelock. Your Orak can cancel that swap."],
];
/** The first landed and the first refused transaction of a recorded run. */
function Seen({ id }: { id: string }) {
  const steps = RUNS.find((r) => r.id.startsWith(id))?.steps ?? [];
  return (
    <>
      {(["SUCCESS", "FAILED"] as const).map((st) => {
        const tx = steps.find((s) => s.tx?.status === st)?.tx;
        return tx && <span key={st}>{" "}<a href={tx.explorer} target="_blank" rel="noreferrer" title={tx.hash}>{st === "SUCCESS" ? "Landed" : "Refused"} {Icons.ext}</a></span>;
      })}
    </>
  );
}

export default function Docs() {
  return (
    <Page>
      <div className="wrap docs">
        <nav className="docs-toc" aria-label="On this page">
          <span className="toc-h">On this page</span>
          {TOC.map(([id, t]) => <a key={id} href={`#${id}`}>{t}</a>)}
        </nav>
        <article className="docs-body">
          <div className="docs-head">
            <div>
              <h1 className="h-page">Orak Stellar docs</h1>
              <p className="lede">A Soroban smart account that needs ed25519 and ML-DSA-65 from a hardware signer, the signer’s firmware, a local bridge and this app. Testnet only.</p>
            </div>
            <figure className="page-head-art">
              <img className="float" src="/art/docs-head.webp" alt="A 3D render of a book whose pages are solder-mask boards with copper traces" width={130} height={130} />
            </figure>
          </div>

          <h2 id="run" className="h2-art"><img src="/art/docs-run.webp" alt="" width={44} height={44} loading="lazy" />Run it</h2>
          <pre className="code-block">{`pnpm install
pnpm start                    # this site on http://localhost:7457. Ctrl-C stops everything`}</pre>
          <p>That is all it takes to open an account, pay, attack it and replace its Orak on testnet. No keys, no wallet, no toolchain.</p>
          <p>To build and test everything else:</p>
          <pre className="code-block">{`git submodule update --init  # mldsa-native (or clone with --recurse-submodules)
pnpm test:contract            # contract tests (native host)
pnpm test:firmware            # firmware core on the host, SDK and browser Orak tests
pnpm build:contract           # the account Wasm the demos deploy
pnpm build:firmware           # QEMU image (arduino-cli, ESP32 core 3.3.10)
pnpm build:wasm               # the browser Orak (clang with a wasm32 target)
firmware/tools/get-qemu.sh    # Espressif QEMU, once
pnpm demo:setup               # testnet accounts, contracts, virtual Oraks
pnpm demo                     # demos 1-7 on testnet, results in demos/results
pnpm bridge                   # the site with a USB Orak
pnpm bridge:qemu              # or with the firmware in Espressif QEMU, labelled`}</pre>
          <p>Without an Orak on USB, the bridge answers every signing request with <b>409 Plug in your Orak</b>. Nothing else signs in its place.</p>

          <h2 id="verify" className="h2-art"><img src="/art/docs-verify.webp" alt="" width={44} height={44} loading="lazy" />Verify it yourself</h2>
          <pre className="code-block">{`pnpm verify`}</pre>
          <p>One command: it reads every recorded transaction in <code>demos/results</code> ({STATS.txs} of them), fetches each from Horizon and checks that the ones that should have landed did and the refusals failed on chain. It needs no keys.</p>

          <h2 id="account">The account contract</h2>
          <p><code>contracts/orak-account</code> is a custom account (soroban-sdk 30). Its <code>__check_auth</code> takes a list of signatures over the authorization payload and accepts one of:</p>
          <ul>
            <li><b>Orak:</b> ed25519 over <code>"orak-stellar/v1" ‖ payload</code> and <code>ml_dsa_65_verify(pk, payload, sig, "orak-stellar/v1")</code>, from enough distinct Orak slots to meet the threshold.</li>
            <li><b>Passkey:</b> a WebAuthn secp256r1 signature, only for SAC transfers that keep today’s passkey spend under the daily limit, and for proposing a key swap.</li>
            <li><b>Agent:</b> ed25519 over <code>"orak-agent/v1" ‖ payload</code>, only for SAC transfers to allowlisted addresses within per-payment and per-day caps.</li>
          </ul>
          <p>Every other call on the account (config, agent, cancelling a swap) needs the Orak. Refusals come back as account errors: <code>PqSignatureMissing</code>, <code>BelowThreshold</code>, <code>OverDailyLimit</code>, <code>NotAllowlisted</code>, <code>OverAgentCap</code>, <code>TimelockActive</code> and others.</p>

          <h2 id="rules">Four rules, on testnet</h2>
          <p>Each rule lives in the account’s <code>__check_auth</code>, and each one ran on testnet.</p>
          <ul>{RULES.map(([id, t, d]) => <li key={id}><b>{t}.</b> {d}<Seen id={id} /></li>)}</ul>

          <h2 id="compare">What each setup stops</h2>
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

          <h2 id="keys">Keys and backup words</h2>
          <p>24 BIP39 words → BIP39 seed. ed25519 is SEP-0005 (SLIP-0010, m/44′/148′/0′), so the same words give the same G-address in any SEP-5 wallet. The ML-DSA-65 seed is <code>HMAC-SHA512("Orak ML-DSA-65 seed v1", seed)[0..32]</code>, fed to FIPS 204 key generation. Demo 5 restores a fresh Orak from the words and signs with the same keys.</p>

          <h2 id="software">The Orak in your browser</h2>
          <p><a href="/try">Try an Orak</a> runs the Orak’s own C and C++ (screens, 24 words, transaction decoding, ed25519, ML-DSA-65) compiled to WebAssembly. The page around it plays the laptop: it builds each payment, asks, and submits what comes back.</p>
          <ul>
            <li><b>It is not hardware.</b> Its keys sit in this browser’s storage. Malware on this computer, or this page, could read them. The attack page does exactly that to show what the second signature is for.</li>
            <li><b>It is not an emulator either.</b> There is no ESP32 in it: no PIN chip, no flash, no board timing. For that there is Espressif QEMU, and then the board.</li>
            <li><b>The account is real.</b> A new contract on testnet, paid for by a throwaway key that friendbot funds. “Start over” forgets the keys, and nobody can sign for that account again.</li>
          </ul>

          <h2 id="bridge">The bridge</h2>
          <p><code>packages/bridge</code> listens on 127.0.0.1 only and refuses requests from other web origins. It builds the payment, asks the Orak, verifies both signatures itself, submits, and waits for the result. Endpoints: <code>/api/status</code>, <code>/api/usb</code>, <code>/api/account</code>, <code>/api/activity</code>, <code>/api/send</code>, <code>/api/pending</code>, <code>/api/results</code>; the QEMU-only <code>/api/screen.png</code> and <code>/api/qemu/hold</code> exist because a virtual Orak has no finger.</p>

          <h2 id="board">The board</h2>
          <ul>
            <li><b>Hardware:</b> HW-951: ESP32-WROOM-32, no PSRAM, 3.5″ ST7796 touch, in a frosted flip-phone case with a 12-key keypad. About $15.</li>
            <li><b>Signing:</b> ML-DSA-65 hedged, in its own 20 KB task; 14.2 KB peak stack in QEMU.</li>
            <li><b>Firmware:</b> 715 KB device build, 625 KB QEMU build; arduino-cli, ESP32 core 3.3.10.</li>
            <li><b>The 3D phone on this site</b> is a model made from photos of the real one (<code>model/build.py</code>), with the firmware’s live picture on its screen.</li>
          </ul>

          <h2 id="security" className="h2-art"><img src="/art/docs-security.webp" alt="" width={44} height={44} loading="lazy" />Security notes</h2>
          <ul>
            <li>The Orak signs only what it decoded: it parses the Soroban authorization preimage itself and refuses if the laptop’s claim differs (demo 2).</li>
            <li>Post-quantum protection covers settlement authorization (this account). The fee-paying G-account and Stellar’s transaction envelope are still ed25519.</li>
            <li>ML-DSA-65 signing on an ESP32 has no side-channel hardening; the firmware keeps only the 32-byte ML-DSA seed resident and wipes the expanded key after each job.</li>
            <li>An ML-DSA verify costs about 2.8 M of the 100 M instruction budget, so a 2-of-3 approval fits with room to spare.</li>
            <li>Unaudited hackathon code. Testnet only.</li>
          </ul>

          <h2 id="blocked" className="h2-art"><img src="/art/docs-blocked.webp" alt="" width={44} height={44} loading="lazy" />What is BLOCKED</h2>
          <p>The physical board is not plugged in. Flashing, on-device sign time, stack and heap, and a physical hold-to-sign wait for it (<code>firmware-spike/flash.sh</code>). Every Orak signature so far came from the same firmware in Espressif QEMU or in a browser, and is labelled that way in the records, on the Orak’s screen and on this site.</p>

          <h2 id="questions">Questions</h2>
          {QUESTIONS.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
        </article>
      </div>
    </Page>
  );
}

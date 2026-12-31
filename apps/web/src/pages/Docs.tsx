// Docs: run it, verify it, how the keys and checks work, and the honest limits. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Page } from "../components/Shell";
import { CompareTable, Icons } from "../components/kit";
import { RUNS, STATS } from "../data";
import "./docs.css";

const TOC: [string, string][] = [
  ["run", "Run it"],
  ["verify", "Verify it yourself"],
  ["sdk", "In your own code"],
  ["account", "The account contract"],
  ["rules", "Five rules, on testnet"],
  ["compare", "What each setup stops"],
  ["keys", "Keys and backup words"],
  ["software", "The Orak in your browser"],
  ["bridge", "The bridge"],
  ["board", "The board"],
  ["security", "Security notes"],
  ["blocked", "The real phone"],
  ["questions", "Questions"],
];

const RULES: [string, string, string][] = [
  ["3-", "Daily limit", "A passkey alone may send up to 50 XLM a day. Above that, the contract asks for the Orak."],
  ["4-", "Agent allowance", "An AI agent’s key may pay only allowlisted addresses: 5 XLM a payment, 12 a day. Anything else waits for you."],
  ["6-", "2-of-3 treasury", "Three Oraks, any two. One approval alone is refused with BelowThreshold."],
  ["10-", "Trusted friends", "Any one of the people you picked can lock the passkey and the agent. Enough of them together bring in a new Orak, after a wait that your old one can cancel."],
  ["5-", "Lost Orak", "Restore the same keys from 24 words, or swap in a new Orak after a wait that your old one can cancel."],
];
const QUESTIONS: [string, string][] = [
  ["Is this on mainnet?", "No. Orak Stellar is testnet only. The account contract, the firmware and the bridge are hackathon software, unaudited."],
  ["What are the two keys?", "Today’s key is ed25519, the kind Stellar uses now. The quantum-safe key is ML-DSA-65, the signature NIST standardised as FIPS 204. An Orak holds both, and the account asks for both."],
  ["What did the quantum computer do?", "We played it: our own test on testnet, with a copy of our own ed25519 key. It signed for 5,000 XLM, its signature was genuine, and Stellar refused with PqSignatureMissing. The link is on the home page, and in the README."],
  ["Why isn’t today’s key enough?", "A large enough quantum computer could recover an ed25519 secret from its public key. The account then still refuses: it needs an ML-DSA-65 signature too, which Shor’s algorithm doesn’t break. Demo 1 shows the ed25519 key alone being refused on chain."],
  ["Does the laptop ever see my words?", "New words are made on the Orak and shown only on its screen; no message sends them out. To restore, you type them on the Orak too, five or six presses a word. An Orak takes no words from a laptop."],
  ["Is the Orak in the browser safe to use?", "It’s for trying, not for keeping. It runs the real firmware, but its keys sit in this browser’s storage, where malware could read them. The hardware exists so that they don’t."],
  ["What did the board run?", "Nothing of ours yet: this firmware isn’t on the phone. It is built for it. The recorded signatures came from the same code in Espressif QEMU, and the Orak on this site is that code compiled for the browser. Both say so on their screens."],
  ["Do the keypad’s keys work?", "On this site, yes: # holds the button the Orak is showing, * rejects, and the digits type an amount or pick an attack. The keys go straight to the firmware. Its code for the phone’s own keypad is built and tested on a computer, not yet on the phone."],
  ["What can my friends do?", "Lock the account, and bring it back with a new Orak. They can’t spend or change a setting. Enough of them together can take the account if you don’t look during the wait, so pick people who wouldn’t. You pick the wait when you open the account: a day, three days, or 60 seconds to try it."],
  ["Can my old account have friends?", "Not if you opened it before December 30, 2026. Its contract can’t be changed, by anybody. It works as before; for friends, open a new account and move the money."],
  ["What does a passkey do here?", "Small payments under the daily limit, and starting a key swap that only lands after the timelock. Your Orak can cancel that swap."],
];
/** The first landed and the first refused transaction of a recorded run. */
function Seen({ id }: { id: string }) {
  const steps = RUNS.find((r) => r.id.startsWith(id))?.steps ?? [];
  return (
    <>
      {(["SUCCESS", "FAILED"] as const).map((st) => {
        const tx = steps.find((s) => s.tx?.status === st)?.tx;
        return tx && <span key={st}>{" "}<a className="seen" href={tx.explorer} target="_blank" rel="noreferrer" title={tx.hash}>{st === "SUCCESS" ? "Landed" : "Refused"} {Icons.ext}</a></span>;
      })}
    </>
  );
}

/** Commands, each with its note beside it, or under it in a smaller window. */
function Cmds({ children }: { children: string }) {
  return <pre className="code-block">{children.split("\n").map((l, i) => <span key={i}>{l.replace(/#.*/, "")}{l.includes("#") ? <i>{l.slice(l.indexOf("#")) + "\n"}</i> : "\n"}</span>)}</pre>;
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
            </div>
            <figure className="page-head-art">
              <img className="float" src="/art/docs-head.webp" alt="A 3D render of a book whose pages are solder-mask boards with copper traces" width={130} height={130} />
            </figure>
          </div>

          <h2 id="run">Run it</h2>
          <Cmds>{`git clone https://github.com/nickthelegend/orak-stellar && cd orak-stellar
pnpm install
pnpm start                    # this site on http://localhost:7457. Ctrl-C stops everything`}</Cmds>
          <p>That is all it takes to open an account, pay, attack it and replace its Orak on testnet. No keys, no wallet, no toolchain.</p>
          <p>To build and test everything else:</p>
          <Cmds>{`git submodule update --init  # mldsa-native (or clone with --recurse-submodules)
pnpm test:contract            # contract tests (native host)
pnpm test:firmware            # firmware core on the host, SDK and browser Orak tests
pnpm build:contract           # the account Wasm the demos deploy
pnpm build:firmware           # QEMU image (arduino-cli, ESP32 core 3.3.10)
pnpm build:wasm               # the browser Orak (clang with a wasm32 target)
firmware/tools/get-qemu.sh    # Espressif QEMU, once
pnpm demo:setup               # testnet accounts, contracts, virtual Oraks
pnpm demo                     # demos 1-7 on testnet, results in demos/results
pnpm demo:friends             # demo 10, trusted friends, on a new account
pnpm bridge                   # the site with a USB Orak
pnpm bridge:qemu              # or with the firmware in Espressif QEMU, labelled`}</Cmds>
          <p>Without an Orak on USB, the bridge answers every signing request with <b>409 Plug in your Orak</b>. Nothing else signs in its place.</p>

          <h2 id="verify">Verify it yourself</h2>
          <Cmds>{`pnpm verify`}</Cmds>
          <p>One command: it reads every recorded transaction in <code>demos/results</code> ({STATS.txs} of them), fetches each from Horizon and checks that the ones that should have landed did and the refusals failed on chain. It needs no keys.</p>

          <h2 id="sdk">In your own code</h2>
          <Cmds>{`npm install orak-sdk @stellar/stellar-sdk`}</Cmds>
          <p>Save this as <code>read.mjs</code> and run <code>node read.mjs</code>. It needs no Orak and no key.</p>
          <Cmds>{`import { accountInfo, server } from "orak-sdk";

// the account of the first real Orak
const account = await accountInfo(server(), "CCTN4GW6A76MZNE4JRX3PREOOZN3ALARKHEX4SJ4YYLBOKPX2TULS3BA");
console.log(account.balanceXlm, "XLM");`}</Cmds>
          <p>It also asks an Orak over USB, checks both signatures and sends the payment, on testnet only. The rest is on <a href="https://www.npmjs.com/package/orak-sdk" target="_blank" rel="noreferrer">its npm page</a>.</p>

          <h2 id="account">The account contract</h2>
          <p><code>contracts/orak-account</code> is a custom account (soroban-sdk 30). Its <code>__check_auth</code> takes a list of signatures over the authorization payload and accepts one of:</p>
          <ul>
            <li><b>Orak:</b> ed25519 over <code>"orak-stellar/v1" ‖ payload</code> and <code>ml_dsa_65_verify(pk, payload, sig, "orak-stellar/v1")</code>, from enough distinct Orak slots to meet the threshold.</li>
            <li><b>Passkey:</b> a WebAuthn secp256r1 signature, only for SAC transfers that keep today’s passkey spend under the daily limit, and for proposing a key swap.</li>
            <li><b>Agent:</b> ed25519 over <code>"orak-agent/v1" ‖ payload</code>, only for SAC transfers to allowlisted addresses within per-payment and per-day caps.</li>
          </ul>
          <p>A friend’s <code>friend_lock</code> and <code>bring_back</code> need that friend’s own signature, and no friend can ask for anything else (<a href="https://github.com/nickthelegend/orak-stellar/blob/main/SECURITY.md#friends-who-can-bring-it-back">who can do what</a>). Every other call on the account (config, agent, the list of friends, unlocking, cancelling a swap) needs the Orak. Refusals come back as account errors: <code>PqSignatureMissing</code>, <code>BelowThreshold</code>, <code>OverDailyLimit</code>, <code>NotAllowlisted</code>, <code>OverAgentCap</code>, <code>TimelockActive</code>, <code>Locked</code>, <code>NotFriend</code> and others.</p>

          <h2 id="rules">Five rules, on testnet</h2>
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
              { label: "A lost device isn’t lost money", cells: ["yes", "yes", "part"], notes: ["24 words, a timelocked key swap, or friends you picked", "seed phrase", "depends on passkey sync"] },
            ]}
          />

          <h2 id="keys">Keys and backup words</h2>
          <p>24 BIP39 words → BIP39 seed. ed25519 is SEP-0005 (SLIP-0010, m/44′/148′/0′), so the same words give the same G-address in any SEP-5 wallet. The ML-DSA-65 seed is <code>HMAC-SHA512("Orak ML-DSA-65 seed v1", seed)[0..32]</code>, fed to FIPS 204 key generation. Demo 5 restores a fresh Orak from the words and signs with the same keys.</p>
          <p>To restore, press <b>I have my 24 words</b> on an Orak without keys and type them with its 12 keys: one press per letter, <code>0</code> for the next match, <code>#</code> to take it. If the 24 don’t add up, the Orak lists them and you pick the wrong one. The Orak in the browser takes them too, for tests: never type a real wallet’s words into a website.</p>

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
            <li><b>Firmware:</b> 742 KB device build, 628 KB QEMU build; arduino-cli, ESP32 core 3.3.10.</li>
            <li><b>The 3D phone on this site</b> is a model made from photos of the real one (<code>model/build.py</code>), with the firmware’s live picture on its screen.</li>
          </ul>

          <h2 id="security">Security notes</h2>
          <ul>
            <li>The Orak signs only what it decoded: it parses the Soroban authorization preimage itself and refuses if the laptop’s claim differs (demo 2).</li>
            <li>Post-quantum protection covers settlement authorization (this account). The fee-paying G-account and Stellar’s transaction envelope are still ed25519.</li>
            <li>ML-DSA-65 signing on an ESP32 has no side-channel hardening; the firmware keeps only the 32-byte ML-DSA seed resident and wipes the expanded key after each job.</li>
            <li>An ML-DSA verify costs about 2.8 M of the 100 M instruction budget, so a 2-of-3 approval fits with room to spare.</li>
            <li>Unaudited hackathon code. Testnet only.</li>
          </ul>

          <h2 id="blocked">The real phone</h2>
          <p>A real Orak signed <a href="https://stellar.expert/explorer/testnet/tx/e6aaf79b123856a0317f2b79d7dd380ce3efe78d8124389d8fa929e808c87d09" target="_blank" rel="noreferrer">one payment</a> on December 30, held by hand. Both signatures took 351 ms. The ML-DSA-65 signature alone, 500 times on that chip with a test key: 105 ms half the time, 562 ms or less 99 times in 100, 870 ms at worst. Every other Orak signature came from the same firmware in Espressif QEMU or in a browser, and is labelled that way in the records, on the Orak’s screen and on this site.</p>

          <h2 id="questions">Questions</h2>
          {QUESTIONS.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
        </article>
      </div>
    </Page>
  );
}

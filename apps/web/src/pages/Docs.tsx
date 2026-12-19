// Docs: run it, verify it, how the keys and checks work, and the honest limits. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Page } from "../components/Shell";
import { STATS } from "../data";
import "./docs.css";
import "./landing.css";

const TOC: [string, string][] = [
  ["run", "Run it"],
  ["verify", "Verify it yourself"],
  ["account", "The account contract"],
  ["keys", "Keys and backup words"],
  ["bridge", "The bridge"],
  ["security", "Security notes"],
  ["blocked", "What is BLOCKED"],
];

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
              <figcaption><span className="fig-tag">FIG. D</span> 3D renders</figcaption>
            </figure>
          </div>

          <h2 id="run" className="h2-art"><img src="/art/docs-run.webp" alt="" width={44} height={44} loading="lazy" />Run it</h2>
          <pre className="code-block">{`git submodule update --init  # mldsa-native (or clone with --recurse-submodules)
pnpm install
pnpm test:contract            # 26 contract tests (native host)
pnpm test:firmware            # firmware core on the host + SDK tests
pnpm build:contract           # the account Wasm the demos deploy
pnpm build:firmware           # QEMU image (arduino-cli, ESP32 core 3.3.10)
firmware/tools/get-qemu.sh    # Espressif QEMU, once
pnpm demo:setup               # testnet accounts, contracts, virtual Oraks
pnpm demo                     # demos 1-7 on testnet, results in demos/results
pnpm web:build && pnpm bridge # this app on http://127.0.0.1:7457, USB Orak only
pnpm bridge:qemu              # or the firmware in Espressif QEMU, labelled`}</pre>
          <p>Without an Orak on USB, <code>pnpm bridge</code> answers every signing request with <b>409 Plug in your Orak</b>. Nothing else signs in its place.</p>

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
          <p>Every other call on the account (config, agent, cancelling a swap) needs the Orak. Refusals come back as account errors: <code>PqSignatureMissing</code>, <code>BelowThreshold</code>, <code>OverDailyLimit</code>, <code>AgentNotAllowed</code>, <code>AgentOverCap</code>, <code>TimelockActive</code> and others.</p>

          <h2 id="keys">Keys and backup words</h2>
          <p>24 BIP39 words → BIP39 seed. ed25519 is SEP-0005 (SLIP-0010, m/44′/148′/0′), so the same words give the same G-address in any SEP-5 wallet. The ML-DSA-65 seed is <code>HMAC-SHA512("Orak ML-DSA-65 seed v1", seed)[0..32]</code>, fed to FIPS 204 key generation. Demo 5 restores a fresh Orak from the words and signs with the same keys.</p>

          <h2 id="bridge">The bridge</h2>
          <p><code>packages/bridge</code> listens on 127.0.0.1 only and refuses requests from other web origins. It builds the payment, asks the Orak, verifies both signatures itself, submits, and waits for the result. Endpoints: <code>/api/status</code>, <code>/api/account</code>, <code>/api/activity</code>, <code>/api/send</code>, <code>/api/pending</code>, <code>/api/results</code>; the QEMU-only <code>/api/screen.png</code> and <code>/api/qemu/hold</code> exist because a virtual Orak has no finger.</p>

          <h2 id="security" className="h2-art"><img src="/art/docs-security.webp" alt="" width={44} height={44} loading="lazy" />Security notes</h2>
          <ul>
            <li>The Orak signs only what it decoded: it parses the Soroban authorization preimage itself and refuses if the laptop’s claim differs (demo 2).</li>
            <li>Post-quantum protection covers settlement authorization (this account). The fee-paying G-account and Stellar’s transaction envelope are still ed25519.</li>
            <li>ML-DSA-65 signing on an ESP32 has no side-channel hardening; the firmware keeps only the 32-byte ML-DSA seed resident and wipes the expanded key after each job.</li>
            <li>An ML-DSA verify costs about 2.8 M of the 100 M instruction budget, so a 2-of-3 approval fits with room to spare.</li>
            <li>Unaudited hackathon code. Testnet only.</li>
          </ul>

          <h2 id="blocked" className="h2-art"><img src="/art/docs-blocked.webp" alt="" width={44} height={44} loading="lazy" />What is BLOCKED</h2>
          <p>The physical board is not plugged in. Flashing, on-device sign time, stack and heap, and a physical hold-to-sign wait for it (<code>firmware-spike/flash.sh</code>). Every Orak signature so far came from the same firmware in Espressif QEMU and is labelled that way in the records, on the virtual screen and on this site.</p>
        </article>
      </div>
    </Page>
  );
}

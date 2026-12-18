// Onboarding: the two-pane connect screen (Ledger Live's "connect your device": steps left, the device right).
// It reads the bridge's /api/status; nothing here pretends a device is present. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Link } from "react-router-dom";
import { usePoll, type Status } from "../api";
import { Page } from "../components/Shell";
import { Addr, Icons } from "../components/kit";
import "./app.css";

function Step({ n, title, state, children }: { n: number; title: string; state: "done" | "now" | "todo" | "bad"; children?: React.ReactNode }) {
  return (
    <li className={"cstep " + state}>
      <span className="cstep-n" aria-hidden="true">{state === "done" ? Icons.check : state === "bad" ? "!" : n}</span>
      <div>
        <h3>{title}</h3>
        {children && <div className="muted cstep-body">{children}</div>}
      </div>
    </li>
  );
}

export default function Start() {
  const st = usePoll<Status>("/api/status", 3000);
  const ok = st.state === "ok" ? st.data : null;
  const bridgeUp = !!ok;
  const signer = ok?.signer ?? null;
  const ready = !!(signer && ok?.account);
  return (
    <Page>
      <section className="connect">
        <div className="wrap connect-grid">
          <div className="connect-copy">
            <h1 className="h-page">Plug in your Orak</h1>
            <p className="lede">The web app never holds a key. It talks to a small bridge on your computer, and the bridge talks to the Orak over USB.</p>
            <ol className="csteps">
              <Step n={1} title="Start the bridge" state={st.state === "loading" ? "now" : bridgeUp ? "done" : "bad"}>
                {bridgeUp ? (
                  <span>Running: <span className="mono">{ok!.bridge}</span> on {ok!.network}.</span>
                ) : st.state === "loading" ? (
                  "Looking for the bridge on 127.0.0.1:7457…"
                ) : (
                  <>Not running. In the repo: <code className="code">pnpm bridge</code>. No board yet? <code className="code">pnpm bridge:qemu</code> runs the Orak firmware in Espressif QEMU, labelled as such.</>
                )}
              </Step>
              <Step n={2} title="Connect the Orak by USB" state={!bridgeUp ? "todo" : signer ? "done" : "now"}>
                {signer ? (
                  signer.kind === "qemu" ? (
                    <><span className="chip qemu"><span className="dot" /> {signer.label}</span> A virtual Orak, not the device. It runs the same firmware image.</>
                  ) : (
                    <><span className="chip ok"><span className="dot" /> {signer.label}</span></>
                  )
                ) : bridgeUp ? (
                  "Waiting for an Orak on USB. Unlock it with its PIN; the bridge asks for its public keys only."
                ) : (
                  "Plug the Orak into this computer with a data USB-C cable."
                )}
              </Step>
              <Step n={3} title="Check the two keys" state={signer ? "done" : "todo"}>
                {signer ? (
                  <div className="keys">
                    <span>ed25519</span><Addr a={signer.address} full />
                    <span>ML-DSA-65</span><span className="mono">{signer.pqFingerprint}</span>
                  </div>
                ) : (
                  "Both keys come from the same 24 words: ed25519 for Stellar, ML-DSA-65 for the post-quantum half."
                )}
              </Step>
              <Step n={4} title="Open the account" state={ready ? "now" : ok && !ok.account ? "bad" : "todo"}>
                {ok && !ok.account ? (
                  <>Setup required: no Orak account yet. Run <code className="code">pnpm --filter orak-stellar-demos setup</code> to deploy one on testnet.</>
                ) : ready ? (
                  <>Account <Addr a={ok!.account!} /> on testnet.</>
                ) : (
                  "The account is a Soroban contract that checks both signatures on every large payment."
                )}
              </Step>
            </ol>
            <div className="hero-cta">
              {ready ? <Link to="/app" className="btn primary has-disc">Open the account <span className="btn-disc">{Icons.arrow}</span></Link> : <button className="btn primary" disabled>Open the account</button>}
              <Link to="/docs#run" className="btn">How to run it</Link>
            </div>
          </div>
          <div className="connect-art" aria-live="polite">
            <div className={"connect-stage " + (signer ? "on" : "")}>
              {bridgeUp && !signer ? (
                <img src="/art/searching.webp" alt="A 3D render of a USB-C port ringed by copper, waiting for a device" width={640} height={640} />
              ) : (
                <img src={signer?.kind === "qemu" ? "/art/qemu.webp" : "/art/plug.webp"} alt={signer?.kind === "qemu" ? "A 3D render of a glass ghost of the Orak: the virtual copy in QEMU" : "A 3D render of the Orak with a USB-C cable plugged in"} width={640} height={640} />
              )}
              <div className="connect-badge">
                {signer ? (
                  <span className={"chip " + (signer.kind === "qemu" ? "qemu" : "ok")}><span className="dot" /> {signer.kind === "qemu" ? "QEMU Orak connected, not the device" : "Orak connected"}</span>
                ) : (
                  <span className="chip bad"><span className="dot" /> No Orak, nothing can be signed</span>
                )}
              </div>
            </div>
            <p className="faint connect-note">The physical board is BLOCKED: it isn’t plugged in yet. Flashing and on-device timing wait for it.</p>
          </div>
        </div>
      </section>
    </Page>
  );
}

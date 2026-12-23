// Plug in your Orak: the phone lies on the page beside its cable, and the plug goes in when the bridge finds one. It reads
// the bridge's /api/status; nothing here pretends a device is present. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useState } from "react";
import { Link } from "react-router-dom";
import { LOCAL, api, usePoll, type Status } from "../api";
import { Page } from "../components/Shell";
import { Icons } from "../components/kit";
import { shortAddr } from "../data";
import { Phone } from "../orak/phone/Phone";
import { onItsSide } from "../orak/poses";
import "../orak/orak.css";
import "./start.css";

const Next = ({ to, children }: { to: string; children: string }) => <Link to={to} className="btn primary big has-disc">{children} <span className="btn-disc">{Icons.arrow}</span></Link>;

export default function Start() {
  const st = usePoll<Status>("/api/status", 3000);
  const ok = st.state === "ok" ? st.data : null;
  const signer = ok?.signer ?? null;
  const [looking, setLooking] = useState(false);
  const [found, setFound] = useState<string | null>(null);
  const look = () => {
    setLooking(true);
    setFound(null);
    api<{ signer: boolean }>("/api/usb", { method: "POST" })
      .then((r) => setFound(r.signer ? null : "Nothing answered. Use a data cable."), (e) => setFound((e as Error).message))
      .finally(() => setLooking(false));
  };
  const rows: [string, "done" | "now" | "todo", string, string?][] = [
    ["Bridge", ok ? "done" : "now", ok ? "Running" : !LOCAL ? "On your computer" : st.state === "loading" ? "Looking" : "Not running", ok?.bridge],
    ["Orak", signer ? "done" : ok ? "now" : "todo", signer ? shortAddr(signer.address) : ok?.waits ? (ok.waits === "pin" ? "Type your PIN" : "No keys yet") : looking ? "Looking" : "None on USB", signer ? `Today’s key (ed25519) ${signer.address}, quantum-safe key (ML-DSA-65) ${signer.pqFingerprint}` : undefined],
    ["Account", signer && ok?.account ? "done" : signer ? "now" : "todo", signer && ok?.account ? shortAddr(ok.account) : signer ? "Setup required" : "Waiting", ok?.account ?? undefined],
  ];
  return (
    <Page>
      <section className="plugin on-bone">
        <Phone
          className="plugin-orak"
          dev={null}
          cable={signer || ok?.waits ? "in" : "out"}
          open={onItsSide}
          closed={onItsSide}
          ground="#e4e9e3"
          light={signer ? "ok" : looking || ok?.waits ? "ask" : "idle"}
          chip={signer?.kind === "qemu" ? "QEMU, not the device" : "Render"}
        />
        <div className="wrap plugin-ui">
          <h1>Plug in <br />your Orak.</h1>
          <ul className="links" aria-live="polite">
            {rows.map(([k, state, says, title]) => <li key={k} className={state}><i aria-hidden="true">{state === "done" && Icons.check}</i><b>{k}</b><span title={title}>{says}</span></li>)}
          </ul>
          <div className="plugin-go">
            {!ok ? <Next to="/docs#run">{LOCAL ? "Start the bridge" : "Run it yourself"}</Next> : ok.waits ? null : !signer ? <button className="btn primary big" onClick={look} disabled={looking}>{looking ? "Looking" : "Look on USB"}</button> : ok.account ? <Next to="/app">Open the account</Next> : <Next to="/docs#run">Set it up</Next>}
            {!signer && <Link to="/try" className="btn big">Use this browser</Link>}
            {found && <p className="note-err" role="alert">{found}</p>}
          </div>
        </div>
      </section>
    </Page>
  );
}

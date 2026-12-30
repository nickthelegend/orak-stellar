// A factory install, never a wallet-preserving update.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { askForPort, hasWebSerial } from "orak-stellar-sdk/browser";
import { Page } from "../components/Shell";
import { Board, InstallError, type Stage } from "../flash/install";
import image from "../flash/image.json";
import "./flash.css";

type Step = Stage | "choose" | "read" | "confirm" | "done" | "error";
const status = {
  read: "Reading all 4 MB…", download: "Checking firmware and board…",
  write: "Writing firmware…", verify: "Checking the chip’s MD5…", hello: "Tap each arrow on the board.",
};
const recovery = {
  read: "Close other serial apps. Reconnect with a USB data cable.",
  download: "Download failed. Check your connection and retry.",
  write: "Write interrupted. Reconnect and repeat the entire install.",
  verify: "Verification failed. Reconnect and reinstall before using Orak.",
  hello: "No hello received. Finish calibration, then use Connect.",
};

export default function Flash() {
  const [step, setStep] = useState<Step>("choose"), [text, setText] = useState(""), [typed, setTyped] = useState("");
  const [fraction, setFraction] = useState(0), [used, setUsed] = useState(false);
  const session = useRef<Board | null>(null), alive = useRef(false);
  const working = step === "write" || step === "verify";

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      void session.current?.close();
      session.current = null;
    };
  }, []);
  useEffect(() => {
    function leaving(e: BeforeUnloadEvent) { e.preventDefault(); e.returnValue = true; }
    if (working) window.addEventListener("beforeunload", leaving);
    return () => window.removeEventListener("beforeunload", leaving);
  }, [working]);

  async function close() {
    const board = session.current;
    session.current = null;
    setTyped("");
    await board?.close();
  }

  async function connect() {
    setStep("read");
    try {
      const port = await askForPort();
      if (!port || !alive.current) return setStep("choose");
      const board = new Board(port as SerialPort);
      session.current = board;
      setUsed(await board.read() === "used");
      setStep("confirm");
    } catch (e) {
      await close();
      setText(e instanceof InstallError ? e.message : recovery.read);
      setStep("error");
    }
  }

  async function install() {
    const board = session.current;
    if (!board || typed !== "ERASE") return;
    let stage: Stage = "download";
    try {
      const version = await board.install(typed, (next, value) => {
        stage = next;
        setStep(next);
        setFraction(value ?? 0);
      });
      setText(version);
      setStep("done");
    } catch (e) {
      setText(e instanceof InstallError ? e.message : recovery[stage]);
      setStep("error");
    } finally { await close(); }
  }

  return <Page cta={false}>
    <section className="flash wrap">
      <div>
        <span className="eyebrow">Stellar testnet · No audit</span>
        <h1>Put Orak on your board</h1>
        <img src="/art/step-build.webp" width={640} height={640} alt="A small green board above a laptop's keys" />
      </div>
      <div className="flash-panel">
        {!hasWebSerial() ? <p>Open this in Chrome or Edge on a computer.</p>
        : step === "choose" ? <>
          <label htmlFor="board">Choose your board</label>
          <select id="board" defaultValue="hw951">
            <option value="hw951">HW-951 · ESP32-WROOM-32 · 3.5″</option>
            <option disabled>ESP32-S3 · Not tried</option>
            <option disabled>ESP32-C3 · Not tried</option>
          </select>
          <p>Installing erases everything on this board.</p>
          <button className="btn primary" onClick={connect}>Connect and read</button>
        </> : step === "confirm" ? <>
          <p>{used ? "Data found. A wallet may be present." : "The board appears empty."}</p>
          <strong>Installing erases everything on this board.</strong>
          <p>Check your recovery words offline.</p>
          <label htmlFor="erase">Type ERASE to continue</label>
          <input id="erase" autoComplete="off" spellCheck={false} value={typed} onChange={e => setTyped(e.target.value)} />
          {typed === "ERASE" && <button className="btn primary" onClick={install}>Erase and install</button>}
          <button className="btn" onClick={async () => { await close(); setStep("choose"); }}>Cancel</button>
        </> : step === "error" ? <>
          <p role="alert">{text}</p>
          {text === recovery.hello && <Link className="btn primary" to="/start">Connect</Link>}
          <button className="btn" onClick={() => setStep("choose")}>Start again</button>
        </> : step === "done" ? <>
          <h2>Hello, Orak.</h2>
          <p className="mono">{text}</p>
          <Link className="btn primary" to="/start">Connect your Orak</Link>
        </> : <>
          <p role="status">{status[step]}</p>
          <progress aria-label="Installation" max={1} value={step === "write" ? fraction : undefined} />
          <p className="muted">{step === "hello" ? "Waiting for Orak to say hello…" : "Stay here. Keep the cable connected."}</p>
        </>}
      </div>
    </section>
    <details className="wrap flash-file">
      <summary>Firmware details</summary>
      <a href={image.file} download>{image.fw} · HW-951 · 4 MB</a>
      <p className="mono">SHA-256 {image.sha256}</p>
    </details>
  </Page>;
}

// The extension for Chrome: what it is, the file, and three steps to load it. The button is there only when the file is.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { askExtension, findExtension } from "orak-stellar-wallet/extension";
import { Page } from "../components/Shell";
import "./extension.css";

interface File { file: string; version: string; bytes: number; sha256: string }
const STEPS = [["Unzip it.", "Keep the folder."], ["Open chrome://extensions", "Turn on Developer mode."], ["Press “Load unpacked”.", "Choose the folder."]];

export default function Extension() {
  const [f, setF] = useState<File | null>(), [there, setThere] = useState(false);
  useEffect(() => {
    void (async () => {
      const x: File = await (await fetch("/orak/extension.json")).json(), r = await fetch(x.file, { method: "HEAD" });
      if (!r.ok) throw new Error("no file");
      setF(x);
    })().catch(() => setF(null));
    void findExtension().then((id) => {
      if (!id) return;
      setThere(true);
      const mine = accountsHere();
      if (mine.length) askExtension(id, { t: "mine", accounts: mine }, 2_000).said.catch(() => {});
    });
  }, []);
  return (
    <Page tone="deck" cta={false}>
      <section className="ext deck">
        <div className="wrap">
          <div className="ext-say">
            <h1>A site asks. <br />Your Orak answers.</h1>
            {there ? <Link to="/shop" className="btn primary big">Try it in a shop</Link>
              : f ? <a className="btn primary big" href={f.file} download>Download for Chrome</a>
              : f === null ? <p className="note-err" role="alert">The file isn’t here right now.</p> : <span className="btn primary big" aria-hidden="true" style={{ visibility: "hidden" }}>Download for Chrome</span>}
          </div>
          <img src="/art/extension-ask.webp" alt="The extension’s window: a shop asks to pay 2 XLM, and the Orak rings" width={400} height={612} />
        </div>
      </section>
      <section className="wrap ext-how">
        <h2>Three steps</h2>
        <ol>{STEPS.map(([a, b], i) => <li key={a}><i>{i + 1}</i><h3>{a}</h3><p>{b}</p></li>)}</ol>
        {f && <p className="ext-sum"><span>SHA-256</span> <code>{f.sha256}</code></p>}
        <p className="ext-true">It works on Stellar’s testnet. A real Orak signed <a href="https://stellar.expert/explorer/testnet/tx/e6aaf79b123856a0317f2b79d7dd380ce3efe78d8124389d8fa929e808c87d09" target="_blank" rel="noreferrer">its first payment</a> on December 30.</p>
      </section>
    </Page>
  );
}
/** The accounts that were opened on this site in this browser: addresses, which are public. The extension tries them for an Orak that it doesn't know. */
function accountsHere(): string[] {
  const out = new Set<string>();
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)!;
    if (!/^orak\.(soft\.account|usb\.G[A-Z2-7]{55})\.v1$/.test(k)) continue;
    try {
      const a = JSON.parse(localStorage.getItem(k)!)?.account;
      if (typeof a === "string" && /^C[A-Z2-7]{55}$/.test(a)) out.add(a);
    } catch { /* not a record */ }
  }
  return [...out].slice(0, 8);
}

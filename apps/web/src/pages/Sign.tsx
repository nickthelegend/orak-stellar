// The window another Stellar app opens when it asks for your Orak (packages/wallet). The app says what it wants by a message, and the
// browser says who that app is; nobody can write a name into this page. Your Orak reads the call by itself, you hold, and the app gets
// the approval. It gets no key, and this page sends nothing to the network. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { hash, xdr } from "@stellar/stellar-sdk";
import { TESTNET, fromB64, toHex } from "orak-stellar-sdk/browser";
import { TAG, type Asked, type Said } from "orak-stellar-wallet";
import { useCallback, useEffect, useRef, useState } from "react";
import { Ask, RISE, asShown, type OnCall } from "../app/Ask";
import { Mark } from "../components/kit";
import { AnimatePresence, m } from "../components/motion";
import { shortAddr } from "../data";
import { approveFor, askPhone, boot, useOrak } from "../orak/store";
import { DEMO, Table, type Call } from "../table/Table";
import Code from "../try/Code";
import "../orak/orak.css";
import "../app/app.css";
import "../try/try.css";
import "./ring.css";

const app = typeof window === "undefined" ? null : (window.opener as Window | null);
/** Is it one approval for one call on testnet? The Orak looks again, at the same bytes. */
const readable = (entry: string) => {
  try {
    const p = xdr.HashIdPreimage.fromXdr(entry, "base64") as unknown as Record<string, { networkId?: Uint8Array }> & { type: string }, a = p.sorobanAuthorization ?? p.sorobanAuthorizationWithAddress;
    return !!a?.networkId && toHex(a.networkId) === toHex(hash(new TextEncoder().encode(TESTNET.passphrase)));
  } catch {
    return false;
  }
};

export default function Sign() {
  const o = useOrak(), [q, setQ] = useState<{ asked: Asked; from: string } | null>(null), [over, setOver] = useState<"given" | "no" | null>(null), once = useRef(false);
  const [{ call, pickUp }, setCall] = useState<{ call: Call; pickUp?: () => void }>({ call: { at: "still", chip: DEMO } });
  const onCall = useCallback<OnCall>((call, pickUp) => setCall({ call, pickUp }), []);
  const say = (x: Said) => app?.postMessage({ tag: TAG, ...x }, q!.from), no = (code: -1 | -3 | -4, message: string) => (say({ t: "no", code, message }), setOver("no"));

  useEffect(() => void boot(), []);
  useEffect(() => {
    if (!app) return;
    // the first one who asks, and only from the window that opened this one
    const hear = (e: MessageEvent) => {
      const x = e.data as (Asked & { tag?: string }) | null;
      if (e.source !== app || x?.tag !== TAG || !/^https?:/.test(e.origin) || (x.t !== "address" && x.t !== "entry")) return;
      setQ((was) => was ?? { asked: x, from: e.origin });
    };
    addEventListener("message", hear);
    app.postMessage({ tag: TAG, t: "ready" } satisfies Said & { tag: string }, "*"); // nothing but: this page is here
    return () => removeEventListener("message", hear);
  }, []);
  // an account that is opened in another tab meanwhile
  useEffect(() => {
    const look = () => o.ready && !o.account && location.reload();
    addEventListener("focus", look);
    return () => removeEventListener("focus", look);
  }, [o.ready, o.account]);

  const d = o.device, entry = q?.asked.t === "entry" ? q.asked : null, can = !!o.account && !!d?.keys && !d.locked && !d.away;
  useEffect(() => {
    if (!entry || !o.ready || once.current) return;
    const stop = (why: string) => ((once.current = true), no(-3, why));
    if (typeof entry.entry !== "string" || !readable(entry.entry)) return stop("that isn’t an approval for a call on Stellar’s testnet.");
    if (o.account && entry.address !== o.account) return stop("another account is open on Orak’s page. Connect again.");
    if (!can) return;
    once.current = true;
    approveFor(host, fromB64(entry.entry)).then(
      (signed) => (say({ t: "entry", signed, address: o.account! }), setOver("given")),
      (e) => no(-4, (e as Error).message),
    );
  }, [entry, o.ready, o.account, can]);

  const host = q ? new URL(q.from).host : "", r = o.run, far = !!o.usb.phone && o.usb.state !== "on", back = <button type="button" className="btn primary big" onClick={() => close()}>Close</button>;
  const type = (key: string, h: React.ReactNode, more?: React.ReactNode) => <m.div key={key} className="desk-type" {...RISE} role="status"><h1>{h}</h1>{more && <div className="desk-go">{more}</div>}</m.div>;
  const coded = !!o.pairing || (far && o.usb.state === "pin");
  return (
    <main className="hand deck">
      <span className="logo"><Mark tone="deck" /> Orak <small>Stellar</small></span>
      <Table call={call} className="desk" bell onPick={pickUp}>
        <div className="desk-in">
          <AnimatePresence mode="wait" initial={false}>
            {!app ? type("none", <>Nobody <br />asks here.</>)
            : !q || !o.ready ? type("wait", <>One <br />moment.</>)
            : over === "given" && r?.phase !== "signed" ? type("given", <>Done.</>, back)
            : over === "no" && !r ? type("no", <>Nothing <br />signed.</>, back)
            : coded ? <Code key="code" onCall={onCall} />
            : !o.account ? type("open", <>No account <br />here yet.</>, <a href="/try" target="_blank" rel="noreferrer" className="btn primary big">Open one</a>)
            : !entry ? type("address", <><small className="who">{host}</small> wants your address.</>, <><button type="button" className="btn primary big" onClick={() => (say({ t: "address", address: o.account! }), setOver("given"))}>Show it</button><button type="button" className="btn on-deck big" onClick={() => (no(-4, "the person didn’t want to."), close())}>Not now</button></>)
            : (
              <m.div key="ask" {...RISE}>
                <Ask
                  onCall={onCall}
                  front={d}
                  locked={!!d?.locked}
                  by={`${host} asks for`}
                  same="Is that what you wanted?"
                  sum={[r?.amount ? <>{r.amount} <small>{r.asset}</small></> : r?.review?.title ?? "", r?.to ? `to ${shortAddr(asShown(r.to).to)}` : null, r?.to]}
                  end={{ landed: "", stopped: "Nothing signed.", go: back }}
                  slip={(pick) => (
                    <div className="desk-type" role="status">
                      <h1><small className="who">{host}</small> {r?.phase === "error" ? "got no answer." : "asks."}</h1>
                      {r?.phase === "error" && <p className="note-err" role="alert">{r.error}</p>}
                      <div className="desk-go">
                        {r?.phase === "error" ? back
                        : d?.locked ? <button type="button" className="btn primary big" onClick={pick}>Type your PIN</button>
                        : far || (o.usb.phone && !d) ? <button type="button" className="btn primary big" onClick={() => void askPhone()}>Scan with your phone</button>
                        : <p>{d?.away ? "Wake your phone." : o.usb.state === "gone" ? "Plug in your Orak." : "Your Orak looks at it."}</p>}
                      </div>
                    </div>
                  )}
                />
              </m.div>
            )}
          </AnimatePresence>
        </div>
      </Table>
    </main>
  );
}

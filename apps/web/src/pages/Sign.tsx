// The window another Stellar app opens when it asks for your Orak (packages/wallet). The app says what it wants by a message, and the
// browser says who that app is; nobody can write a name into this page. Your Orak reads the call by itself, you hold, and the app gets
// the approval, or the Orak's reason why not. It gets no key, and this page sends nothing to the network. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { OrakError, fromB64, notForApps } from "orak-stellar-sdk/browser";
import { TAG, type Asked, type Said } from "orak-stellar-wallet";
import { useCallback, useEffect, useRef, useState } from "react";
import { Ask, RISE, asShown, type OnCall } from "../app/Ask";
import { AnimatePresence, m } from "../components/motion";
import { shortAddr } from "../data";
import { drawn } from "../orak/device";
import { approveFor, askPhone, boot, useOrak } from "../orak/store";
import { DEMO, RENDER, Table, YOURS, type Call } from "../table/Table";
import { useTall } from "../table/useTall";
import Code from "../try/Code";
import "../orak/orak.css";
import "../app/app.css";
import "../try/try.css";
import "./ring.css";

const app = typeof window === "undefined" ? null : (window.opener as Window | null);
const WONT = "Orak won't sign: ";
/** Above the phone the name, below it the words: as on a phone's page. This window is wide and low, 480 x 780, so the open phone makes 16 px more room. */
const EDGE: [number, number] = [58, 28];

export default function Sign() {
  const o = useOrak(), [q, setQ] = useState<{ asked: Asked; from: string } | null>(null), [over, setOver] = useState<{ given: true } | { /** what the app is told */ no: string } | null>(null), once = useRef(false);
  const [{ call, pickUp }, setCall] = useState<{ call: Call; pickUp?: () => void }>({ call: { at: "still" } }), [tall, room] = useTall(EDGE[1]);
  const onCall = useCallback<OnCall>((call, pickUp) => setCall({ call, pickUp }), []);
  const say = (x: Said) => app?.postMessage({ tag: TAG, ...x }, q!.from), no = (code: -1 | -3 | -4, message: string) => (say({ t: "no", code, message }), setOver({ no: message }));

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
    const stop = (why: string) => ((once.current = true), no(-3, WONT + why));
    if (o.account && entry.address !== o.account) return stop("another account is open on its page now. Connect again.");
    const never = o.account && notForApps(entry.entry, o.account);
    if (never) return stop(never);
    if (!can) return;
    once.current = true;
    approveFor(host, fromB64(entry.entry)).then(
      (signed) => (say({ t: "entry", signed, address: o.account! }), setOver({ given: true })),
      (e) => no(!(e instanceof OrakError) ? -1 : e.kind === "refused" ? -3 : e.kind === "rejected" ? -4 : -1, (e as Error).message),
    );
  }, [entry, o.ready, o.account, can]);

  const host = q ? new URL(q.from).host : "", r = o.run, far = !!o.usb.phone && o.usb.state !== "on", back = <button type="button" className="btn primary big" onClick={() => close()}>Close</button>;
  const mine = d?.kind === "phone" || (!d && !!o.usb.phone && o.real) ? YOURS : drawn(d) || !o.real ? DEMO : RENDER;
  const type = (key: string, h: React.ReactNode, more?: React.ReactNode, line?: string) => <m.div key={key} ref={tall} className="desk-type" {...RISE} role="status"><h1>{h}</h1>{line && <p>{line}</p>}{more && <div className="desk-go">{more}</div>}</m.div>;
  const wont = over && "no" in over && over.no.startsWith(WONT) ? over.no.slice(WONT.length).replace(/\.$/, "") : null;
  const coded = !!o.pairing || (far && o.usb.state === "pin");
  return (
    <main className="hand deck">
      <span className="logo">Orak <small>Stellar</small></span>
      <Table call={{ ...call, chip: call.chip ?? mine, room: call.room ? [call.room[0], call.room[1] + (call.at === "open" ? 16 : 0)] : [EDGE[0], room] }} className="desk" bell onPick={pickUp}>
        <div className="desk-in">
          <AnimatePresence mode="wait" initial={false}>
            {!app ? type("none", <>Nobody <br />asks here.</>)
            : !q || !o.ready ? type("wait", <>One <br />moment.</>)
            : over && "given" in over && r?.phase !== "signed" ? type("given", <>Done.</>, back)
            : wont ? type("wont", <>Orak won’t sign.</>, back, `${wont[0].toUpperCase()}${wont.slice(1)}.`)
            : coded ? <Code key="code" onCall={onCall} />
            : !o.account ? type("open", <>No account <br />here yet.</>, <a href="/try" target="_blank" rel="noreferrer" className="btn primary big">Open one</a>)
            : !entry ? type("address", <><small className="who">{host}</small> wants your address.</>, <><button type="button" className="btn primary big" onClick={() => (say({ t: "address", address: o.account! }), setOver({ given: true }))}>Show it</button><button type="button" className="btn on-deck big" onClick={() => (no(-4, "Nobody connected an Orak."), close())}>Not now</button></>)
            : (
              <Ask
                key="ask"
                edge={EDGE}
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
            )}
          </AnimatePresence>
        </div>
      </Table>
    </main>
  );
}

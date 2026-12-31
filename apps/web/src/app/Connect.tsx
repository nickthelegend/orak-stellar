// What /start shows, by what the port answers: nobody yet, a PIN to type, no keys, or an Orak with or without an account.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { DAY, hasWebSerial } from "orak-stellar-sdk/browser";
import { LOCAL, api, usePoll, type Status } from "../api";
import { feeXlm, Icons } from "../components/kit";
import { Turns, m } from "../components/motion";
import { shortAddr } from "../data";
import { OnChain } from "../orak/Stage";
import { Waits } from "../orak/Waits";
import { boot, connect, makeKeys, open, useOrak, type OpenStep } from "../orak/store";
import { useMedia } from "../table/useTall";
import { RENDER, Table } from "../table/Table";

const RISE = { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -10, transition: { duration: 0.16 } }, transition: { duration: 0.35, ease: [0.2, 0.7, 0.2, 1] } } as const;
const Go = ({ to, children }: { to: string; children: string }) => <Link to={to} className="btn primary big has-disc">{children} <span className="btn-disc">{Icons.arrow}</span></Link>;
const STEPS: [OpenStep, string][] = [["payer", "Test money for the fees"], ["deploy", "The account, on chain"], ["fund", "10,000 test XLM in it"]];

export default function Connect() {
  const o = useOrak(), usb = o.usb.phone && o.usb.state !== "on" ? { state: "off" as const, error: undefined } : o.usb; // a phone is asked in on /try
  const st = usePoll<Status>(LOCAL ? "/api/status" : null, 4000), bridge = st.state === "ok" ? st.data.signer : null, waits = st.state === "ok" ? st.data.waits : undefined;
  const [words, setWords] = useState(false), [err, setErr] = useState<string | null>(null);
  const big = useMedia("(min-width: 480px)");
  useEffect(() => void boot(), []);
  // a browser that can't open the port itself, beside the bridge that can
  const [looking, setLooking] = useState(false);
  const look = () => {
    setErr(null);
    setLooking(true);
    api<{ signer: boolean }>("/api/usb", { method: "POST" }).then((r) => r.signer || setErr("Nothing answered. Use a data cable."), (e) => setErr((e as Error).message)).finally(() => setLooking(false));
  };
  const keys = async () => {
    setErr(null);
    setWords(true);
    await makeKeys().catch((e) => setErr((e as Error).message));
    setWords(false);
  };
  const can = hasWebSerial(), mine = usb.state === "on" && o.real, opening = o.opening && o.opening.step !== "done" ? o.opening : null;
  const [key, title, body]: [string, ReactNode, ReactNode] =
    !can && st.state === "ok" ? ["bridge", waits === "pin" ? <>Type your PIN <br />on it.</> : waits ? <>It has no <br />keys yet.</> : <>Plug in <br />your Orak.</>, waits ? null : <div className="desk-go">{!bridge && <button type="button" className="btn primary big" disabled={looking} onClick={look}>{looking ? "Looking" : "Look on USB"}</button>}<Link to="/try" className="btn on-deck big">I don’t have one</Link></div>]
    : !can ? ["cannot", <>Not in this <br />browser.</>, <><p>Chrome or Edge, on a computer.</p><div className="desk-go"><Go to="/try">Use one that runs here</Go></div></>]
    : usb.state === "opening" ? ["opening", <>Listening.</>, <p>Keep it plugged in.</p>]
    : usb.state === "pin" ? ["pin", <>Type your PIN <br />on it.</>, null]
    : words ? ["words", <>Write down its <br />24 words.</>, <p>Then hold # on it.</p>]
    : usb.state === "empty" ? ["empty", <>It has no <br />keys yet.</>, <><Waits first={DAY} /><div className="desk-go"><button type="button" className="btn primary big" onClick={() => void keys()}>Make its keys</button></div></>]
    : mine && opening ? ["open", <>Opening its <br />account.</>, <ol className="opens" aria-live="polite">{STEPS.map(([s, says], i) => { const at = STEPS.findIndex(([x]) => x === opening.step); return <li key={s} className={i < at ? "done" : i === at ? "now" : ""}><i>{i < at && Icons.check}</i>{says}{opening.txs[s] && <OnChain tx={opening.txs[s]!} />}</li>; })}</ol>]
    : mine && o.account ? ["on", <>It’s here.</>, <><p title={o.device?.keys?.address}>{o.device?.keys && shortAddr(o.device.keys.address)}</p><div className="desk-go"><Go to="/app">Open the account</Go></div></>]
    : mine ? ["new", <>It’s here.</>, <><p title={o.device?.keys?.address}>{o.device?.keys && shortAddr(o.device.keys.address)}</p><Waits first={DAY} /><div className="desk-go"><button type="button" className="btn primary big" disabled={!!o.tooDear} onClick={() => void open()}>Open its account</button></div>{typeof o.openCost === "number" && <small>Costs {feeXlm(o.openCost)} test XLM, from the faucet</small>}</>]
    : ["off", <>Plug in <br />your Orak.</>, <><div className="desk-go"><button type="button" className="btn primary big" onClick={() => void connect()}>Connect</button><Link to="/try" className="btn on-deck big">I don’t have one</Link></div></>];
  const rose = o.feeAsk, trouble = err ?? usb.error ?? (mine ? opening?.error ?? o.tooDear : undefined);
  return (
    <Table call={{ chip: RENDER, room: [104, big ? 376 : key === "new" ? 400 : 296], at: ["opening", "pin", "empty", "words"].includes(key) ? "ringing" : "still", lamp: ["off", "cannot"].includes(key) || (key === "bridge" && !waits) ? "off" : "ask" }} className="desk plug" bell>
      <div className="desk-in">
        <Turns initial={false}>
          <m.div key={rose ? "fee" : key} className="desk-type" {...(rose && { role: "alertdialog", "aria-labelledby": "fee-h" })} {...RISE}>
            {rose ? <><h1 id="fee-h">{feeXlm(rose.xlm)} XLM fee</h1><div className="desk-go"><button type="button" className="btn primary big" onClick={() => rose.answer(true)}>Pay it</button><button type="button" className="btn on-deck big" onClick={() => rose.answer(false)}>Stop</button></div></> : <><h1>{title}</h1>{body}</>}
            {trouble && <p className="note-err" role="alert">{trouble}{opening?.error && <> <button type="button" className="quiet" onClick={() => void open()}>Try again</button></>}</p>}
            {bridge && (key === "off" || key === "bridge") && <Link to="/app" className="on-chain">{bridge.kind === "qemu" ? "A QEMU Orak" : "An Orak"} answers on the bridge {Icons.arrow}</Link>}
          </m.div>
        </Turns>
      </div>
    </Table>
  );
}

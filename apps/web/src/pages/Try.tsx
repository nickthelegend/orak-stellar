// Try Orak: open a real testnet account in this browser, pay from it, attack it, and replace its Orak. No board, no wallet and no
// bridge: the firmware itself runs here as WebAssembly, and everything lands on Stellar testnet. All three happen on the one table,
// with the Orak on it; what you did lies under it. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, Navigate, useLocation } from "react-router-dom";
import Send from "../app/Send";
import { Ask, type OnCall } from "../app/Ask";
import { SlipWait } from "../components/AllowSlip";
import { Page } from "../components/Shell";
import { Icons, feeXlm } from "../components/kit";
import { drawn } from "../orak/device";
import { browserAccount } from "../live";
import { PIN_SCREENS } from "../orak/engine";
import { useScreen } from "../orak/phone/Phone";
import { SharedHead, SharedList, blocked, noSwap, useShared } from "../orak/Shared";
import { OnChain } from "../orak/Stage";
import { askPhone, boot, clearRun, startOver, toBrowserOrak, useOrak, type State } from "../orak/store";
import { DEMO, Table, type Call } from "../table/Table";
import Attack from "../try/Attack";
import Code from "../try/Code";
import Lose from "../try/Lose";
import Open, { Pin } from "../try/Open";
import { EDGE, LAPTOP } from "../try/parts";
import "../orak/orak.css";
import "../app/app.css";
import "../try/try.css";

const VIEWS = { "/try": "send", "/try/attack": "attack", "/try/rotate": "rotate" } as const;
const TABS = [["/try", "Send"], ["/try/attack", "Attack it"], ["/try/rotate", "Lose it"]] as const;
const REST: Call = { at: "still", chip: DEMO, room: [EDGE[0], 404] };

// ------------------------------------------------------------------ what you did
const ROW: Record<string, string> = { open: "Account opened", pay: "Payment", pass: "By passkey", swap: "Swapped address", steal: "Stolen key", fake: "Forged key", replay: "Replay", lie: "Lie", passkey: "Passkey added", propose: "Swap asked", cancel: "Swap cancelled", finish: "New Orak in", old: "Old Orak", move: "Moved in", friends: "Friends set", flock: "Locked by a friend", yes: "A friend said yes", unlock: "Unlocked" };
function Mine({ o }: { o: State }) {
  const [sure, setSure] = useState(false), screen = useScreen(o.device);
  const top = () => window.scrollTo(0, 0);
  if (!o.log.length) return null;
  return (
    <section className="did" id="did">
      <div className="wrap">
        <header>
          <h2>What you did</h2>
          {o.account && <a className="on-chain" href={`https://stellar.expert/explorer/testnet/contract/${o.account}`} target="_blank" rel="noreferrer" title={o.account}>Your account {Icons.ext}</a>}
        </header>
        <ul>
          {o.log.slice(0, 6).map((l) => {
            const good = l.result === "landed" && !["swap", "lie"].includes(l.kind);
            return (
              <li key={l.at} title={l.why ? `${l.what}: ${l.why}` : l.what}>
                <i className={good ? "ok" : "bad"} aria-hidden="true">{good ? Icons.check : Icons.cross}</i>
                <b>{ROW[l.kind] ?? l.what}</b>
                <span>{l.result === "landed" ? "Landed" : l.result === "refused" ? "Refused" : "Never signed"}{l.tx?.fee !== undefined && <small>fee {feeXlm(l.tx.fee)}</small>}</span>
                {l.tx ? <OnChain tx={l.tx} /> : <span />}
              </li>
            );
          })}
        </ul>
        {sure ? (
          <p className="forget">{o.real ? "Forget this account?" : "Forget these keys? This account locks forever."} <button type="button" className="btn" onClick={() => { setSure(false); void startOver(); top(); }}>{o.real ? "Forget it" : "Forget them"}</button> <button type="button" className="quiet" onClick={() => setSure(false)}>{o.real ? "Keep it" : "Keep them"}</button></p>
        ) : (
          <><button type="button" className="quiet" onClick={() => setSure(true)}>Start over</button> {screen === "home" && drawn(o.device) && <button type="button" className="quiet" onClick={() => { drawn(o.device)?.pin(); top(); }}>PIN</button>} {o.usb.phone && o.real ? <button type="button" className="quiet" onClick={() => { void toBrowserOrak(); top(); }}>Use the Orak in this browser</button> : LAPTOP && <button type="button" className="quiet" onClick={() => { void askPhone(); top(); }}>Use your phone</button>}</>
        )}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ the page
export default function Try() {
  const o = useOrak(), loc = useLocation(), view = VIEWS[loc.pathname.replace(/\/$/, "") as keyof typeof VIEWS] ?? "send";
  useEffect(() => void boot(), []);
  const screen = useScreen(o.device), pin = PIN_SCREENS.includes(screen);
  const open = !!o.account && (!o.opening || o.opening.step === "done") && !["no_keys", "words", "entry", "restore"].includes(screen); // an account, and an Orak with keys for it
  const [known] = useState(browserAccount), waking = !o.ready && !o.bootError && !!known; // an account this browser remembers; its Orak is still starting
  const none = blocked(o) || (view === "rotate" && open && noSwap(o)), shared = useShared(view); // can't be done now: show one that was
  const [{ call, pickUp }, setCall] = useState<{ call: Call; pickUp?: () => void }>({ call: REST });
  const onCall = useCallback<OnCall>((call, pickUp) => setCall({ call: call.at === "still" && !call.room ? REST : call, pickUp }), []);
  const calling = !none && call.at !== "still";
  useEffect(() => {
    document.documentElement.toggleAttribute("data-call", calling);
    return () => document.documentElement.removeAttribute("data-call");
  }, [calling]);
  const on = none ? "none" : o.pairing || (o.usb.phone && o.usb.state === "pin") ? "code" : waking ? (view === "rotate" ? "wait" : view) : pin ? "pin" : !open ? "open" : view;
  if (o.lost && !o.account) return <Navigate to="/app/friends" replace />; // this Orak is waiting for an account it will get from friends
  return (
    <Page tone="deck" cta={false}>
      <Table call={none ? REST : call} className="desk try" bell={!none} onPick={none ? undefined : pickUp}>
        <div className="desk-in">
          <nav className="accts tries" aria-label="Try Orak">
            {TABS.map(([to, says]) => <NavLink key={to} to={to} end onClick={() => void clearRun()}>{says}</NavLink>)}
          </nav>
          {on === "none" ? <SharedHead key="none" o={o} x={shared} />
          : on === "wait" ? <Ask key="wait" onCall={onCall} front={o.device} edge={EDGE} sum={["", null]} end={{ landed: "", go: null }} slip={() => <SlipWait />} />
          : on === "code" ? <Code key="code" onCall={onCall} />
          : on === "pin" ? <Pin key="pin" onCall={onCall} />
          : on === "open" ? <Open key="open" onCall={onCall} />
          : on === "send" ? <Send key="send" onCall={onCall} edge={EDGE} next={<Link to="/try/attack" className="btn primary big has-disc" onClick={() => void clearRun()}>Now steal it <span className="btn-disc">{Icons.arrow}</span></Link>} />
          : on === "attack" ? <Attack key="attack" onCall={onCall} />
          : <Lose key="rotate" onCall={onCall} />}
        </div>
        {(none || o.log.length > 0) && <a href="#did" className="to-did" aria-label={none ? "What was done" : "What you did"}>{Icons.arrow}</a>}
      </Table>
      {none ? <SharedList x={shared} /> : <Mine o={o} />}
    </Page>
  );
}

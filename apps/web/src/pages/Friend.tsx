// A friend's own page (/friend#…): somebody trusts you with their account, and you can lock it, or say yes to their new Orak. What the link
// says stays in this browser; what the account says is read from testnet. You sign with your own key: Freighter, the Orak account in this
// browser, or a test friend's key. You never see a button that moves money, because there is no such right.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { bringBack, codeOf, friendLock, fromHex, orakCode, orakHash, pqFingerprint, toHex } from "orak-stellar-sdk/browser";
import { Ask, type OnCall } from "../app/Ask";
import { Count, useNow } from "../app/Friends";
import { Page } from "../components/Shell";
import { Icons } from "../components/kit";
import { shortAddr } from "../data";
import { readAccount, useLive } from "../live";
import { knownFriends, linkFor, readLink, type Asked } from "../orak/friends";
import { Cost, OnChain } from "../orak/Stage";
import { boot, clearRun, handOf, help, useOrak } from "../orak/store";
import { Table, type Call } from "../table/Table";
import { EDGE, LAPTOP, Wrong, useAct, working } from "../try/parts";
import "../orak/orak.css";
import "../app/app.css";
import "../app/friends.css";

const REST: Call = { at: "still", room: [EDGE[0], 404] };
const Main = ({ onClick, children, second, disabled }: { onClick: () => void; children: ReactNode; second?: boolean; disabled?: boolean }) => <button type="button" className={"btn big " + (second ? "on-deck" : "primary")} disabled={disabled} onClick={onClick}>{children}</button>;

function Helping({ x, onCall }: { x: Asked; onCall: OnCall }) {
  const o = useOrak(), r = o.run, [err, act] = useAct(), [acc, again] = useLive(readAccount, x.account, 6000), a = acc.state === "ok" ? acc.data : null;
  const rot = a?.rotation ?? null, now = useNow(!!rot), busy = working(o), hand = o.ready ? handOf(x.account, x.friend) : null, me = x.name || shortAddr(x.friend);
  const code = x.next && orakCode(0, x.next), hash = x.next && toHex(orakHash(0, x.next)), f = a?.friends, on = !!f?.who.includes(x.friend);
  const mine = f?.votes.find((v) => v.friend === x.friend), said = !!mine && mine.orak === hash, yes = f?.votes.filter((v) => v.orak === hash).length ?? 0;
  const lock = () => act(() => help(x.account, x.friend, me, "flock", friendLock(x.account, x.friend)).then(again));
  const agree = () => act(() => help(x.account, x.friend, me, "yes", bringBack(x.account, x.friend, f!.round, 0, x.next!)).then(again));
  // a test friend plays the story: whoever hasn't said yes yet is the one to be next
  const play = hand === "test", other = play && f ? knownFriends(x.account).find((k) => k.secret && f.who.includes(k.address) && k.address !== x.friend && !f.votes.some((v) => v.friend === k.address && v.orak === hash)) : undefined;
  const home = play && <Link to="/app/friends" className="btn big primary has-disc" onClick={() => void clearRun()}>Back to the owner <span className="btn-disc">{Icons.arrow}</span></Link>;
  const cant = hand === "wallet" && (x.friend.startsWith("C") ? "Open this where your Orak is." : LAPTOP ? null : "Open this beside your Freighter wallet.");
  const wrong = <Wrong o={o} err={err ?? (cant || null)} />;

  let head: ReactNode, body: ReactNode, small = true;
  if (!a) (head = acc.state === "error" ? "Testnet didn’t answer." : <i className="skeleton" />), (body = acc.state === "error" && <><p className="note-err" role="alert">{acc.error}</p><div className="desk-go"><Main onClick={again}>Try again</Main></div></>);
  else if (!on) (head = "You’re not on this list now."), (body = home && <div className="desk-go">{home}</div>);
  else if (rot) {
    head = now >= rot.eta ? "The wait is over." : "The clock is running.";
    body = <><Count eta={rot.eta} now={now} whole={a.timelockSecs} /><p className="code"><span>New Orak</span> <b>{codeOf(fromHex(rot.orak))}</b></p><div className="desk-go">{home}</div></>;
  } else if (x.next && a.oraks.some((k) => k.pqFingerprint === pqFingerprint(x.next!.pq))) (head = "They have it back."), (small = false), (body = home && <div className="desk-go">{home}</div>);
  else if (x.next && said) (head = `You said yes. ${f!.need - yes} more.`), (body = <><p className="code"><span>New Orak</span> <b>{code}</b></p><div className="desk-go">{other ? <Link to={linkFor({ account: x.account, friend: other.address, name: other.name, next: x.next })} className="btn big primary" onClick={() => void clearRun()}>Now be {other.name}</Link> : home}</div></>);
  else if (x.next)
    body = (
      <>
        <p className="code big"><b>{code}</b></p>
        <p className="trace">Call them. Compare every letter.</p>
        {wrong}
        <div className="desk-go"><Main disabled={busy || !!cant} onClick={agree}>Same code, bring it back</Main>{!a.locked && <Main second disabled={busy || !!cant} onClick={lock}>Lock it</Main>}</div>
      </>
    ), (head = "Is this their new Orak?");
  else if (a.locked) (head = "Locked."), (small = false), (body = <><p className="trace">Passkey and agent can’t pay now.</p><div className="desk-go">{home}</div></>);
  else (head = "Something wrong? Lock it."), (small = false), (body = <>{wrong}<div className="desk-go"><Main disabled={busy || !!cant} onClick={lock}>Lock the account</Main></div></>);
  return (
    <Ask
      onCall={onCall}
      front={hand === "orak" ? o.device : null}
      chip={hand === "orak" ? undefined : "Render"}
      edge={EDGE}
      through
      by={hand === "wallet" ? "Approve it in Freighter" : `${me} signs`}
      sum={[<span className="word tight">{r?.review?.title ?? r?.title}</span>, null]}
      same={code ? "Same code on the phone?" : "Did you mean to?"}
      end={{ landed: "", go: <Main onClick={clearRun}>Go on</Main> }}
      slip={() => (
        <div className="losing friends helping">
          <p className="who"><i aria-hidden="true">{me[0]}</i>{play ? `You are ${me}` : `Hello, ${me}`}{play && <span className="soft-chip">Test friend</span>}</p>
          <h1 className={small ? "small" : ""} aria-live="polite">{head}</h1>
          {body}
          {r?.tx && r.phase === "landed" && <p className="trace">{r.kind === "flock" ? "Locked." : "Your yes is in."}{r.tx.fee !== undefined && <Cost paid={r.tx.fee} />}<OnChain tx={r.tx} /></p>}
        </div>
      )}
    />
  );
}

export default function Friend() {
  const { hash } = useLocation(), x = readLink(hash);
  useEffect(() => void boot(), []);
  const [{ call, pickUp }, setCall] = useState<{ call: Call; pickUp?: () => void }>({ call: REST });
  const onCall = useCallback<OnCall>((call, pickUp) => setCall({ call: call.at === "still" && !call.room ? REST : call, pickUp }), []);
  const calling = call.at !== "still";
  useEffect(() => {
    document.documentElement.toggleAttribute("data-call", calling);
    return () => document.documentElement.removeAttribute("data-call");
  }, [calling]);
  return (
    <Page tone="deck" cta={false}>
      <Table call={call} className="desk try" onPick={pickUp}>
        <div className="desk-in">
          {x ? <Helping key={x.friend + (x.next ? "k" : "")} x={x} onCall={onCall} /> : <div className="losing friends"><h1>This link is cut off.</h1><div className="desk-go"><Link to="/app" className="btn primary big">Your account</Link></div></div>}
        </div>
      </Table>
    </Page>
  );
}

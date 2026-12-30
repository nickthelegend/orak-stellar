// Trusted friends, for the owner of the account: who they are and how many must agree, a link for each of them, what is under way and how
// long it still takes, and Cancel on the Orak. A new Orak asks them from here too, in this browser or in one that never saw the account.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { MAX_FRIENDS, MIN_FRIENDS, codeOf, fromHex, orakCode, orakHash, toHex, wrongFriend, type Vote } from "orak-stellar-sdk/browser";
import { Icons } from "../components/kit";
import { shortAddr } from "../data";
import { knownFriends, linkFor, nameOf, type Friend } from "../orak/friends";
import { useScreen } from "../orak/phone/Phone";
import { Cost, OnChain } from "../orak/Stage";
import { ALICE, boot, cancelSwap, clearRun, finishSwap, foundIt, giveUp, lostOne, newOrak, pay, pickFriends, refresh, testFriends, unlockIt, useOrak } from "../orak/store";
import { Wrong, useAct, working } from "../try/parts";
import { Ask, type OnCall } from "./Ask";
import "../components/slip.css";
import "../try/try.css";
import "./friends.css";

const Main = ({ onClick, children, second, disabled }: { onClick: () => void; children: ReactNode; second?: boolean; disabled?: boolean }) => <button type="button" className={"btn big " + (second ? "on-deck" : "primary")} disabled={disabled} onClick={onClick}>{children}</button>;

export function useNow(on: boolean) {
  const [now, set] = useState(() => Date.now() / 1000);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => set(Date.now() / 1000), 500);
    return () => clearInterval(t);
  }, [on]);
  return now;
}
/** A wait in the unit somebody would say it in. */
export function spoken(secs: number): [n: number, unit: string] {
  const [n, unit] = secs < 100 ? [Math.ceil(secs), "second"] : secs < 5400 ? [Math.ceil(secs / 60), "minute"] : secs < 172_800 ? [Math.ceil(secs / 3600), "hour"] : [Math.ceil(secs / 86_400), "day"];
  return [n, n === 1 ? unit : unit + "s"];
}
export function Count({ eta, now, whole }: { eta: number; now: number; whole: number }) {
  const left = Math.max(0, eta - now), [n, unit] = spoken(left);
  return <div className="count" role="timer" aria-label={`${n} ${unit} left`}><strong>{n}</strong><b>{unit}</b><i style={{ transform: `scaleX(${Math.max(0, 1 - left / Math.max(1, whole))})` }} /></div>;
}

/** One friend: their name, and one thing to do or what they did. */
function Row({ account, f, said, next }: { account: string; f: Friend; said?: string; next?: { ed: Uint8Array; pq: Uint8Array } }) {
  const [copied, setCopied] = useState(false), link = linkFor({ account, friend: f.address, name: f.name, next });
  const copy = () => {
    void navigator.clipboard?.writeText(location.origin + link);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  return (
    <li>
      <i aria-hidden="true">{(f.name || f.address)[0]}</i>
      <b title={f.address}>{f.name || shortAddr(f.address)}</b>
      {said ? <span className="yes">{said} {Icons.check}</span>
      : f.secret ? <Link to={link} className="btn on-deck" onClick={() => void clearRun()}>Be {f.name}</Link>
      : <button type="button" className="btn on-deck" onClick={copy}>{copied ? "Copied" : "Copy link"}</button>}
    </li>
  );
}

/** The list, before the Orak is asked for it. */
function Pick({ account, old, had, wait, onDone, act, busy, wrong }: { account: string; old: Friend[]; /** how many had to agree so far */ had: number; /** seconds in which the old Orak can cancel */ wait: number; onDone?: () => void; act: (f: () => unknown) => void; busy: boolean; wrong: ReactNode }) {
  const [who, setWho] = useState<Friend[]>(old), [need, setNeed] = useState(Math.max(MIN_FRIENDS, had)), [name, setName] = useState(""), [address, setAddress] = useState(""), [typing, setTyping] = useState(false), [making, setMaking] = useState(false);
  const says = address && wrongFriend(account, who.map((f) => f.address), address);
  const add = (e: FormEvent) => {
    e.preventDefault();
    setWho([...who, { name: name.trim(), address }]);
    setName(""), setAddress(""), setTyping(false);
  };
  const most = Math.max(MIN_FRIENDS, who.length), n = Math.min(need, most);
  const make = () => act(async () => {
    setMaking(true);
    try { setWho(await testFriends()); } finally { setMaking(false); }
  });
  const send = () => act(async () => (await pickFriends(who, n)) && onDone?.()), back = onDone && <button type="button" className="quiet" onClick={onDone}>Back</button>;
  if (!who.length && !typing && old.length)
    return (
      <div className="losing friends">
        <h2>Remove everyone?</h2>
        {wrong}
        <div className="desk-go"><Main disabled={busy} onClick={send}>Approve on your Orak</Main><Main second onClick={() => setTyping(true)}>Add your own</Main>{back}</div>
      </div>
    );
  if (!who.length && !typing)
    return (
      <div className="losing friends">
        <h2>Who can bring you back?</h2>
        {wrong}
        <div className="desk-go"><Main disabled={making} onClick={make}>{making ? "Making three" : "Use test friends"}</Main><Main second onClick={() => setTyping(true)}>Add your own</Main></div>
        <p className="trace">Names stay on this device.</p>
      </div>
    );
  return (
    <div className="losing friends">
      {typing || who.length <= MIN_FRIENDS ? <h2 className={typing ? "" : "small"}>{typing ? "Add a friend." : who.length < MIN_FRIENDS ? "Add one more." : "Both together"}</h2>
        : <h2 className="small need">Any<button type="button" aria-label="Fewer" disabled={n <= MIN_FRIENDS} onClick={() => setNeed(n - 1)}>{Icons.dash}</button><em aria-live="polite">{n}</em><button type="button" aria-label="More" disabled={n >= most} onClick={() => setNeed(n + 1)}>{Icons.plus}</button> <span>of {who.length} together</span></h2>}
      {!typing && (
        <ul className="pals">
          {who.map((f) => <li key={f.address}><i aria-hidden="true">{(f.name || f.address)[0]}</i><b>{f.name || shortAddr(f.address)}</b><span title={f.address}>{shortAddr(f.address)}</span><button type="button" className="slip-x" aria-label={`Remove ${f.name || shortAddr(f.address)}`} onClick={() => setWho(who.filter((x) => x !== f))}>{Icons.cross}</button></li>)}
        </ul>
      )}
      {typing ? (
        <form className="pal-new" onSubmit={add}>
          <label><span>Name</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} autoFocus autoComplete="off" required /></label>
          <label><span>Address</span><input value={address} onChange={(e) => setAddress(e.target.value.trim())} placeholder="G… or C…" spellCheck={false} autoComplete="off" required pattern="[GC][A-Z2-7]{55}" /></label>
          {says && address.length === 56 && <p className="note-err" role="alert">{says}</p>}
          <div className="desk-go"><button className="btn primary big" disabled={!!says}>Add</button><Main second onClick={() => setTyping(false)}>Back</Main></div>
        </form>
      ) : (
        <>
          {who.length >= MIN_FRIENDS && (
            <dl className="slip-facts first risk">
              <div><dt>If you don’t look</dt><dd>{n} together can take it</dd></div>
              <div><dt>Time to cancel</dt><dd>{spoken(wait).join(" ")}</dd></div>
            </dl>
          )}
          {wrong}
          <div className="desk-go">
            {who.length >= MIN_FRIENDS && <Main disabled={busy} onClick={send}>Approve on your Orak</Main>}
            {who.length < MAX_FRIENDS && <Main second={who.length >= MIN_FRIENDS} onClick={() => setTyping(true)}>Add</Main>}
            {back}
          </div>
        </>
      )}
    </div>
  );
}

const DONE: Record<string, string> = { friends: "Friends set.", unlock: "Unlocked.", cancel: "Cancelled.", yes: "They said yes.", flock: "Locked." };

export default function Friends({ onCall }: { onCall: OnCall }) {
  const o = useOrak(), r = o.run, [err, act] = useAct(), [edit, setEdit] = useState(false), [typed, setTyped] = useState("");
  useEffect(() => void boot(), []);
  useEffect(() => { // friends act on pages of their own
    const t = setInterval(() => document.visibilityState === "visible" && void refresh(), 6000);
    void refresh();
    return () => clearInterval(t);
  }, []);
  const id = o.account ?? o.lost, info = o.info, f = info?.friends, rot = info?.rotation ?? null, now = useNow(!!rot), busy = working(o);
  const next = o.lost ? o.device : o.otherIs === "new" ? o.other : null, screen = useScreen(next), old = o.lost ? null : o.device;
  const mine = next?.keys, code = mine && orakCode(0, mine), hash = mine && toHex(orakHash(0, mine));
  const own = !next || !["words", "entry", "restore"].includes(screen) ? null
    : screen === "words" ? { says: "The new Orak shows its 24 new words", name: "New Orak", what: "made its own keys", todo: "Test keys: no need to write them." }
    : { says: "Type 24 words on the new Orak", name: "New Orak", what: "takes your words", todo: "Type your 24 words." };
  const people = (f?.who ?? []).map((address): Friend => ({ ...knownFriends(id).find((k) => k.address === address), address, name: knownFriends(id).find((k) => k.address === address)?.name ?? "" }));
  const wrong = <Wrong o={o} err={err ?? o.bootError ?? (info ? null : o.infoError)} />, votes = f?.votes ?? [], name = (v: string) => nameOf(id, v);
  const cancel = old && <Main second={votes.length > 0 && !rot} disabled={busy} onClick={() => act(cancelSwap)}>Cancel with your Orak</Main>;
  const list = (said: (a: string) => string | undefined, keys?: { ed: Uint8Array; pq: Uint8Array }) => <ul className="pals">{people.map((p) => <Row key={p.address} account={id!} f={p} said={said(p.address)} next={keys} />)}</ul>;
  const trace = r?.tx && r.phase === "landed" && DONE[r.kind] && <p className="trace">{DONE[r.kind]}{r.tx.fee !== undefined && <Cost paid={r.tx.fee} />}<OnChain tx={r.tx} /></p>;

  const words = (): ReactNode => {
    if (!o.ready && !o.bootError) return <div className="losing friends" aria-busy="true"><h2><i className="skeleton" /></h2></div>;
    if (!id)
      return (
        <form className="losing friends" onSubmit={(e) => (e.preventDefault(), act(() => lostOne(typed)))}>
          <h2>Lost your Orak?</h2>
          <label className="pal-new"><span>Your account</span><input value={typed} onChange={(e) => setTyped(e.target.value.trim())} placeholder="C…" spellCheck={false} autoComplete="off" required pattern="C[A-Z2-7]{55}" /></label>
          {wrong}
          <div className="desk-go"><button className="btn primary big">Start a new Orak</button><Link to="/try" className="btn on-deck big">I have none yet</Link></div>
        </form>
      );
    if (o.lost && !mine) return <div className="losing friends"><h2>Unbox a new Orak.</h2>{wrong}<div className="desk-go"><Main onClick={() => act(() => lostOne(o.lost!))}>Start the new Orak</Main><button type="button" className="quiet" onClick={giveUp}>Another account</button></div></div>;
    if (!info) return <div className="losing friends" aria-busy={!o.infoError}><h2>{o.infoError ? "Testnet didn’t answer." : <i className="skeleton" />}</h2>{wrong}{o.infoError && <div className="desk-go"><Main onClick={() => act(refresh)}>Try again</Main></div>}</div>;
    if (!f) return <div className="losing friends"><h2>This account came before friends.</h2><p className="trace">Open a new one to have them.</p><div className="desk-go"><Link to="/try/rotate" className="btn primary big">Use a passkey</Link></div></div>;
    if (rot) {
      const ours = rot.orak === hash, over = now >= rot.eta;
      return (
        <div className="losing friends">
          <h2 className="small">{ours ? (over ? "The wait is over." : "The clock is running.") : <>Another Orak <br />wants in.</>}</h2>
          <Count eta={rot.eta} now={now} whole={info.timelockSecs} />
          <p className="new-orak"><span>New Orak</span> <b>{codeOf(fromHex(rot.orak))}</b></p>
          {wrong}
          <div className="desk-go">{ours && over && <Main disabled={busy} onClick={() => act(finishSwap)}>Let the new Orak in</Main>}{!(ours && over) && cancel}</div>
        </div>
      );
    }
    if (mine && f.who.length) { // a new Orak is here and asks
      const for_ = votes.filter((v) => v.orak === hash), yes = (a: string) => (for_.some((v) => v.friend === a) ? "Said yes" : undefined);
      return (
        <div className="losing friends">
          <h2 className="small">{for_.length ? `${for_.length} of ${f.need} said yes.` : `Ask ${f.need} friends.`}</h2>
          <p className="new-orak"><span>New Orak</span> <b>{code}</b></p>
          {list(yes, mine)}
          {wrong}
          {old && <div className="desk-go">{votes.length > 0 ? cancel : <button type="button" className="quiet" onClick={foundIt}>I found my Orak</button>}</div>}
          {trace}
        </div>
      );
    }
    if (edit || !f.who.length) return <Pick account={id} had={f.need} wait={info.timelockSecs} old={edit ? people : []} onDone={edit ? () => setEdit(false) : undefined} act={act} busy={busy} wrong={wrong} />;
    const said = (a: string) => (votes.some((v: Vote) => v.friend === a) ? "Said yes" : undefined), strange = votes[0];
    return (
      <div className="losing friends">
        <h2 className="small">{info.locked ? `${name(info.locked.by)} locked it.` : strange ? `${name(strange.friend)} wants a new Orak in.` : f.need === f.who.length ? `All ${f.need} together can bring it back.` : `Any ${f.need} of ${f.who.length} can bring it back.`}</h2>
        {strange && <p className="new-orak"><span>New Orak</span> <b>{strange.code}</b></p>}
        {list(said)}
        {wrong}
        <div className="desk-go">
          {info.locked ? <Main disabled={busy} onClick={() => act(unlockIt)}>Unlock with your Orak</Main> : strange ? cancel : <Main disabled={busy} onClick={() => act(newOrak)}>I lost my Orak</Main>}
          {info.locked && <Main second disabled={busy} onClick={() => act(newOrak)}>I lost my Orak</Main>}
          {!info.locked && !strange && <button type="button" className="quiet" onClick={() => (void clearRun(), setEdit(true))}>Change</button>}
        </div>
        {trace}
      </div>
    );
  };

  const fresh = r?.kind === "finish" || r?.kind === "pay";
  return (
    <Ask
      onCall={onCall}
      front={own ? next : o.device}
      chip={own ? "New Orak, software demo" : undefined}
      own={own}
      through={!fresh}
      waits={!info && !!id}
      by={r?.kind === "finish" ? "Finishing the swap" : undefined}
      sum={[<span className="word tight">{r?.kind === "finish" ? "New Orak in" : r?.review?.title ?? r?.title}</span>, null]}
      same="Did you ask for this?"
      end={{
        landed: r?.kind === "pay" ? "Landed." : "You have it back.",
        line: r?.kind === "pay" ? "5 XLM to Alice, from the new Orak" : undefined,
        plain: r?.kind === "finish",
        go: r?.phase !== "landed" ? <Main onClick={clearRun}>Go on</Main>
          : r.kind === "pay" ? <Link to="/app" className="btn primary big has-disc">Your account <span className="btn-disc">{Icons.arrow}</span></Link>
          : info?.locked ? <Main onClick={() => act(unlockIt)}>Unlock with the new Orak</Main>
          : <Main onClick={() => act(() => pay(ALICE, "5", "Alice"))}>Pay with the new Orak</Main>,
      }}
      slip={words}
    />
  );
}

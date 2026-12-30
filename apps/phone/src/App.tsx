// The phone in your hand is the Orak: it lies on the website's own table, rings when your laptop asks, and flips open; then its small screen
// grows until it is the whole of yours. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { play, setSound } from "@web/table/sound";
import { Table, type Call } from "@web/table/Table";
import { useTall } from "@web/table/useTall";
import { Keys, Read } from "./Ask";
import { More } from "./More";
import { Name } from "./Name";
import { onBack, useNow, type Ask, type Now } from "./phone";
import "./app.css";

const STILL = matchMedia("(prefers-reduced-motion: reduce)");
/** how long the glass grows; how long a yes or a no stays */
const GROWS = 420, SAID = 1900;
const go = (what: () => void) => () => (window.Phone.heard(), what());
const Btn = ({ main, children, press, off }: { main?: boolean; children: ReactNode; press: () => void; off?: boolean }) => <button type="button" className={"btn big " + (main ? "primary" : "on-deck")} disabled={off} onClick={go(press)}>{children}</button>;
const Two = ({ a, b }: { a: string; b: string }) => <>{a} <br />{b}</>;

function Left({ until }: { until: number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 15_000);
    return () => clearInterval(t);
  }, []);
  const min = Math.max(1, Math.round((until - Date.now()) / 60_000));
  return <>For {min} more {min === 1 ? "minute" : "minutes"}.</>;
}

/** The words on the table: [a key of its own, the line, what stands under it, what to press]. */
function words(s: Now, rings: boolean, nolock: boolean, setNolock: (on: boolean) => void): [string, ReactNode, ReactNode?, ReactNode?] {
  const { Phone } = window, needs = (f: () => void) => () => (s.lock ? f() : setNolock(true)), scan = <Btn main press={() => Phone.scan()}>Scan the code</Btn>;
  if (!s.keys && nolock && !s.lock) return ["lock", <Two a="Set a" b="screen lock." />, "It guards your keys.", <Btn main press={() => Phone.lockSettings()}>Open settings</Btn>];
  const own = (main: string, make: boolean) => <>{make && <Btn main press={needs(() => Phone.make())}>{main}</Btn>}<Btn main={!make} press={needs(() => Phone.restore())}>I have 24 words</Btn>{!make && <Btn press={needs(() => Phone.make())}>Make new keys</Btn>}</>;
  if (!s.keys && s.gone) return ["gone", <Two a="Your keys" b="are gone." />, "This phone’s lock was removed.", own("", false)];
  if (!s.keys) return ["none", <Two a="Your phone" b="becomes an Orak." />, undefined, own("Make my keys", true)];
  if (rings) {
    // A long press needn't send a click. A keyboard or screen reader sends only a click.
    const id = s.ask!.id, pick = go(() => Phone.pickUp(id));
    return ["rings", <Two a="A laptop" b="asks." />, undefined, <>
      <button type="button" className="btn big primary" onPointerDown={(e) => e.isPrimary && e.button === 0 && pick()} onClick={(e) => !e.detail && pick()}>Pick up</button>
      <Btn press={() => Phone.reject(id)}>Reject</Btn>
    </>];
  }
  if (s.wants) return ["wants", <Two a="Answer" b="this laptop?" />, "Say no if it isn’t yours.", <><Btn main press={() => Phone.answer(true)}>Answer it</Btn><Btn press={() => Phone.answer(false)}>No</Btn></>];
  if (s.made) return ["made", s.made];
  if (s.line === "over") return ["over", <Two a="This code" b="is over." />, "Scan a new one.", scan];
  if (s.line === "taken") return ["taken", <Two a="Another phone" b="has it." />, "Scan a new code.", scan];
  if (!s.line) return ["scan", <Two a="Connect" b="your laptop." />, "Open orak-stellar.vercel.app there.", scan];
  const hang = <Btn press={() => Phone.hangUp()}>Hang up</Btn>;
  if (s.line === "offline") return ["offline", <Two a="No" b="connection." />, "It tries again by itself.", hang];
  if (s.line === "away") return ["away", <Two a="The laptop" b="is gone." />, "Open Orak on it again.", hang];
  if (s.line === "none") return ["soon", <Two a="One" b="moment." />, undefined, hang];
  if (!s.notices || s.onlyOpen) return ["mute", "It’s on.", "It rings while Orak is open.", <>{!s.notices && <Btn main press={() => Phone.notices()}>Let it ring</Btn>}{hang}</>];
  return ["on", "It’s on.", <>It rings when your laptop asks. <Left until={s.until} /></>, hang];
}

const Tick = ({ no }: { no?: boolean }) => <svg className="tick" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" /><path d={no ? "M34 34l32 32M66 34L34 66" : "M29 52l14 14 29-31"} /></svg>;
function Ended({ now, ask }: { now: Now; ask: Ask }) {
  if (now.end === "signed") return <div className="ended"><Tick /><h1>Signed.</h1><p>{ask.title}</p></div>;
  if (now.end === "rejected") return <div className="ended no"><Tick no /><h1>Rejected.</h1><p>Nothing was signed.</p></div>;
  const money = /this app is for the testnet/.test(ask.refused ?? "");
  return (
    <div className="ended no">
      <Tick no /><h1>Not signed.</h1>
      <p>{money ? "It asked for real money." : "Orak can’t read all of it."}<br />{money ? "This app is for the testnet." : "So it signs none of it."}</p>
      {!money && <p className="why">{ask.refused}</p>}
      <div className="desk-go"><Btn press={() => window.Phone.dismiss()}>OK</Btn></div>
    </div>
  );
}

export function App() {
  const s = useNow();
  return s ? <Orak s={s} /> : null;
}

function Orak({ s }: { s: Now }) {
  const [tall, room] = useTall(s.room.bottom + 30), [nolock, setNolock] = useState(false), [more, setMore] = useState(false);
  const asks = !!s.ask && !s.end, over = !!s.ask && !!s.end, open = (asks && s.picked) || over, rings = asks && !open;
  // the glass: up with the lid, over the whole phone, and back before the lid goes down
  const [up, setUp] = useState(false), [opened, setOpened] = useState(false), kept = useRef<Now>(s);
  if (open) kept.current = s;
  useEffect(() => {
    if (open) {
      setUp(true);
      setMore(false);
      return;
    }
    const t = setTimeout(() => (setUp(false), setOpened(false)), STILL.matches ? 0 : GROWS);
    return () => clearTimeout(t);
  }, [open]);
  const lie = open && !!s.ask?.mismatch, bad = lie || s.end === "refused";
  const call: Call = { at: up ? "open" : rings ? "ringing" : "still", lamp: up && bad ? "bad" : asks ? "ask" : "off", past: true, room: [s.room.top + 62, up ? 40 : room] };

  // a yes and a no go by themselves; why it won't sign stays until it was read
  useEffect(() => {
    if (s.end !== "signed" && s.end !== "rejected") return;
    const t = setTimeout(() => window.Phone.dismiss(), SAID);
    return () => clearTimeout(t);
  }, [s.end, s.ask?.id]);
  useEffect(() => {
    if (!s.made) return;
    const t = setTimeout(() => window.Phone.heard(), 2200);
    return () => clearTimeout(t);
  }, [s.made]);
  // its small sounds, on a phone that isn't set to be quiet. The bell itself is Android's (Bell.kt)
  useEffect(() => void (s.quiet && setSound(false)), [s.quiet]);
  const was = useRef(call.at);
  useEffect(() => {
    if (was.current !== call.at && (call.at === "open" || was.current === "open")) play(call.at === "open" ? "open" : "shut");
    was.current = call.at;
  }, [call.at]);
  useEffect(() => void (s.end && play(s.end === "signed" ? "yes" : "no")), [s.end]);
  useEffect(() => void (lie && play("bad")), [lie]);
  useEffect(() => {
    if (open && asks) return onBack(() => window.Phone.fold(s.ask!.id)); // back: the lid goes down, and the request waits
    if (s.end === "refused") return onBack(() => window.Phone.dismiss());
    if (nolock && !s.lock) return onBack(() => setNolock(false));
  }, [open, asks, s.ask?.id, s.end, nolock, s.lock]);

  const [key, line, under, keys] = words(s, rings, nolock, setNolock);
  const full = open && opened;
  const k = kept.current;
  return (
    <main className="orak deck" style={{ "--top": `${s.room.top}px`, "--bottom": `${s.room.bottom}px`, "--text": Math.min(2, Math.max(0.85, s.text)), "--head": Math.min(1.2, Math.max(0.9, s.text)) } as CSSProperties}>
      <Table call={call} className="desk" onPick={rings ? () => window.Phone.pickUp(s.ask!.id) : undefined} onOpen={up ? () => setOpened(true) : undefined}>
        <header><Name />{s.keys && !up && <button type="button" className="round" aria-label="About this Orak" onClick={() => setMore(true)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8.5h14M5 15.5h14" /></svg></button>}</header>
        <div className="desk-in">
          {!up && (
            <div className="desk-type" key={key} ref={tall} role="status">
              <span className="soft-chip">Software, on your phone</span>
              <h1>{line}</h1>
              {under && <p>{under}</p>}
              {s.fault && <p className="note-err" role="alert">{s.fault}</p>}
              {keys && <div className="desk-go" data-n={key}>{keys}</div>}
            </div>
          )}
        </div>
        {up && k.ask && (
          <section className="glass" aria-hidden={!full} data-full={full} data-bad={bad} aria-label="What the laptop asks">
            <div className="glass-top"><Name /><span className="soft-chip">Software, testnet</span></div>
            <div className="glass-in" key={`${k.ask.id}${k.end}`}>{k.end ? <Ended now={k} ask={k.ask} /> : <Read ask={k.ask} />}</div>
            {!k.end && <div className="glass-foot">{s.fault && <p className="note-err" role="alert">{s.fault}</p>}<Keys key={k.ask.id} now={k} ask={k.ask} open={full} /></div>}
          </section>
        )}
      </Table>
      {more && s.keys && !open && <More now={s} leave={() => setMore(false)} />}
    </main>
  );
}

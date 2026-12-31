// The window of one ask: who asks, for what, and "answer on your Orak". There is no button in here that signs. Closing it is a no, and so is
// everything that goes wrong. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { No, answer, keep, ready, type Ready, type SignAsk } from "../answer";
import { get, keptPass, type Orak } from "../db";
import type { OpenAsk, WindowHears, WindowSays } from "../desk";
import { askForPort } from "orak-stellar-sdk/browser";
import { Cable, plugged } from "../cable";
import { Far } from "../far";
import { Line } from "../line";
import { Pair } from "./pair";
import { Head, Phone, cabled, fit, grouped, host, practice, short, useLine } from "./parts";

type End = { title: string; tone?: "bad" | "good"; closes?: boolean };
const id = location.hash.slice(1), port = chrome.runtime.connect({ name: id });
// The desk says what is asked as soon as the line is open, before anything is drawn, and Chrome keeps nothing for a listener that comes later
const early: WindowHears[] = [];
let hears = (x: WindowHears) => void early.push(x);
port.onMessage.addListener((x: WindowHears) => hears(x));
port.onDisconnect.addListener(() => hears({ t: "over" }));
const say = (x: WindowSays) => {
  try { port.postMessage(x); } catch { /* the desk is gone, and the site has been told */ }
};
setInterval(() => say({ t: "still here" }), 20_000); // Chrome lets a worker sleep that nobody talks to

function Window() {
  const [ask, setAsk] = useState<OpenAsk | null>(null), [orak, setOrak] = useState<Orak | null>(), [end, setEnd] = useState<End | null>(null), ended = useRef(false), last = useRef<() => void>(undefined);
  const over = (e: End) => {
    if (ended.current) return;
    ended.current = true;
    setEnd(e);
    if (e.closes) setTimeout(() => window.close(), 1700);
  };
  useEffect(() => {
    hears = (x) => {
      if (x.t === "ask") void get("orak").then((o) => (setOrak(o ?? null), setAsk(x.ask)));
      if (x.t === "gone") over({ title: x.why === "left" ? "The site left. Nothing was signed." : "The site changed its ask. Nothing was signed.", tone: "bad" });
      if (x.t === "given") last.current?.(), over({ title: "", tone: "good", closes: true });
      if (x.t === "over") over({ title: "This ask is over." });
    };
    early.splice(0).forEach(hears);
  }, []);
  const site = ask && host(ask.origin), signs = ask && ask.q.t !== "address";
  if (!ask || orak === undefined) return <main className="ask"><Head /><Phone />{end && <Over end={end} />}</main>;
  const who = <p className="who"><b>{site}</b> {signs ? "asks you" : "wants to connect"}</p>;
  return (
    <main className="ask">
      <Head kind={orak?.kind} />
      {end ? <><Phone at={end.tone === "bad" ? "bad" : "shut"} /><Over end={end.title ? end : { ...end, title: signs ? "Signed." : "Connected." }} who={site!} /></>
        : signs ? <Sign ask={ask as SignAsk} orak={orak!} over={over} onGiven={(f) => (last.current = f)} />
        : !orak?.account ? <Pair who={who} done={(far, o) => (far.stop(), setOrak(o))} />
        : <Allow ask={ask} orak={orak} />}
    </main>
  );
}

function Over({ end, who }: { end: End; who?: string }) {
  return (
    <div className="words rise" role="status" data-at="over">
      {who && <p className="who"><b>{who}</b></p>}
      <h1 className={`${end.title.length > 22 ? "long" : ""} ${end.tone === "bad" ? "bad" : ""}`}>{end.title.split(/(?<=\.) /).map((s) => <span key={s}>{s}<br /></span>)}</h1>
      {!end.closes && <div className="do"><button type="button" className="btn" autoFocus onClick={() => window.close()}>Close</button></div>}
    </div>
  );
}

function Allow({ ask, orak }: { ask: OpenAsk; orak: Orak }) {
  const [sent, setSent] = useState(true);
  // a site can open this window under a finger that is already clicking: the button waits until it can have been read
  useEffect(() => {
    const t = setTimeout(() => setSent(false), 800);
    return () => clearTimeout(t);
  }, []);
  return (
    <>
      <Phone />
      <div className="words rise" data-at="allow">
        <h1 className="host" style={{ "--fit": Math.max(0.58, Math.min(1, 17 / host(ask.origin).length)) } as CSSProperties}>{host(ask.origin)}</h1>
        <p className="who">wants to see your account</p>
        <dl className="facts"><div><dd title={orak.account}>{short(orak.account!)}</dd></div></dl>
        <div className="do two">
          <button type="button" className="btn main" disabled={sent} onClick={() => (setSent(true), say({ t: "yes" }))}>Connect</button>
          <button type="button" className="quiet" onClick={() => (say({ t: "no", code: -4, message: "The person said no." }), window.close())}>Not now</button>
        </div>
      </div>
    </>
  );
}

function Sign({ ask, orak, over, onGiven }: { ask: SignAsk; orak: Orak; over: (e: End) => void; onGiven: (f: () => void) => void }) {
  const [r, setR] = useState<Ready | null>(null), [far, setFar] = useState<Line | null | "code" | "plug">(null), account = orak.account!, went = useRef(false), at = useRef<Ready>(undefined);
  const line = far instanceof Line ? far : null;
  useLine(line);
  const no = (e: No) => {
    void keep(ask, account, at.current, e.end, e.line);
    say({ t: "no", code: e.code, message: e.message });
    over({ title: e.line, tone: "bad" });
  };
  const fail = (e: unknown) => no(e instanceof No ? e : new No(-1, "Something went wrong. Nothing was signed.", "That didn’t work."));
  useEffect(() => {
    void (async () => {
      const x = await ready(ask, account);
      at.current = x;
      setR(x);
      await keep(ask, account, x, "no", "Not answered");
      onGiven(() => void keep(ask, account, x, "signed"));
      if (cabled(orak.kind)) return setFar((await plugged(orak)) ?? "plug");
      const pass = await keptPass();
      setFar(pass ? await Far.start(pass) : "code");
    })().catch(fail);
  }, []);
  // as soon as it is there it is asked, once
  useEffect(() => {
    if (!line || !r) return;
    let mine = true;
    void line.until(() => line.at === "on").then(async () => {
      if (went.current) return;
      went.current = true;
      say({ t: "yes", answer: { signed: await answer(ask, r, orak, line) } });
    }).catch((e) => {
      if (!mine) return;
      if (line.at === "unplugged" && !line.asked) return (went.current = false), setFar("plug");
      if (line.at === "over" && !line.done) return (went.current = false), setFar("code"); // its hour was up
      if (line.at === "moved") return fail(new No(-1, "Another window of Orak took over. Nothing was signed.", "Another window took over."));
      fail(e);
    });
    return () => void (mine = false);
  }, [line]);

  if (!r) return <><Phone /><div className="words" data-at="reading"><p className="who"><b>{host(ask.origin)}</b> asks you</p><h1>One moment.</h1></div></>;
  const x = r.reading, who = <p className="who"><b>{host(ask.origin)}</b> asks you to {x.kind === "pay" ? "pay" : "swap"}</p>;
  if (far === "code") return <Pair wanted={orak} who={<p className="who"><b>{host(ask.origin)}</b> asks for {grouped(x.amount)} {x.asset}</p>} done={(f) => setFar(f)} />;
  if (far === "plug") return <Plug who={<p className="who"><b>{host(ask.origin)}</b> asks for {grouped(x.amount)} {x.asset}</p>} done={setFar} />;
  const its = orak.kind === "practice", on = line?.at === "on";
  const [now, act]: [string, ReactNode?] =
    !line || line.at === "finding" || line.at === "tap" ? ["Looking for your Orak"]
    : line.done ? ["Checking"]
    : line.at === "offline" ? ["Can’t reach the relay"]
    : line.at === "away" ? its ? ["It’s closed.", <button type="button" className="quiet" onClick={() => void practice()}>Open it</button>] : ["Wake your phone"]
    : line.at === "pin" ? ["Type your PIN on it"]
    : line.waits ? ["Finish the old ask on it"]
    : line.screen === "signing" ? ["Signing"]
    : line.holding ? ["Keep holding"]
    : ["Answer on your Orak"];
  return (
    <>
      <Phone at={on && !line!.done ? "rings" : "shut"} />
      <div className="words rise" data-at={line?.done ? "checking" : (line?.at ?? "finding")}>
        {who}
        <p className="sum" style={fit(grouped(x.amount), 5.2)}>{grouped(x.amount)}<small>{x.asset}</small></p>
        <dl className="facts">
          {x.kind === "pay" ? <div><dt>To</dt><dd>{x.to}</dd></div> : <><div><dt>For</dt><dd className="plain">{grouped(x.get!)} {x.getAsset} or more</dd></div><div><dt>At</dt><dd className="plain">Soroswap</dd></div></>}
          {x.memo && <div><dt>No.</dt><dd>{x.memo}</dd></div>}
        </dl>
        <div className="now" role="status"><span><i />{now}</span>{act ?? <button type="button" className="quiet" onClick={() => (void keep(ask, account, r, "no", "Rejected"), say({ t: "no", code: -4, message: "The person said no." }), line?.forget(), window.close())}>Reject</button>}</div>
      </div>
    </>
  );
}
/** It isn't plugged in, or Chrome forgot its port when it was pulled out: only a click may bring up Chrome's list again. */
function Plug({ who, done }: { who: ReactNode; done: (c: Cable) => void }) {
  const [listens, setListens] = useState(false), [err, setErr] = useState<string>();
  const find = () => {
    setErr(undefined);
    void askForPort().then(async (port) => {
      if (!port) return;
      setListens(true);
      done(await Cable.start(port));
    }).catch((e) => (setListens(false), setErr((e as Error).message)));
  };
  return (
    <>
      <Phone />
      <div className="words rise" data-at={listens ? "listening" : "plug"} role="status">
        {who}
        <h1>{listens ? "Listening." : <>Plug in <br />your Orak.</>}</h1>
        {!listens && <div className="do"><button type="button" className="btn main" onClick={find}>Find it</button></div>}
        {err && <p className="bad" role="alert">{err}</p>}
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Window />);

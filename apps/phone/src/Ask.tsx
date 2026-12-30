// What a laptop asks, as large as the phone: everything the Orak read in the bytes, and two keys. * is no, at once. # is yes, and has to be
// held; after it Android's own window says it again and wants a finger. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import type { Ask, Now } from "./phone";

const HOLD_MS = 1200;
const short = (a: string) => (a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a);

/** In four lines of fourteen, as the Orak and the laptop show it: letter under letter, to be compared. */
const Address = ({ of }: { of: string }) => (
  <p className="fourteen">
    <span className="sr">{[...of].join(" ")}</span>
    {of.match(/.{1,14}/g)?.map((line, i) => <span key={i} aria-hidden="true">{[...line].map((c, k) => <i key={k}>{c}</i>)}</span>)}
  </p>
);
/** The same in two lines, for a list of people. */
const Person = ({ of }: { of: string }) => <li><span className="sr">{[...of].join(" ")}</span>{of.match(/.{1,28}/g)?.map((line, i) => <span key={i} aria-hidden="true">{line}</span>)}</li>;
/** An amount as large as its digits allow. */
const Much = ({ amount = "", asset, small }: { amount?: string; asset?: string; small?: boolean }) => (
  <p className={"much" + (small ? " small" : "")} style={{ "--n": Math.max(amount.length + (asset?.length ?? 0) * 0.5 + 0.6, small ? 7 : 4) } as React.CSSProperties}>
    <b>{amount}</b> <span>{asset}</span>
  </p>
);
const Fact = ({ is, children, bad }: { is: string; children: ReactNode; bad?: boolean }) => <div className={bad ? "bad" : ""}><dt>{is}</dt><dd>{children}</dd></div>;

/** The bytes, in words. */
export function Read({ ask }: { ask: Ask }) {
  const { does, asset } = ask, change = does === "setting" || does === "rotate" || does === "friends", help = does === "help";
  return (
    <>
      <h1>{ask.mismatch ? "It says something else." : does === "send" ? "You send" : does === "swap" ? "You pay" : does === "allow" ? "An agent may pay" : help ? "You help a friend" : "Your account changes"}</h1>
      {change || help ? <><p className="big">{ask.title}</p>{ask.detail && !ask.code && <p className="detail">{ask.detail}</p>}</> : <Much amount={ask.amount} asset={asset} />}
      {ask.friends && <ol className="people">{ask.friends.split(" ").map((a, i) => <Person key={i} of={a} />)}</ol>}
      {ask.code && <><h2>Ask your friend for this code</h2><p className="new-code">{ask.code}</p></>}
      {help && ask.account && <><h2>Their account</h2><Address of={ask.account} /></>}
      {does === "swap" && <><h2>You get at least</h2><Much amount={ask.get} asset={ask.get_asset} small /></>}
      {(does === "send" || does === "allow") && ask.to && <><h2>{does === "allow" ? "Nobody but" : "To"}{ask.name && !ask.mismatch ? <> <b>{ask.name}</b></> : null}</h2><Address of={ask.to} /></>}
      {ask.mismatch ? <p className="lie" role="alert">{ask.why || "The laptop’s page names another payment."}</p> : (
        <dl>
          {does === "allow" && <><Fact is="Each time, at most">{ask.amount} {asset}</Fact><Fact is="In a day, at most">{ask.day} {asset}</Fact><Fact is="The agent’s key">{ask.agent}</Fact></>}
          {ask.memo && <Fact is="Memo">{ask.memo}</Fact>}
          {ask.from && <Fact is={change ? "Account" : help ? "You" : "From"}>{short(ask.from)}</Fact>}
          {ask.calls_itself && <Fact is="Calls itself" bad>{ask.calls_itself}</Fact>}
          {ask.ledger && <Fact is="Until ledger">{Number(ask.ledger).toLocaleString("en")}</Fact>}
        </dl>
      )}
    </>
  );
}

export function Keys({ now, ask, open }: { now: Now; ask: Ask; open: boolean }) {
  const [full, setFull] = useState(0), [below, setBelow] = useState(false), raf = useRef(0), opened = useRef(Infinity), id = ask.id;
  const fresh = useRef(now.busy);
  const let_go = () => {
    if (!raf.current) return;
    cancelAnimationFrame(raf.current);
    raf.current = 0;
    setFull(0);
    window.Phone.hold(id, false);
  };
  const press = (when: number) => {
    // A down that waited in the queue while the lid opened doesn't count.
    if (when < opened.current || raf.current || now.busy || below || ask.mismatch) return;
    const t0 = performance.now();
    window.Phone.heard();
    window.Phone.hold(id, true);
    window.Phone.tick(14);
    const go = () => {
      const v = Math.min(1, (performance.now() - t0) / HOLD_MS);
      setFull(v);
      if (v < 1) return void (raf.current = requestAnimationFrame(go));
      raf.current = 0;
      window.Phone.tick(40);
      window.Phone.sign(id);
    };
    raf.current = requestAnimationFrame(go);
  };
  // Android's window closed, and nothing was signed: the key is empty again
  useEffect(() => {
    if (fresh.current && !now.busy) setFull(0);
    fresh.current = now.busy;
  }, [now.busy]);
  useEffect(() => {
    const t = !now.busy && full === 1 ? setTimeout(() => setFull(0), 1200) : 0; // it wasn't taken at all
    return () => clearTimeout(t);
  }, [now.busy, full]);
  useLayoutEffect(() => {
    if (!open) return;
    opened.current = performance.now();
    window.Phone.lid(id, true);
    return () => {
      opened.current = Infinity;
      let_go();
      window.Phone.lid(id, false);
    };
  }, [open, id]);
  useLayoutEffect(() => { if (now.busy || below || ask.mismatch) let_go(); }, [now.busy, below, ask.mismatch]);
  // nobody signs what is still under the screen's edge: with very large text it has to be read to its end
  useLayoutEffect(() => {
    const el = document.querySelector<HTMLElement>(".glass-in");
    if (!el) return;
    const see = () => setBelow(el.scrollHeight - el.clientHeight - el.scrollTop > 24);
    see();
    const ro = new ResizeObserver(see);
    ro.observe(el);
    el.addEventListener("scroll", see, { passive: true });
    return () => (ro.disconnect(), el.removeEventListener("scroll", see));
  }, [id, now.text]);
  const down = () => document.querySelector(".glass-in")?.scrollBy({ top: innerHeight * 0.5, behavior: "smooth" });
  const no = (
    <button type="button" className="key no" disabled={now.busy} onClick={() => (let_go(), window.Phone.tick(20), window.Phone.reject(id))}><span aria-hidden="true">*</span><b>Reject</b></button>
  );
  if (ask.mismatch) return <div className="keys one">{no}</div>;
  return (
    <div className="keys">
      {no}
      {below ? <button type="button" className="key" onClick={down}><span aria-hidden="true">↓</span><b>Read on</b></button> : (
        <button
          type="button" className="key yes" disabled={now.busy} aria-description="Hold it down for a second. With a screen reader, press once; press again to stop."
          onPointerDown={(e: PointerEvent) => (e.currentTarget.setPointerCapture(e.pointerId), press(e.timeStamp))} onPointerUp={let_go} onPointerCancel={let_go} onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            if (e.key !== " " && e.key !== "Enter") return;
            e.preventDefault();
            if (!e.repeat) press(e.timeStamp);
          }}
          onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") e.preventDefault(), let_go(); }}
          onBlur={let_go}
          onClick={(e) => { if (!e.detail) raf.current ? let_go() : press(e.timeStamp); }} // a screen reader's press has no length: it holds for you, and a second one lets go
        >
          <i style={{ clipPath: `inset(${(100 * (1 - full)).toFixed(1)}% 0 0 0)` }} /><span aria-hidden="true">#</span><b>{now.busy ? "Waiting" : "Hold to sign"}</b>
        </button>
      )}
    </div>
  );
}

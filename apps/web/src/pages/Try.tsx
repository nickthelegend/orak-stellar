// Try Orak: open a real testnet account in this browser, pay from it, attack it, and replace its Orak. No board, no
// keys, no wallet, no bridge: the firmware itself runs here as WebAssembly and everything lands on Stellar testnet.
// The flip phone is the same one on all three views; it stands up when there is something to read, and folds when done.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { Page } from "../components/Shell";
import { Icons, feeXlm } from "../components/kit";
import { m, Pill, useCountUp } from "../components/motion";
import { LOCAL } from "../api";
import { fmtXlm, shortAddr } from "../data";
import { drawn, type Device } from "../orak/device";
import { PIN_SCREENS } from "../orak/engine";
import { KeyGlyph, NAMES, useKeys, type KeyLook } from "../orak/Keys";
import { passkeysWork } from "../orak/passkey";
import { Phone, useScreen } from "../orak/phone/Phone";
import { attackNotice, attackRead, besideForm, putDown, sharedShut, toRead, underAttack, underKeys, underNotice } from "../orak/poses";
import { SharedHead, SharedList, blocked, noSwap, useShared } from "../orak/Shared";
import { Cost, NARROW, OnChain, lightOf, useMedia, useWaiting } from "../orak/Stage";
import {
  ALICE, ATTACKER, TIMELOCK, addPasskey, attackFakePq, attackReplay, attackStolenKey, attackSwap, boot, cancelSwap, clearRun, finishSwap, hasLast,
  makeKeys, newOrak, open, pay, priceSwap, proposeSwap, startOver, tryOldOrak, useOrak, type FeeAsk, type State,
} from "../orak/store";

const VIEWS = { "/try": "send", "/try/attack": "attack", "/try/rotate": "rotate" } as const;
const working = (o: State) => !!o.run && ["asking", "review", "signed", "sent"].includes(o.run.phase);

function Go({ children, onClick, disabled, type = "button" }: { children: ReactNode; onClick?: () => void; disabled?: boolean; type?: "button" | "submit" }) {
  return <button type={type} className="btn primary big has-disc go" onClick={onClick} disabled={disabled}>{children} <span className="btn-disc">{Icons.arrow}</span></button>;
}
/** What to press. On a small page the phone's keypad is below the fold, so the cue is the gold knob on its screen instead;
 *  Reject is the only button there, so it needs no cue at all. */
function Cue({ children, k }: { children: ReactNode; k: "#" | "*" }) {
  const narrow = useMedia(NARROW);
  if (!narrow) return <span className="cue">{children} <kbd>{k}</kbd></span>;
  return k === "#" && <span className="cue">{children} <i className="knob" aria-hidden /></span>;
}
const Err = ({ children }: { children?: ReactNode }) => (children ? <p className="note-err" role="alert">{children}</p> : null);

/** What went wrong with the request at hand. One that was already sent comes with its link. */
const RunErr = ({ o, err }: { o: State; err?: string | null }) => <Err>{err ?? (o.run?.phase === "error" ? <>{o.run.error}{o.run.tx && <> <OnChain tx={o.run.tx} /></>}</> : null)}</Err>;

/** Runs an action and keeps its error next to the button that caused it. */
function useAct(): [string | null, (f: () => unknown) => void] {
  const [err, set] = useState<string | null>(null);
  return [err, (f) => {
    set(null);
    Promise.resolve().then(f).catch((e) => set((e as Error).message));
  }];
}

function Pair({ keys }: { keys: [KeyLook, KeyLook] }) {
  return <div className="pair"><KeyGlyph kind="ring" look={keys[0]} /><KeyGlyph kind="lattice" look={keys[1]} /></div>;
}

/** What the account holds, with its one link to the explorer. */
function Balance({ o }: { o: State }) {
  const [ref, shown] = useCountUp(o.info?.balanceXlm ?? 0);
  if (!o.account) return null;
  return (
    <div className="holds">
      <strong ref={ref}>{o.info ? fmtXlm(Math.round(shown * 100) / 100) : "…"} <small>XLM</small></strong>
      <a className="on-chain" href={`https://stellar.expert/explorer/testnet/contract/${o.account}`} target="_blank" rel="noreferrer" title={o.account}>Your account {Icons.ext}</a>
    </div>
  );
}

// ------------------------------------------------------------------ what the network charges
/** Seen before anyone makes an account. Storage is paid for up front, so this is the one big fee here. */
function OpenCost({ o }: { o: State }) {
  return o.openCost ? <p className="hint">The faucet pays the {feeXlm(o.openCost)} test XLM.</p> : null;
}
function FeeRose({ a }: { a: FeeAsk }) {
  return (
    <div className="ask" role="alertdialog" aria-labelledby="fee-h">
      <h1 id="fee-h">{a.was === undefined ? "This one costs more." : "The network fee rose."}</h1>
      <div className="figure count" style={{ "--fit": Math.min(1, 4 / feeXlm(a.xlm).length) } as React.CSSProperties}><span>{feeXlm(a.xlm)}</span><b>XLM</b></div>
      <p className="hint">{a.was === undefined ? "Network fee. Test money." : `It was ${feeXlm(a.was)} XLM.`}</p>
      <div className="deed"><Go onClick={() => a.answer(true)}>Pay it</Go><button type="button" className="quiet" onClick={() => a.answer(false)}>Stop</button></div>
    </div>
  );
}

/** The Orak has its PIN on the screen: there is nothing else to do here meanwhile. */
function OnPin({ screen }: { screen: string }) {
  const wiped = screen === "wiped";
  return (
    <div className="ask">
      <h1>{wiped ? "Keys erased." : "Your PIN."}</h1>
      <p className="hint">{wiped ? (LOCAL ? "Your 24 words bring them back." : "They were test keys.") : screen === "pin" ? "Type it on the phone." : screen === "pin_power" ? "It went off. Read the phone." : "Choose on the phone."}</p>
    </div>
  );
}

// ------------------------------------------------------------------ opening the account
const OPEN: [keyof NonNullable<State["opening"]>["txs"], string][] = [["payer", "Fees"], ["deploy", "Account"], ["fund", "10,000 XLM"]];
function OpenAccount({ o, x: [err, act] }: { o: State; x: ReturnType<typeof useAct> }) {
  const screen = useScreen(o.device), narrow = useMedia(NARROW);
  const op = o.opening;
  if (screen === "words")
    return (
      <div className="ask">
        <h1>Your keys are made.</h1>
        <p className="hint">Test keys: no need to write them.</p>
        <Cue k="#">Hold</Cue>
      </div>
    );
  if (screen === "entry" || screen === "restore")
    return (
      <div className="ask">
        <h1>{screen === "restore" ? "Use these keys?" : LOCAL ? "Type your 24 words." : "Your test words."}</h1>
        {screen === "restore" && <p className="hint">Then your account opens.</p>}
        {screen === "restore" && <Cue k="#">Hold</Cue>}
      </div>
    );
  if (o.device?.keys || op) {
    const now = op ? OPEN.findIndex(([k]) => k === op.step) : 0;
    return (
      <div className="ask">
        <h1>{op?.error ? "Not open yet." : "Opening your account."}</h1>
        <ol className="opening">
          {OPEN.map(([k, label], i) => {
            const st = op?.step === "done" || i < now ? "done" : i === now && !op?.error && op ? "now" : "todo";
            const tx = op?.txs[k];
            return <li key={k} className={st}><i aria-hidden="true">{st === "done" ? Icons.check : null}</i>{tx && st === "done" ? <a href={tx.explorer} target="_blank" rel="noreferrer" title={tx.hash}>{label}</a> : <span>{label}</span>}</li>;
          })}
        </ol>
        <Err>{op?.error && <>{op.error}{op.step !== "done" && op.txs[op.step] && <> <OnChain tx={op.txs[op.step]!} /></>}</>}</Err>
        {o.toppingUp && <p className="hint" role="status">Getting more test XLM.</p>}
        {!op && <OpenCost o={o} />}
        {(op?.error || !op) && <Go onClick={() => act(open)}>{op?.error ? "Try again" : "Open my account"}</Go>}
      </div>
    );
  }
  return (
    <div className="ask">
      <h1>First, your keys.</h1>
      <OpenCost o={o} />
      <Err>{err ?? o.bootError ?? o.tooDear}</Err>
      {o.bootError ? <Go onClick={() => act(boot)}>Try again</Go> : <Go disabled={!o.device || !!o.tooDear || o.openCost === undefined} onClick={() => act(makeKeys)}>Make my keys</Go>}
      {LOCAL && narrow && screen === "no_keys" && <button type="button" className="quiet" onClick={() => drawn(o.device)?.key("#", true)}>I have my 24 words</button> /* the phone's own button is below the fold here. A web site has no business asking for them */}
    </div>
  );
}

// ------------------------------------------------------------------ send
type Draft = ReturnType<typeof useDraft>;
/** The payment being typed: on the phone's keypad, on the computer's number keys, or in the figure itself. */
function useDraft(o: State) {
  const [who, setWho] = useState<"alice" | "other">("alice");
  const [other, setOther] = useState("");
  const [amount, setAmount] = useState("25");
  const [err, act] = useAct();
  const fresh = useRef(true); // the first digit replaces the suggestion
  const to = who === "alice" ? ALICE : other.trim();
  const ok = /^[GC][A-Z2-7]{55}$/.test(to) && /^\d+(\.\d{1,7})?$/.test(amount) && Number(amount) > 0;
  const send = () => ok && !working(o) && act(() => pay(to, amount, who === "alice" ? "Alice" : undefined));
  const key = (k: string) => {
    if (k === "#") return send();
    setAmount((a) => (k === "*" ? a.slice(0, -1) : fresh.current || a === "0" ? k : a.length < 9 ? a + k : a));
    fresh.current = false;
  };
  return { who, setWho, other, setOther, amount, setAmount: (a: string) => ((fresh.current = false), setAmount(a)), to, ok, send, key, err };
}

const SENDING: Record<string, string> = { asking: "Building it", review: "Check the Orak", signed: "Signed twice", sent: "Sending", landed: "Landed", stopped: "Nothing signed", refused: "Refused on chain" };
function SendPanel({ o, d, keys }: { o: State; d: Draft; keys: [KeyLook, KeyLook] }) {
  const r = o.run?.kind === "pay" && o.run.phase !== "error" ? o.run : null;
  const figure = r?.amount ?? d.amount;
  const size = { "--fit": Math.min(1, 3.6 / Math.max(1, figure.length)) } as React.CSSProperties;
  const name = r ? (r.to === ALICE ? "Alice" : shortAddr(r.to ?? "")) : "";
  return (
    <form className={"ask payform" + (r ? " running" : "")} onSubmit={(e) => { e.preventDefault(); d.send(); }}>
      <h1 aria-live="polite">{r ? SENDING[r.phase] : "Send"}</h1>
      <div className="figure" style={size}>
        <label><span aria-hidden="true">{figure || "0"}</span><input aria-label="Amount in XLM" value={figure} readOnly={!!r} onChange={(e) => d.setAmount(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" autoComplete="off" /></label>
        <b>XLM</b>
      </div>
      <div className="to">
        <span>to</span>
        {r ? <span className="who on">{name === "Alice" && <i>A</i>}{name}</span> : (
          <>
            <button type="button" className="who" aria-pressed={d.who === "alice"} onClick={() => d.setWho("alice")} title={ALICE}><i>A</i>Alice</button>
            <button type="button" className="who" aria-pressed={d.who === "other"} onClick={() => d.setWho("other")}>Someone else</button>
          </>
        )}
      </div>
      {r && <Cost topping={o.toppingUp} xlm={r.cost} paid={["landed", "refused"].includes(r.phase) ? r.tx?.fee : undefined} />}
      {!r && d.who === "other" && <input className="address" aria-label="Address" placeholder="G… or C… address" value={d.other} onChange={(e) => d.setOther(e.target.value)} spellCheck={false} autoComplete="off" autoFocus />}
      <RunErr o={o} err={d.err} />
      <div className="deed">
        {!r || r.phase === "asking" ? (
          <Go type="submit" disabled={!d.ok || !!r}>Ask the Orak</Go>
        ) : r.phase === "landed" ? (
          <>
            <Link to="/try/attack" className="btn primary big has-disc go" onClick={clearRun}>Now steal it <span className="btn-disc">{Icons.arrow}</span></Link>
            {r.tx && <OnChain tx={r.tx} />}
            <button type="button" className="quiet" onClick={clearRun}>Send another</button>
          </>
        ) : r.phase === "stopped" || r.phase === "refused" ? (
          <><Go onClick={clearRun}>Send again</Go>{r.tx && <OnChain tx={r.tx} />}</>
        ) : (
          <><Pair keys={keys} />{r.phase === "review" && <Cue k="#">Hold</Cue>}</>
        )}
      </div>
    </form>
  );
}

// ------------------------------------------------------------------ attack
const ico = (d: string) => <svg viewBox="0 0 40 40" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const ATTACKS = [
  { k: "swap", t: "Swap", h: "Swap the address.", run: () => attackSwap(false), i: ico("M6 13h24M24 6l7 7-7 7M34 27H10M16 20l-7 7 7 7") },
  { k: "steal", t: "Steal", h: "Steal today’s key.", run: attackStolenKey, i: ico("M27 5a8 8 0 1 1-6.6 12.6L7 31v4h6v-4h4v-4h3l3.6-3.6M28.5 11.5h.01") },
  { k: "fake", t: "Forge", h: "Forge the quantum-safe key.", run: attackFakePq, i: ico("M8 6h24v18H8zM16 6v18M24 6v18M8 15h24M20 24v11M20 30h5") },
  { k: "replay", t: "Replay", h: "Reuse your last signature.", run: attackReplay, i: ico("M33 20a13 13 0 1 1-4-9.4M33 5v8h-8M20 13v8l5 3") },
  { k: "lie", t: "Lie", h: "Lie to the Orak too.", run: () => attackSwap(true), i: ico("M6 8h28v19H20l-8 7v-7H6zM14 15v3M26 15v3M15 22.5c3-2 7-2 10 0") },
] as const;
type AttackKey = (typeof ATTACKS)[number]["k"];

function useAttack(o: State) {
  const [sel, set] = useState<AttackKey>("swap");
  const [err, act] = useAct();
  const a = ATTACKS.find((x) => x.k === sel)!;
  const needLast = sel === "replay" && !hasLast();
  const r = o.run?.kind === sel ? o.run : null;
  const fire = () => o.account && !working(o) && !needLast && act(a.run);
  const pick = (k: AttackKey) => !working(o) && (set(k), clearRun());
  return { sel, a, r, err, needLast, fire, pick, key: (k: string) => (k === "#" ? fire() : ATTACKS[+k - 1] && pick(ATTACKS[+k - 1].k)) };
}

function AttackPanel({ o, x, keys, up }: { o: State; x: ReturnType<typeof useAttack>; keys: [KeyLook, KeyLook]; up: boolean }) {
  const { a, r } = x, narrow = useMedia(NARROW), wrong = <RunErr o={o} err={x.err} />;
  const outcome = (k: string) => (o.account ? o.log.find((l) => l.kind === k)?.result : undefined);
  const busy = working(o);
  const over = !!r && ["refused", "stopped", "landed"].includes(r.phase);
  const next = ATTACKS.find((y) => y.k !== x.sel && !outcome(y.k));
  const says = r?.phase === "review" ? (r.review?.mismatch ? "Different address." : "Is that Alice?") : r?.phase === "refused" ? "Refused on chain." : r?.phase === "stopped" ? "Nothing was signed." : r?.phase === "landed" ? "You paid the thief." : a.h;
  return (
    <div className={"hud" + (up ? " risen" : "")}>
      <div className="hud-top" aria-live="polite">
        <h1 key={says}>{says}</h1>
        {r?.tx && over && <OnChain tx={r.tx} />}
        {r?.phase === "review" && <Cue k="*">Reject</Cue>}
        {r?.phase === "landed" && <p className="hint">The Orak showed the thief’s address.</p>}
        {x.needLast && <Link className="hint" to="/try">Send one payment first</Link>}
        {!narrow && wrong}
      </div>
      {(["ring", "lattice"] as const).map((kind, i) => (
        <div key={kind} className={`hud-key ${kind} ${keys[i].state}`}>
          <KeyGlyph kind={kind} look={keys[i]} />
          <b title={NAMES[kind].is}>{NAMES[kind].says}</b>
          <span>{keys[i].says}</span>
        </div>
      ))}
      {up && (
        <dl className="swap">
          <div><dt>Alice</dt><dd>{shortAddr(ALICE)}</dd></div>
          <div className="bad"><dt>Orak read</dt><dd>{shortAddr(ATTACKER)}</dd></div>
        </dl>
      )}
      <div className="arms">
        {narrow && wrong}
        <div className="weapons" role="radiogroup" aria-label="Attacks">
          {ATTACKS.map((y) => (
            <button key={y.k} role="radio" aria-checked={x.sel === y.k} aria-label={y.h} disabled={busy} onClick={() => x.pick(y.k)}>
              {y.i}
              <span>{outcome(y.k) && <em className={outcome(y.k) === "landed" ? "bad" : ""} role="img" aria-label={outcome(y.k) === "landed" ? "worked" : "stopped"}>{outcome(y.k) === "landed" ? Icons.cross : Icons.check}</em>}{y.t}</span>
            </button>
          ))}
        </div>
        {over && next ? <Go onClick={() => x.pick(next.k)}>Next attack</Go> : over ? <Link to="/try/rotate" className="btn primary big has-disc go" onClick={clearRun}>Now lose it <span className="btn-disc">{Icons.arrow}</span></Link> : <Go disabled={busy || x.needLast} onClick={x.fire}>Attack</Go>}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ replace the Orak
function useNow(on: boolean) {
  const [now, set] = useState(() => Date.now() / 1000);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => set(Date.now() / 1000), 500);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

const DONE: Record<string, string> = { passkey: "Passkey added.", propose: "The wait has begun.", cancel: "Swap cancelled." };
function RotatePanel({ o, keys, children }: { o: State; keys: [KeyLook, KeyLook]; children?: ReactNode }) {
  const [err, act] = useAct();
  const rot = o.info?.rotation ?? null;
  const now = useNow(!!rot);
  const otherScreen = useScreen(o.other);
  const [skip, setSkip] = useState(false);
  const busy = working(o);
  const r = o.run;
  const swapped = o.otherIs === "old";
  const finished = o.log.find((x) => x.kind === "finish")?.at ?? Infinity;
  const paidNew = swapped && o.log.some((l) => l.kind === "pay" && l.result === "landed" && l.at > finished);
  const oldRefused = swapped && o.log.some((l) => l.kind === "old" && l.at > finished);
  const step = swapped ? 4 : rot ? 3 : o.other?.keys && otherScreen !== "words" ? 2 : o.passkey || skip || o.other ? 1 : 0;
  const left = rot ? Math.max(0, Math.ceil(rot.eta - now)) : 0;
  const words = otherScreen === "words", typing = otherScreen === "entry" || otherScreen === "restore";

  let head: string, body: ReactNode = null;
  if (r?.phase === "review") (head = `${r.review?.title ?? r.title}?`), (body = <><Pair keys={keys} /><Cue k="#">Hold</Cue></>);
  else if (busy && r?.kind !== "finish") (head = r!.phase === "asking" ? "Building it." : "Sending."), (body = <Pair keys={keys} />);
  else if (step === 0) {
    head = "Add a way back.";
    body = <>{passkeysWork() ? <Go onClick={() => act(addPasskey)}>Add a passkey</Go> : <Err>Passkeys need https or localhost.</Err>}<button className="quiet" onClick={() => setSkip(true)}>Skip</button></>;
  } else if (step === 1) {
    head = words ? "It made its own keys." : typing ? "It is taking your words." : "Unbox a new Orak.";
    body = words || otherScreen === "restore" ? <Cue k="#">Hold</Cue> : typing ? null : <Go onClick={() => act(newOrak)}>Start the new Orak</Go>;
  } else if (step === 2) {
    head = "Ask to switch.";
    body = <>{o.passkey && <Go onClick={() => act(() => proposeSwap("passkey"))}>Use my passkey</Go>}{o.passkey ? <button className="btn big" onClick={() => act(() => proposeSwap("orak"))}>Use the old Orak</button> : <Go onClick={() => act(() => proposeSwap("orak"))}>Use the old Orak</Go>}</>;
  } else if (step === 3) {
    head = busy ? "Finishing the swap." : left > 0 ? "The clock is running." : "The wait is over.";
    body = left > 0 ? <button className="btn big" disabled={busy} onClick={() => act(cancelSwap)}>Cancel with the old Orak</button> : <Go disabled={busy} onClick={() => act(finishSwap)}>Finish the swap</Go>;
  } else {
    const last = r?.phase === "refused" ? "Refused on chain." : r?.phase === "landed" && r.kind === "pay" ? "5 XLM landed." : null;
    head = last ?? (oldRefused ? "Same money. New keys." : "The new Orak is in.");
    body = (
      <>
        {!oldRefused && <Go onClick={() => act(tryOldOrak)}>Let the old one try</Go>}
        {!paidNew ? (oldRefused ? <Go onClick={() => act(() => pay(ALICE, "5", "Alice"))}>Pay with the new one</Go> : <button className="btn big" onClick={() => act(() => pay(ALICE, "5", "Alice"))}>Pay with the new one</button>) : oldRefused && <Link to="/app" className="btn primary big has-disc go">Your account <span className="btn-disc">{Icons.arrow}</span></Link>}
      </>
    );
  }
  const said = r?.phase === "landed" && step < 4 ? DONE[r.kind] : null;
  return (
    <div className="ask rotate">
      <ol className="swaps" aria-label={`Step ${step + 1} of 5`}>{Array.from({ length: 5 }, (_, i) => <li key={i} className={i < step ? "done" : i === step ? "now" : ""} />)}</ol>
      <h1 aria-live="polite">{head}</h1>
      {step === 3 && !busy && <div className="figure count" role="timer" aria-label={`${left} seconds left`}><span>{left}</span><b>seconds</b><i style={{ transform: `scaleX(${1 - left / Math.max(1, o.info?.timelockSecs ?? TIMELOCK)})` }} /></div>}
      <RunErr o={o} err={err} />
      <div className="deed">{body}</div>
      <div className="trace">
        {r && (busy || r.phase === "landed") && <Cost topping={o.toppingUp} xlm={r.cost} paid={busy ? undefined : r.tx?.fee} />}
        {r?.tx && ["landed", "refused"].includes(r.phase) && <p className="said">{said && <span>{said}</span>} <OnChain tx={r.tx} /></p>}
      </div>
      {children}
    </div>
  );
}

// ------------------------------------------------------------------ what you did
const ROW: Record<string, string> = { open: "Account opened", pay: "Payment", swap: "Swapped address", steal: "Stolen key", fake: "Forged key", replay: "Replay", lie: "Lie", passkey: "Passkey added", propose: "Swap asked", cancel: "Swap cancelled", finish: "New Orak in", old: "Old Orak" };
function Mine({ o }: { o: State }) {
  const [sure, setSure] = useState(false), screen = useScreen(o.device);
  if (!o.log.length) return null;
  return (
    <section className="did">
      <div className="wrap">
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
          <p className="forget">Forget these keys? This account locks forever. <button className="btn" onClick={() => { setSure(false); void startOver(); window.scrollTo(0, 0); }}>Forget them</button> <button className="quiet" onClick={() => setSure(false)}>Keep them</button></p>
        ) : (
          <><button className="quiet" onClick={() => setSure(true)}>Start over</button> {screen === "home" && <button className="quiet" onClick={() => { drawn(o.device)?.pin(); window.scrollTo(0, 0); }}>PIN</button>}</>
        )}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ the page
export default function Try() {
  const o = useOrak();
  const loc = useLocation();
  const view = VIEWS[loc.pathname.replace(/\/$/, "") as keyof typeof VIEWS] ?? "send";
  const narrow = useMedia(NARROW);
  const stage = useRef<HTMLElement>(null);
  const [pick, setPick] = useState<"device" | "other" | null>(null);
  useEffect(() => void boot(), []);
  const open = !!o.account && (!o.opening || o.opening.step === "done");

  // which Orak is in front: the one with something to show, else the one the person picked
  const nameOf = (k: "device" | "other") => ((k === "other") === (o.otherIs === "new") ? "New Orak" : "Old Orak");
  const w1 = useWaiting(o.device), w2 = useWaiting(o.other);
  const none = blocked(o) || (view === "rotate" && open && noSwap(o)), shared = useShared(view); // can't be done now: show one that was
  const two = view === "rotate" && !!o.other && !none;
  const wants = two ? (w2 ? "other" : w1 ? "device" : null) : "device";
  const front = wants ?? pick ?? (two && (o.run?.kind === "old" || o.otherIs === "new") ? "other" : "device");
  const dev: Device | null = front === "other" ? o.other : o.device;
  const screen = useScreen(dev);
  const waiting = useWaiting(dev);
  useEffect(() => setPick(null), [o.otherIs, view]);
  const settled = !!o.info && !o.info.rotation && o.otherIs !== "old" && !working(o);
  useEffect(() => {
    if (view === "rotate" && settled) void priceSwap();
  }, [view, settled]);

  // how it stands: up to be read, down when it is done, folded while an attacker works without it
  const run = o.run, pin = PIN_SCREENS.includes(screen);
  const between = open && view === "attack" && !pin;
  const up = between ? !!run && ["swap", "lie"].includes(run.kind) && (working(o) ? run.phase !== "asking" : false) : !(narrow && o.feeAsk) && (waiting || (!!run && ["review", "signed", "sent"].includes(run.phase)));
  const shut = between ? !up : view === "send" && run?.phase === "landed";
  useEffect(() => {
    if (narrow && up) window.scrollTo({ top: 0, behavior: "smooth" });
  }, [up, narrow]);

  const keys = useKeys(dev, run);
  const draft = useDraft(o);
  const attack = useAttack(o);
  // on a small screen the phone stands under the words: here is where they end, and how high the bench is. Not the window: that changes with the browser's bar
  const words = useRef<HTMLDivElement>(null), [foot, setFoot] = useState(0), [room, setRoom] = useState(() => Math.max(640, innerHeight - 70));
  useLayoutEffect(() => {
    const el = narrow ? words.current?.querySelector(".ask, .hud-top") : null;
    if (!el) return setFoot(0);
    const read = () => {
      const s = stage.current?.getBoundingClientRect();
      if (s) setFoot(Math.ceil(el.getBoundingClientRect().bottom - s.top)), setRoom(Math.round(s.height));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    ro.observe(stage.current!);
    return () => ro.disconnect();
  }); // after every render, since each step brings its own words
  const notice = !!attack.err || run?.phase === "error", folded = useMemo(() => (notice ? attackNotice : underAttack)(foot, room), [notice, foot, room]);
  const below = !foot || (between && !up) ? 0 : foot + (up ? 10 : shut ? 14 : 26);
  const start = useAct();
  const first = !open && !o.opening && !o.device?.keys && !(start[0] ?? o.bootError ?? o.tooDear); // the first page, with nothing to say but its two buttons
  const onDigit = useCallback((k: string) => (!open ? undefined : view === "send" ? !o.run && draft.key(k) : view === "attack" ? attack.key(k) : undefined), [open, view, o.run, draft, attack]);

  const review = run?.review;
  const describe = screen === "review" && review ? `${review.title}${review.to ? ` to ${review.to}` : ""}${review.mismatch ? ". Won't sign: the laptop showed something else" : ""}` : undefined;
  return (
    <Page tone={between ? "deck" : undefined} cta={false}>
      <section ref={stage} className={`bench ${between ? "deck" : "on-bone"}${up ? " risen" : ""}${none ? " none" : ""}`} style={below && !up && !none ? { minHeight: below + 230 } : undefined}>
        <Phone
          chipSide="under"
          className="bench-orak"
          dev={none ? null : dev}
          picture={none ? shared.picture : undefined}
          shut={none ? !shared.picture : shut}
          open={between ? attackRead : up || (none && narrow) ? toRead : o.feeAsk || run?.phase === "error" || draft.err ? underNotice : first ? underKeys : besideForm}
          closed={between ? folded : none ? sharedShut : putDown}
          below={below}
          ground={between ? "#0b231d" : "#e4e9e3"}
          light={lightOf(run, waiting)}
          keys={between ? { looks: keys, how: "beside", away: up } : undefined}
          describe={none ? shared.item?.what : describe}
          onDigit={onDigit}
          onOpen={shut && !between ? clearRun : undefined}
          chip={none ? "Recorded" : two ? `${nameOf(front)}, software` : undefined}
        />
        {two && !up && (() => {
          const k = front === "other" ? "device" : "other";
          return <button className="rest" disabled={!!wants} onClick={() => setPick(k)}><i aria-hidden="true" /><b>{nameOf(k)}</b></button>;
        })()}
        <div className="wrap bench-ui">
          <div className="bench-bar">
            <nav className="stage-tabs" aria-label="Try Orak">
              {([["/try", "Send"], ["/try/attack", "Attack it"], ["/try/rotate", "Lose it"]] as const).map(([to, l]) => (
                <NavLink key={to} to={to} end onClick={clearRun}>{({ isActive }) => <>{isActive && <Pill id="try-tab" />}{l}</>}</NavLink>
              ))}
            </nav>
            {open && <Balance o={o} />}
          </div>
          <m.div key={open ? view : "open"} ref={words} className="bench-body" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}>
            {o.feeAsk ? <FeeRose a={o.feeAsk} /> : pin ? <OnPin screen={screen} /> : none ? <div className="ask shared"><SharedHead x={shared} />{!narrow && <SharedList o={o} x={shared} />}</div> : !open ? <OpenAccount o={o} x={start} /> : view === "send" ? <SendPanel o={o} d={draft} keys={keys} /> : view === "attack" ? <AttackPanel o={o} x={attack} keys={keys} up={up} /> : (
              <RotatePanel o={o} keys={keys}>
                {two && (
                  <div className="which" role="group" aria-label="Which Orak">
                    {(["device", "other"] as const).map((k) => <button key={k} aria-pressed={front === k} disabled={!!wants && wants !== k} onClick={() => setPick(k)}>{nameOf(k)}</button>)}
                  </div>
                )}
              </RotatePanel>
            )}
          </m.div>
        </div>
      </section>
      {none && narrow && <section className="shared shared-below on-bone"><div className="wrap"><SharedList o={o} x={shared} /></div></section>}
      <Mine o={o} />
    </Page>
  );
}

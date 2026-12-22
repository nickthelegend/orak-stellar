// Try Orak: open a real testnet account in this browser, pay from it, attack it, and replace its Orak. No board, no
// keys, no wallet, no bridge: the firmware itself runs here as WebAssembly and everything lands on Stellar testnet.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { Page } from "../components/Shell";
import { Icons } from "../components/kit";
import { Pill, ViewFade } from "../components/motion";
import { fmtXlm, shortAddr, shortHash } from "../data";
import { HOLD_SCREENS, type SoftDevice } from "../orak/engine";
import { OrakDevice, useScreen } from "../orak/OrakDevice";
import { passkeysWork } from "../orak/passkey";
import { AccountPanel, useMedia } from "../orak/Stage";
import {
  ALICE, ATTACKER, TIMELOCK, addPasskey, attackFakePq, attackReplay, attackStolenKey, attackSwap, boot, cancelSwap, clearRun, finishSwap, hasLast,
  makeKeys, newOrak, open, pay, proposeSwap, startOver, tryOldOrak, useOrak, type State,
} from "../orak/store";
import "./landing.css";

const VIEWS = { "/try": "send", "/try/attack": "attack", "/try/rotate": "rotate" } as const;
const working = (o: State) => !!o.run && ["asking", "review", "signed", "sent"].includes(o.run.phase);

function Arrow({ children, onClick, disabled }: { children: ReactNode; onClick?: () => void; disabled?: boolean }) {
  return <button className="btn primary has-disc" onClick={onClick} disabled={disabled}>{children} <span className="btn-disc">{Icons.arrow}</span></button>;
}

/** Runs an action and keeps its error next to the button that caused it. */
function useAct(): [string | null, (f: () => unknown) => void] {
  const [err, set] = useState<string | null>(null);
  return [err, (f) => {
    set(null);
    Promise.resolve().then(f).catch((e) => set((e as Error).message));
  }];
}

// ------------------------------------------------------------------ opening the account
const OPEN: [keyof NonNullable<State["opening"]>["txs"], string][] = [
  ["payer", "Get test XLM for fees"],
  ["deploy", "Put your account contract on testnet"],
  ["fund", "Add 10,000 test XLM"],
];
function OpenAccount({ o }: { o: State }) {
  const screen = useScreen(o.device);
  const [err, act] = useAct();
  const op = o.opening;
  const keys = !!o.device?.keys;
  if (screen === "words")
    return (
      <div className="laptop">
        <h2>The Orak made its keys.</h2>
        <p>Its screen shows 24 backup words. This is a test, so you don’t need to write them down.</p>
        <p><b style={{ color: "var(--ink)" }}>Press and hold “I wrote them” on the Orak.</b> The ring has to fill.</p>
      </div>
    );
  if (keys || op) {
    const now = op ? OPEN.findIndex(([k]) => k === op.step) : 0;
    return (
      <div className="laptop">
        <h2>{op?.error ? "Testnet didn’t answer" : "Opening your account"}</h2>
        <ol className="opening">
          {OPEN.map(([k, label], i) => {
            const st = op?.step === "done" || i < now ? "done" : i === now && !op?.error && op ? "now" : "todo";
            const tx = op?.txs[k];
            return (
              <li key={k} className={st}>
                <span className="o-dot" aria-hidden="true">{st === "done" ? Icons.check : null}</span>
                {label}
                {tx && st === "done" ? <a className="mono" href={tx.explorer} target="_blank" rel="noreferrer">{shortHash(tx.hash)} {Icons.ext}</a> : <span />}
              </li>
            );
          })}
        </ol>
        {op?.error && <p className="note-err" role="alert">{op.error}</p>}
        {(op?.error || !op) && <Arrow onClick={() => act(open)}>{op?.error ? "Try again" : "Open my account"}</Arrow>}
      </div>
    );
  }
  return (
    <div className="laptop">
      <h2>First, let it make its keys.</h2>
      <p>You get a real account on Stellar testnet that only this Orak can spend from. No wallet, no sign-up, about 20 seconds.</p>
      {(err || o.bootError) && <p className="note-err" role="alert">{err ?? o.bootError}</p>}
      {o.bootError ? <Arrow onClick={() => act(boot)}>Try again</Arrow> : <Arrow disabled={!o.device} onClick={() => act(makeKeys)}>Make my keys</Arrow>}
    </div>
  );
}

// ------------------------------------------------------------------ send
export function SendPanel({ o }: { o: State }) {
  const [who, setWho] = useState<"alice" | "other">("alice");
  const [other, setOther] = useState("");
  const [amount, setAmount] = useState("25");
  const [err, act] = useAct();
  const r = o.run;
  if (r?.kind === "pay" && r.phase !== "error" && r.phase !== "asking") {
    const facts = (
      <dl className="facts">
        <div><dt>Amount</dt><dd>{fmtXlm(Number(r.amount))} XLM</dd></div>
        <div><dt>To</dt><dd className="mono">{r.to === ALICE ? "Alice, " : ""}{shortAddr(r.to ?? "")}</dd></div>
        {r.signMs !== undefined && <div><dt>Signed in</dt><dd>{r.signMs} ms, in this browser</dd></div>}
        {r.instructions !== undefined && <div><dt>Checking both keys</dt><dd>{(r.instructions / 1e6).toFixed(1)}M of 100M instructions</dd></div>}
      </dl>
    );
    if (r.phase === "landed")
      return (
        <div className="laptop">
          <h2>Paid, with two signatures.</h2>
          {facts}
          <Link to="/try/attack" className="btn primary has-disc" onClick={clearRun}>Now try to steal it <span className="btn-disc">{Icons.arrow}</span></Link>
          <button className="btn" onClick={clearRun}>Send another</button>
        </div>
      );
    if (r.phase === "stopped")
      return (
        <div className="laptop">
          <h2>You said no.</h2>
          <p>The Orak answered with a refusal, not a signature. This page can’t pay without it.</p>
          <Arrow onClick={clearRun}>Send again</Arrow>
        </div>
      );
    return (
      <div className="laptop">
        <h2>{r.phase === "review" ? "Check it on the Orak." : "Signed. Sending it."}</h2>
        <p>{r.phase === "review" ? "It read the amount and address from the bytes the network will check, not from this page. If they’re right, press and hold “Hold to sign”." : "Both signatures are on their way to the account contract."}</p>
        {facts}
      </div>
    );
  }
  const to = who === "alice" ? ALICE : other.trim();
  const okTo = /^[GC][A-Z2-7]{55}$/.test(to);
  const okAmt = /^\d+(\.\d{1,7})?$/.test(amount) && Number(amount) > 0;
  const busy = r?.phase === "asking";
  return (
    <form className="laptop" onSubmit={(e) => { e.preventDefault(); act(() => pay(to, amount, who === "alice" ? "Alice" : undefined)); }}>
      <h2>Send a payment</h2>
      <div className="pay-amt">
        <span id="amt-l">Amount</span>
        <div><input aria-labelledby="amt-l" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" autoComplete="off" /><b>XLM</b></div>
      </div>
      <div className="pay-to">
        <span>To</span>
        <div className="pay-who">
          <button type="button" aria-pressed={who === "alice"} onClick={() => setWho("alice")}>Alice</button>
          <button type="button" aria-pressed={who === "other"} onClick={() => setWho("other")}>Someone else</button>
        </div>
        {who === "alice" ? <span className="mono faint" title={ALICE}>{shortAddr(ALICE)}</span> : <input aria-label="Address" placeholder="G… or C… address on testnet" value={other} onChange={(e) => setOther(e.target.value)} spellCheck={false} autoComplete="off" />}
      </div>
      {(err || r?.phase === "error") && <p className="note-err" role="alert">{err ?? r?.error}</p>}
      <button className="btn primary has-disc" disabled={!okTo || !okAmt || busy}>{busy ? "Asking the Orak…" : "Ask the Orak to sign"} <span className="btn-disc">{Icons.arrow}</span></button>
    </form>
  );
}

// ------------------------------------------------------------------ attack
const ATTACKS = [
  { k: "swap", t: "Swap the address", d: "You send Alice 25 XLM. Malware changes the address after you click.", run: () => attackSwap(false), hint: "Look at the Orak. It read a different address and offers only Reject. Tap it." },
  { k: "steal", t: "Steal the ed25519 key", d: "What a quantum computer could do. The attacker signs 5,000 XLM to itself.", run: attackStolenKey, hint: "" },
  { k: "fake", t: "Fake the second signature", d: "The stolen key again, plus 3,309 made-up bytes.", run: attackFakePq, hint: "" },
  { k: "replay", t: "Reuse your last approval", d: "Both signatures are genuine, taken from your last payment.", run: attackReplay, hint: "" },
  { k: "lie", t: "Lie to both of you", d: "Malware sends its own address to the Orak too. Only your eyes can stop this one.", run: () => attackSwap(true), hint: `The Orak shows the real address, ${shortAddr(ATTACKER)}. That isn’t Alice (${shortAddr(ALICE)}). Tap Reject.` },
] as const;

function AttackPanel({ o }: { o: State }) {
  const [sel, setSel] = useState<string>("swap");
  const [err, act] = useAct();
  const outcome = (k: string) => (o.account ? o.log.find((l) => l.kind === k)?.result : undefined);
  const a = ATTACKS.find((x) => x.k === sel)!;
  const busy = working(o);
  const r = o.run?.kind === sel ? o.run : null;
  const needLast = sel === "replay" && !hasLast();
  const next = ATTACKS.find((x) => x.k !== sel && !outcome(x.k));
  const over = r && ["refused", "stopped", "landed"].includes(r.phase);
  return (
    <div className="laptop attacks">
      <h2>Pick an attack.</h2>
      <div className="attack-list" role="radiogroup" aria-label="Attacks">
        {ATTACKS.map((x) => {
          const res = outcome(x.k);
          return (
            <button key={x.k} role="radio" aria-checked={sel === x.k} disabled={busy} className={sel === x.k ? "on" : ""} onClick={() => { setSel(x.k); clearRun(); }}>
              <span><b>{x.t}</b>{sel === x.k && <small>{r?.phase === "review" && x.hint ? x.hint : x.d}</small>}</span>
              {res && <span className={"pill " + (res === "landed" ? "bad" : "ok")}>{res === "landed" ? "worked" : "stopped"}</span>}
            </button>
          );
        })}
      </div>
      {r?.phase === "landed" && <p className="note-err">You held to sign, so it paid the attacker. The Orak showed the true address; it can’t know who Alice is. That part is yours.</p>}
      {needLast && <p className="note-err">Make one payment first, so there’s an approval to reuse. <Link to="/try">Send one</Link></p>}
      {(err || r?.phase === "error") && <p className="note-err" role="alert">{err ?? r?.error}</p>}
      {over && next ? (
        <Arrow onClick={() => { setSel(next.k); clearRun(); }}>Next: {next.t.toLowerCase()}</Arrow>
      ) : over ? (
        <Link to="/try/rotate" className="btn primary has-disc" onClick={clearRun}>Now lose the Orak <span className="btn-disc">{Icons.arrow}</span></Link>
      ) : (
        <Arrow disabled={busy || needLast} onClick={() => act(a.run)}>{busy ? (r?.phase === "review" ? "Waiting for you, on the Orak" : "Attacking…") : "Run this attack"}</Arrow>
      )}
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

function RotatePanel({ o }: { o: State }) {
  const [err, act] = useAct();
  const rot = o.info?.rotation ?? null;
  const now = useNow(!!rot);
  const otherScreen = useScreen(o.other);
  const [skip, setSkip] = useState(false);
  const busy = working(o);
  const r = o.run;
  const e = (err || r?.phase === "error") && <p className="note-err" role="alert">{err ?? r?.error}</p>;
  const swapped = o.otherIs === "old";
  const paidNew = swapped && o.log.some((l) => l.kind === "pay" && l.result === "landed" && l.at > (o.log.find((x) => x.kind === "finish")?.at ?? Infinity));
  const oldRefused = swapped && o.log.some((l) => l.kind === "old" && l.at > (o.log.find((x) => x.kind === "finish")?.at ?? Infinity));
  const steps = ["Recovery passkey", "New Orak", "Ask for the swap", `Wait ${TIMELOCK} seconds`, "Old one stops working"];
  const step = swapped ? 4 : rot ? 3 : o.other?.keys && otherScreen !== "words" ? 2 : o.passkey || skip || o.other ? 1 : 0;
  const left = rot ? Math.max(0, Math.ceil(rot.eta - now)) : 0;

  let body: ReactNode;
  if (r?.phase === "review") body = <><h2>{r.review?.title ?? r.title}?</h2><p>The Orak read this from the bytes. Press and hold on its screen to approve.</p></>;
  else if (busy && r?.kind !== "finish") body = <><h2>{r!.title}</h2><p>{r!.phase === "asking" ? "Building it on testnet…" : "Signed. Waiting for the ledger."}</p></>;
  else if (step === 0)
    body = (
      <>
        <h2>Set a way back in.</h2>
        <p>Add a passkey from this computer or phone. If the Orak is gone, the passkey may ask for a new one. It can’t skip the wait or empty the account.</p>
        {e}
        {passkeysWork() ? <Arrow onClick={() => act(addPasskey)}>Add a passkey</Arrow> : <p className="note-err">Passkeys need https or localhost. Open this page as http://localhost:{location.port || 80} to add one.</p>}
        <button className="quiet" onClick={() => setSkip(true)}>Skip: my old Orak will approve the swap</button>
      </>
    );
  else if (step === 1)
    body =
      otherScreen === "words" ? (
        <><h2>The new Orak made its own keys.</h2><p>Different words, different keys. Hold “I wrote them” on its screen.</p></>
      ) : (
        <>
          <h2>Unbox a new Orak.</h2>
          <p>It makes 24 words of its own. Your account doesn’t know it yet, so it can’t sign for anything.</p>
          {e}
          <Arrow onClick={() => act(newOrak)}>Start the new Orak</Arrow>
        </>
      );
  else if (step === 2)
    body = (
      <>
        <h2>Ask your account to switch.</h2>
        <p>The swap won’t happen now. It starts a {TIMELOCK}-second wait that the old Orak can cancel. A real account would use days.</p>
        {e}
        {o.passkey && <Arrow onClick={() => act(() => proposeSwap("passkey"))}>Ask with my passkey</Arrow>}
        {o.passkey ? <button className="btn" onClick={() => act(() => proposeSwap("orak"))}>Ask with the old Orak</button> : <Arrow onClick={() => act(() => proposeSwap("orak"))}>Ask with the old Orak</Arrow>}
      </>
    );
  else if (step === 3)
    body = (
      <>
        <h2>{r?.kind === "finish" && busy ? "Finishing the swap" : left > 0 ? "The clock is running." : "The wait is over."}</h2>
        <div className="countdown" role="timer" aria-label={`${left} seconds left`}><b>{left}</b><span>seconds left</span><i style={{ transform: `scaleX(${1 - left / Math.max(1, o.info?.timelockSecs ?? TIMELOCK)})` }} /></div>
        <p>{left > 0 ? "If a thief had started this, now is when you’d stop it." : "Anyone may finish it now. This page will pay the fee."}</p>
        {e}
        {left > 0 ? <button className="btn" disabled={busy} onClick={() => act(cancelSwap)}>Cancel it with the old Orak</button> : <Arrow disabled={busy} onClick={() => act(finishSwap)}>{busy ? "Waiting for the ledger…" : "Finish the swap"}</Arrow>}
      </>
    );
  else
    body = (
      <>
        <h2>{oldRefused ? "Same account. New keys." : "Your account listens to the new Orak."}</h2>
        <p>{oldRefused ? "The old Orak still makes valid signatures. The account no longer accepts them, so losing it cost nothing." : "Same address, same money. Check both sides of that."}</p>
        {e}
        {!oldRefused && <Arrow onClick={() => act(tryOldOrak)}>Let the old Orak try to pay</Arrow>}
        {!paidNew ? <button className={"btn" + (oldRefused ? " primary" : "")} onClick={() => act(() => pay(ALICE, "5", "Alice"))}>Pay 5 XLM with the new one</button> : oldRefused && <Link to="/app" className="btn primary has-disc">See your account <span className="btn-disc">{Icons.arrow}</span></Link>}
      </>
    );
  return (
    <div className="laptop">
      <ol className="mini-steps" aria-label="Replacing the Orak">
        {steps.map((t, i) => <li key={t} className={i < step ? "done" : i === step ? "now" : ""} aria-current={i === step ? "step" : undefined}><i aria-hidden="true" /><span>{t}</span></li>)}
      </ol>
      {body}
    </div>
  );
}

// ------------------------------------------------------------------ the page
const HEAD = {
  send: ["Sign a real payment with your thumb.", "This page plays the laptop. It can ask, but it can’t pay."],
  attack: ["Now try to steal it.", "Your own account, on testnet. Every attack runs for real."],
  rotate: ["Lose the Orak. Keep the money.", "The account outlives the device."],
} as const;

function Mine({ o }: { o: State }) {
  if (!o.log.length) return null;
  return (
    <section className="mine">
      <div className="wrap">
        <h2>What you did</h2>
        <ul className="mine-list">
          {o.log.map((l) => (
            <li key={l.at}>
              <span className={"approval-ic " + (l.result === "landed" && !["swap", "lie"].includes(l.kind) ? "ic-ok" : "ic-bad")} aria-hidden="true">{l.result === "landed" ? Icons.check : Icons.cross}</span>
              <span><b>{l.what}</b><small>{l.by}{l.why ? `; ${l.why}` : ""}</small></span>
              <span className={"pill " + (l.result === "landed" ? "ok" : "bad")}>{l.result === "landed" ? "landed" : l.result === "refused" ? "refused on chain" : "never signed"}</span>
              {l.tx ? <a className="mono" href={l.tx.explorer} target="_blank" rel="noreferrer">{shortHash(l.tx.hash)} {Icons.ext}</a> : <span className="faint" style={{ fontSize: 15 }}>no transaction</span>}
            </li>
          ))}
        </ul>
        <Forget />
      </div>
    </section>
  );
}

function Forget() {
  const [sure, setSure] = useState(false);
  if (!sure) return <button className="btn sm" style={{ marginTop: 24 }} onClick={() => setSure(true)}>Start over with new keys</button>;
  return (
    <p style={{ marginTop: 24, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
      Forget this Orak’s test keys? Nobody will be able to spend from the account again.
      <button className="btn sm primary" onClick={() => { setSure(false); void startOver(); window.scrollTo(0, 0); }}>Forget them</button>
      <button className="btn sm" onClick={() => setSure(false)}>Keep them</button>
    </p>
  );
}

export default function Try() {
  const o = useOrak();
  const loc = useLocation();
  const view = VIEWS[loc.pathname.replace(/\/$/, "") as keyof typeof VIEWS] ?? "send";
  const below = useMedia("(max-width: 1024px)");
  const mid = useRef<HTMLDivElement>(null);
  const [pick, setPick] = useState<"device" | "other" | null>(null);
  useEffect(() => void boot(), []);
  const open = !!o.account && (!o.opening || o.opening.step === "done");

  // which Orak is in front: the one with something to show, else the one the person picked
  const s1 = useScreen(o.device), s2 = useScreen(o.other);
  const two = view === "rotate" && !!o.other;
  const wants = two ? (HOLD_SCREENS.includes(s2) ? "other" : HOLD_SCREENS.includes(s1) ? "device" : null) : "device";
  const front = wants ?? pick ?? (two && (o.run?.kind === "old" || o.otherIs === "new") ? "other" : "device");
  const dev: SoftDevice | null = front === "other" ? o.other : o.device;
  const screen = useScreen(dev);
  useEffect(() => setPick(null), [o.otherIs, view]);

  // on a phone the Orak is below the form: bring it up when it needs a thumb, and the account when something lands
  useEffect(() => {
    if (below && HOLD_SCREENS.includes(screen)) mid.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [screen, below]);

  const [h, sub] = HEAD[view];
  const review = o.run?.review;
  const describe = screen === "review" && review ? `${review.title}${review.to ? ` to ${review.to}` : ""}${review.mismatch ? ". Won't sign: the laptop showed something else" : ""}` : undefined;
  return (
    <Page>
      <section className="stage">
        <div className="wrap">
          <nav className="stage-tabs" aria-label="Try Orak">
            {([["/try", "Send"], ["/try/attack", "Attack it"], ["/try/rotate", "Lose it"]] as const).map(([to, l]) => (
              <NavLink key={to} to={to} end onClick={clearRun}>{({ isActive }) => <>{isActive && <Pill id="try-tab" />}{l}</>}</NavLink>
            ))}
          </nav>
          <div className="stage-grid">
            <div className="stage-left">
              <ViewFade id={view}>
                <div className="stage-left">
                  <h1>{h}</h1>
                  <p className="lede">{sub}</p>
                  {!open ? <OpenAccount o={o} /> : view === "send" ? <SendPanel o={o} /> : view === "attack" ? <AttackPanel o={o} /> : <RotatePanel o={o} />}
                </div>
              </ViewFade>
            </div>
            <div className="stage-mid" ref={mid}>
              <OrakDevice dev={dev} describe={describe} away={view === "attack" && !!o.run?.halves && ["steal", "fake", "replay"].includes(o.run.kind)} />
              {two && (
                <div className="which" role="group" aria-label="Which Orak">
                  {(["device", "other"] as const).map((k) => (
                    <button key={k} aria-pressed={front === k} disabled={!!wants && wants !== k} onClick={() => setPick(k)}>{(k === "other") === (o.otherIs === "new") ? "New Orak" : "Old Orak"}</button>
                  ))}
                </div>
              )}
            </div>
            <div className="stage-right"><AccountPanel o={o} dev={dev} below={below} /></div>
          </div>
        </div>
      </section>
      <Mine o={o} />
    </Page>
  );
}

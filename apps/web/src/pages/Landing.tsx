// Landing. It is a flip phone, so money calls it: the first screen is a table with the Orak on it, ringing. You pick up, and it is
// the real firmware reading a request that a laptop has changed on the way; it won't sign, and you hang up. Below: what other
// calls it gets, what may be spent without it, every transaction we sent, and what happens when it is gone. Every figure comes
// from the recorded testnet runs. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { lazy, Suspense, useState } from "react";
import { Link } from "react-router-dom";
import { Page, Reveal } from "../components/Shell";
import { Icons } from "../components/kit";
import { useReducedMotion } from "motion/react";
import { m } from "../components/motion";
import { FEE, LIMIT, PHONE, PQ_CHECK, RUNS, SCREENS, STATS, fmtXlm, shotUrl } from "../data";
import { Lid } from "../table/Lid";
import { Cells, PAID } from "../call/Tape";
import "./home.css";

const FirstCall = lazy(() => import("../call/FirstCall"));

/** The two checks, by the names Stellar has for them, each with the signature it was given in one real payment: one cell is one byte. */
function Checks() {
  const [seen, setSeen] = useState(false);
  return (
    <section className="checks">
      <div className="wrap">
        <header>
          <h2>Stellar checks both.</h2>
          <a className="on-chain" href={PAID.explorer} target="_blank" rel="noreferrer">Both from this payment {Icons.ext}</a>
        </header>
        <m.ul onViewportEnter={() => setSeen(true)} viewport={{ once: true, amount: 0.4 }}>
          <li>
            <div><code>ed25519_verify</code><span>Today’s signature</span></div>
            <strong>64 <small>bytes</small></strong>
            <Cells of={PAID.ed} go={seen} />
          </li>
          <li>
            <div><code>ml_dsa_65_verify</code><a className="on-chain" href="https://csrc.nist.gov/pubs/fips/204/final" target="_blank" rel="noreferrer">Post-quantum, FIPS 204 {Icons.ext}</a></div>
            <strong>3,309 <small>bytes</small></strong>
            <Cells of={PAID.pq} go={seen} />
          </li>
        </m.ul>
        <dl>
          <div><dt>fee for a payment</dt><dd>{fmtXlm(+FEE.toFixed(4))} <small>XLM</small></dd></div>
          <div title={`${PQ_CHECK.toLocaleString("en-US")} of ${LIMIT.toLocaleString("en-US")} instructions`}><dt>of a transaction’s limit, for ML-DSA-65</dt><dd>{((PQ_CHECK / LIMIT) * 100).toFixed(1)}%</dd></div>
          {PHONE.pay ? <div><dt><a className="on-chain" href={PHONE.pay.paid.explorer} target="_blank" rel="noreferrer">to sign, on the real phone {Icons.ext}</a></dt><dd>{PHONE.pay.signMs} <small>ms</small></dd></div> : <div><dt>the ML-DSA-65 public key your account stores</dt><dd>1,952 <small>bytes</small></dd></div>}
        </dl>
      </div>
    </section>
  );
}

/** Who else calls: each with the screen its own recorded run kept. */
const shot = (name: string) => SCREENS.find((s) => s.file.endsWith(`${name}.png`));
const CALLERS = [
  { who: "A shop", says: "Its invoice, from a link.", shot: shot("7-sep7-review"), lamp: "ask" },
  { who: "A lying laptop", says: "It won’t sign.", shot: shot("9-browser-wont-sign"), lamp: "bad" },
  { who: "Your AI agent", says: "Over its limit.", shot: shot("4-agent-escalation-review"), lamp: "ask" },
  { who: "The treasury", says: "Two of three must hold.", shot: shot("6-one-of-three-review"), lamp: "ask" },
  { who: "A thief", says: "Hold, and the swap is off.", shot: shot("5-cancel-review"), lamp: "bad" },
].filter((c) => c.shot) as { who: string; says: string; shot: (typeof SCREENS)[number]; lamp: "ask" | "bad" }[];

function Callers() {
  const [at, setAt] = useState(0);
  const c = CALLERS[at];
  return (
    <section className="callers" id="how">
      <div className="wrap">
        <h2>Who’s calling?</h2>
        <ul role="radiogroup" aria-label="Who calls the Orak">
          {CALLERS.map((x, i) => (
            <li key={x.who}>
              <button type="button" role="radio" aria-checked={i === at} onClick={() => setAt(i)} onPointerEnter={(e) => e.pointerType === "mouse" && setAt(i)}>
                <b>{x.who}</b>
                <span>{x.says}</span>
              </button>
            </li>
          ))}
        </ul>
        <Link to="/try/attack" className="btn big">Attack it yourself</Link>
      </div>
      <Lid className="callers-lid" picture={shotUrl(c.shot.file)} lamp={c.lamp} says={c.shot.what} chip="Recorded" />
    </section>
  );
}

/** What each key may spend, drawn to scale: a payment of the agent's, a day of the passkey's, and the Orak's, which has no end. */
function Reach() {
  const grow = (delay: number) => ({ initial: { scaleX: 0 }, whileInView: { scaleX: 1 }, viewport: { once: true, amount: 0.6 }, transition: { duration: 0.9, delay, ease: [0.2, 0.7, 0.2, 1] } }) as const;
  return (
    <section className="reach">
      <div className="wrap"><h2>Small change goes quietly. <br />Big money rings.</h2></div>
      <ul>
        <li className="r-agent"><m.i {...grow(0)} /><b>AI agent</b><strong>5 <small>XLM a payment</small></strong></li>
        <li className="r-pass"><m.i {...grow(0.1)} /><b>Passkey</b><strong>50 <small>XLM a day</small></strong></li>
        <li className="r-orak"><m.i {...grow(0.2)} /><b>Orak</b><strong>Any amount</strong></li>
      </ul>
    </section>
  );
}

/** Every recorded transaction as a via on a board. Refused ones are red; each opens on the explorer. */
const VIAS = RUNS.flatMap((r) => r.steps.filter((s) => s.tx).map((s) => ({ hash: s.tx!.hash, href: s.tx!.explorer, no: s.tx!.status === "FAILED", what: s.what })));
function Board() {
  const [at, setAt] = useState<string | null>(null);
  return (
    <div className="board" onPointerLeave={() => setAt(null)}>
      {VIAS.map((v, i) => (
        <a key={v.hash} href={v.href} target="_blank" rel="noreferrer" className={(v.no ? "no" : "") + (at === v.hash ? " at" : "")} style={{ "--i": i } as React.CSSProperties} title={v.what} aria-label={`${v.no ? "Refused" : "Landed"}: ${v.what}`} onPointerEnter={() => setAt(v.hash)}>
          <i>{v.no ? Icons.cross : null}</i>
        </a>
      ))}
    </div>
  );
}

/** The phone lies there. Then it doesn't: the same table, the same light, rendered without it. */
function Gone() {
  return (
    <div className="gone" aria-hidden="true">
      {!useReducedMotion() && <m.img src="/table/wide-shut.webp" alt="" loading="lazy" initial={{ opacity: 1 }} whileInView={{ opacity: 0 }} viewport={{ once: true, amount: 0.75 }} transition={{ delay: 1.1, duration: 1.2, ease: "easeInOut" }} />}
    </div>
  );
}

export default function Landing() {
  return (
    <Page tone="deck" foot="big">
      <Suspense fallback={<div className="table first" />}><FirstCall /></Suspense>
      <Checks />
      <Callers />
      <Reach />
      <section className="proof">
        <div className="wrap">
          <Reveal className="proof-type">
            <strong>{STATS.refusedOnChain}</strong>
            <h2>refused on chain</h2>
            <Link to="/docs#verify" className="btn on-deck">Verify all {STATS.txs}</Link>
          </Reveal>
          <Board />
        </div>
      </section>
      <section className="lose">
        <Gone />
        <div className="wrap">
          <h2>Lose it. <br />Keep the money.</h2>
          <Link to="/try/rotate" className="btn on-deck big">Practise losing it</Link>
        </div>
      </section>
    </Page>
  );
}

// Landing. The product is the first screen: the flip phone, live, holding a practice payment. Then one picture each for
// what it caught, how a payment travels, every transaction we sent, and who may spend what. Every figure comes from the
// recorded testnet runs; the reading matter lives in the docs. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { lazy, Suspense, useState } from "react";
import { Link } from "react-router-dom";
import { Page, Reveal } from "../components/Shell";
import { Icons } from "../components/kit";
import { m } from "../components/motion";
import { RUNS, STATS, shortAddr } from "../data";
import { Still } from "../orak/phone/Still";
import { heroShut } from "../orak/poses";
import "./home.css";

const HeroOrak = lazy(() => import("../orak/HeroOrak"));

const swap = RUNS.find((r) => r.id.startsWith("9-"))?.steps.find((s) => /swaps Alice/.test(s.what));
const demo2 = RUNS.find((r) => r.id.startsWith("2-"));
const ALICE = (demo2?.steps[1]?.device as any)?.[0]?.review?.to as string | undefined;
const THIEF = (demo2?.steps[0]?.device as any)?.to as string | undefined;

/** The route of one payment: a single track from the laptop, two out of the Orak, one onto the ledger. */
const bundle = Array.from({ length: 5 }, (_, i) => i - 2);
function Route() {
  const draw = (delay: number, duration: number) => ({ initial: { pathLength: 0 }, whileInView: { pathLength: 1 }, viewport: { once: true, amount: 0.4 }, transition: { delay, duration, ease: "easeInOut" } }) as const;
  return (
    <div className="route">
      <svg className="route-track wide" viewBox="0 0 1296 560" aria-hidden="true">
        <m.path className="ask" d="M240 236H372L412 196H540" {...draw(0.1, 0.7)} strokeWidth="6" />
        <m.path d="M600 128H704L742 166H860" {...draw(0.8, 0.7)} strokeWidth="6" />
        {bundle.map((k) => <m.path key={k} d={`M600 ${212 + k * 9}H${700 - k * 4}L${738 - k * 4} ${250 + k * 9}H860`} {...draw(0.8, 0.9)} />)}
        <m.path d="M990 292H1200" {...draw(1.6, 0.5)} strokeWidth="6" />
      </svg>
      <svg className="route-track tall" viewBox="0 0 354 960" aria-hidden="true">
        <m.path className="ask" d="M90 110V236L128 274H230" {...draw(0.1, 0.6)} strokeWidth="6" />
        <m.path d="M240 534H92L72 554V660" {...draw(0.3, 0.7)} strokeWidth="6" />
        {bundle.map((k) => <m.path key={k} d={`M240 ${574 + k * 8}H${140 + k * 8}V660`} {...draw(0.3, 0.8)} />)}
        <m.path d="M180 778H292V850" {...draw(0.5, 0.5)} strokeWidth="6" />
      </svg>
      <ol>
        <li className="r-laptop"><img src="/art/laptop.webp" alt="" loading="lazy" /><b>Laptop asks</b></li>
        <li className="r-orak"><img src="/orak/phone-review.webp" alt="" loading="lazy" /><b>Orak reads, you hold</b></li>
        <li className="r-check"><img src="/art/step-check.webp" alt="" loading="lazy" /><b>Account checks both keys</b></li>
        <li className="r-ledger"><img src="/art/step-ledger.webp" alt="" loading="lazy" /><b>Ledger pays</b></li>
      </ol>
    </div>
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

export default function Landing() {
  return (
    <Page tone="deck" cta={false}>
      <section className="hero">
        <Suspense fallback={<Still className="hero-orak" pose={heroShut} shut />}>
          <HeroOrak />
        </Suspense>
        <div className="hero-type">
          <h1><span>A hacked <br />laptop</span> <span>can’t move <br />your money.</span></h1>
          <Link to="/try" className="btn primary big has-disc hero-go">Try it on testnet <span className="btn-disc">{Icons.arrow}</span></Link>
        </div>
      </section>

      <section className="caught on-bone">
        <img className="caught-orak" src="/orak/phone-wont-sign.webp" alt="The Orak, open, with a red screen that says it won't sign" width={1500} height={1400} loading="lazy" />
        <div className="wrap">
          <Reveal className="caught-type">
            <h2>It caught the swap.</h2>
            <dl className="swap">
              <div><dt>Laptop said</dt><dd>{ALICE ? shortAddr(ALICE) : "no run recorded"}</dd></div>
              <div className="bad"><dt>Orak read</dt><dd>{THIEF ? shortAddr(THIEF) : "no run recorded"}</dd></div>
            </dl>
            <Link to="/try/attack" className="btn big">Attack it yourself</Link>
          </Reveal>
        </div>
        {swap && <span className="soft-chip">Render</span>}
      </section>

      <section id="how" className="how">
        <div className="wrap">
          <h2>The laptop asks. <br />The Orak decides.</h2>
          <Route />
        </div>
      </section>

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

      <section className="spend">
        <div className="wrap">
          <h2>Big money needs the Orak.</h2>
        </div>
        <ul>
          <li className="s-agent"><img src="/art/agent-puck.webp" alt="" loading="lazy" /><b>AI agent</b><strong>5 <small>XLM a payment</small></strong></li>
          <li className="s-passkey"><img src="/art/signer-passkey.webp" alt="" loading="lazy" /><b>Passkey</b><strong>50 <small>XLM a day</small></strong></li>
          <li className="s-orak"><img src="/orak/phone-shut.webp" alt="" loading="lazy" /><b>Orak</b><strong>Any amount</strong></li>
        </ul>
      </section>

      <section className="lose">
        <div className="wrap">
          <h2>Lose it. <br />Keep the money.</h2>
          <Link to="/try/rotate" className="btn on-deck big">Practise losing it</Link>
        </div>
        <img src="/orak/phone-shut.webp" alt="" width={840} height={1500} loading="lazy" />
      </section>
    </Page>
  );
}

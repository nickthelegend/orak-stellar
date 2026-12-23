// The landing page's first screen: the Orak rings and you pick up. First a quantum computer that already has your old key: it needs
// the second one, and only the phone makes that. Then a laptop that lies, then an honest one. Real firmware, throwaway keys, nothing
// sent; the refusal and the payment it links to are real ones on testnet. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Icons } from "../components/kit";
import { AnimatePresence, m } from "../components/motion";
import { useReducedMotion } from "motion/react";
import { useKeys } from "../orak/Keys";
import { SHORT, useMedia } from "../table/useTall";
import { DEMO, Table, type Call } from "../table/Table";
import { PRACTICE_TO } from "../orak/practice";
import { Laptop } from "./Laptop";
import { BothKeys, Pair, Thief } from "./Pair";
import { PAID, REFUSED, Tape } from "./Tape";
import { CallKeys } from "./keys";
import { usePractice, type Asks } from "./practice";

type At = "ringing" | "open" | "over";
const RISE = { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -10, transition: { duration: 0.16 } }, transition: { duration: 0.45, ease: [0.2, 0.7, 0.2, 1] } } as const;
const SAYS: Record<Asks, string> = {
  thief: "Review: send 5,000 XLM to a stranger. A quantum computer asks, and it has your old key already. Without your second signature, Stellar refuses it. Hold # to sign, * to reject.",
  lie: "Review: send 5,000 XLM to a stranger. That is not what the laptop gave. It won’t sign.",
  honest: "Review: send 5 XLM to Sena. Hold # to sign.",
};

export default function FirstCall() {
  const [shown, setShown] = useState(false);
  const { dev, said, made, ask } = usePractice(shown);
  const [at, setAt] = useState<At>("ringing");
  const [who, setWho] = useState<Asks>("thief"), [early, setEarly] = useState(false);
  const [read, setRead] = useState(false); // its screen is up: only now does it know what it was asked
  const asked = useRef(false), no = useRef(false), still = useReducedMotion(), signed = said === "signed";
  const pick = useCallback(() => {
    if (at === "open") return;
    if (!dev) return setEarly(true); // still waking up: it opens as soon as it can
    if (!asked.current) void ask(who);
    asked.current = true;
    if (scrollY) scrollTo({ top: 0, behavior: still ? "auto" : "smooth" }); // half scrolled away, its screen would open out of sight
    setAt("open");
  }, [dev, at, ask, who, still]);
  useEffect(() => void (early && dev && (setEarly(false), pick())), [early, dev, pick]);
  // a * while it is still waking up: it opens, and hangs up
  useEffect(() => {
    if (!early) return;
    const star = (e: KeyboardEvent) => void (e.key === "*" && (no.current = true));
    addEventListener("keydown", star);
    return () => removeEventListener("keydown", star);
  }, [early]);
  const ring = (next: Asks) => ((asked.current = no.current = false), setRead(false), setWho(next), setAt("ringing"));
  // answered: read what it says, then it folds shut
  useEffect(() => {
    if (!said || at !== "open") return;
    const t = setTimeout(() => setAt("over"), signed ? 2400 : still ? 200 : 650);
    return () => clearTimeout(t);
  }, [said, at, still]);
  // a call page is all call: the site's own bar steps back while the phone is open
  useEffect(() => {
    document.documentElement.toggleAttribute("data-call", at === "open");
    return () => document.documentElement.removeAttribute("data-call");
  }, [at]);

  const big = useMedia("(min-width: 480px)"), short = useMedia(SHORT); // the headline grows with the window, and takes its room from the phone
  const looks = useKeys(dev, { kind: "pay", phase: signed ? "landed" : at === "open" ? "review" : "stopped", halves: signed ? { ed: true, pq: true } : undefined });
  /** Under the words: the two keys; then the signature Stellar refused for want of the other, or the two you just made. */
  const tape = at === "ringing" ? who === "thief" && "keys" : who === "thief" ? !signed && "one" : signed && made && "yours";
  const call: Call = { chip: DEMO, room: [108, at === "open" ? (short ? 222 : 236) : (!tape ? 322 : at === "over" ? 428 : 372) + (big ? 80 : 0)], at: at === "over" ? "still" : at, lamp: at === "over" ? "off" : who === "lie" && read ? "bad" : "ask", dev, end: signed ? "yes" : said === "hung" ? "no" : null, says: SAYS[who] };
  const real = <Link to="/try" className="btn primary big has-disc">Try it for real <span className="btn-disc">{Icons.arrow}</span></Link>;
  const next = (to: Asks, says: string, main = true) => <button type="button" className={"btn big " + (main ? "primary" : "on-deck")} onClick={() => ring(to)}>{says}</button>;
  const proof = (of: { explorer: string }, says: string) => <a className="on-chain" href={of.explorer} target="_blank" rel="noreferrer">{says} {Icons.ext}</a>;
  const TAPES = {
    keys: () => <BothKeys />,
    one: () => <Tape ed={REFUSED.ed} pq={null} says="ML-DSA-65: missing" />,
    yours: () => <Tape ed={made!.ed} pq={made!.pq} />,
  };
  return (
    <Table call={call} className={"first" + (tape ? " taped" : "")} bell onShown={() => setShown(true)} onPick={at === "ringing" ? pick : undefined} onOpen={() => setRead(true)}>
      <div className="wrap first-in">
        <AnimatePresence mode="wait" initial={false}>
          {at === "ringing" ? (
            <m.div key="ring" className={"first-type" + (who === "thief" ? "" : " again")} {...RISE}>
              {who === "thief" ? (
                <>
                  <h1>The post-quantum <br />hardware wallet.</h1>
                  <p>Two keys sign. One is built to survive a quantum computer.</p>
                </>
              ) : (
                <>
                  <h1>Your money <br />is calling.</h1>
                  <p>Your laptop asks: 5 XLM to Sena.</p>
                </>
              )}
              <div className="first-go">
                <button type="button" className="btn primary big" onClick={pick} aria-busy={early} disabled={!!said && typeof said === "object"}>Pick up</button>
              </div>
              {said && typeof said === "object" && <p className="note-err" role="alert">{said.error}</p>}
            </m.div>
          ) : at === "open" ? (
            <m.div key="open" className={"claim " + who} {...RISE}>
              {who === "thief" ? <Thief dev={dev} signed={signed} /> : <Laptop amount="5" to="Sena" address={PRACTICE_TO} off={who === "lie" && read} />}
              <h1 className={read ? "read" : ""}>{who === "thief" ? (signed ? "You made the missing one." : <>It has your old key. <br />Stellar still refuses.</>) : signed ? "Signed twice." : who === "lie" ? <>Orak read 5,000 <br />to a stranger.</> : "Orak reads the same."}</h1>
              {who === "thief" && !signed && <div className={read ? "read" : ""}>{proof(REFUSED, "5,000 XLM, refused on testnet")}</div>}
            </m.div>
          ) : (
            <m.div key="over" className="first-type" {...RISE}>
              {who === "thief" ? (
                <>
                  <h1>{signed ? <>You signed <br />for a thief.</> : <>One key <br />is not enough.</>}</h1>
                  <p>{signed ? "Only you could. These were practice keys, so nothing moved." : "Our own test on testnet, with our own key. Stellar refused."}</p>
                  <div className="first-go">{signed ? next("thief", "Try again") : next("lie", "Next call")}{signed ? next("lie", "Next call", false) : proof(REFUSED, "See it refused")}</div>
                </>
              ) : who === "lie" ? (
                <>
                  <h1>Nothing <br />was signed.</h1>
                  <div className="first-go">{next("honest", "Take an honest call")}{next("lie", "Hear the lie again", false)}</div>
                </>
              ) : (
                <>
                  <h1>{signed ? <>Two signatures. <br />Yours.</> : <>Nothing <br />was signed.</>}</h1>
                  <div className="first-go">{real}{signed ? proof(PAID, "A real one on chain") : next("honest", "Call again", false)}</div>
                </>
              )}
            </m.div>
          )}
        </AnimatePresence>
        <AnimatePresence initial={false}>
          {at !== "open" && (tape ? <m.div key={tape} className="first-tape" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.2 } }} transition={{ duration: 0.4, delay: 0.2 }}>{TAPES[tape]()}</m.div> : null)}
        </AnimatePresence>
        {at === "open" && (
          <m.div className={"beside " + who} initial={{ opacity: 0 }} animate={{ opacity: read ? 1 : 0 }} transition={{ delay: read && !still ? 0.15 : 0, duration: 0.3 }}>
            {who === "honest" && <Pair looks={looks} />}
            <div className="answer" data-said={said ? "" : undefined}><CallKeys dev={dev} lie={who === "lie"} wary={who === "thief"} kept={no.current} /></div>
          </m.div>
        )}
      </div>
    </Table>
  );
}

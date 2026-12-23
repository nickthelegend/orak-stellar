// The landing page's first screen: the Orak rings, you pick up, and it is up to you. Real firmware, throwaway keys, nothing sent.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Icons } from "../components/kit";
import { AnimatePresence, m } from "../components/motion";
import { useReducedMotion } from "motion/react";
import { RUNS } from "../data";
import { Table, type Call } from "../table/Table";
import { PRACTICE_TO } from "../orak/practice";
import { Laptop } from "./Laptop";
import { CallKeys } from "./keys";
import { usePractice } from "./practice";

type At = "ringing" | "open" | "over";
/** The payment of the second recorded demo: the account checked an ed25519 and an ML-DSA-65 signature before it moved. */
const PROOF = RUNS.find((r) => r.id.startsWith("2-"))?.steps[1]?.tx?.explorer;
const RISE = { initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -10 }, transition: { duration: 0.45, ease: [0.2, 0.7, 0.2, 1] } } as const;

export default function FirstCall() {
  const [shown, setShown] = useState(false);
  const { dev, said, ask } = usePractice(shown);
  const [at, setAt] = useState<At>("ringing");
  const [lie, setLie] = useState(true), [early, setEarly] = useState(false);
  const [read, setRead] = useState(false); // its screen is up: only now does it know what it was asked
  const asked = useRef(false), still = useReducedMotion();
  const pick = useCallback(() => {
    if (at === "open") return;
    if (!dev) return setEarly(true); // still waking up: it opens as soon as it can
    if (!asked.current) void ask(lie);
    asked.current = true;
    setAt("open");
  }, [dev, at, ask, lie]);
  useEffect(() => void (early && dev && (setEarly(false), pick())), [early, dev, pick]);
  const ring = (honest: boolean) => ((asked.current = false), setRead(false), setLie(!honest), setAt("ringing"));
  // answered: read what it says, then it folds shut
  useEffect(() => {
    if (!said || at !== "open") return;
    const t = setTimeout(() => setAt("over"), said === "signed" ? 1700 : still ? 200 : 650);
    return () => clearTimeout(t);
  }, [said, at, still]);
  // a call page is all call: the site's own bar steps back while the phone is open
  useEffect(() => {
    document.documentElement.toggleAttribute("data-call", at === "open");
    return () => document.documentElement.removeAttribute("data-call");
  }, [at]);

  const call: Call = { chip: "Software demo", room: [84, at === "open" ? 262 : 322], at: at === "over" ? "still" : at, lamp: at === "over" ? "off" : lie && read ? "bad" : "ask", dev, end: said === "signed" ? "yes" : said === "hung" ? "no" : null, says: lie ? "Review: send 5,000 XLM to a stranger. That is not what the laptop gave. It won’t sign." : "Review: send 5 XLM to Sena. Hold # to sign." };
  return (
    <Table call={call} className="first" bell onShown={() => setShown(true)} onPick={at === "ringing" ? pick : undefined} onOpen={() => setRead(true)}>
      <div className="wrap first-in">
        <AnimatePresence mode="wait" initial={false}>
          {at === "ringing" ? (
            <m.div key="ring" className="first-type" {...RISE}>
              <h1>The post-quantum <br />hardware wallet.</h1>
              <p>Every payment is signed twice on the phone. The second signature, ML-DSA-65, is built to survive a quantum computer.</p>
              <div className="first-go">
              <button type="button" className="btn primary big" onClick={pick} aria-busy={early} disabled={!!said && typeof said === "object"}>Pick up</button>
              <a className="on-chain" href={PROOF} target="_blank" rel="noreferrer" title="A payment on testnet that needed both signatures">ML-DSA-65 (FIPS 204) on chain {Icons.ext}</a>
              </div>
              {said && typeof said === "object" && <p className="note-err" role="alert">{said.error}</p>}
            </m.div>
          ) : at === "open" ? (
            <m.div key="open" className="claim" {...RISE}>
              <Laptop amount="5" to="Sena" address={PRACTICE_TO} off={lie && read} />
              <h1 className={read ? "read" : ""}>{said === "signed" ? "Signed twice." : lie ? <>Orak read 5,000 <br />to a stranger.</> : "Orak reads the same."}</h1>
            </m.div>
          ) : (
            <m.div key="over" className="first-type" {...RISE}>
              <h1>{said === "signed" ? <>Two signatures. <br />Yours.</> : <>Nothing <br />was signed.</>}</h1>
              <div className="first-go">
                <Link to="/try" className="btn primary big has-disc">Try it for real <span className="btn-disc">{Icons.arrow}</span></Link>
                <button type="button" className="btn on-deck big" onClick={() => ring(lie)}>{lie ? "Take an honest call" : "Take the lie again"}</button>
              </div>
            </m.div>
          )}
        </AnimatePresence>
        {at === "open" && <m.div className="beside" initial={{ opacity: 0 }} animate={{ opacity: said ? 0 : 1 }} transition={{ delay: said || still ? 0 : 0.8, duration: 0.3 }}><CallKeys dev={dev} lie={lie} /></m.div>}
      </div>
    </Table>
  );
}

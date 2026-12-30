// Your phone, once it has scanned the laptop's code: the Orak itself, on the same table, as large as the screen lets it be. It rings
// when that laptop asks, opens so you can read what it read, and only a finger held on it signs. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { CallKeys } from "../call/keys";
import { Mark } from "../components/kit";
import { AnimatePresence, m } from "../components/motion";
import { READ_SCREENS } from "../orak/engine";
import { PRACTICE, switchOn, take, useHand } from "../orak/hand";
import { useScreen } from "../orak/phone/Phone";
import { Table, YOURS, type Call } from "../table/Table";
import { useTall } from "../table/useTall";
import "../orak/orak.css";
import "../app/app.css";
import "./ring.css";

const RISE = { initial: { opacity: 0, y: 16 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -8, transition: { duration: 0.14 } }, transition: { duration: 0.35, ease: [0.2, 0.7, 0.2, 1] } } as const;
/** After three rings it opens by itself. */
const RINGS_MS = 6000, SAID_MS = 1700, TOP = 58;
const LAST: Record<string, [string, "yes" | "no"]> = { signed: ["Signed.", "yes"], rejected: ["Rejected.", "no"], refused: ["Not signed.", "no"] };

export default function RingPage() {
  const h = useHand(), dev = h.device, screen = useScreen(dev), still = !!useReducedMotion(), [tall, room] = useTall(28);
  const [picked, setPicked] = useState(false), [said, setSaid] = useState<string | null>(null), was = useRef(screen);
  useEffect(() => void take(), []);
  const asks = screen === "review", over = LAST[screen], lie = asks && !!h.review?.mismatch;
  useEffect(() => {
    if (!asks) return;
    setSaid(null);
    const t = setTimeout(() => setPicked(true), still ? 0 : RINGS_MS);
    return () => (clearTimeout(t), setPicked(false));
  }, [asks, still]);
  // its last word stays on its screen for a moment, and then beside it, shut
  useEffect(() => {
    const before = was.current;
    was.current = screen;
    if (screen === "home" && before === "words") return setSaid("Keys made.");
    if (!over || !dev) return;
    setSaid(over[0]);
    const t = setTimeout(() => dev.dismiss(), SAID_MS);
    return () => clearTimeout(t);
  }, [screen, dev]);
  useEffect(() => {
    if (!said || over) return;
    const t = setTimeout(() => setSaid(null), 3500);
    return () => clearTimeout(t);
  }, [said, over]);

  const lost = h.state === "over" || h.state === "taken" || h.state === "moved" || h.state === "no code";
  const open = !lost && !!dev && (asks ? picked : READ_SCREENS.includes(screen) || screen === "signing" || !!over), rings = asks && !open && !lost;
  const call: Call = {
    at: open ? "open" : rings ? "ringing" : "still", lamp: lie && open ? "bad" : asks || screen === "words" ? "ask" : "off", dev, chip: PRACTICE ? "Practice" : YOURS, room: [TOP, open ? 128 : room],
    end: over?.[1], says: h.review && asks ? `${h.review.title}${h.review.to ? ` to ${h.review.to}` : ""}` : screen === "words" ? "24 new backup words" : "Orak",
  };
  const [key, title, more]: [string, ReactNode, ReactNode?] =
    h.state === "no code" ? ["none", <>Scan the code <br />on your laptop.</>, <Link to="/try" className="btn primary big">Try it on this phone</Link>]
    : h.state === "over" ? ["over", <>This code <br />is over.</>, <p>Scan a new one.</p>]
    : h.state === "taken" ? ["taken", <>Another phone <br />has it.</>, <p>Scan a new code.</p>]
    : h.state === "moved" ? ["moved", <>It’s open in <br />another tab.</>]
    : !dev ? ["off", PRACTICE ? <>Your <br />practice Orak.</> : <>This phone <br />is your Orak.</>, <button type="button" className="btn primary big" disabled={h.waking || h.state === "starting"} onClick={() => void switchOn()}>Switch it on</button>]
    : rings ? ["rings", PRACTICE ? <>A site <br />asks.</> : <>A laptop <br />asks.</>, <button type="button" className="btn primary big" onClick={() => setPicked(true)}>Pick up</button>]
    : h.state === "offline" ? ["offline", <>No <br />connection.</>]
    : h.state === "away" ? PRACTICE ? ["away", <>Nobody <br />asks.</>] : ["away", <>The laptop <br />is gone.</>, <p>Open Orak on it again.</p>]
    : said ? ["said", said]
    : ["on", <>It’s on.</>, <p>Keep this {PRACTICE ? "window" : "page"} open.</p>];
  return (
    <main className="hand deck">
      <span className="logo"><Mark tone="deck" /> Orak <small>Stellar</small></span>
      <Table call={call} className="desk" bell={!!dev} onPick={lost ? undefined : !dev ? () => void switchOn() : rings ? () => setPicked(true) : undefined}>
        <div className="desk-in">
          <AnimatePresence mode="wait" initial={false}>
            {open ? (
              !over && screen !== "signing" && <m.div key="keys" className="beside" {...RISE}>
                {asks || screen === "words" || screen === "restore" ? <CallKeys dev={dev} lie={lie} hold={screen === "words" ? "I wrote them" : screen === "restore" ? "Use these" : undefined} hang={asks ? undefined : "Cancel"} /> : null}
              </m.div>
            ) : (
              <m.div key={key} ref={tall} className="desk-type" {...RISE} role="status">
                <h1>{title}</h1>
                {more}
                {h.error && <p className="note-err" role="alert">{h.error}</p>}
              </m.div>
            )}
          </AnimatePresence>
        </div>
      </Table>
    </main>
  );
}

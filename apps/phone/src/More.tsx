// What else there is to know: one thing a page. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { onBack, type Now } from "./phone";

type At = "" | "key" | "rings" | "is" | "erase";
const HELD = { chip: "a chip of its own", secure: "this phone’s secure part", software: "software" } as const;

/** Held for as long as a signature: nobody erases keys by brushing over the glass. */
function Hold({ children, then }: { children: ReactNode; then: () => void }) {
  const [on, set] = useState(false), t = useRef(0);
  const stop = () => (clearTimeout(t.current), set(false));
  const go = () => (set(true), window.Phone.tick(14), (t.current = window.setTimeout(() => (set(false), window.Phone.tick(40), then()), 1200)));
  useEffect(() => () => clearTimeout(t.current), []);
  return <button type="button" className="key wide" data-on={on} onPointerDown={(e) => (e.currentTarget.setPointerCapture(e.pointerId), go())} onPointerUp={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()} onClick={(e) => { if (!e.detail) on ? stop() : go(); }}><i /><b>{children}</b></button>;
}

export function More({ now, leave }: { now: Now; leave: () => void }) {
  const [at, go] = useState<At>("");
  const up = () => (at ? go("") : leave());
  useEffect(() => onBack(up), [at]);
  const keys = now.keys!;
  return (
    <div className="more" role="dialog" aria-modal="true" aria-label="About this Orak">
      <button type="button" className="round" aria-label={at ? "Back" : "Close"} onClick={up}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={at ? "M14.5 5l-7 7 7 7" : "M6 6l12 12M18 6L6 18"} /></svg></button>
      <div className="more-in" key={at}>
        {at === "" && <>
          <h1>Your Orak.</h1>
          <nav>
            {([["key", "Its key"], ["rings", "When it rings"], ["is", "What it is"], ["erase", "Erase it"]] as const).map(([k, t]) => <button key={k} type="button" onClick={() => go(k)}>{t}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 5l7 7-7 7" /></svg></button>)}
          </nav>
        </>}
        {at === "key" && <><h1>{keys.mark}</h1><p>Your laptop shows the same mark.</p><p>Another mark is another Orak.</p></>}
        {at === "rings" && <>
          <h1>When it rings.</h1>
          <ul>
            <li className="yes">App closed: yes, for an hour.</li>
            <li className="yes">After a restart: once unlocked.</li>
            <li>Stopped in Android’s settings: no.</li>
            <li>Some phones stop it sooner.</li>
          </ul>
          {!now.notices && <button type="button" className="btn primary big" onClick={() => window.Phone.notices()}>Allow notices</button>}
        </>}
        {at === "is" && <><h1>Software, on your phone.</h1><p>Not a hardware wallet. For the testnet.</p><p>Your lock opens it. Kept by {HELD[keys.held]}.</p><p className="quiet">No physical Orak has signed on Stellar yet.</p></>}
        {at === "erase" && <><h1>Erase the keys?</h1><p>Your 24 words bring them back. Nothing else does.</p><Hold then={() => (leave(), window.Phone.erase())}>Hold to erase</Hold></>}
      </div>
    </div>
  );
}

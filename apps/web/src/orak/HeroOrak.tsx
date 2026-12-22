// The Orak on the landing page: the real firmware with throwaway keys and a practice payment on its screen, ready to be
// held. Its signatures are checked here with the same code the bridge uses, and nothing is sent anywhere.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useCallback, useEffect, useRef, useState } from "react";
import { fromB64, orakApprove, payloadOf, type AuthRequest } from "orak-stellar-sdk/browser";
import { Landed } from "../components/motion";
import { SoftDevice } from "./engine";
import { KeyGlyph, useKeys } from "./Keys";
import { Phone, pin } from "./phone/Phone";
import { heroOpen, heroShut } from "./poses";
import { PRACTICE, PRACTICE_TO } from "./practice";
import type { Run } from "./store";

const SIGNED = { ed: true, pq: true };
export default function HeroOrak() {
  const [dev, setDev] = useState<SoftDevice | null>(null);
  const [said, setSaid] = useState<"signed" | "rejected" | { error: string } | null>(null);
  const [drawn, setDrawn] = useState(false);
  const [shut, setShut] = useState(true);
  const alive = useRef(true);
  const ask = useCallback(async (d: SoftDevice) => {
    setSaid(null);
    setShut(false);
    await d.dismiss();
    const preimage = fromB64(PRACTICE);
    try {
      // orakApprove throws unless both signatures verify against this Orak's public keys
      await orakApprove(
        { slot: 0, link: d.link, keys: d.keys!, claim: { to: PRACTICE_TO, amount: "25", label: "Alice" }, waitMs: 24 * 3600_000 },
        { preimage, payload: payloadOf(preimage), validUntil: 1 } as AuthRequest,
      );
      if (alive.current) setSaid("signed");
    } catch (e) {
      const err = e as Error & { kind?: string };
      if (alive.current) setSaid(err.kind === "rejected" ? "rejected" : { error: err.message });
    }
  }, []);
  useEffect(() => {
    alive.current = true;
    let d: SoftDevice | undefined;
    SoftDevice.practice().then(
      (x) => {
        if (!alive.current) return x.stop();
        d = x;
        setDev(x);
      },
      (e) => alive.current && setSaid({ error: (e as Error).message }),
    );
    return () => {
      alive.current = false;
      d?.stop();
    };
  }, []);
  // it arrives folded, and opens once it is drawn and its firmware runs
  useEffect(() => {
    if (dev && drawn) void ask(dev);
  }, [dev, drawn, ask]);
  // signed: read it, then it folds shut
  useEffect(() => {
    if (said !== "signed" && said !== "rejected") return;
    const t = setTimeout(() => setShut(true), 1900);
    return () => clearTimeout(t);
  }, [said]);

  const run: Pick<Run, "kind" | "phase" | "halves"> = { kind: "pay", phase: said === "signed" ? "landed" : said ? "stopped" : "review", halves: said === "signed" ? SIGNED : undefined };
  const [ring, lattice] = useKeys(dev, run);
  return (
    <Phone
      className="hero-orak"
      dev={dev}
      shut={shut}
      open={heroOpen}
      closed={heroShut}
      light={said === "signed" ? "ok" : said ? "bad" : dev && !shut ? "ask" : "idle"}
      describe={said ? undefined : "Send 25 XLM to Alice, a practice payment"}
      chipSide="left"
      onSettled={() => setDrawn(true)}
      onOpen={dev && said ? () => void ask(dev) : undefined}
    >
      <div className="charm" {...pin(31, 103, -8, "top")} aria-hidden="true">
        <svg viewBox="0 0 60 60"><path d="M0 0C7-3 13-1 16 6M0 1.6C6 0 11 2 15 7" /><circle cx="16.6" cy="9.6" r="3.4" /></svg>
        <div className="on-ring"><KeyGlyph kind="ring" look={ring} /></div>
        <div className="on-lattice"><KeyGlyph kind="lattice" look={lattice} /></div>
      </div>
      {said ? (
        <div className="hero-said" {...pin(44, 24, 0, "bottom")}>
          <Landed className="hero-word" role="status">
            {typeof said === "object" ? <p>{said.error}</p> : <p>{said === "signed" ? "Signed twice." : "Nothing signed."}</p>}
            {dev && <button className="again" onClick={() => void ask(dev)}>Again</button>}
          </Landed>
        </div>
      ) : (
        <p className="hero-cue" {...pin(40, -87.3, 0, "bottom")}><span>Hold <kbd>#</kbd></span></p>
      )}
    </Phone>
  );
}

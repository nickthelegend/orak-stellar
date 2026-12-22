// The Orak on the landing page: the real firmware with throwaway keys and a practice payment on its screen, ready to be
// held. Its signatures are checked here with the same code the bridge uses, and nothing is sent anywhere.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { fromB64, orakApprove, payloadOf, type AuthRequest } from "orak-stellar-sdk/browser";
import { Icons } from "../components/kit";
import { Landed } from "../components/motion";
import { SoftDevice } from "./engine";
import { OrakDevice } from "./OrakDevice";
import { PRACTICE, PRACTICE_TO } from "./practice";

export default function HeroOrak() {
  const [dev, setDev] = useState<SoftDevice | null>(null);
  const [said, setSaid] = useState<{ ms?: number; no?: boolean; error?: string } | null>(null);
  const alive = useRef(true);
  const ask = useCallback(async (d: SoftDevice) => {
    setSaid(null);
    await d.dismiss();
    const preimage = fromB64(PRACTICE);
    try {
      let ms = 0;
      // orakApprove throws unless both signatures verify against this Orak's public keys
      await orakApprove(
        { slot: 0, link: d.link, keys: d.keys!, claim: { to: PRACTICE_TO, amount: "25", label: "Alice" }, waitMs: 24 * 3600_000, onSigned: (s) => void (ms = s.signMs) },
        { preimage, payload: payloadOf(preimage), validUntil: 1 } as AuthRequest,
      );
      if (alive.current) setSaid({ ms });
    } catch (e) {
      const err = e as Error & { kind?: string };
      if (alive.current) setSaid(err.kind === "rejected" ? { no: true } : { error: err.message });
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
        void ask(x);
      },
      (e) => alive.current && setSaid({ error: (e as Error).message }),
    );
    return () => {
      alive.current = false;
      d?.stop();
    };
  }, [ask]);
  return (
    <>
      <OrakDevice dev={dev} describe={said ? undefined : "Send 25 XLM to Alice, a practice payment"} note="Practice payment: nothing is sent." />
      {said && (
        <Landed className="hero-said" role="status">
          {said.error ? <p>{said.error}</p> : said.no ? (
            <p><b>Rejected.</b> No signature left the Orak.</p>
          ) : (
            <p><b>Signed twice, in {said.ms} ms.</b> ed25519 and ML-DSA-65, both checked.</p>
          )}
          {!said.error && !said.no && <Link to="/try" className="btn primary sm has-disc">Now pay for real, on testnet <span className="btn-disc">{Icons.arrow}</span></Link>}
          {dev && <button className="quiet" onClick={() => void ask(dev)}>Do it again</button>}
        </Landed>
      )}
    </>
  );
}

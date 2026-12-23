// A practice call for the landing page: the real firmware with throwaway keys, asked for 25 XLM to Alice, honestly or with the
// address changed on the way. What it signs is checked here with the same code the bridge uses, and nothing is sent.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useCallback, useEffect, useRef, useState } from "react";
import { fromB64, orakApprove, payloadOf, type AuthRequest } from "orak-stellar-sdk/browser";
import { SoftDevice } from "../orak/engine";
import { PRACTICE, PRACTICE_LIE, PRACTICE_TO } from "../orak/practice";

export type Said = "signed" | "hung" | { error: string } | null;
export function usePractice() {
  const [dev, setDev] = useState<SoftDevice | null>(null);
  const [said, setSaid] = useState<Said>(null);
  const alive = useRef(true);
  useEffect(() => {
    let on = (alive.current = true), d: SoftDevice | undefined; // `on` is this mount's own: an Orak that comes up after it is gone must not be the one that rings
    SoftDevice.practice().then((x) => (on ? setDev((d = x)) : x.stop()), (e) => on && setSaid({ error: (e as Error).message }));
    return () => {
      on = alive.current = false;
      d?.stop();
    };
  }, []);
  /** Asks; the review is on its screen a moment later. */
  const ask = useCallback(async (lie: boolean) => {
    if (!dev) return;
    setSaid(null);
    await dev.dismiss();
    const preimage = fromB64(lie ? PRACTICE_LIE : PRACTICE);
    try {
      // orakApprove throws unless both signatures verify against this Orak's public keys
      await orakApprove({ slot: 0, link: dev.link, keys: dev.keys!, claim: { to: PRACTICE_TO, amount: "25", label: "Alice" }, waitMs: 24 * 3600_000 }, { preimage, payload: payloadOf(preimage), validUntil: 1 } as AuthRequest);
      if (alive.current) setSaid("signed");
    } catch (e) {
      const err = e as Error & { kind?: string };
      if (alive.current) setSaid(err.kind === "rejected" || err.kind === "refused" ? "hung" : { error: err.message });
    }
  }, [dev]);
  return { dev, said, ask };
}

// A practice call for the landing page: the real firmware with throwaway keys, asked by a thief for 5,000 XLM, or for 5 XLM to
// Sena, honestly or with the amount and the address changed on the way. What it signs is checked here with the same code the bridge uses, and nothing is sent.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useCallback, useEffect, useRef, useState } from "react";
import { TESTNET, fromB64, orakApprove, payloadOf, type AuthRequest } from "orak-stellar-sdk/browser";
import { SoftDevice } from "../orak/engine";
import { PRACTICE, PRACTICE_LIE, PRACTICE_TO } from "../orak/practice";

/** Testnet's ledger now, for the line "to ledger ..." on its screen; when testnet is out of reach, a recorded one. Asking after its health is the
 *  small way to learn it: the ledger's own answer is 100 KB. */
const ledger = () =>
  fetch(TESTNET.rpc, { method: "POST", headers: { "content-type": "application/json" }, body: '{"jsonrpc":"2.0","id":1,"method":"getHealth"}', signal: AbortSignal.timeout(4000) })
    .then((r) => r.json()).then((j: { result: { latestLedger: number } }) => Number(j.result.latestLedger) || RECORDED, () => RECORDED);
const RECORDED = 6_405_120;
/** A request is good for five minutes: 60 ledgers. Its place in the bytes: after the kind, the network and the nonce. */
const until = (preimage: Uint8Array, now: number) => (new DataView(preimage.buffer, preimage.byteOffset).setUint32(44, now + 60), preimage);

/** Who asks: a thief who has the old key, a laptop that lies about what it asks for, or an honest one. */
export type Asks = "thief" | "lie" | "honest";
export type Said = "signed" | "hung" | { error: string } | null;
/** `go`: not before the page's picture is there, because its firmware is 200 KB too. */
export function usePractice(go: boolean) {
  const [dev, setDev] = useState<SoftDevice | null>(null);
  const [said, setSaid] = useState<Said>(null), [made, setMade] = useState<{ ed: Uint8Array; pq: Uint8Array } | null>(null);
  const alive = useRef(true), now = useRef(RECORDED);
  useEffect(() => {
    if (!go) return;
    let on = (alive.current = true), d: SoftDevice | undefined; // `on` is this mount's own: an Orak that comes up after it is gone must not be the one that rings
    void ledger().then((n) => (now.current = n));
    SoftDevice.practice().then((x) => (on ? setDev((d = x)) : x.stop()), (e) => on && setSaid({ error: (e as Error).message }));
    return () => {
      on = alive.current = false;
      d?.stop();
    };
  }, [go]);
  /** Asks; the review is on its screen a moment later. */
  const ask = useCallback(async (who: Asks) => {
    if (!dev) return;
    setSaid(null);
    await dev.dismiss();
    const preimage = until(fromB64(who === "honest" ? PRACTICE : PRACTICE_LIE), now.current);
    try {
      // orakApprove throws unless both signatures verify against this Orak's public keys
      const both = await orakApprove({ slot: 0, link: dev.link, keys: dev.keys!, claim: who === "thief" ? { label: "Quantum computer, demo" } : { to: PRACTICE_TO, amount: "5", label: "Sena" }, waitMs: 24 * 3600_000 }, { preimage, payload: payloadOf(preimage), validUntil: 1 } as AuthRequest);
      if (alive.current) (setMade({ ed: both.ed, pq: both.pq! }), setSaid("signed"));
    } catch (e) {
      const err = e as Error & { kind?: string };
      if (alive.current) setSaid(err.kind === "rejected" || err.kind === "refused" ? "hung" : { error: err.message });
    }
  }, [dev]);
  return { dev, said, made, ask };
}

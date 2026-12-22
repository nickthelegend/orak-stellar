// Small pieces every signing screen shares. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useState, type ReactNode } from "react";
import { Fee, Icons } from "../components/kit";
import { HOLD_SCREENS, type SoftDevice } from "./engine";
import { useScreen } from "./phone/Phone";
import type { Light } from "./phone/rig";
import type { Run } from "./store";
import "./orak.css";

export function useMedia(q: string) {
  const [on, set] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const f = () => set(mq.matches);
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, [q]);
  return on;
}
/** /try is a phone page up to here (orak.css and poses.ts say the same). */
export const NARROW = "(max-width: 980px)";

/** The one place a transaction is linked from: its hash is in the link's title, not on the screen. */
export function OnChain({ tx, children = "On chain" }: { tx: { hash: string; explorer: string }; children?: ReactNode }) {
  return <a className="on-chain" href={tx.explorer} target="_blank" rel="noreferrer" title={tx.hash}>{children} {Icons.ext}</a>;
}

/** What a request costs, or that its payer is getting more test money for it. */
export const Cost = ({ topping, ...fee }: { topping?: boolean; xlm?: number; paid?: number }) => (topping ? <p className="fee" role="status">Getting more test XLM</p> : <Fee {...fee} />);

/** What the lights in the case say about the request at hand. */
export function lightOf(run: Run | null, waiting: boolean): Light {
  if (run?.phase === "refused" || run?.phase === "stopped" || run?.review?.mismatch) return "bad";
  if (run?.phase === "landed") return "ok";
  return waiting ? "ask" : "idle";
}
export const useWaiting = (dev: SoftDevice | null) => HOLD_SCREENS.includes(useScreen(dev));

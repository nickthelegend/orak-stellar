// Small pieces every signing screen shares. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Fee, Icons } from "../components/kit";
import type { Device } from "./device";
import { READ_SCREENS } from "./engine";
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
export const useWaiting = (dev: Device | null) => READ_SCREENS.includes(useScreen(dev));

/** In the account app a small screen has the slip on top and the Orak below it: when the Orak waits for a hold it comes into view,
 *  and the slip comes back when it is done. */
export function useBringUp(waiting: boolean) {
  const was = useRef(false);
  useEffect(() => {
    if (waiting === was.current) return;
    was.current = waiting;
    if (!window.matchMedia("(max-width: 820px)").matches) return;
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    if (waiting) document.querySelector(".sending-orak")?.scrollIntoView({ block: "start", behavior });
    else window.scrollTo({ top: 0, behavior });
  }, [waiting]);
}

// What the phone on the table does while a request is out: it rings, opens so its screen can be read, and folds shut once it has
// an answer. A real Orak rings here too, but its screen is on the phone in your hand. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { drawn, type Device } from "../orak/device";
import type { Run } from "../orak/store";
import type { Call } from "../table/Table";

/** You asked for it yourself, so after one ring it opens by itself. */
const RINGS_MS = 1700;

export function useCall(run: Run | null, dev: Device | null | undefined): { call: Call; /** the phone is open, and the page is all call */ up: boolean; pick(): void } {
  const soft = drawn(dev), still = !!useReducedMotion();
  const [picked, setPicked] = useState(false);
  const phase = run?.phase, asks = phase === "review", which = `${run?.of?.[0]}-${run?.on}`, bad = !!run?.review?.mismatch;
  const answered = !!phase && ["signed", "sent", "landed", "refused", "stopped", "error"].includes(phase);
  useEffect(() => {
    if (!asks) return;
    const t = setTimeout(() => setPicked(true), still ? 0 : RINGS_MS);
    return () => clearTimeout(t);
  }, [asks, which, still]);
  // its last word stays readable for a moment
  const stopped = phase === "stopped" || phase === "error";
  useEffect(() => {
    if (!answered) return;
    const t = setTimeout(() => setPicked(false), stopped ? 900 : 1500);
    return () => clearTimeout(t);
  }, [answered, stopped]);
  // the PIN is typed on the phone; once it is in, the phone folds again
  const locked = !!dev?.locked;
  useEffect(() => {
    if (!locked && !run) setPicked(false);
  }, [locked, run]);
  const up = !!soft && picked && (asks || answered || locked);
  const at = up ? "open" : asks ? "ringing" : "still";
  const lamp = bad && up ? "bad" : asks || (phase === "asking" && !["move", "pass", "flock", "yes"].includes(run!.kind)) ? "ask" : "off";
  const says = run?.review ? run.review.to ? `${run.review.title} to ${run.review.to}` : run.review.title : locked ? "Type your PIN on its keys" : "Orak";
  const end = phase === "signed" ? "yes" as const : phase === "refused" || phase === "stopped" ? "no" as const : null;
  return { call: { at, lamp, dev: soft, says, end }, up, pick: () => setPicked(true) };
}

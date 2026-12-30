// What the three screens of /try share. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useState, type ReactNode } from "react";
import { OnChain } from "../orak/Stage";
import type { State } from "../orak/store";

/** In a tall window the tabs lie above the phone, and there is no bar at the foot. */
export const EDGE: [number, number] = [134, 92];

/** A computer: a phone can scan what it shows. */
export const LAPTOP = typeof matchMedia !== "undefined" && matchMedia("(hover: hover) and (pointer: fine)").matches;

export const working = (o: State) => !!o.run && ["asking", "review", "signed", "sent"].includes(o.run.phase);

/** Runs an action and keeps its error next to the button that caused it. */
export function useAct(): [string | null, (f: () => unknown) => void] {
  const [err, set] = useState<string | null>(null);
  return [err, (f) => {
    set(null);
    Promise.resolve().then(f).catch((e) => set((e as Error).message));
  }];
}

/** What went wrong. A request that was already sent comes with its link. */
export function Wrong({ o, err }: { o: State; err?: string | null }) {
  const says: ReactNode = err ?? (o.run?.phase === "error" ? <>{o.run.error}{o.run.tx && <> <OnChain tx={o.run.tx} /></>}</> : null);
  return says ? <p className="note-err" role="alert">{says}</p> : null;
}

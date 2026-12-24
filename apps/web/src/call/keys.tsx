// The two keys that answer a call, as on the phone: # held signs, * rejects. A press goes straight to the firmware, and the fill
// is the firmware's own 1.2 seconds. The computer's own # and * do the same. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { m, motionValue, useTransform } from "motion/react";
import { useCallback, useEffect, useRef, type KeyboardEvent, type MutableRefObject, type ReactNode } from "react";
import { drawn, type Device } from "../orak/device";
import { useScreen } from "../orak/phone/Phone";
import "./call.css";

const ZERO = motionValue(0);
const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "");

/** This computer's own keys, from down to up. By the key itself: Shift may be up before 3 is, and # must still let go. */
function useOwnKeys(of: (e: globalThis.KeyboardEvent) => string | null | false, key: ((k: string, down: boolean) => void) | undefined) {
  const which = useRef(of);
  which.current = of;
  useEffect(() => {
    if (!key) return;
    const held = new Map<string, string>();
    const down = (e: globalThis.KeyboardEvent) => {
      const k = !e.repeat && !e.metaKey && !e.ctrlKey && !typing() && which.current(e);
      if (!k) return;
      e.preventDefault();
      held.set(e.code || k, k);
      key(k, true);
    };
    const up = (e: globalThis.KeyboardEvent) => {
      const k = held.get(e.code || e.key);
      if (k) held.delete(e.code || e.key), key(k, false);
    };
    addEventListener("keydown", down);
    addEventListener("keyup", up);
    return () => (removeEventListener("keydown", down), removeEventListener("keyup", up), held.forEach((k) => key(k, false)));
  }, [key]);
}

/** While the Orak wants something typed (24 words, a PIN), this computer's number keys are its keys too. */
export function CallTyping({ dev, children }: { dev: Device | null; children: ReactNode }) {
  const soft = drawn(dev), screen = useScreen(dev), key = useCallback((k: string, down: boolean) => void soft?.key(k, down), [soft]);
  useOwnKeys((e) => /^[0-9*#]$/.test(e.key) && e.key, soft ? key : undefined);
  return <p className="desk-pin ck" data-screen={screen}>{children}</p>;
}

export function CallKeys({ dev, hold = "Hold to sign", hang = "Reject", lie, wary, kept }: { dev: Device | null; hold?: string; hang?: string; /** the phone won't sign this one */ lie?: boolean; /** better not: rejecting comes first */ wary?: boolean; /** set by a * pressed before these keys were here. Read when they listen, not when they are drawn: a slow computer has time for a press in between */ kept?: MutableRefObject<boolean> }) {
  const soft = drawn(dev), screen = useScreen(dev);
  const fill = useTransform(dev?.hold ?? ZERO, (v) => `inset(${(100 * (1 - v)).toFixed(1)}% 0 0 0)`);
  const held = useRef(0), early = useRef(false);
  /** A * pressed before the phone shows what it was asked is not lost: it counts as soon as that is there. A # is never kept, because
   *  nobody holds for something they haven't seen. */
  const key = useCallback((k: string, down: boolean) => {
    if (!soft?.key(k, down) && k === "*" && down && soft?.screen === "home") early.current = true;
  }, [soft]);
  useEffect(() => {
    if ((!early.current && !kept?.current) || !soft || (screen !== "review" && screen !== "words" && screen !== "restore")) return;
    early.current = false;
    if (kept) kept.current = false;
    soft.key("*", true);
    soft.key("*", false);
  }, [screen, soft, kept]);
  // whoever still holds a key when these go away has let go of it: nobody else would tell the phone
  useEffect(() => () => void (soft?.key("#", false), soft?.key("*", false)), [soft]);
  // Enter is # while nothing else would take it
  useOwnKeys((e) => (e.key === "#" || e.key === "*" ? e.key : e.key === "Enter" && (document.activeElement ?? document.body) === document.body && "#"), soft ? key : undefined);
  if (!soft)
    return (
      <div className="ck real">
        <p className="ck-row"><span className="ck-cap"><m.i style={{ clipPath: fill }} />#</span><b>{hold} on your {dev?.kind === "phone" ? "phone" : "Orak"}</b></p>
      </div>
    );
  const press = (k: string) => ({
    onPointerDown: (e: React.PointerEvent) => (e.currentTarget.setPointerCapture(e.pointerId), key(k, true)),
    onPointerUp: () => soft.key(k, false),
    onPointerCancel: () => soft.key(k, false),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onKeyDown: (e: KeyboardEvent) => (e.key === " " || e.key === "Enter") && !e.repeat && (e.preventDefault(), key(k, true)),
    onKeyUp: (e: KeyboardEvent) => (e.key === " " || e.key === "Enter") && soft.key(k, false),
    onBlur: () => soft.key(k, false),
    // a screen reader's press has no length: it holds for you, and a second one lets go
    onClick: (e: React.MouseEvent) => {
      if (e.detail) return;
      clearTimeout(held.current);
      if (held.current) return (held.current = 0), soft.key(k, false);
      key(k, true);
      held.current = window.setTimeout(() => ((held.current = 0), soft.key(k, false)), k === "#" ? 1500 : 120);
    },
  });
  return (
    <div className={"ck" + (lie ? " lie" : wary ? " wary" : "")} data-screen={screen}>
      {!lie && <button type="button" className="ck-row ck-sign" aria-description="Hold it down for a second. With a screen reader, press once; press again to stop." {...press("#")}><span className="ck-cap"><m.i style={{ clipPath: fill }} />#</span><b>{hold}</b></button>}
      <button type="button" className="ck-row ck-hang" {...press("*")}><span className="ck-cap">*</span><b>{hang}</b></button>
    </div>
  );
}

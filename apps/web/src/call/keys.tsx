// The two keys that answer a call, as on the phone: # held signs, * rejects. A press goes straight to the firmware, and the fill
// is the firmware's own 1.2 seconds. The computer's own # and * do the same. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { m, motionValue, useTransform } from "motion/react";
import { useEffect, useRef, type KeyboardEvent } from "react";
import { drawn, type Device } from "../orak/device";
import { useScreen } from "../orak/phone/Phone";
import "./call.css";

const ZERO = motionValue(0);
const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "");

export function CallKeys({ dev, hold = "Hold to sign", hang = "Reject", lie, wary }: { dev: Device | null; hold?: string; hang?: string; /** the phone won't sign this one */ lie?: boolean; /** better not: rejecting comes first */ wary?: boolean }) {
  const soft = drawn(dev), screen = useScreen(dev);
  const fill = useTransform(dev?.hold ?? ZERO, (v) => `inset(${(100 * (1 - v)).toFixed(1)}% 0 0 0)`);
  const held = useRef(0);
  useEffect(() => {
    if (!soft) return;
    const go = (down: boolean) => (e: globalThis.KeyboardEvent) => {
      const k = e.key === "Enter" && (document.activeElement ?? document.body) === document.body ? "#" : e.key; // Enter is # while nothing else would take it
      if ((k !== "#" && k !== "*") || typing() || (down && e.repeat)) return;
      e.preventDefault();
      soft.key(k, down);
    };
    const [d, u] = [go(true), go(false)];
    addEventListener("keydown", d);
    addEventListener("keyup", u);
    return () => (removeEventListener("keydown", d), removeEventListener("keyup", u));
  }, [soft]);
  if (!soft)
    return (
      <div className="ck real">
        <p className="ck-row"><span className="ck-cap"><m.i style={{ clipPath: fill }} />#</span><b>{hold} on your Orak</b></p>
      </div>
    );
  const press = (k: string) => ({
    onPointerDown: (e: React.PointerEvent) => (e.currentTarget.setPointerCapture(e.pointerId), soft.key(k, true)),
    onPointerUp: () => soft.key(k, false),
    onPointerCancel: () => soft.key(k, false),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onKeyDown: (e: KeyboardEvent) => (e.key === " " || e.key === "Enter") && !e.repeat && (e.preventDefault(), soft.key(k, true)),
    onKeyUp: (e: KeyboardEvent) => (e.key === " " || e.key === "Enter") && soft.key(k, false),
    onBlur: () => soft.key(k, false),
    // a screen reader's press has no length: it holds for you, and a second one lets go
    onClick: (e: React.MouseEvent) => {
      if (e.detail) return;
      clearTimeout(held.current);
      if (held.current) return (held.current = 0), soft.key(k, false);
      soft.key(k, true);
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

// The room the words need under the phone in a tall window, measured. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

/** How high the words at rest are, so that in a tall window the phone lies above them; with the bar at the foot. */
export function useTall(foot = 106): [(el: HTMLElement | null) => void, room: number] {
  const [room, setRoom] = useState(424), ro = useRef<ResizeObserver>(undefined), box = useRef<HTMLElement>(null);
  const seen = useCallback((el: HTMLElement | null) => {
    ro.current?.disconnect();
    box.current = el;
    if (el) (ro.current = new ResizeObserver(() => setRoom(el.offsetHeight + foot))).observe(el);
  }, [foot]);
  // a line that comes late is measured before it is painted, so that it never lies on the phone; the observer sees the rest
  useLayoutEffect(() => void (box.current && setRoom(box.current.offsetHeight + foot)));
  return [seen, room];
}

/** A phone with its browser's bars, or a small one: the words of a call stand closer (app.css has the same line). */
export const SHORT = "(max-height: 760px)";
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

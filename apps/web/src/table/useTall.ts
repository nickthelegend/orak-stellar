// The room the words need under the phone in a tall window, measured. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useCallback, useRef, useState } from "react";

/** How high the words at rest are, so that in a tall window the phone lies above them; with the bar at the foot. */
export function useTall(foot = 106): [(el: HTMLElement | null) => void, room: number] {
  const [room, setRoom] = useState(424), ro = useRef<ResizeObserver>(undefined);
  const seen = useCallback((el: HTMLElement | null) => {
    ro.current?.disconnect();
    if (el) (ro.current = new ResizeObserver(() => setRoom(el.offsetHeight + foot))).observe(el);
  }, [foot]);
  return [seen, room];
}

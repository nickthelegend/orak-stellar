// The big line of a call, beside the open phone. Most amounts have the size of the page; one that is too long for the room left of the
// phone ("3.3894194 XLM") gets smaller type, as much as it takes. Under the phone it is one line with "You asked for" and the name: one that
// is too long for that is marked, and the styles leave "You asked for" out. Measured, so it holds for every amount, font and window.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useLayoutEffect, useRef, type ReactNode } from "react";

export function Big({ children }: { children: ReactNode }) {
  const at = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const e = at.current!, room = e.parentElement!;
    const fit = () => {
      e.style.setProperty("--fit", "1");
      e.style.setProperty("--fit", String(Math.min(1, room.clientWidth / e.scrollWidth)));
      const last = [...room.querySelectorAll(":scope > :is(b, .slip-two)")].at(-1), two = () => !!last && last.getBoundingClientRect().top >= e.getBoundingClientRect().bottom - 2;
      delete room.dataset.long;
      if (two()) ((room.dataset.long = ""), two() && delete room.dataset.long); // only where it makes one line of two
    };
    fit();
    const o = new ResizeObserver(() => requestAnimationFrame(fit)); // the line's own height changes the room it watches
    o.observe(room);
    return () => o.disconnect();
  }, [children]);
  return <strong ref={at}>{children}</strong>;
}

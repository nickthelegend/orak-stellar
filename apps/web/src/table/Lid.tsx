// The open lid, cut from the table's own picture, with a recorded screen on it. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useRef, useState } from "react";
import { css, square } from "./scene";
import cut from "./lid.json";

/** `cut`: the picture's size and the screen's corners in it, in CSS pixels. It scales to whatever width it is given. */
export function Lid({ picture, lamp, says, chip, className }: { picture?: string; lamp: "ask" | "bad" | "off"; says?: string; chip?: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null), [k, setK] = useState(0);
  useEffect(() => {
    const ro = new ResizeObserver(() => setK(box.current!.clientWidth / cut.w));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);
  return (
    <figure ref={box} className={"lid" + (className ? ` ${className}` : "")} style={{ aspectRatio: `${cut.w} / ${cut.h}` }}>
      {(["off", "ask", "bad"] as const).map((l) => <img key={l} src={`/table/lid-${l}.webp`} alt="" className={l === lamp ? "on" : ""} loading="lazy" />)}
      {picture && k > 0 && <img className="lid-screen" src={picture} alt={says ?? ""} style={{ transform: css(square(cut.screen.map((p) => p.map((v) => v * k)))) }} />}
      {chip && <span className="soft-chip">{chip}</span>}
    </figure>
  );
}

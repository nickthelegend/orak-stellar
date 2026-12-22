// The phone as a picture, before any of its code has loaded. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useLayoutEffect, useRef } from "react";
import { asStill, stillBox, type PoseFor } from "./pose";
import "./phone.css";

export function Still({ pose, shut, className = "" }: { pose: PoseFor; shut?: boolean; className?: string }) {
  const box = useRef<HTMLDivElement>(null), img = useRef<HTMLImageElement>(null);
  useLayoutEffect(() => {
    const place = () => {
      const b = stillBox(asStill(pose(box.current!.clientWidth, box.current!.clientHeight), !!shut));
      Object.assign(img.current!.style, { left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` });
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, [pose, shut]);
  return <div ref={box} className={`phone ${className}`}><img ref={img} className="phone-still" src={`/orak/phone-${shut ? "shut" : "open"}.webp`} alt="" draggable={false} /></div>;
}

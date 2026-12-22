// The software Orak on the 3D render: the firmware's live 320x480 frame buffer drawn exactly over the render's black
// screen, and a finger (pointer, touch or Space) that presses the firmware's own buttons.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { HOLD_SCREENS, PANEL, type SoftDevice } from "./engine";
import "./orak.css";

const idle = () => () => {};
export const useScreen = (dev: SoftDevice | null) => useSyncExternalStore(dev?.subscribe ?? idle, () => dev?.screen ?? "boot");

const SAYS: Record<string, string> = {
  boot: "starting", home: "home, waiting", review: "a request to review", signing: "signing", signed: "signed",
  rejected: "rejected", refused: "won't sign", restore: "restore keys", words: "24 new backup words", no_keys: "no keys yet",
};

export function OrakDevice({ dev, className = "", describe, note, still, away }: {
  dev: SoftDevice | null; className?: string; describe?: string; note?: ReactNode; still?: boolean; /** nobody asked it: shown dimmed */ away?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const screen = useScreen(dev);
  const [down, setDown] = useState(false);
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d", { alpha: false });
    if (!dev || !ctx) return;
    return dev.onPaint((px) => ctx.putImageData(new ImageData(px, 320, 480), 0, 0));
  }, [dev]);
  useEffect(() => () => dev?.release(), [dev]);

  const at = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * 320, ((e.clientY - r.top) / r.height) * 480] as const;
  };
  const up = () => {
    setDown(false);
    dev?.release();
  };
  return (
    <figure className={`orak ${away ? "away " : ""}${className}`}>
      <div className="orak-body">
        <img src="/art/orak-front.webp" alt="" width={944} height={1384} draggable={false} />
        <canvas
          ref={canvas}
          width={320}
          height={480}
          className={"orak-glass" + (down ? " down" : "")}
          role="img"
          tabIndex={still ? -1 : 0}
          aria-label={`Software Orak, not the hardware. On its screen: ${describe ?? SAYS[screen]}. Hold Space to approve, Escape to reject.`}
          onPointerDown={(e) => {
            if (!dev || still || !e.isPrimary || e.button) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            setDown(true);
            const [x, y] = at(e);
            dev.press({ x, y });
          }}
          onPointerMove={(e) => {
            if (!down || !dev) return;
            const [x, y] = at(e);
            dev.press({ x, y });
          }}
          onPointerUp={up}
          onPointerCancel={up}
          onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            if (!dev || still) return;
            if (e.key === " " || e.key === "Enter") {
              e.preventDefault();
              if (e.repeat) return;
              if (HOLD_SCREENS.includes(dev.screen)) dev.press(PANEL.hold);
              else void dev.dismiss();
            } else if (e.key === "Escape" && HOLD_SCREENS.includes(dev.screen)) void dev.tap(PANEL.reject);
          }}
          onKeyUp={(e) => (e.key === " " || e.key === "Enter") && dev?.release()}
          onBlur={() => dev?.release()}
        />
        {!dev && <span className="orak-boot" aria-live="polite">Starting the Orak…</span>}
      </div>
      <figcaption>
        {away && <strong>The Orak was never asked.</strong>}
        <b>Software Orak, for trying it.</b> {note ?? "Not the hardware: its test keys live in this browser."}
      </figcaption>
    </figure>
  );
}

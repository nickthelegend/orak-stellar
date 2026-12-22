// The Orak: one flip phone, used on every screen where the device appears. The model is drawn in 3D; the page lays its own
// live screen and twelve keys exactly over it, so fingers, the computer's number keys and screen readers all reach the
// real firmware. Until the model has loaded, and where there is no WebGL, a still of the same model stands in and
// everything still works. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { animate, useReducedMotion } from "motion/react";
import { HOLD_SCREENS, PANEL, type SoftDevice } from "../engine";
import { KEYS, KEY_AT, SCREEN_AT, asStill, lies, onto, project, projectStill, stillBox, type Key, type PoseFor, type V3 } from "./pose";
import { Rig, type Light } from "./rig";
import "./phone.css";

const loadScene = () => import("./Scene");
const Scene = lazy(loadScene);
const idle = () => () => {};
export const useScreen = (dev: SoftDevice | null) => useSyncExternalStore(dev?.subscribe ?? idle, () => dev?.screen ?? "boot");

const SAYS: Record<string, string> = {
  boot: "starting", home: "home, waiting", review: "a request to review", signing: "signing", signed: "signed",
  rejected: "rejected", refused: "won't sign", restore: "restore keys", words: "24 new backup words", no_keys: "no keys yet",
};
let webgl: boolean | undefined;
/** Asked once, and quietly: a browser without WebGL 2 gets the still. */
const hasWebGL = () => {
  if (webgl === undefined) {
    const gl = document.createElement("canvas").getContext("webgl2");
    webgl = !!gl;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    if (webgl) void loadScene().catch(() => {}); // Suspense reports it if it matters
  }
  return webgl;
};
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

export interface PhoneProps {
  dev: SoftDevice | null;
  /** folded shut: its screen and keys are out of reach */
  shut?: boolean;
  /** where it stands, open and shut. Keep these stable: a new function is a new place to go */
  open: PoseFor;
  closed: PoseFor;
  light?: Light;
  /** the page's colour behind it, which its frosted case shows */
  ground?: string;
  /** what the request on its review screen says */
  describe?: string;
  /** a digit, or `*` or `#` when the phone isn't waiting for them: from its keypad or the computer's keyboard */
  onDigit?: (d: string) => void;
  onOpen?: () => void;
  /** the model is on screen, or never will be */
  onSettled?: () => void;
  className?: string;
}

export function Phone({ dev, shut = false, open, closed, light = "idle", ground = "#0b231d", describe, onDigit, onOpen, onSettled, className = "" }: PhoneProps) {
  const box = useRef<HTMLDivElement>(null);
  const glass = useRef<HTMLCanvasElement>(null);
  const still = useRef<HTMLImageElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const keyEls = useRef<Partial<Record<Key, HTMLButtonElement | null>>>({});
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [mode, setMode] = useState<"still" | "loading" | "live">(() => (hasWebGL() ? "loading" : "still"));
  const rig = useMemo(() => new Rig(), []);
  const calm = !!useReducedMotion();
  const screen = useScreen(dev);
  const live = mode === "live";

  // the firmware's frame buffer, on the page's canvas and on the model's glass
  const paints = useRef(new Set<() => void>());
  const onPaint = useCallback((f: () => void) => {
    paints.current.add(f);
    f();
    return () => void paints.current.delete(f);
  }, []);
  useEffect(() => {
    setCanvas(glass.current);
    const ctx = glass.current?.getContext("2d", { alpha: false });
    if (!dev || !ctx) return;
    return dev.onPaint((px) => {
      ctx.putImageData(new ImageData(px, 320, 480), 0, 0);
      for (const f of paints.current) f();
    });
  }, [dev]);
  useEffect(() => () => dev?.release(), [dev]);
  const settled = useRef(onSettled);
  settled.current = onSettled;
  useEffect(() => void (mode !== "loading" && settled.current?.()), [mode]);

  // where it stands
  const pose = shut ? closed : open;
  useLayoutEffect(() => {
    const el = box.current!;
    let seen = 0;
    const place = (jump: boolean) => {
      const { clientWidth: w, clientHeight: h } = el;
      if (!w || !h) return;
      rig.w = w;
      rig.h = h;
      const p = pose(w, h);
      rig.go(live ? p : asStill(p, shut), jump || calm || !live);
    };
    place(false);
    const ro = new ResizeObserver(() => (seen++ ? place(true) : undefined));
    ro.observe(el);
    return () => ro.disconnect();
  }, [rig, pose, calm, live, shut]);
  // the page's screen and keys follow it
  useLayoutEffect(() => {
    let q = 0;
    const lay = () => {
      q = 0;
      const p = rig.pose(), g = glass.current, out = p.fold > 110;
      if (!g || !rig.w) return;
      const at = (v: V3, half: "top" | "bottom") => (live ? project(p, rig.h, rig.w, v, half) : projectStill(p, v, half));
      const set = (el: HTMLElement, m: string | null) => {
        el.style.visibility = m ? "" : "hidden";
        if (m) el.style.transform = m;
      };
      set(g, out ? null : onto(320, 480, SCREEN_AT.map((v) => at(v, "top"))));
      for (const k of KEYS) {
        const el = keyEls.current[k];
        if (el) set(el, out ? null : onto(60, 60, KEY_AT(k).map((v) => at(v, "bottom"))));
      }
      const l = lies(p, rig.h, rig.w), W = l.width * 1.9, H = l.length * 1.22;
      Object.assign(shade.current!.style, { width: `${W}px`, height: `${H}px`, transform: `translate(${l.x - W / 2 + l.width * 0.16}px, ${l.y - H / 2 + l.width * 0.3}px) rotate(${l.tilt}rad)` });
      if (still.current) {
        const b = stillBox(p);
        Object.assign(still.current.style, { left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` });
      }
    };
    lay();
    const off = rig.onChange(() => (q ||= requestAnimationFrame(lay)));
    return () => (off(), cancelAnimationFrame(q));
  }, [rig, live]);

  // the lights in the case
  useEffect(() => {
    const [o, r] = { idle: [1, 1], ask: [1.4, 1], ok: [1.25, 0.25], bad: [0.12, 2.4] }[light];
    if (calm) return void (rig.orange.jump(o), rig.red.jump(r));
    const a = light === "ask" ? animate(rig.orange, [0.7, o], { duration: 0.9, repeat: Infinity, repeatType: "mirror", ease: "easeInOut" }) : animate(rig.orange, o, { duration: 0.35 });
    const b = light === "bad" ? animate(rig.red, [0.2, 3, 0.6, r], { duration: 0.9 }) : animate(rig.red, r, { duration: 0.35 });
    return () => (a.stop(), b.stop());
  }, [light, rig, calm]);

  // it turns a little after the mouse, and stands still under a finger
  const [touching, setTouching] = useState(false);
  useEffect(() => {
    if (calm || !live || touching || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const move = (e: PointerEvent) => {
      if (e.buttons) return;
      const r = box.current!.getBoundingClientRect();
      rig.lean(Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / innerWidth)) * 9, Math.max(-1, Math.min(1, (e.clientY - r.top - r.height / 2) / innerHeight)) * 5);
    };
    addEventListener("pointermove", move, { passive: true });
    return () => removeEventListener("pointermove", move);
  }, [rig, calm, live, touching]);

  // the keys. `#` holds the button the firmware is showing, `*` is Reject; digits belong to the page
  const now = useRef({ dev, shut, onDigit, calm });
  now.current = { dev, shut, onDigit, calm };
  const key = useCallback(
    (k: Key, down: boolean) => {
      const { dev, shut, onDigit, calm } = now.current;
      if (!shut || !down) rig.press(k, down, calm);
      if (k === "#") {
        if (!down) dev?.release();
        else if (dev && !shut && HOLD_SCREENS.includes(dev.screen)) dev.press(PANEL.hold);
        else onDigit?.(k);
      } else if (down && k === "*" && dev && HOLD_SCREENS.includes(dev.screen)) void (shut || dev.tap(PANEL.reject));
      else if (down) onDigit?.(k);
    },
    [rig],
  );
  useEffect(() => {
    const held = new Map<string, Key>();
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || typing(e.target) || !(KEYS as readonly string[]).includes(e.key)) return;
      held.set(e.code, e.key as Key);
      key(e.key as Key, true);
    };
    const up = (e: KeyboardEvent) => {
      const k = held.get(e.code); // by the key itself: Shift may be up before 3 is, and `#` must still let go
      if (k) key(k, false), held.delete(e.code);
    };
    const drop = () => (held.forEach((k) => key(k, false)), held.clear());
    addEventListener("keydown", down);
    addEventListener("keyup", up);
    addEventListener("blur", drop);
    return () => (drop(), removeEventListener("keydown", down), removeEventListener("keyup", up), removeEventListener("blur", drop));
  }, [key]);

  const spot = (e: React.PointerEvent) => ({ x: Math.max(0, Math.min(319, e.nativeEvent.offsetX)), y: Math.max(0, Math.min(479, e.nativeEvent.offsetY)) });
  const lift = () => {
    setTouching(false);
    dev?.release();
  };
  return (
    <div ref={box} className={`phone ${mode} ${className}`} data-shut={shut || undefined}>
      <div ref={shade} className="phone-shade" aria-hidden="true" />
      {!live && <img ref={still} className="phone-still" src={`/orak/phone-${shut ? "shut" : "open"}.webp`} alt="" draggable={false} />}
      {mode !== "still" && canvas && (
        <Suspense fallback={null}>
          <Scene rig={rig} glass={canvas} onPaint={onPaint} ground={ground} onReady={() => setMode("live")} onLost={() => setMode("still")} />
        </Suspense>
      )}
      <canvas
        ref={glass}
        width={320}
        height={480}
        className={"orak-glass" + (touching ? " down" : "")}
        role="img"
        tabIndex={shut ? -1 : 0}
        aria-label={shut ? "Software Orak, not the hardware. Folded shut." : `Software Orak, not the hardware. On its screen: ${(screen === "review" && describe) || SAYS[screen]}. Hold Space to approve, Escape to reject.`}
        onPointerDown={(e) => {
          if (!dev || !e.isPrimary || e.button) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setTouching(true);
          dev.press(spot(e));
        }}
        onPointerMove={(e) => touching && dev?.press(spot(e))}
        onPointerUp={lift}
        onPointerCancel={lift}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (!dev || (e.key !== " " && e.key !== "Enter" && e.key !== "Escape")) return;
          e.preventDefault();
          if (e.repeat) return;
          if (e.key === "Escape") return void (HOLD_SCREENS.includes(dev.screen) && dev.tap(PANEL.reject));
          if (HOLD_SCREENS.includes(dev.screen)) dev.press(PANEL.hold);
          else void dev.dismiss();
        }}
        onKeyUp={(e) => (e.key === " " || e.key === "Enter") && dev?.release()}
        onBlur={() => dev?.release()}
      />
      <div role="group" aria-label="Keypad">
        {KEYS.map((k) => (
          <button
            key={k}
            ref={(el) => void (keyEls.current[k] = el)}
            type="button"
            className="phone-key"
            tabIndex={-1}
            aria-label={k === "#" ? "Hash: hold to sign" : k === "*" ? "Star: reject" : k}
            onPointerDown={(e) => {
              if (e.button) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              setTouching(true);
              key(k, true);
            }}
            onPointerUp={() => (setTouching(false), key(k, false))}
            onPointerCancel={() => (setTouching(false), key(k, false))}
            onContextMenu={(e) => e.preventDefault()}
          />
        ))}
      </div>
      {shut && onOpen && <button type="button" className="phone-lid" aria-label="Open the Orak" onClick={onOpen} />}
      <span className="soft-chip">Software</span>
    </div>
  );
}

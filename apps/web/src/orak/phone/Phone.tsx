// The Orak: one flip phone, used on every screen where the device appears. The model is drawn in 3D; the page lays its own
// live screen and twelve keys exactly over it, so fingers, the computer's number keys and screen readers all reach the
// real firmware. Until the model has loaded, and where there is no WebGL, a still of the same model stands in and
// everything still works. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { animate, useReducedMotion } from "motion/react";
import { drawn, type Device } from "../device";
import { KEYS, KEY_AT, SCREEN_AT, asStill, onto, outline, project, projectStill, stillBox, under, type Key, type PoseFor, type V3 } from "./pose";
import type { KeysAt } from "./Keys";
import { Rig, type Light } from "./rig";
import "./phone.css";

const loadScene = () => import("./Scene");
const Scene = lazy(loadScene);
const idle = () => () => {};
export const useScreen = (dev: Device | null) => useSyncExternalStore(dev?.subscribe ?? idle, () => dev?.screen ?? "boot");

const SAYS: Record<string, string> = {
  boot: "starting", home: "home, waiting", review: "a request to review", signing: "signing", signed: "signed",
  rejected: "rejected", refused: "won't sign", restore: "restore keys", words: "24 new backup words", no_keys: "no keys yet, and a button for your 24 words",
  entry: "type your 24 words, on its keys", pin: "type your PIN, on its keys", pin_menu: "the PIN, and what to do with it", wiped: "keys erased, and a button for your 24 words",
  pin_power: "it went off, and tests its power before the next PIN",
};
let webgl: boolean | undefined;
/** Asked once, and quietly: a browser without WebGL 2, or one that would draw it on the processor, gets the still. */
const hasWebGL = () => {
  if (webgl === undefined) {
    const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    // some browsers draw on the processor without saying so, a second or more for each frame; the name gives it away
    const as = gl?.getExtension("WEBGL_debug_renderer_info");
    webgl = !!gl && !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(String(gl.getParameter(as ? as.UNMASKED_RENDERER_WEBGL : gl.RENDERER)));
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    if (webgl) void loadScene().catch(() => {}); // Suspense reports it if it matters
  }
  return webgl;
};
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

export interface PhoneProps {
  dev: Device | null;
  /** no firmware here: a recorded picture of its screen instead (an address), or none for a phone that is switched off */
  picture?: string;
  /** you can turn it in your hand */
  turn?: boolean;
  /** it has a USB cable, plugged in or not */
  cable?: "in" | "out";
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
  /** a key the firmware had no use for: from the phone's keypad or the computer's keyboard */
  onDigit?: (d: string) => void;
  onOpen?: () => void;
  /** the model is on screen, or never will be */
  onSettled?: () => void;
  /** the account's two keys, in the same scene. Without WebGL the page shows pictures of them in the same place */
  keys?: KeysAt;
  /** says what this phone is, at the lid's shoulder. It never leaves the page without one */
  chip?: string;
  /** "under": on a phone, folded, there is no room at either side */
  chipSide?: "left" | "right" | "under";
  /** the page's words end here, in pixels from the top of its box: no part of the phone stands higher */
  below?: number;
  /** things that keep their place beside the phone: `pin(x, y, z, half)` puts an element's corner on that point of it, in
   *  millimetres, and `--mm` is how large a millimetre is */
  children?: ReactNode;
  className?: string;
}

const WARNING = 236; // how wide the line about words is, in phone.css

export const pin = (x: number, y: number, z: number, half: "top" | "bottom") => ({ "data-pin": `${x},${y},${z},${half}` });

export function Phone({ dev: orak, picture, turn, cable, shut = false, open, closed, light = "idle", ground = "#0b231d", describe, onDigit, onOpen, onSettled, chip = "Software", chipSide = "right", below = 0, keys, children, className = "" }: PhoneProps) {
  const box = useRef<HTMLDivElement>(null);
  const glass = useRef<HTMLCanvasElement>(null);
  const still = useRef<HTMLImageElement>(null);
  const tag = useRef<HTMLSpanElement>(null);
  const keyEls = useRef<Partial<Record<Key, HTMLButtonElement | null>>>({});
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [mode, setMode] = useState<"still" | "loading" | "live">(() => (hasWebGL() ? "loading" : "still"));
  const rig = useMemo(() => new Rig(), []);
  const calm = !!useReducedMotion();
  const dev = drawn(orak); // a real one keeps its screen to itself
  const screen = useScreen(dev);
  const live = mode === "live";
  const words = !!dev && !shut && (screen === "entry" || screen === "restore"); // somebody is typing 24 words, in a browser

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
  useEffect(() => {
    const ctx = glass.current?.getContext("2d", { alpha: false });
    if (dev || !ctx) return;
    const show = (img?: HTMLImageElement) => {
      ctx.fillStyle = "#07080a";
      ctx.fillRect(0, 0, 320, 480);
      if (img) ctx.drawImage(img, 0, 0, 320, 480);
      for (const f of paints.current) f();
    };
    if (!picture) return show();
    const img = new Image();
    img.onload = () => show(img);
    img.src = picture;
    return () => void (img.onload = null);
  }, [dev, picture]);
  useEffect(() => {
    const to = cable === "in" ? 0 : 1;
    if (calm || !live) return rig.plug.jump(to);
    const a = animate(rig.plug, to, { type: "spring", stiffness: 70, damping: 15 });
    return () => a.stop();
  }, [rig, cable, calm, live]);
  useEffect(() => () => (dev?.touch(), void dev?.key("#", false)), [dev, shut]); // folding it shut lets go of it too
  const settled = useRef(onSettled);
  settled.current = onSettled;
  useEffect(() => void (mode !== "loading" && settled.current?.()), [mode]);

  // where it stands
  const pose = shut ? closed : open, wired = !!cable;
  useLayoutEffect(() => {
    const el = box.current!;
    const place = (jump: boolean) => {
      const { clientWidth: w, clientHeight: h } = el;
      if (!w || !h) return;
      rig.w = w;
      rig.h = h;
      const as = pose(w, h), p = live ? as : asStill(as, shut, dev ? undefined : { w, h: wired && w > 1024 ? h * 0.66 : h });
      rig.go(below ? under(p, below, h, w, live) : p, jump || calm || !live || wired);
    };
    place(false);
    // its first report counts too: the window may have changed since the line above
    const ro = new ResizeObserver(() => (el.clientWidth !== rig.w || el.clientHeight !== rig.h ? place(true) : undefined));
    ro.observe(el);
    return () => ro.disconnect();
  }, [rig, pose, below, calm, live, shut, wired, !dev]);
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
      box.current!.style.setProperty("--mm", p.s.toFixed(3));
      box.current!.dataset.outline = JSON.stringify(outline(p, rig.h, rig.w, live).map((q) => q.map((c) => c.map(Math.round)))); // the tests look for words on top of it
      for (const el of box.current!.querySelectorAll<HTMLElement>("[data-pin]")) {
        const [x, y, z, half] = el.dataset.pin!.split(","), [px, py] = at([+x, +y, +z], half as "top" | "bottom");
        el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
      }
      if (tag.current) {
        const right = chipSide !== "left";
        let [x, y] = at([right ? 44 : -44, 74, 0], "top");
        const hinge = words && x + WARNING > rig.w - 6; // no room beside it for a longer line: over the hinge, between its screen and its keys
        tag.current.toggleAttribute("data-hinge", hinge);
        const { offsetWidth: cw, offsetHeight: ch } = tag.current, low = chipSide === "under" && out && rig.w <= 1024;
        if (!right) x -= cw;
        y -= ch / 2;
        if (hinge) {
          const [hx, hy] = at([0, 0, 0], "top");
          x = Math.max(6, Math.min(rig.w - cw - 6, hx - cw / 2));
          y = hy - ch / 2;
        } else if (low) {
          const ends = [-26, 26].map((a) => at([a, -138, -8], "bottom")); // the strap's tab sticks out at one end
          x = (ends[0][0] + ends[1][0] - cw) / 2;
          y = Math.max(ends[0][1], ends[1][1]) + 12;
        } else if (x + cw > rig.w - 6 || x < 6) { // no room beside the lid: over its corner
          const over = [-38, 38].flatMap((a) => [at([a, 124, 0], "top"), at([a, -4, 0], "top")]);
          x = rig.w - cw - 16;
          y = Math.min(...over.map((v) => v[1])) - (chipSide === "under" ? ch / 2 : ch + 6); // on /try it is stuck to the corner itself, clear of the words above
        }
        tag.current.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      }
      if (still.current) {
        const b = stillBox(p);
        Object.assign(still.current.style, { left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` });
      }
    };
    lay();
    const off = rig.onChange(() => (q ||= requestAnimationFrame(lay)));
    return () => (off(), cancelAnimationFrame(q));
  }, [rig, live, dev, children, chip, chipSide, words]);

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
    if (turn || calm || !live || touching || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const move = (e: PointerEvent) => {
      if (e.buttons) return;
      const r = box.current!.getBoundingClientRect();
      rig.lean(Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / innerWidth)) * 9, Math.max(-1, Math.min(1, (e.clientY - r.top - r.height / 2) / innerHeight)) * 5);
    };
    addEventListener("pointermove", move, { passive: true });
    return () => removeEventListener("pointermove", move);
  }, [rig, turn, calm, live, touching]);

  // the keys go to the firmware; what it has no use for (or can't hear, folded shut) is the page's
  const now = useRef({ dev, shut, onDigit, calm });
  now.current = { dev, shut, onDigit, calm };
  const key = useCallback(
    (k: Key, down: boolean) => {
      const { dev, shut, onDigit, calm } = now.current;
      if (!shut || !down) rig.press(k, down, calm);
      const heard = !(shut && down) && dev?.key(k, down);
      if (down && !heard) onDigit?.(k);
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

  const from = useRef({ x: 0, y: 0, yaw: 0, tip: 0 });
  const swing = (yaw: number, tip: number) => {
    const y = Math.max(-78, Math.min(78, yaw)), t = Math.max(-34, Math.min(40, tip));
    from.current = { ...from.current, yaw: y, tip: t };
    if (calm) rig.leanX.jump(y), rig.leanY.jump(t);
    else rig.lean(y, t, true);
  };
  const spot = (e: React.PointerEvent) => ({ x: Math.max(0, Math.min(319, e.nativeEvent.offsetX)), y: Math.max(0, Math.min(479, e.nativeEvent.offsetY)) });
  const lift = () => {
    setTouching(false);
    dev?.touch();
  };
  return (
    <div ref={box} className={`phone ${mode} ${className}`} data-shut={shut || undefined}>
      {!live && <img ref={still} className="phone-still" src={`/orak/phone-${shut ? "shut" : "open"}.webp`} alt="" draggable={false} />}
      {mode !== "still" && canvas && (
        <Suspense fallback={null}>
          <Scene rig={rig} cable={wired ? open(innerWidth, innerHeight).fold : undefined} glass={canvas} onPaint={onPaint} ground={ground} keys={keys} onReady={() => setMode("live")} onLost={() => setMode("still")} />
        </Suspense>
      )}
      <canvas
        ref={glass}
        width={320}
        height={480}
        className={"orak-glass" + (touching ? " down" : "")}
        role="img"
        tabIndex={shut || !dev ? -1 : 0}
        aria-label={!dev ? `${chip}: an Orak${picture && describe ? `, on its screen: ${describe}` : shut ? ", folded shut" : ""}` : shut ? "Software Orak, not the hardware. Folded shut." : `Software Orak, not the hardware. On its screen: ${(screen === "review" && describe) || SAYS[screen]}. Hold Space to approve, Escape to reject.`}
        onPointerDown={(e) => {
          if (!dev || !e.isPrimary || e.button) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setTouching(true);
          dev.touch(spot(e));
        }}
        onPointerMove={(e) => touching && dev?.touch(spot(e))}
        onPointerUp={lift}
        onPointerCancel={lift}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key !== " " && e.key !== "Enter" && e.key !== "Escape") return;
          e.preventDefault();
          if (!e.repeat) dev?.key(e.key === "Escape" ? "*" : "#", true);
        }}
        onKeyUp={(e) => (e.key === " " || e.key === "Enter") && dev?.key("#", false)}
        onBlur={() => (dev?.touch(), dev?.key("#", false))}
      />
      {dev && <div role="group" aria-label="Keypad">
        {KEYS.map((k) => (
          <button
            key={k}
            ref={(el) => void (keyEls.current[k] = el)}
            type="button"
            className="phone-key"
            tabIndex={-1}
            aria-label={k === "#" ? "Hash: hold to sign" : k === "*" ? "Star: back, or reject" : k}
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
      </div>}
      {turn && live && (
        <button
          type="button"
          className="phone-turn"
          aria-label="Turn the phone: drag it, or use the arrow keys"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            from.current = { x: e.clientX, y: e.clientY, yaw: rig.leanX.get(), tip: rig.leanY.get() };
            setTouching(true);
          }}
          onPointerMove={(e) => {
            if (!touching) return;
            const f = from.current, yaw = f.yaw + (e.clientX - f.x) * 0.32, tip = f.tip + (e.clientY - f.y) * 0.2;
            from.current = { ...f, x: e.clientX, y: e.clientY };
            swing(yaw, tip);
          }}
          onPointerUp={() => setTouching(false)}
          onPointerCancel={() => setTouching(false)}
          onDoubleClick={() => swing(0, 0)}
          onKeyDown={(e) => {
            const by = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[e.key];
            if (by) e.preventDefault(), swing(from.current.yaw + by[0], from.current.tip + by[1]);
          }}
        />
      )}
      {shut && onOpen && <button type="button" className="phone-lid" aria-label="Open the Orak" onClick={onOpen} />}
      {children}
      <span ref={tag} className={words ? "soft-chip words" : "soft-chip"}>{chip}{words && <b role="note">Test words only. Never type a real wallet’s words into a website.</b>}</span>
    </div>
  );
}

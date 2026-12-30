// The table with the Orak on it, as a page's ground. It lies shut; when money calls, its lamps ring; picked up, it flips open and
// its screen is the live firmware, large enough to read. One canvas, behind everything else on the page.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { animate, useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import type { SoftDevice } from "../orak/engine";
import { LAST, TableScene, css, fit, inverse, restAt, screenAt, square, stillAt, type Fit, type Light, type Room } from "./scene";
import { play, setSound, useSound } from "./sound";
import "./table.css";

export interface Call {
  at: "still" | "ringing" | "open";
  /** what the lamps say: somebody asks, something is wrong, or nothing */
  lamp?: "ask" | "bad" | "off";
  /** it is over, and only shown again: nothing steps back for it */
  past?: boolean;
  /** whose screen it shows. Without one, `picture`: a recorded screen */
  dev?: SoftDevice | null;
  picture?: string;
  /** what the screen says, for somebody who can't see it */
  says?: string;
  /** how it ended: it says yes or no before it folds */
  end?: "yes" | "no" | null;
  /** what the phone is: `DEMO`, `RENDER` or `YOURS` */
  chip?: string;
  /** what the words need above and below the phone, in a tall window */
  room?: Room;
}
/** Is this the real phone? No: the Orak in this browser, only a picture beside the real one in your hand, or the software on your own phone. */
export const DEMO = "Software demo", RENDER = "Render", YOURS = "Software, on your phone";
/** Two short bursts and a pause, as phones ring. 0..1 */
const RING = 2.1, NIGHT = [0, 0, 0, 255];
const burst = (t: number, from: number) => (t > from && t < from + 0.36 ? Math.sin((Math.PI * (t - from)) / 0.36) ** 0.7 : 0);
export const ringing = (s: number) => Math.max(burst(s % RING, 0.05), burst(s % RING, 0.52));

/** The bell, on or off. */
function Bell() {
  const on = useSound();
  return (
    <button type="button" className="bell" aria-label="Sound" aria-pressed={on} title={on ? "Sound on" : "Sound off"} onClick={() => setSound(!on)}>
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 7.8v4.4h2.8L9.6 15.6V4.4L5.8 7.8z" />
        {on ? <path d="M12.6 7.4a3.8 3.8 0 0 1 0 5.2M14.9 5.2a6.9 6.9 0 0 1 0 9.6" /> : <path d="M13 8l4 4M17 8l-4 4" />}
      </svg>
    </button>
  );
}

/** `bell`: it can ring here. */
export function Table({ call, className, children, bell, onPick, onOpen, onShown }: { call: Call; className?: string; children?: ReactNode; bell?: boolean; /** a press on the shut phone */ onPick?: () => void; onOpen?: () => void; /** its first picture is there, or won't be */ onShown?: () => void }) {
  const room = call.room;
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), plain = useRef<HTMLCanvasElement>(null);
  const scene = useRef<TableScene | null>(null), wake = useRef(() => {});
  const [flat, setFlat] = useState(false); // no WebGL: a picture, and the screen laid over it
  const [place, setPlace] = useState<Fit>(() => fit(innerWidth, innerHeight, room));
  const still = !!useReducedMotion();
  const now = useRef(call), roomy = useRef(room), opened = useRef(onOpen), shown = useRef(onShown), since = useRef(0), born = useRef(performance.now());
  now.current = call;
  roomy.current = room;
  opened.current = onOpen;
  shown.current = onShown;

  useLayoutEffect(() => {
    const el = box.current!;
    let s: TableScene;
    try {
      s = scene.current = new TableScene(canvas.current!);
      s.make(roomy.current, false);
    } catch {
      setFlat(true);
      const ro = new ResizeObserver(() => setPlace(fit(el.clientWidth, el.clientHeight, roomy.current)));
      ro.observe(el);
      return () => ro.disconnect();
    }
    let raf = 0, dirty = true, last = "", before = 0;
    const turn = () => {
      const c = now.current, t = performance.now() / 1000 - since.current, l = s.light;
      const env = c.at === "ringing" && !still ? ringing(t) : 0;
      const on = c.lamp === "off" || !c.lamp ? 0 : c.at === "ringing" ? (still ? 0.6 : 0.1 + 0.85 * env) : c.at === "open" ? 0.4 : 0;
      const want: Light = { amber: c.lamp === "ask" ? on : 0, red: c.lamp === "bad" ? on * 1.5 : 0, day: c.at === "still" ? 1.2 : c.at === "ringing" ? 1 : 1.25, buzz: env > 0.25 ? 1.1 * Math.sin(t * 190) : 0 };
      // by the clock, not by the frame: a slow computer sees the lamps go out as fast as any
      const clock = performance.now() / 1000, secs = Math.min(0.5, clock - before), near = (rate: number) => (still ? 1 : 1 - Math.exp(-rate * secs)), k = near(c.at === "ringing" ? 36 : 5.6);
      s.settle(secs);
      before = clock;
      l.amber += (want.amber - l.amber) * k;
      l.red += (want.red - l.red) * k;
      l.day += (want.day - l.day) * near(4.4);
      l.buzz = want.buzz;
      const sig = [l.amber, l.red, l.day].map((v) => v.toFixed(3)).join() + l.buzz.toFixed(1) + s.frame.toFixed(3) + s.awake.toFixed(2) + s.fit.rest.y.toFixed(1);
      if (dirty || sig !== last) {
        if (s.draw() && !canvas.current?.classList.contains("drawn")) canvas.current?.classList.add("drawn"), shown.current?.();
        dirty = false;
        last = sig;
        raf = requestAnimationFrame(turn);
      } else raf = c.at === "ringing" ? requestAnimationFrame(turn) : 0;
    };
    wake.current = () => {
      dirty = true;
      if (!raf) raf = requestAnimationFrame(turn);
    };
    s.onPicture = wake.current;
    const size = () => {
      s.resize(el.clientWidth, el.clientHeight, Math.min(2, devicePixelRatio || 1));
      setPlace(fit(el.clientWidth, el.clientHeight, roomy.current));
      void s.load(now.current.at === "open" ? "open" : "shut").catch(() => setFlat(true));
      wake.current();
    };
    const ro = new ResizeObserver(size);
    ro.observe(el);
    size();
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
      s.stop();
      scene.current = null;
    };
  }, [still]);

  // before the words are painted. It makes way for them at once, and takes its place back slowly; the first words have only just been measured
  const had = useRef(room);
  useLayoutEffect(() => {
    const s = scene.current, el = box.current!, more = !!room && [0, 1].some((i) => (room[i] ?? 0) > (had.current?.[i] ?? 0));
    had.current = room;
    if (s) s.make(room, !still && !more && performance.now() - born.current > 1500), wake.current();
    setPlace(fit(el.clientWidth, el.clientHeight, room));
  }, [room?.[0], room?.[1], room?.[2], still]);

  // until its lid stands open nobody has read what it asks, and it takes no yes (SoftDevice)
  const lid = useRef(false), stands = (open: boolean) => ((lid.current = open), box.current?.setAttribute("data-lid", open ? "open" : "shut"));
  useLayoutEffect(() => {
    const d = call.dev;
    if (d) d.lid = lid;
    return () => void (d?.lid === lid && (d.lid = undefined));
  }, [call.dev]);

  // shut, ringing, picked up
  useEffect(() => {
    const s = scene.current;
    since.current = performance.now() / 1000;
    wake.current();
    stands(false);
    if (!s) return void (call.at === "open" && (stands(true), opened.current?.()));
    let off = false, a: { stop(): void } | undefined, b: { stop(): void } | undefined;
    const go = async () => {
      const ready = () => call.at === "ringing" && void s.load("move").catch(() => {});
      if (call.at === "ringing" && !s.frame) return ready(); // else it folds first: the next call came before it was shut
      const to = call.at === "open" ? LAST : 0;
      if (s.frame !== to) await Promise.race([s.load(still ? (to ? "open" : "shut") : "move").catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
      if (off) return;
      const done = () => {
        s.rest();
        ready();
        if (to) stands(true), opened.current?.();
      };
      const seen = (v: number) => ((s.awake = v), wake.current());
      if (still || s.frame === to) {
        s.frame = to;
        seen(to ? 1 : 0);
        return done();
      }
      a = animate(s.frame, to, { duration: to ? 1.05 : 0.7, ease: "linear", onUpdate: (v) => ((s.frame = v), wake.current()), onComplete: done });
      b = animate(s.awake, to ? 1 : 0, { duration: to ? 0.3 : 0.12, delay: to ? 0.62 : 0, onUpdate: seen });
    };
    void go();
    return () => {
      off = true;
      a?.stop();
      b?.stop();
    };
  }, [call.at, still, flat]);
  useEffect(() => wake.current(), [call.lamp]);
  useEffect(() => void (flat && shown.current?.()), [flat]);
  // a phone browser's own bar takes the page's colour
  useEffect(() => {
    const bar = document.querySelector<HTMLMetaElement>("meta[name=theme-color]"), day = bar?.content;
    if (bar) bar.content = "#0a1c17";
    return () => void (bar && day && (bar.content = day));
  }, []);

  // what it sounds like, when that is switched on
  const loud = useSound(), was = useRef(call.at);
  useEffect(() => {
    const before = was.current;
    was.current = call.at;
    if (!bell || !loud) return;
    if (call.at !== "ringing") return void (before !== call.at && play(call.at === "open" ? "open" : "shut"));
    play("ring");
    const t = setInterval(() => play("ring"), RING * 1000);
    return () => clearInterval(t);
  }, [call.at, bell, loud]);
  useEffect(() => void (bell && call.end && play(call.end)), [bell, call.end]);
  useEffect(() => void (bell && call.at === "open" && call.lamp === "bad" && play("bad")), [bell, call.at, call.lamp]);

  // its screen: the firmware's own pixels, or a recorded picture of them
  useEffect(() => {
    const flatPaint = (px: Uint8ClampedArray<ArrayBuffer> | ImageBitmap, w = 320, h = 480) => {
      const c = plain.current;
      if (!c) return;
      c.width = w;
      c.height = h;
      const x = c.getContext("2d")!;
      if (px instanceof ImageBitmap) x.drawImage(px, 0, 0);
      else x.putImageData(new ImageData(px, w, h), 0, 0);
    };
    if (call.dev) return call.dev.onPaint((px) => (scene.current ? (scene.current.paint(px), wake.current()) : flatPaint(px)));
    if (!call.picture) return void (call.past && (scene.current ? (scene.current.paint(new Uint8ClampedArray(NIGHT), 1, 1), wake.current()) : flatPaint(new Uint8ClampedArray(NIGHT), 1, 1))); // it was never asked: its screen stays dark
    let off = false;
    const img = new Image(); // not fetch: the page may only connect to other hosts, and a picture kept on this computer is none
    img.src = call.picture;
    void img.decode().then(() => createImageBitmap(img)).then((b) => !off && (scene.current ? (scene.current.paint(b), wake.current()) : flatPaint(b, b.width, b.height)), () => {});
    return () => void (off = true);
  }, [call.dev, call.picture, call.past, flat, still]);

  // it folds, or another one takes its place, under a finger that is still down: nobody would tell it that the finger is gone, and it
  // would take the next press for the same one
  const glass = call.at === "open" ? call.dev : undefined;
  useEffect(() => () => glass?.touch(), [glass]);

  /** Where a press lands on the phone's own touch screen. */
  const at = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect(), m = inverse(square(screenAt(place, LAST)));
    const x = e.clientX - r.left, y = e.clientY - r.top, w = m[6] * x + m[7] * y + m[8];
    return { x: Math.round((320 * (m[0] * x + m[1] * y + m[2])) / w), y: Math.round((480 * (m[3] * x + m[4] * y + m[5])) / w) };
  };
  const q = screenAt(place, LAST), rest = restAt(place);
  const left = Math.min(q[0][0], q[3][0]), topY = Math.min(q[0][1], q[1][1]);
  return (
    <div ref={box} className={"table" + (className ? ` ${className}` : "")} data-at={call.at} data-lamp={call.lamp ?? "off"} style={{ "--lid-l": `${left}px`, "--lid-r": `${Math.max(q[1][0], q[2][0])}px`, "--lid-t": `${topY}px`, "--lid-b": `${Math.max(q[2][1], q[3][1])}px` } as CSSProperties} data-rest={[rest.left, rest.top, rest.left + rest.width, rest.top + rest.height].map(Math.round).join()}>
      {flat ? (
        <>
          <img className="table-flat" src={`/table/${place.view}-${call.at === "open" ? (call.lamp === "bad" ? "bad" : "open") : call.at === "ringing" && call.lamp === "ask" ? "ring" : "shut"}.webp`} alt="" style={stillAt(place, call.at === "open", [box.current?.clientWidth ?? innerWidth, box.current?.clientHeight ?? innerHeight])} />
          {call.at === "open" && <canvas ref={plain} className="table-plain" style={{ transform: css(square(q)) }} />}
        </>
      ) : <canvas ref={canvas} className="table-gl" aria-hidden="true" />}
      {call.at === "open" && call.says && <p className="sr" role="status">{call.says}</p>}
      {call.at === "open" && call.dev && (
        <div
          className="table-glass"
          style={{ left, top: topY, width: Math.max(q[1][0], q[2][0]) - left, height: Math.max(q[2][1], q[3][1]) - topY }}
          onPointerDown={(e) => call.dev!.screen !== "home" && (e.currentTarget.setPointerCapture(e.pointerId), call.dev!.touch(at(e)))} // nothing to press until it shows what it was asked
          onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && call.dev!.touch(at(e))} // only one that came down when there was something to press
          onPointerUp={() => call.dev!.touch()}
          onPointerCancel={() => call.dev!.touch()}
        />
      )}
      {call.at !== "open" && onPick && <button type="button" className="table-pick" aria-label="Pick up the Orak" onClick={onPick} style={rest} />}
      {children}
      {(call.chip || bell) && <div className="table-foot">{bell && <Bell />}{call.chip && <span className="soft-chip">{call.chip}</span>}</div>}
    </div>
  );
}

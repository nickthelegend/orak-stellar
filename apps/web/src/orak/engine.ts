// The software Orak in this page: the firmware's own logic and screens (firmware/web, compiled to WebAssembly), ticked by
// one animation loop. It is for trying Orak without the board. Its keys sit in this browser, so they are NOT hardware
// protected; every place that shows it says so. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { OrakLink, SoftwareOrak, fromB64, memoryFlash, toB64, type Flash, type ScreenName } from "orak-stellar-sdk/browser";
import { Device } from "./device";

/** The screens with something for the person to read or type: the phone stands up for them. */
export const READ_SCREENS: ScreenName[] = ["review", "words", "restore", "entry", "pin", "pin_menu", "wiped", "pin_power"];
/** …and of those, the PIN's own. */
export const PIN_SCREENS: ScreenName[] = ["pin", "pin_menu", "wiped", "pin_power"];
const DONE_SCREENS: ScreenName[] = ["signed", "rejected", "refused"];

let module: Promise<WebAssembly.Module> | undefined;
const loadModule = () =>
  (module ??= fetch("/orak/orak.wasm")
    .then(async (r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return WebAssembly.compile(await r.arrayBuffer());
    })
    .catch((e) => {
      module = undefined;
      throw new Error(`Could not load the software Orak: ${(e as Error).message}`);
    }));

const flashKey = (name: string) => `orak.soft.${name}.v1`;
/** This browser's storage stands in for the ESP32's flash. */
export const browserFlash = (name: string): Flash => ({
  load: () => {
    const v = localStorage.getItem(flashKey(name));
    return v ? fromB64(v) : null;
  },
  save: (s) => localStorage.setItem(flashKey(name), toB64(s)),
});
const any = (flash: Flash) => (flash.load()?.length ?? 0) > 4; // a wipe leaves two empty sectors, 4 bytes

const live = new Set<SoftDevice>();
let raf = 0;
const loop = () => {
  for (const d of live) d.turn();
  raf = live.size ? requestAnimationFrame(loop) : 0;
};

/** The firmware reads the glass every 33 ms, if the page gives it a turn. A tap stays down until that has happened. */
const SEEN_MS = 40;
/** Screens with a button that is held. */
const HOLDS: ScreenName[] = ["review", "words", "restore"];
const NO_ENDS = 112; // on its screen Reject lies left of this, and the button to hold right of it (firmware, ui.c)
// a window that loses the focus never hears a key or a finger come up: it lets go of both
if (typeof window !== "undefined") {
  const drop = () => live.forEach((d) => (d.touch(), d.key("#", false)));
  addEventListener("blur", drop);
  document.addEventListener("visibilitychange", () => document.hidden && drop());
}

type Paint = (px: Uint8ClampedArray<ArrayBuffer>) => void;

export class SoftDevice extends Device {
  readonly kind = "software";
  private paints = new Set<Paint>();
  private finger?: { x: number; y: number };
  /** When the finger came down, until the firmware has read it. */
  private fresh = 0;
  /** A finger that came down too early to count. It doesn't, until it is up again. */
  private deaf = false;
  /** Set while it lies on the table (src/table/Table.tsx): does its lid stand open? */
  lid?: { readonly current: boolean };
  /** It is up again, but the firmware hasn't read yet that it was down. */
  private lifting?: { x: number; y: number };
  /** The last request it was asked, as it stood on its screen before anybody held. */
  private request?: Uint8ClampedArray;

  private constructor(readonly orak: SoftwareOrak, link: OrakLink) {
    super(link, orak.screen());
  }

  static async start(flash: Flash): Promise<SoftDevice> {
    const orak = await SoftwareOrak.start(await loadModule(), { flash });
    const d = new SoftDevice(orak, new OrakLink(orak));
    live.add(d);
    if (!raf) raf = requestAnimationFrame(loop);
    await d.meet();
    return d;
  }

  /** A throwaway Orak with random keys that nothing stores: the landing page's practice device. */
  static practice() {
    return SoftDevice.start(memoryFlash(crypto.getRandomValues(new Uint8Array(32))));
  }

  /** One turn of the firmware's loop. */
  turn() {
    const changed = this.orak.tick();
    if (this.fresh && performance.now() - this.fresh >= SEEN_MS) {
      const at = this.lifting;
      this.fresh = 0;
      this.lifting = undefined;
      if (at) this.lift(at);
    }
    if (changed) for (const p of this.paints) p(this.orak.frame());
    const h = this.orak.hold();
    if (h !== this.hold.get()) this.hold.set(h);
    const s = this.orak.screen();
    if (s === "review" && !h && (changed || !this.request)) this.request = this.orak.frame().slice();
    if (s !== this.screen) {
      this.screen = s;
      this.changed();
    }
  }

  onPaint(p: Paint) {
    this.paints.add(p);
    p(this.orak.frame());
    return () => void this.paints.delete(p);
  }
  override shot() {
    const c = Object.assign(document.createElement("canvas"), { width: 320, height: 480 });
    c.getContext("2d")!.putImageData(new ImageData((this.request ?? this.orak.frame()).slice(), 320, 480), 0, 0);
    return c.toDataURL("image/png");
  }
  /** The lid is still opening over what it asks: nobody has read that yet. A yes that starts now doesn't count, by key or by finger, however
   *  long it is held; a no does. The firmware itself does the same for whatever was down before the request came. */
  private unread() {
    return !!this.lid && !this.lid.current && HOLDS.includes(this.orak.screen());
  }
  /** A finger on the glass; without a place, it lifts. */
  touch(at?: { x: number; y: number }) {
    const was = this.finger;
    if (!at) this.deaf = false;
    else if (!was && (this.deaf ||= at.x > NO_ENDS && this.unread())) return;
    if (!at && !was) return;
    this.finger = at;
    if (at) {
      if (!was) this.fresh = performance.now();
      this.lifting = undefined;
      this.orak.touch(at.x, at.y, true);
    } else if (this.fresh) (this.lifting = was), this.letGo();
    else this.lift(was!);
  }
  private lift({ x, y }: { x: number; y: number }) {
    this.orak.touch(x, y, false);
    this.letGo();
  }
  /** The firmware reads the glass in its next turn, and measures a hold before that: if that turn comes late, what was let go in time
   *  would count as held. So the hold ends here and now, the way the phone's # key ends it. */
  private letGo() {
    if (this.orak.hold() || HOLDS.includes(this.orak.screen())) this.orak.key("#", true), this.orak.key("#", false);
  }
  /** One of the phone's 12 keys, straight to the firmware. False when it means nothing on the screen it shows. */
  key(k: string, down: boolean): boolean {
    if (down && k === "#" && this.unread()) return false;
    return this.orak.key(k, down);
  }
  /** The firmware's own menu for its PIN, from its home screen: a finger on the button there. */
  pin() {
    this.touch({ x: 160, y: 450 });
    this.touch();
  }
  /** Leaves a Signed / Rejected / Won't-sign screen. */
  dismiss() {
    this.request = undefined;
    if (DONE_SCREENS.includes(this.screen)) this.key("*", true);
  }
  stop() {
    live.delete(this);
  }
}

export function forgetDevice(name: string) {
  localStorage.removeItem(flashKey(name));
}
export const hasDevice = (name: string) => any(browserFlash(name));

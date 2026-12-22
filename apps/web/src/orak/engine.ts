// The software Orak in this page: the firmware's own logic and screens (firmware/web, compiled to WebAssembly), ticked by
// one animation loop. It is for trying Orak without the board. Its keys sit in this browser, so they are NOT hardware
// protected; every place that shows it says so. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { motionValue, type MotionValue } from "motion/react";
import { OrakLink, SoftwareOrak, fromB64, memoryFlash, toB64, type Flash, type Keys, type ScreenName } from "orak-stellar-sdk/browser";

/** The screens with something for the person to read or type: the phone stands up for them. */
export const READ_SCREENS: ScreenName[] = ["review", "words", "restore", "entry"];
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
  save: (e) => localStorage.setItem(flashKey(name), toB64(e)),
});

const live = new Set<SoftDevice>();
let raf = 0;
const loop = () => {
  for (const d of live) d.turn();
  raf = live.size ? requestAnimationFrame(loop) : 0;
};

type Paint = (px: Uint8ClampedArray<ArrayBuffer>) => void;

export class SoftDevice {
  /** 0..1 of the 1.2 s hold on the Orak's own button */
  readonly hold: MotionValue<number> = motionValue(0);
  keys: Keys | null = null;
  screen: ScreenName;
  /** The person typed their 24 words on the Orak and held to confirm, without this page having asked for anything. */
  onRestored?: () => unknown;
  private asked = false;
  private paints = new Set<Paint>();
  private subs = new Set<() => void>();
  private finger?: { x: number; y: number };

  private constructor(readonly orak: SoftwareOrak, readonly link: OrakLink) {
    this.screen = orak.screen();
    link.on("message", (m: { t: string }) => {
      if (m.t !== "restored" || this.asked) return;
      void link.keys().then((k) => {
        this.keys = k;
        this.onRestored?.();
        for (const f of this.subs) f();
      });
    });
  }

  static async start(flash: Flash): Promise<SoftDevice> {
    const orak = await SoftwareOrak.start(await loadModule(), { flash });
    const d = new SoftDevice(orak, new OrakLink(orak));
    live.add(d);
    if (!raf) raf = requestAnimationFrame(loop);
    await d.link.getHello();
    if (flash.load()) d.keys = await d.savedKeys();
    return d;
  }

  /** After a start the firmware rebuilds the ML-DSA-65 key from its flash first; until then it answers "no keys". */
  private async savedKeys(): Promise<Keys> {
    for (let i = 0; ; i++) {
      try {
        return await this.link.keys();
      } catch (e) {
        if (i > 100) throw e;
        await new Promise((r) => setTimeout(r, 50));
      }
    }
  }

  /** A throwaway Orak with random keys that nothing stores: the landing page's practice device. */
  static practice() {
    return SoftDevice.start(memoryFlash(crypto.getRandomValues(new Uint8Array(32))));
  }

  /** One turn of the firmware's loop. */
  turn() {
    const changed = this.orak.tick();
    if (changed) for (const p of this.paints) p(this.orak.frame());
    const h = this.orak.hold();
    if (h !== this.hold.get()) this.hold.set(h);
    const s = this.orak.screen();
    if (s !== this.screen) {
      this.screen = s;
      for (const f of this.subs) f();
    }
  }

  subscribe = (f: () => void) => {
    this.subs.add(f);
    return () => void this.subs.delete(f);
  };
  onPaint(p: Paint) {
    this.paints.add(p);
    p(this.orak.frame());
    return () => void this.paints.delete(p);
  }
  /** A finger on the glass; without a place, it lifts. */
  touch(at?: { x: number; y: number }) {
    if (!at && !this.finger) return;
    const { x, y } = at ?? this.finger!;
    this.finger = at;
    this.orak.touch(x, y, !!at);
  }
  /** One of the phone's 12 keys, straight to the firmware. False when it means nothing on the screen it shows. */
  key(k: string, down: boolean): boolean {
    return this.orak.key(k, down);
  }
  /** Leaves a Signed / Rejected / Won't-sign screen. */
  dismiss() {
    if (DONE_SCREENS.includes(this.screen)) this.key("*", true);
  }
  /** The Orak makes 24 words and shows them; resolves once the person has held "I wrote them". */
  async makeKeys(): Promise<Keys> {
    const answer = this.link.wait((m) => m.t === "new_keys" || m.t === "restored" || m.t === "error", 30 * 60_000, "new keys");
    this.asked = true;
    this.link.send({ t: "new_keys" });
    const m = await answer.finally(() => (this.asked = false));
    if (m.t === "error") throw new Error(m.error === "cancelled on the device" ? "Cancelled on the Orak" : m.error);
    this.keys = await this.link.keys();
    for (const f of this.subs) f();
    return this.keys;
  }
  stop() {
    live.delete(this);
  }
}

export function forgetDevice(name: string) {
  localStorage.removeItem(flashKey(name));
}
export const hasDevice = (name: string) => !!localStorage.getItem(flashKey(name));

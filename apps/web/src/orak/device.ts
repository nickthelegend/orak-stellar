// An Orak this page can ask: the software one that runs in it (engine.ts), one on the phone in your hand (phone.ts), or a real one
// on this computer's USB port (usb.ts). The page's work is the same with all three: it asks, shows what the Orak answers, and never holds its keys.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { animate, motionValue, type MotionValue } from "motion/react";
import type { Keys, OrakLink, ScreenName } from "orak-stellar-sdk/browser";
import type { SoftDevice } from "./engine";

const HOLD_S = 1.2; // the firmware's own

/** The Orak whose screen and keys this page has, or null: one that is somewhere else keeps them to itself. */
export const drawn = (d: Device | null | undefined) => (d?.kind === "software" ? (d as SoftDevice) : null);

export abstract class Device {
  abstract readonly kind: "software" | "usb" | "phone";
  /** its page went dark: it will hear of a request once it is back */
  away = false;
  /** 0..1 of the 1.2 s hold on the Orak's own button */
  readonly hold: MotionValue<number> = motionValue(0);
  keys: Keys | null = null;
  /** It waits for its PIN. */
  locked = false;
  /** The person typed their 24 words on the Orak and held to confirm, without this page having asked for anything. */
  onRestored?: () => unknown;
  private asked = false;
  private subs = new Set<() => void>();

  protected constructor(readonly link: OrakLink, public screen: ScreenName) {
    link.on("message", (m: { t: string }) => {
      if (m.t === "locked" || m.t === "unlocked" || m.t === "wiped") this.locked = m.t === "locked";
      if (m.t === "wiped") this.keys = null;
      if (m.t === "locked" || m.t === "wiped") this.changed();
      if (m.t === "unlocked") void this.read();
      if (m.t === "restored" && !this.asked) void this.read().then(() => this.onRestored?.());
    });
  }

  /** The request it was last asked to sign, as it stood on its screen. A real one keeps that to itself. */
  shot(): string | undefined {
    return undefined;
  }

  protected changed() {
    for (const f of this.subs) f();
  }
  /** All of its public keys; a Falcon-512 one only from an Orak that has it. */
  private async all(): Promise<Keys> {
    const keys = await this.link.keys();
    return this.link.hello?.falcon ? { ...keys, falcon: await this.link.falconKey() } : keys;
  }
  /** Its public keys, once it shows them. */
  private async read() {
    this.keys = await this.all();
    this.changed();
  }
  /** Who is there: called once, before anything else. */
  protected async meet(ms?: number, greeting = this.link.getHello(ms)) {
    const hello = await greeting;
    this.locked = !!hello.locked;
    if (hello.has_keys && !this.locked) this.keys = await this.all();
  }

  /** An Orak that isn't in this page says which screen is up, and when somebody holds. No more than that. */
  protected follow(over: () => void) {
    let filling: { stop(): void } | undefined;
    const still = () => (filling?.stop(), this.hold.set(0));
    this.link.on("message", (m: { t: string; screen?: ScreenName; on?: boolean }) => {
      if (m.t === "at" && m.screen) {
        this.screen = m.screen;
        still();
        this.changed();
      }
      if (m.t === "hold") {
        still();
        if (m.on) filling = animate(this.hold, 1, { duration: HOLD_S, ease: "linear" });
      }
    });
    this.link.on("close", () => (over(), still(), this.changed()));
  }

  subscribe = (f: () => void) => {
    this.subs.add(f);
    return () => void this.subs.delete(f);
  };
  /** The Orak makes 24 words and shows them; resolves once the person has held "I wrote them". */
  async makeKeys(): Promise<Keys> {
    const answer = this.link.wait((m) => m.t === "new_keys" || m.t === "restored" || m.t === "error", 30 * 60_000, "new keys");
    this.asked = true;
    this.link.send({ t: "new_keys" });
    const m = await answer.finally(() => (this.asked = false));
    if (m.t === "error") throw new Error(m.error === "cancelled on the device" ? "Cancelled on the Orak" : m.error);
    await this.read();
    return this.keys!;
  }
  /** What it was asked is no longer wanted here. */
  drop() {}
  /** Leaves a Signed / Rejected / Won't-sign screen. */
  abstract dismiss(): void;
  abstract stop(): void;
}

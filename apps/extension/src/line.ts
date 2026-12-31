// The line to an Orak, whichever way it runs: what is up on its screen, its public keys, and one ask at a time with both signatures checked.
// far.ts is the way over the relay, cable.ts the one over USB. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { OrakError, fromB64, orakApprove, payloadOf, proofOrak, toB64, type AuthRequest, type Hello, type Keys, type OrakLink, type Review, type ScreenName } from "orak-stellar-sdk/browser";
import type { xdr } from "@stellar/stellar-sdk";
import type { Orak } from "./db";

/** code: it shows one to scan. tap: scanned, not switched on. pin: it waits for its PIN. on: it hears us. over: the hour is up, or another page took it. */
export type At = "finding" | "code" | "tap" | "pin" | "on" | "away" | "offline" | "over" | "moved" | "unplugged";

export abstract class Line {
  at: At = "finding";
  /** what a camera reads; gone as soon as somebody has it */
  code?: string;
  /** which screen is up on the Orak, and whether a finger is on its button */
  screen?: ScreenName;
  holding = false;
  keys: Keys | null = null;
  /** Our question is on its screen; our answer is here. */
  asked = false;
  done = false;
  protected met = false;
  protected locked = false;
  protected lost = false;
  protected stopped = false;
  protected link!: OrakLink;
  protected alone?: () => void;
  private subs = new Set<() => void>();

  /** Who is there. */
  protected abstract hello(ms: number): Promise<Hello>;
  /** It was unlocked: whatever it was asked before that, it has forgotten. */
  protected abstract unlocked(): void;
  /** Works out where we are, and tells. */
  protected abstract look(): void;
  /** Lets go of what is under the line. */
  protected abstract let(): void;
  /** What it was asked is no longer wanted. */
  abstract forget(): void;

  protected hear() {
    this.link.on("message", (m: { t: string; screen?: ScreenName; on?: boolean }) => {
      if (m.t === "at" && m.screen) (this.screen = m.screen), (this.holding = false);
      if (m.t === "hold") this.holding = !!m.on;
      if (m.t === "locked") this.locked = true;
      if (m.t === "unlocked") this.unlocked();
      if (m.t === "error" && this.asked && !this.done) this.lost = true;
      this.look();
    });
  }
  /** One page has the line at a time: whoever had it lets go. */
  protected take() {
    const tabs = new BroadcastChannel("orak.line");
    tabs.postMessage(0);
    tabs.onmessage = () => this.quit("moved");
    this.alone = () => tabs.close();
  }
  protected async greet(ms: number) {
    const hello = await this.hello(ms);
    this.locked = !!hello.locked;
    if (hello.has_keys && !this.locked) this.keys = await this.link.keys();
    if (!hello.has_keys) this.keys = null;
    this.screen = (await this.link.screen()) as ScreenName;
    this.met = true;
    this.look();
  }
  protected quit(at: At) {
    if (this.stopped) return;
    this.stopped = true;
    this.at = at;
    this.code = undefined;
    this.alone?.();
    this.let();
    this.link.emit("close");
    this.tell();
  }
  /** This page is done with it. The next one finds the Orak again. */
  stop() {
    if (this.stopped) return;
    this.stopped = true;
    this.alone?.();
    this.let();
  }

  protected tell() {
    for (const f of this.subs) f();
  }
  subscribe = (f: () => void) => {
    this.subs.add(f);
    return () => void this.subs.delete(f);
  };
  /** Resolves when `is` holds, rejects when the line is over. */
  until(is: () => boolean): Promise<void> {
    return new Promise((ok, no) => {
      const look = () => {
        if (is()) return void (off(), ok());
        if (this.stopped) return void (off(), no(new OrakError(this.at === "unplugged" ? "Your Orak was unplugged." : "The line to your Orak is over.", "error")));
      };
      const off = this.subscribe(look);
      look();
    });
  }

  /** It makes 24 words and shows them. Resolves once somebody has held "I wrote them". */
  async makeKeys(): Promise<Keys> {
    const answer = this.link.wait((m) => m.t === "new_keys" || m.t === "restored" || m.t === "error", 30 * 60_000, "new keys");
    this.link.send({ t: "new_keys" });
    const m = await answer;
    if (m.t === "error") throw new Error(m.error === "cancelled on the device" ? "Cancelled on the Orak." : m.error);
    this.keys = await this.link.keys();
    this.met = true;
    this.look();
    return this.keys;
  }
  /** Asks for its approval of these bytes, checks both signatures, and returns them in the account's own form. `site`: who asks, for its screen. */
  async approve(orak: Orak, preimage: Uint8Array, site: string, onReview: (r: Review) => void): Promise<xdr.ScVal> {
    await this.until(() => this.at === "on" && !this.waits); // it shows one thing at a time
    const label = site.length > 38 ? `...${site.slice(-35)}` : site; // the end of a name says whose it is
    const keys: Keys = { address: orak.address, ed: fromB64(orak.ed), pq: fromB64(orak.pq), pqFingerprint: orak.fingerprint };
    // "manual": the SDK can press for an emulator, in our demos. Not from here: a finger does, whatever is on the line
    const both = orakApprove({ slot: 0, link: this.link, keys, claim: { label }, waitMs: 9 * 60_000, qemuAction: "manual", onReview: (r) => ((this.asked = true), this.tell(), onReview(r)) }, { preimage, payload: payloadOf(preimage) } as AuthRequest);
    const gone = this.until(() => this.lost).then(() => { throw new Error("Your Orak was busy. Ask again."); });
    const signature = proofOrak([await Promise.race([both, gone])]);
    this.done = true;
    this.tell();
    return signature;
  }
  /** It still shows something else: an ask that was given up here, or its words. */
  get waits() {
    return !this.asked && !!this.screen && ["review", "signing", "words", "restore"].includes(this.screen);
  }
}

export const asOrak = (keys: Keys, kind: Orak["kind"], account?: string): Orak => ({ kind, address: keys.address, ed: toB64(keys.ed), pq: toB64(keys.pq), fingerprint: keys.pqFingerprint, account });

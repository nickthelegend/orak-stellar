// The Orak in somebody's hand, or in a tab for practice, as a page of the extension asks it: the same code, room and sealed line that the site's
// /app uses (packages/sdk/src/ring.ts), over the same relay. One page has the line at a time. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { OrakError, Ring, RingLink, fromB64, newCode, newPass, orakApprove, payloadOf, proofOrak, toB64, type AuthRequest, type Keys, type Review, type RingPass, type ScreenName } from "orak-stellar-sdk/browser";
import type { xdr } from "@stellar/stellar-sdk";
import { RELAY, SITE } from "./config";
import { drop, put, type Orak } from "./db";

/** code: it shows one to scan. tap: scanned, not switched on. pin: it waits for its PIN. on: it hears us. over: the hour is up, or another page took it. */
export type At = "finding" | "code" | "tap" | "pin" | "on" | "away" | "offline" | "over" | "moved";
const HOUR = 60 * 60_000;

export class Far {
  at: At = "finding";
  /** what a camera reads; gone as soon as somebody has it */
  code?: string;
  /** which screen is up on the Orak, and whether a finger is on its button */
  screen?: ScreenName;
  holding = false;
  keys: Keys | null = null;
  private met = false;
  private subs = new Set<() => void>();
  private alone?: () => void;
  private stopped = false;
  private link!: RingLink;

  private constructor(private readonly ring: Ring) {}

  /** With `pass`: finds the Orak that scanned a code before. Without: makes a code. Throws when the relay doesn't answer. */
  static async start(pass?: RingPass): Promise<Far> {
    const code = pass ? "" : newCode(), ring = await Ring.start("laptop", pass ?? (await newPass(code)), { url: RELAY });
    const f = new Far(ring);
    if (code) (f.code = `${SITE}/ring#${code}`), (f.at = "code");
    f.link = new RingLink(ring);
    f.listen();
    return f;
  }

  private listen() {
    const tabs = new BroadcastChannel("orak.line");
    tabs.postMessage(0);
    tabs.onmessage = () => this.quit("moved");
    this.alone = () => tabs.close();
    this.ring.on("state", (s: string) => {
      if (s === "away") this.unseen();
      if (s === "here" && this.met && !this.screen) void this.see(); // it was only out of reach. If its page started anew, "fresh" comes next
      this.look();
    });
    this.ring.on("fresh", () => {
      this.code = undefined;
      this.unseen();
      void put("pass", { pass: this.ring.sealed.pass, until: this.ring.until || Date.now() + HOUR });
      this.look();
      void this.meet();
    });
    this.link.on("message", (m: { t: string; screen?: ScreenName; on?: boolean }) => {
      if (m.t === "at" && m.screen) (this.screen = m.screen), (this.holding = false);
      if (m.t === "hold") this.holding = !!m.on;
      if (m.t === "locked") this.locked = true;
      if (m.t === "unlocked") void this.meet(); // what it was asked before it locked, it has forgotten: it is asked again
      if (m.t === "error" && this.asked && !this.done) this.lost = true;
      this.look();
    });
    this.look();
  }
  /** Nobody knows what is on its screen: not while it is away, and not until it has said so again. */
  private unseen() {
    this.screen = undefined;
    this.holding = false;
  }
  private async see() {
    while (!this.stopped && !this.meeting && !this.screen && this.ring.state === "here") {
      const now = await this.link.screen().catch(() => undefined);
      this.screen ??= now as ScreenName | undefined;
    }
    this.look();
  }
  private locked = false;
  private lost = false;
  private meeting?: Promise<void>;
  /** Who is there. Again after every new start of its page, and for as long as an answer gets lost on the way. */
  private meet() {
    return (this.meeting ??= (async () => {
      while (!this.stopped)
        try {
          return await this.greet();
        } catch {
          await new Promise((r) => setTimeout(r, 500));
        }
    })().finally(() => (this.meeting = undefined)));
  }
  private async greet() {
    const hello = await this.link.meet(70 * 60_000);
    this.locked = !!hello.locked;
    if (hello.has_keys && !this.locked) this.keys = await this.link.keys();
    if (!hello.has_keys) this.keys = null;
    this.screen = (await this.link.screen()) as ScreenName;
    this.met = true;
    this.look();
  }
  private async read() {
    this.keys = await this.link.keys();
    this.met = true;
    this.look();
  }

  private look() {
    if (this.stopped) return;
    const s = this.ring.state;
    if (s === "over" || s === "taken") return this.quit("over");
    this.at = s === "offline" ? "offline" : this.code ? "code" : !this.ring.sealed.pass.other ? "finding" : s === "away" ? "away" : this.locked ? "pin" : this.met && this.screen ? "on" : s === "none" ? "finding" : "tap";
    this.tell();
  }
  private tell() {
    for (const f of this.subs) f();
  }
  private quit(at: At) {
    if (this.stopped) return;
    this.stopped = true;
    this.at = at;
    this.code = undefined;
    this.alone?.();
    if (at === "over") void drop("pass");
    this.ring.stop();
    this.link.emit("close");
    this.tell();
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
        if (this.stopped) return void (off(), no(new OrakError("The line to your Orak is over.", "error")));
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
    await this.read();
    return this.keys!;
  }

  /** Asks for its approval of these bytes, checks both signatures, and returns them in the account's own form. `site`: who asks, for its screen. */
  async approve(orak: Orak, preimage: Uint8Array, site: string, onReview: (r: Review) => void): Promise<xdr.ScVal> {
    await this.until(() => this.at === "on" && !this.waits); // it shows one thing at a time
    const label = site.length > 38 ? `...${site.slice(-35)}` : site; // the end of a name says whose it is
    const keys: Keys = { address: orak.address, ed: fromB64(orak.ed), pq: fromB64(orak.pq), pqFingerprint: orak.fingerprint };
    const both = orakApprove({ slot: 0, link: this.link, keys, claim: { label }, waitMs: 9 * 60_000, onReview: (r) => ((this.asked = true), this.tell(), onReview(r)) }, { preimage, payload: payloadOf(preimage) } as AuthRequest);
    const gone = this.until(() => this.lost).then(() => { throw new Error("Your Orak was busy. Ask again."); });
    const signature = proofOrak([await Promise.race([both, gone])]);
    this.done = true;
    this.tell();
    return signature;
  }
  /** Our question is on its screen; our answer is here. */
  asked = false;
  done = false;
  /** It still shows something else: an ask that was given up here, or its words. */
  get waits() {
    return !this.asked && !!this.screen && ["review", "signing", "words", "restore"].includes(this.screen);
  }
  /** What it was asked is no longer wanted. */
  forget() {
    this.link.drop();
  }

  /** This page is done with it. The pairing stays: the next page finds the Orak again. */
  stop() {
    if (this.stopped) return;
    this.stopped = true;
    this.alone?.();
    this.ring.leave();
    this.ring.stop();
  }
}

export const asOrak = (keys: Keys, kind: Orak["kind"], account?: string): Orak => ({ kind, address: keys.address, ed: toB64(keys.ed), pq: toB64(keys.pq), fingerprint: keys.pqFingerprint, account });

// The Orak in somebody's hand, or in a tab for practice, as a page of the extension asks it: the same code, room and sealed line that the site's
// /app uses (packages/sdk/src/ring.ts), over the same relay. One page has the line at a time. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Ring, RingLink, newCode, newPass, type RingPass, type ScreenName } from "orak-stellar-sdk/browser";
import { RELAY, SITE } from "./config";
import { drop, put } from "./db";
import { Line } from "./line";

const HOUR = 60 * 60_000;

export class Far extends Line {
  protected declare link: RingLink;

  private constructor(private readonly ring: Ring) {
    super();
  }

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
    this.take();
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
    this.hear();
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
  private meeting?: Promise<void>;
  /** Again after every new start of its page, and for as long as an answer gets lost on the way. */
  private meet() {
    return (this.meeting ??= (async () => {
      while (!this.stopped)
        try {
          return await this.greet(70 * 60_000);
        } catch {
          await new Promise((r) => setTimeout(r, 500));
        }
    })().finally(() => (this.meeting = undefined)));
  }
  protected hello(ms: number) {
    return this.link.meet(ms);
  }
  protected unlocked() {
    void this.meet(); // it is asked again
  }

  protected look() {
    if (this.stopped) return;
    const s = this.ring.state;
    if (s === "over" || s === "taken") return void drop("pass"), this.quit("over");
    this.at = s === "offline" ? "offline" : this.code ? "code" : !this.ring.sealed.pass.other ? "finding" : s === "away" ? "away" : this.locked ? "pin" : this.met && this.screen ? "on" : s === "none" ? "finding" : "tap";
    this.tell();
  }
  forget() {
    this.link.drop();
  }
  protected let() {
    if (this.at !== "over" && this.at !== "moved") this.ring.leave();
    this.ring.stop();
  }
}

// The Orak on the phone in your hand, as the laptop sees it: the firmware runs in that phone's browser and made its keys there; what
// this page asks and hears goes over a sealed channel (packages/sdk/src/ring.ts). It is software, and every place that shows it says so.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { RingLink, type Ring, type ScreenName } from "orak-stellar-sdk/browser";
import { Device } from "./device";

export class PhoneDevice extends Device {
  readonly kind = "phone";
  readonly emulated = false;
  /** the code is over: this object is too */
  gone = false;
  private met = false;

  /** Resolves once somebody has switched it on. */
  static async start(ring: Ring): Promise<PhoneDevice> {
    const d = new PhoneDevice(ring, new RingLink(ring));
    await d.again(70 * 60_000);
    return d;
  }

  private constructor(readonly ring: Ring, private readonly line: RingLink) {
    super(line, "boot");
    this.follow(() => (this.gone = true));
    ring.on("state", () => {
      this.away = ring.state === "away" || ring.state === "offline";
      this.changed();
    });
    ring.on("fresh", () => this.met && void this.again().catch(() => {})); // its page started anew, or a message got lost
  }
  private async again(ms = 60_000) {
    await this.meet(ms, this.line.meet(ms));
    if (!this.line.hello!.has_keys) this.keys = null;
    this.screen = (await this.line.screen()) as ScreenName;
    this.met = true;
    this.changed();
  }
  override drop() {
    this.line.drop();
  }
  /** The next request takes the screen by itself. */
  dismiss() {}
  stop() {
    this.gone = true;
    void this.ring.close();
  }
}

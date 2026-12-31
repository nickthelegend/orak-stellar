// A real Orak on this computer's USB port, through the browser's own serial port: no program in between, no relay, no internet between the two.
// Chrome asks which port, and the extension sees no other. One page has it at a time. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { OrakLink, WebSerialTransport, knownPorts, type WebSerialPort } from "orak-stellar-sdk/browser";
import type { Orak } from "./db";
import { Line } from "./line";

export class Cable extends Line {
  /** Throws when the port is taken, or when nothing on it says it is an Orak. */
  static async start(port: WebSerialPort): Promise<Cable> {
    const c = new Cable();
    c.take();
    try {
      c.link = await reach(port);
    } catch (e) {
      c.alone?.();
      throw e;
    }
    c.link.on("close", () => c.quit("unplugged"));
    c.hear();
    try {
      await c.greet(9000);
    } catch {
      const out = c.at === "unplugged";
      c.stop();
      throw new Error(out ? "Your Orak was unplugged." : "No Orak answered. Use a data cable.");
    }
    return c;
  }

  /** What is on the cable: a real one, or the chip in an emulator, which says so itself. */
  get kind(): Orak["kind"] {
    return this.link.hello?.signer === "device" ? "usb" : "emulator";
  }
  protected hello(ms: number) {
    return this.link.getHello(ms);
  }
  protected unlocked() {
    if (this.asked && !this.done) this.lost = true;
    void this.greet(9000).catch(() => {});
  }
  protected look() {
    if (this.stopped) return;
    this.at = this.locked ? "pin" : this.met ? "on" : "finding";
    this.tell();
  }
  forget() {}
  protected let() {
    void this.link.close();
  }
}

/** The page that had it is just letting go: a few tries. */
async function reach(port: WebSerialPort): Promise<OrakLink> {
  for (let i = 0; ; i++)
    try {
      return new OrakLink(await new WebSerialTransport(port).open());
    } catch (e) {
      if (i === 6) throw e;
      await new Promise((r) => setTimeout(r, 250));
    }
}

/** This Orak, if it is plugged in and Chrome still knows its port. It forgets one that was pulled out. */
export async function plugged(orak: Orak): Promise<Cable | null> {
  for (const port of await knownPorts()) {
    const c = await Cable.start(port).catch(() => null);
    if (c && (!c.keys || c.keys.address === orak.address)) return c;
    c?.stop();
  }
  return null;
}

// A real Orak, plugged into this computer: the page talks to it through the browser's own serial port, with no program in
// between. Its screen is on the phone, not in the page: the page knows which screen is up and when somebody holds, no more.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { animate } from "motion/react";
import { OrakLink, WebSerialTransport, type ScreenName, type WebSerialPort } from "orak-stellar-sdk/browser";
import { Device } from "./device";

const HOLD_S = 1.2; // the firmware's own

export class UsbDevice extends Device {
  readonly kind = "usb";
  /** the cable is out: this object is over, a new one takes its place */
  gone = false;

  static async start(port: WebSerialPort): Promise<UsbDevice> {
    const link = new OrakLink(await new WebSerialTransport(port).open());
    try {
      const d = new UsbDevice(link, "boot");
      await d.meet(9000);
      d.screen = (await link.screen()) as ScreenName;
      return d;
    } catch (e) {
      const other = await edition(link);
      void link.close();
      throw other ? new Error(`It runs Orak ${other}. This page needs Orak Stellar.`) : e;
    }
  }

  private constructor(link: OrakLink, screen: ScreenName) {
    super(link, screen);
    let filling: { stop(): void } | undefined;
    const still = () => (filling?.stop(), this.hold.set(0));
    link.on("message", (m: { t: string; screen?: ScreenName; on?: boolean }) => {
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
    link.on("close", () => {
      this.gone = true;
      still();
      this.changed();
    });
  }

  /** What an emulated chip says it is. */
  get emulated() {
    return this.link.hello?.signer !== "device";
  }
  /** The next request takes the screen by itself. */
  dismiss() {}
  stop() {
    this.gone = true;
    void this.link.close();
  }
}

/** The other Oraks say hello in words of their own. Asked only when this one's hello found nobody. */
async function edition(link: OrakLink): Promise<string | undefined> {
  const said = () => link.log.map((l) => (l.dir === "in" ? l.line.match(/"chain":"(\w+)"/)?.[1] : undefined)).find(Boolean);
  try {
    if (!said()) link.transport.write('{"type":"hello"}');
    for (let i = 0; i < 15 && !said(); i++) await new Promise((r) => setTimeout(r, 100));
  } catch {
    return undefined; // the cable is out
  }
  const chain = said();
  return chain && chain[0].toUpperCase() + chain.slice(1);
}

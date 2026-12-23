// The physical Orak straight from a web page: the browser's own serial port (Web Serial, in Chrome and Edge on a computer).
// The same lines as over the bridge's USB port; the browser asks the person which port, and the page never sees any other.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { BAUD, Emitter, LineSplitter, USB_VENDORS, type Transport } from "./protocol.js";

/** The part of the browser's SerialPort this needs (TypeScript's DOM types don't have it yet). */
export interface WebSerialPort {
  readonly readable: ReadableStream<Uint8Array> | null;
  readonly writable: WritableStream<Uint8Array> | null;
  open(o: { baudRate: number; bufferSize?: number }): Promise<void>;
  close(): Promise<void>;
  setSignals?(s: { dataTerminalReady?: boolean; requestToSend?: boolean }): Promise<void>;
  getInfo?(): { usbVendorId?: number; usbProductId?: number };
}
interface WebSerial {
  requestPort(o: { filters: { usbVendorId: number }[] }): Promise<WebSerialPort>;
  getPorts(): Promise<WebSerialPort[]>;
  addEventListener?(event: "connect", cb: () => void): void;
}
const serial = () => (globalThis.navigator as { serial?: WebSerial } | undefined)?.serial;

/** Can this browser talk to a real Orak at all? */
export const hasWebSerial = () => !!serial();
/** The browser's own list of ports. Only from a click. null: the person closed it. */
export async function askForPort(): Promise<WebSerialPort | null> {
  try {
    return await serial()!.requestPort({ filters: USB_VENDORS.map((usbVendorId) => ({ usbVendorId })) });
  } catch (e) {
    if ((e as Error).name === "NotFoundError") return null;
    throw e;
  }
}
/** The ports this site was given before, and that are plugged in now. */
export const knownPorts = async () => (await serial()?.getPorts()) ?? [];
/** One of them was plugged in again. Browsers forget a port without a serial number (the CH340 has none) once it is pulled out. */
export const onPortBack = (cb: () => void) => serial()?.addEventListener?.("connect", cb);

export class WebSerialTransport extends Emitter implements Transport {
  readonly label = "USB serial (this browser)";
  private reader?: ReadableStreamDefaultReader<Uint8Array>;
  private writer?: WritableStreamDefaultWriter<Uint8Array>;
  private open_ = false;

  constructor(readonly port: WebSerialPort) {
    super();
  }

  async open() {
    try {
      await this.port.open({ baudRate: BAUD, bufferSize: 16384 });
    } catch (e) {
      // a reload can find it still open; anything else that has the port keeps the browser out
      if ((e as Error).name !== "InvalidStateError") throw new Error("Another program is using the Orak’s port. Close it and try again.");
    }
    // both control lines let go in one step: on these boards one without the other restarts the chip
    await this.port.setSignals?.({ dataTerminalReady: false, requestToSend: false }).catch(() => {});
    if (!this.port.writable) throw new Error("The Orak’s port did not open.");
    this.writer = this.port.writable.getWriter();
    this.writer.closed.catch(() => {});
    this.open_ = true;
    void this.read();
    return this;
  }

  /** Reads until the cable goes. A framing error only ends the stream it happened on: the port then has a new one. */
  private async read() {
    const lines = new LineSplitter((l) => this.emit("line", l));
    let broke: ReadableStream<Uint8Array> | undefined;
    while (this.open_ && this.port.readable && this.port.readable !== broke) {
      const now = this.port.readable, reader = (this.reader = now.getReader());
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value) lines.push(value);
        }
        break; // cancelled, or the other side ended
      } catch {
        broke = now; // the next round takes the new stream, if there is one; the same one again would only fail again, forever
      } finally {
        reader.releaseLock();
      }
    }
    this.gone();
  }

  private gone() {
    if (!this.open_) return;
    this.open_ = false;
    this.emit("close");
  }

  write(line: string) {
    if (!this.open_) throw new Error("The Orak is unplugged.");
    this.writer!.write(new TextEncoder().encode(line + "\n")).catch(() => this.gone());
  }

  async close() {
    const was = this.open_;
    this.open_ = false;
    await this.reader?.cancel().catch(() => {});
    await this.writer?.close().catch(() => {});
    this.writer?.releaseLock();
    await this.port.close().catch(() => {});
    if (was) this.emit("close");
  }
}

// Finding a physical Orak on USB. Without one the bridge says "Plug in your Orak" and refuses to sign; nothing falls
// back to a software key. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { OrakLink, SerialTransport } from "./link.js";

/** USB-serial bridges seen on ESP32 dev boards: CH340/CH9102 (WCH), CP210x (Silicon Labs), FTDI, Espressif USB-JTAG. */
const USB_VENDORS = new Set(["1a86", "10c4", "0403", "303a"]);

export interface FoundPort {
  path: string;
  vendorId?: string;
  productId?: string;
  manufacturer?: string;
}

export async function listCandidatePorts(): Promise<FoundPort[]> {
  let SerialPort: typeof import("serialport").SerialPort;
  try {
    ({ SerialPort } = await import("serialport"));
  } catch (e) {
    throw new Error(`Setup required: the serialport module did not load (${(e as Error).message})`);
  }
  const ports = await SerialPort.list();
  return ports
    .filter((p) => (p.vendorId && USB_VENDORS.has(p.vendorId.toLowerCase())) || /usbserial|wchusbserial|SLAB/i.test(p.path))
    .map((p) => ({ path: p.path, vendorId: p.vendorId, productId: p.productId, manufacturer: p.manufacturer }));
}

/** Opens the first port that answers as an Orak Stellar running the device build. null when none is plugged in. */
export async function findOrak(timeoutMs = 6000): Promise<{ link: OrakLink; port: FoundPort } | null> {
  for (const port of await listCandidatePorts()) {
    const t = new SerialTransport(port.path);
    try {
      await t.open();
      const link = new OrakLink(t);
      const hello = await link.getHello(timeoutMs);
      if (hello.signer === "device") return { link, port };
      await t.close();
    } catch {
      await t.close().catch(() => {});
    }
  }
  return null;
}

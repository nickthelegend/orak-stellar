// Web Serial over the UART of Espressif QEMU. The host never opens a serial port.
// Like demos/src/loader.ts, strap IO0 low for the ROM. Release it for the real reboot.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { QEMU_BIN, QEMU_IMAGE } from "orak-stellar-sdk";

export const image = fs.readFileSync(QEMU_IMAGE);
export const testImage = {
  file: "/orak/qemu.bin", board: "Espressif QEMU esp32 (not the device)", signer: "qemu",
  fw: image.toString("latin1").match(/"t":"hello","fw":"(orak-stellar [\d.]+)"/)[1],
  sha256: createHash("sha256").update(image).digest("hex"),
};

// Self-contained so Playwright can install the same shim before the page loads.
export function serial(scope) {
  let stream;
  scope.receive = (s) => stream?.enqueue(Uint8Array.from(atob(s), c => c.charCodeAt(0)));
  const port = {
    getInfo: () => ({ usbVendorId: 0x1a86, usbProductId: 0x7523 }),
    async open() {
      this.readable = new ReadableStream({ start(c) { stream = c; }, cancel() { stream = null; } });
      this.writable = new WritableStream({ write: b => scope.uart(btoa(String.fromCharCode(...b))) });
    },
    async close() { stream = this.readable = this.writable = null; },
    setSignals: s => scope.signals(s),
  };
  return { requestPort: async () => port };
}

export function wire(before, fault, receive) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "orak-web-")), flash = path.join(dir, "chip.bin");
  fs.writeFileSync(flash, before);
  let q, reset = false, boot = false, sent = 0, starts = 0;
  async function stop() {
    if (q && q.exitCode === null && q.signalCode === null) {
      // The emulated UART can stall during shutdown. Bound cleanup to this child.
      const child = q, ended = once(child, "exit");
      const timeout = setTimeout(() => child.kill("SIGKILL"), 2500);
      child.kill();
      try { await ended; } finally { clearTimeout(timeout); }
    }
    q = null;
  }
  return {
    now: () => fs.readFileSync(flash),
    starts: () => starts,
    async close() { await stop(); fs.rmSync(dir, { recursive: true }); },
    async signals(s) {
      boot = s.dataTerminalReady ?? boot;
      if (s.requestToSend === true) { reset = true; await stop(); }
      if (s.requestToSend !== false || !reset) return;
      reset = false;
      if (!boot) starts++;
      q = spawn(QEMU_BIN, ["-machine", "esp32", "-m", "4M", "-drive", `file=${flash},if=mtd,format=raw`,
        ...(boot ? ["-global", "driver=esp32.gpio,property=strap_mode,value=0x0f"] : []),
        "-nic", "none", "-display", "none", "-monitor", "none", "-serial", "stdio"], { stdio: ["pipe", "pipe", "inherit"] });
      q.stdout.on("data", b => receive(b.toString("base64")));
      await once(q, "spawn");
      await new Promise(r => setTimeout(r, 350));
    },
    async uart(s) {
      const b = Buffer.from(s, "base64");
      if (!q) throw new Error("Cable disconnected.");
      // Substitute the S2 magic in its response.
      if (fault === "chip" && b[2] === 0x0a && b.readUInt32LE(9) === 0x40001000) {
        return receive(Buffer.from("c0010a0400c607000000000000c0", "hex").toString("base64"));
      }
      if (b[2] === 0x11) sent += b.length;
      // Ask the chip for one byte less during verification. Its real MD5 must be refused.
      if (fault === "md5" && sent && b[2] === 0x13) b.writeUInt32LE(image.length - 1, 13);
      if (fault === "pull" && sent > 215000) {
        await stop();
        throw new Error("Cable disconnected.");
      }
      // 115200 baud, 8N1: at most 34 bytes in 3 ms. Larger bursts can overrun QEMU.
      for (let at = 0; at < b.length; at += 32) {
        q.stdin.write(b.subarray(at, at + 32));
        if (at + 32 < b.length) await new Promise(r => setTimeout(r, 3));
      }
    },
  };
}

// Make a throwaway wallet on the emulated chip, through its own setup screen.
export async function wallet() {
  const { OrakLink, WebSerialTransport, PANEL } = await import("orak-stellar-sdk/browser");
  const scope = {}, w = wire(image, "", s => scope.receive(s));
  Object.assign(scope, w);
  const port = await serial(scope).requestPort();
  const usb = new WebSerialTransport(port);
  try {
    await w.signals({ requestToSend: true });
    await w.signals({ requestToSend: false });
    const link = new OrakLink(await usb.open());
    await link.getHello(60000);
    const words = link.wait(m => m.t === "at" && m.screen === "words", 60000, "words");
    link.send({ t: "new_keys" });
    await words;
    const saved = link.wait(m => m.t === "new_keys", 60000, "new wallet");
    await link.touch(PANEL.hold.x, PANEL.hold.y, PANEL.holdMs);
    await saved;
    if (!(await link.getHello()).has_keys) throw new Error("The simulator did not save the wallet.");
    return w.now();
  } finally { await usb.close(); await w.close(); }
}

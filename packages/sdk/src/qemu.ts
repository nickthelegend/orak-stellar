// Runs the Orak Stellar firmware in Espressif QEMU (NOT the device): one QEMU process per virtual Orak, its flash in a
// file of its own (a fresh copy of the image = a fresh, empty Orak), UART0 on a TCP port, and QMP for screenshots of the
// firmware's own frame buffer. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { install } from "./flash.js";
import { OrakLink, TcpTransport } from "./link.js";

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
export const QEMU_BIN = path.join(REPO, "firmware-spike/build/qemu/qemu/bin/qemu-system-xtensa");
export const QEMU_IMAGE = path.join(REPO, "firmware/build/qemu/orak_stellar.ino.merged.bin");
export const QEMU_STATE = path.join(REPO, ".demo/qemu");

export interface QemuOrak {
  name: string;
  link: OrakLink;
  pid: number;
  flash: string;
  screenshot(file: string): Promise<string>;
  stop(): Promise<void>;
  /** the plug, pulled: whatever it was writing stops there */
  cut(): Promise<void>;
  /** ends when the machine does, which with `once` is at its first restart: a crash */
  ended: Promise<unknown>;
}

function setupRequired(what: string): never {
  throw new Error(`Setup required: ${what}`);
}

async function qmp(sock: string, cmd: object): Promise<any> {
  return new Promise((resolve, reject) => {
    const c = net.createConnection(sock);
    let buf = "";
    let stage = 0;
    const timer = setTimeout(() => {
      c.destroy();
      reject(new Error("QMP timeout"));
    }, 10000);
    c.on("data", (d) => {
      buf += d.toString();
      let i: number;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        const m = JSON.parse(line);
        if (m.event) continue;
        if (stage === 0 && m.QMP) {
          stage = 1;
          c.write(JSON.stringify({ execute: "qmp_capabilities" }));
        } else if (stage === 1) {
          stage = 2;
          c.write(JSON.stringify(cmd));
        } else if (stage === 2) {
          clearTimeout(timer);
          c.end();
          m.error ? reject(new Error(m.error.desc)) : resolve(m.return);
        }
      }
    });
    c.on("error", reject);
  });
}

/** PPM (what this QEMU build writes) to PNG, with no native image library: a tiny zlib PNG encoder. */
async function ppmToPng(ppm: string, png: string) {
  const zlib = await import("node:zlib");
  const b = fs.readFileSync(ppm);
  const header = b.toString("latin1", 0, 64).split(/\s+/);
  const [w, h] = [Number(header[1]), Number(header[2])];
  const off = b.length - w * h * 3;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) b.copy(raw, y * (w * 3 + 1) + 1, off + y * w * 3, off + (y + 1) * w * 3);
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const x of buf) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  fs.writeFileSync(
    png,
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", ihdr),
      chunk("IDAT", zlib.deflateSync(raw)),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
  fs.unlinkSync(ppm);
}

const running = new Set<ChildProcess>();
process.on("exit", () => {
  for (const p of running) p.kill();
});

/** The same install as `pnpm phone flash` makes over USB, on a virtual flash. */
export function updateFlash(flash: string, image: Uint8Array = fs.readFileSync(QEMU_IMAGE)) {
  const now = fs.readFileSync(flash), { parts, was } = install((at, n) => now.subarray(at, at + n), image);
  const fd = fs.openSync(flash, "r+");
  try {
    for (const p of parts) fs.writeSync(fd, p.bytes, 0, p.bytes.length, p.at);
  } finally {
    fs.closeSync(fd);
  }
  return was;
}

/**
 * The emulator's clock follows the instructions it has run (8 ns each) and not this computer's. Without it, a busy computer that leaves one of
 * the two emulated cores waiting for 0.3 s looks to the firmware like a core that hangs, and the ESP32's own watchdog restarts it. That watchdog
 * stays on, here and on the phone: this is a setting of the emulator only.
 */
const CLOCK = ["-icount", "shift=3"];

export interface QemuOptions { fresh?: boolean; as?: boolean; once?: boolean; args?: string[] }
function powerOn(name: string, port: number, opts: QemuOptions) {
  if (!fs.existsSync(QEMU_BIN)) setupRequired("Espressif QEMU: run firmware/tools/get-qemu.sh once to fetch it");
  if (!fs.existsSync(QEMU_IMAGE)) setupRequired("the QEMU firmware image: run firmware/tools/build.sh qemu");
  fs.mkdirSync(QEMU_STATE, { recursive: true });
  const flash = path.join(QEMU_STATE, `${name}.bin`);
  if (opts.fresh || !fs.existsSync(flash)) fs.copyFileSync(QEMU_IMAGE, flash);
  else if (!opts.as && fs.statSync(QEMU_IMAGE).mtimeMs > fs.statSync(flash).mtimeMs) updateFlash(flash);
  const sock = path.join(QEMU_STATE, `${name}.qmp`);
  fs.rmSync(sock, { force: true });
  const p = spawn(
    QEMU_BIN,
    [
      "-machine", "esp32", "-m", "4M",
      "-drive", `file=${flash},if=mtd,format=raw`,
      "-nic", "none", "-display", "none", "-monitor", "none",
      "-serial", `tcp:127.0.0.1:${port},server=on,wait=off`,
      "-qmp", `unix:${sock},server=on,wait=off`,
      ...CLOCK,
      ...(opts.once ? ["-no-reboot"] : []),
      ...(opts.args ?? []),
    ],
    { stdio: "ignore" },
  );
  running.add(p);
  const ended = new Promise((r) => p.once("exit", (code, signal) => (running.delete(p), r(signal ?? code))));
  return { p, flash, sock, ended };
}
/** Power for this many ms, or until `done`, then the plug: a start that doesn't get to its end. Returns how long it had. */
export async function powerFor(name: string, port: number, ms: number, done?: () => boolean): Promise<number> {
  const { p, ended } = powerOn(name, port, { as: true }), t0 = Date.now();
  while (Date.now() - t0 < ms && !done?.()) await new Promise((r) => setTimeout(r, done ? 5 : ms));
  const had = Date.now() - t0;
  p.kill("SIGKILL");
  await ended;
  return had;
}

/**
 * Starts a virtual Orak. `fresh` copies the firmware image over its flash (an empty Orak, no keys); otherwise the named Orak
 * keeps the keys it had (its flash file under .demo/qemu), updated when the image is newer. `as` leaves that file alone.
 */
export async function startQemuOrak(name: string, port: number, opts: QemuOptions = {}): Promise<QemuOrak> {
  const { p, flash, sock, ended } = powerOn(name, port, opts);
  const transport = await new TcpTransport("127.0.0.1", port).open();
  const link = new OrakLink(transport);
  const hello = await link.getHello(60000);
  if (hello.signer !== "qemu") throw new Error(`expected the QEMU build on port ${port}, got signer ${hello.signer}`);
  return {
    name,
    link,
    pid: p.pid!,
    flash,
    async screenshot(file: string) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const ppm = file.replace(/\.png$/, "") + ".ppm";
      // QEMU copies the panel on a console refresh: the first dump refreshes, the second captures.
      await qmp(sock, { execute: "screendump", arguments: { filename: ppm } });
      await new Promise((r) => setTimeout(r, 300));
      await qmp(sock, { execute: "screendump", arguments: { filename: ppm } });
      await ppmToPng(ppm, file);
      return file;
    },
    async stop() {
      await link.close().catch(() => {});
      p.kill();
      await ended;
    },
    async cut() {
      p.kill("SIGKILL");
      await ended;
      await link.close().catch(() => {});
    },
    ended,
  };
}

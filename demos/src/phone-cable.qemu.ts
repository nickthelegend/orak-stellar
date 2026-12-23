// `pnpm phone` reads and writes the phone's flash in pieces, because a cable can lose a byte. Here that code and the real esptool talk to the
// ESP32's own boot loader in Espressif QEMU (NOT the phone) through a cable that loses one byte in every 170,000.
//   pnpm test:cable:qemu      after firmware/tools/get-qemu.sh; it needs python3 and esptool (arduino-cli core install esp32:esp32@3.3.10)
// Reading and writing each have a chip of their own and run side by side. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { QEMU_BIN } from "orak-stellar-sdk";
import { esptool, readFlash, writeFlash } from "./phone.js";

const me = fileURLToPath(import.meta.url), CABLE = path.join(path.dirname(me), "cable.py"), KB = 1024, half = process.argv[2];
const check = (ok: boolean, what: string) => {
  if (!ok) throw new Error(`FAIL: ${what}`);
  console.log(`ok   ${what}`);
};
if (!half) {
  const run = (h: string) => new Promise<number>((r) => spawn(process.execPath, [...process.execArgv, me, h], { stdio: "inherit" }).once("exit", (c) => r(c ?? 1)));
  const bad = (await Promise.all(["read", "write"].map(run))).some(Boolean);
  console.log(bad ? "FAILED" : "PASS");
  process.exit(bad ? 1 : 0);
}
if (!fs.existsSync(QEMU_BIN)) throw new Error("Setup required: Espressif QEMU: run firmware/tools/get-qemu.sh once to fetch it");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "orak-cable-")), f = (n: string) => path.join(dir, n), at = half === "read" ? 7483 : 7485, wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const before = crypto.randomBytes(4 * KB * KB); // nothing on it can be guessed, or squeezed into fewer bytes
fs.writeFileSync(f("flash"), before);
const q = spawn(QEMU_BIN, ["-machine", "esp32", "-m", "4M", "-drive", `file=${f("flash")},if=mtd,format=raw`, "-global", "driver=esp32.gpio,property=strap_mode,value=0x0f", // BOOT held
  "-nic", "none", "-display", "none", "-monitor", "none", "-serial", `tcp:127.0.0.1:${at},server=on,wait=off`, "-qmp", `tcp:127.0.0.1:${at + 1},server=on,wait=off`], { stdio: "ignore" });
await wait(1500);
const cable = spawn("python3", [CABLE, String(at), "170000", f("lost")], { stdio: ["ignore", "pipe", "inherit"] });
try {
  const port = await new Promise<string>((r) => cable.stdout!.once("data", (d) => r(String(d).trim())));
  fs.writeFileSync(f("esptool"), `#!/bin/sh\nexec python3 "${CABLE}" esptool ${at + 1} "${esptool()}" "$@"\n`, { mode: 0o755 });
  process.env.ORAK_ESPTOOL = f("esptool");
  const lost = () => (fs.existsSync(f("lost")) ? Number(fs.readFileSync(f("lost"), "utf8")) : 0), now = () => fs.readFileSync(f("flash"));
  if (half === "read") {
    const from = 0x30000, n = 264 * KB, got = readFlash(port, from, n);
    check(lost() > 0 && got.equals(before.subarray(from, from + n)), `reading: ${n / KB} KB in 3 pieces, ${lost()} lost on the way, and every byte is right`);
    check(now().equals(before), "reading changed nothing");
  } else {
    const parts = [{ at: 0x1000, bytes: crypto.randomBytes(28 * KB) }, { at: 0x10000, bytes: crypto.randomBytes(160 * KB) }], want = Buffer.from(before);
    for (const p of parts) want.set(p.bytes, p.at);
    writeFlash(port, parts);
    check(lost() > 0 && now().equals(want), `writing: 188 KB in 3 pieces, ${lost()} lost on the way, and the flash is right, with nothing changed between the parts`);
  }
} finally {
  cable.kill();
  q.kill();
  fs.rmSync(dir, { recursive: true, force: true });
}
process.exit(0);

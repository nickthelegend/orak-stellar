// The ESP32's own boot loader in Espressif QEMU (NOT the phone), behind a serial port that loses a byte now and then: what `pnpm phone`
// talks to in its tests. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { QEMU_BIN } from "orak-stellar-sdk";
import { esptool } from "./phone.js";

const CABLE = path.join(path.dirname(fileURLToPath(import.meta.url)), "cable.py");
export const check = (ok: boolean, what: string) => {
  if (!ok) throw new Error(`FAIL: ${what}`);
  console.log(`ok   ${what}`);
};
/** Runs a test's halves side by side, each in a process of its own, then ends. */
export async function halves(me: string, names: string[]) {
  const run = (h: string) => new Promise<number>((r) => spawn(process.execPath, [...process.execArgv, me, h], { stdio: "inherit" }).once("exit", (c) => r(c ?? 1)));
  const bad = (await Promise.all(names.map(run))).some(Boolean);
  console.log(bad ? "FAILED" : "PASS");
  process.exit(bad ? 1 : 0);
}
/** `flash`: its 4 MB. `at`: two free ports from there. `every`: the cable loses one byte in this many. It holds BOOT down for good. */
export async function startLoader(flash: Uint8Array, at: number, every: number) {
  if (!fs.existsSync(QEMU_BIN)) throw new Error("Setup required: Espressif QEMU: run firmware/tools/get-qemu.sh once to fetch it");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "orak-loader-")), f = (n: string) => path.join(dir, n);
  fs.writeFileSync(f("flash"), flash);
  const q = spawn(QEMU_BIN, ["-machine", "esp32", "-m", "4M", "-drive", `file=${f("flash")},if=mtd,format=raw`, "-global", "driver=esp32.gpio,property=strap_mode,value=0x0f",
    "-nic", "none", "-display", "none", "-monitor", "none", "-serial", `tcp:127.0.0.1:${at},server=on,wait=off`, "-qmp", `tcp:127.0.0.1:${at + 1},server=on,wait=off`], { stdio: "ignore" });
  await new Promise((r) => setTimeout(r, 1500));
  const cable = spawn("python3", [CABLE, String(at), String(every), f("lost")], { stdio: ["ignore", "pipe", "inherit"] });
  const stop = () => {
    cable.kill();
    q.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  };
  process.once("exit", stop);
  const port = await new Promise<string>((r) => cable.stdout!.once("data", (d) => r(String(d).trim())));
  fs.writeFileSync(f("esptool"), `#!/bin/sh\nexec python3 "${CABLE}" esptool ${at + 1} "${esptool()}" "$@"\n`, { mode: 0o755 });
  return {
    port,
    /** the real esptool, with QEMU's own reset in place of the cable's */
    esptool: f("esptool"),
    lost: () => (fs.existsSync(f("lost")) ? Number(fs.readFileSync(f("lost"), "utf8")) : 0),
    now: () => fs.readFileSync(f("flash")),
    stop,
  };
}

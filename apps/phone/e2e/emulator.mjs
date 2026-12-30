// A virtual phone for the tests: it starts one of its own, and stops exactly that one. It never speaks to a phone that is plugged in: its adb
// server is a separate one that takes no USB device, and it knows the virtual phone by its port.
//   ORAK_AVD_HOME=dir ORAK_AVD=name node e2e/emulator.mjs [minutes]     starts it, and keeps it until <dir>/stop is there or the time is over
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { execFile, spawn } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

export const SDK = process.env.ANDROID_HOME ?? path.join(homedir(), "Library/Android/sdk");
const ADB = path.join(SDK, "platform-tools/adb");
export const PORT = 5580, SERIAL = `emulator-${PORT}`;
const env = { ...process.env, ANDROID_ADB_SERVER_PORT: "5099", ANDROID_AVD_HOME: process.env.ORAK_AVD_HOME ?? path.join(homedir(), ".android/avd") };
export const HOME = env.ANDROID_AVD_HOME;
const run = promisify(execFile), wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** adb, for this one virtual phone. */
export const adb = async (...a) => (await run(ADB, ["-s", SERIAL, ...a], { env, maxBuffer: 64 << 20, encoding: "buffer", timeout: 120_000 })).stdout;
export const sh = async (cmd) => (await adb("shell", cmd)).toString();

export async function start({ window = false, gpu = process.env.ORAK_GPU ?? "host", more = [] } = {}) {
  await run(ADB, ["--one-device", "no-usb-device", "start-server"], { env });
  if ((await sh("getprop sys.boot_completed").catch(() => "")).trim() === "1") return { pid: 0, stop: async () => {} }; // one of ours is up already, and whoever started it stops it
  const p = spawn(path.join(SDK, "emulator/emulator"), ["-avd", process.env.ORAK_AVD ?? "orak-phone", "-port", String(PORT), "-no-audio", "-no-boot-anim", "-no-snapshot", "-no-metrics", "-gpu", gpu, ...(window ? [] : ["-no-window"]), ...more], { env, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  for (const s of [p.stdout, p.stderr]) s.on("data", (d) => (log = (log + d).slice(-4000)));
  const stop = async () => {
    if (p.exitCode === null) {
      await adb("emu", "kill").catch(() => {});
      for (let i = 0; i < 60 && p.exitCode === null; i++) await wait(500);
      if (p.exitCode === null) p.kill("SIGKILL");
    }
    await run(ADB, ["kill-server"], { env }).catch(() => {});
  };
  process.once("SIGTERM", () => void stop().then(() => process.exit(143)));
  process.once("SIGINT", () => void stop().then(() => process.exit(130)));
  try {
    await up(() => p.exitCode);
  } catch (e) {
    await stop();
    throw new Error(`${e.message}\n${log}`);
  }
  return { pid: p.pid, stop };
}
/** Waits until it has started, or started again. */
export async function up(gone = () => null, ms = 240_000) {
  for (const t0 = Date.now(); ; await wait(1000)) {
    if (gone() !== null) throw new Error("the virtual phone stopped");
    if (Date.now() - t0 > ms) throw new Error("the virtual phone didn't start in time");
    if ((await sh("getprop sys.boot_completed; getprop init.svc.bootanim").catch(() => "")).replace(/\s+/g, " ").match(/^1(?! running)/)) break;
  }
  await wait(1500);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = path.join(HOME, "stop"), end = Date.now() + Number(process.argv[2] ?? 10) * 60_000;
  rmSync(file, { force: true });
  const phone = await start();
  console.log(`${SERIAL} is up, pid ${phone.pid}. To stop it: touch "${file}"`);
  while (!existsSync(file) && Date.now() < end) await wait(500);
  rmSync(file, { force: true });
  await phone.stop();
  console.log("stopped");
  process.exit(0);
}

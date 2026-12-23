// The day `pnpm phone` meets a phone that runs Orak for X Layer: another layout, with its file area in use where Orak Stellar keeps its keys, and
// a wallet with a PIN. The same commands a person types, on a made-up phone like that, in the ESP32's boot loader in Espressif QEMU (NOT the
// phone), through a cable that loses bytes. No byte of it comes from a real phone.
//   pnpm test:phone:qemu      after firmware/tools/get-qemu.sh and firmware/tools/build.sh qemu
// Four parts, each with a chip of its own, run side by side. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import { FLASH, PANEL, QEMU_IMAGE, QEMU_STATE, REPO, install, startQemuOrak } from "orak-stellar-sdk";
import { check, halves, startLoader } from "./loader.js";

const half = process.argv[2], KB = 1024, SIZE = 4 * KB * KB, SPIFFS = 0xe0000;
if (!half) await halves(fileURLToPath(import.meta.url), ["refuse", "save", "flash", "back"]);

/** One page of settings as the ESP32 keeps them (NVS, version 2): the names and sizes Orak for X Layer uses, and made-up values. */
function settings() {
  const page = Buffer.alloc(4096, 0xff), crc = (b: Buffer) => zlib.crc32(b, 0xffffffff) >>> 0;
  page.writeUInt32LE(0xfffffffe, 0), page.writeUInt32LE(0, 4), (page[8] = 0xfe), page.writeUInt32LE(crc(page.subarray(4, 28)), 28);
  let n = 0;
  const entry = (ns: number, type: number, span: number, chunk: number, key: string, data: Buffer) => {
    const e = Buffer.alloc(32, 0xff);
    e.set([ns, type, span, chunk]);
    e.fill(0, 8, 24).write(key, 8);
    data.copy(e, 24);
    e.writeUInt32LE(crc(Buffer.concat([e.subarray(0, 4), e.subarray(8)])), 4);
    e.copy(page, 64 + 32 * n);
    for (let i = 0; i < span; i++, n++) page[32 + (n >> 2)] &= ~(1 << (2 * (n & 3)));
  };
  const blob = (ns: number, key: string, v: Buffer) => {
    const span = Math.ceil(v.length / 32), head = Buffer.alloc(8, 0xff), index = Buffer.alloc(8, 0xff);
    head.writeUInt16LE(v.length), head.writeUInt32LE(crc(v), 4);
    v.copy(page, 64 + 32 * (n + 1));
    entry(ns, 0x42, span + 1, 0, key, head);
    index.writeUInt32LE(v.length), (index[4] = 1), (index[5] = 0);
    entry(ns, 0x48, 1, 0xff, key, index);
  };
  entry(0, 0x01, 1, 0xff, "orak", Buffer.from([1])); // the drawer they are all in
  for (const [k, size] of [["key", 32], ["pin", 32], ["salt", 16], ["tcal", 16], ["kpmap", 12], ["tries", 1]] as const) blob(1, k, crypto.randomBytes(size));
  return page;
}
const FW = "orak-console 0.3.0", files = crypto.randomBytes(300 * KB);
function madeUpPhone() {
  const b = Buffer.alloc(SIZE, 0xff), table = [[1, 2, 0x9000, 0x5000, "nvs"], [1, 0, 0xe000, 0x2000, "otadata"], [0, 0x10, 0x10000, 0x300000, "app0"], [1, 0x82, FLASH.keys, SPIFFS, "spiffs"], [1, 3, FLASH.dump, 0x10000, "coredump"]] as const;
  crypto.randomFillSync(b, 0x1000, 24 * KB);
  table.forEach(([type, sub, at, size, name], i) => {
    const e = b.subarray(FLASH.table + 32 * i, FLASH.table + 32 * i + 32).fill(0);
    e.writeUInt16LE(0x50aa), e.set([type, sub], 2), e.writeUInt32LE(at, 4), e.writeUInt32LE(size, 8), e.write(name, 12);
  });
  settings().copy(b, FLASH.nvs);
  crypto.randomFillSync(b, FLASH.app, 1400 * KB);
  b.write(FW, FLASH.app + 700 * KB);
  files.copy(b, FLASH.keys);
  return b;
}
const old = madeUpPhone(), dir = fs.mkdtempSync(path.join(os.tmpdir(), "orak-old-")), copies = () => fs.readdirSync(dir).sort();
process.once("exit", () => fs.rmSync(dir, { recursive: true, force: true }));
type Loader = Awaited<ReturnType<typeof startLoader>>;
/** `pnpm phone <these>`, as a person's own command, with nobody there to answer it. */
const phone = (l: Loader, ...what: string[]) =>
  new Promise<{ ok: boolean; said: string }>((done) => {
    const p = spawn(process.execPath, [...process.execArgv, path.join(REPO, "demos/src/phone.ts"), ...what], { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, ORAK_PORT: l.port, ORAK_ESPTOOL: l.esptool, ORAK_BACKUPS: dir, ORAK_IMAGE: QEMU_IMAGE } });
    let said = "";
    for (const o of [p.stdout, p.stderr]) o.on("data", (d) => (said += d));
    p.once("exit", (c) => done({ ok: c === 0, said }));
  });
const refused = (r: { ok: boolean; said: string }, why: RegExp, l: Loader, what: string) => check(!r.ok && why.test(r.said) && l.now().equals(old), `${what}: "${/STOPPED: (.*)/.exec(r.said)?.[1]}"`);
const wallet = (b: Buffer) => b.subarray(FLASH.nvs + 64, FLASH.nvs + 64 + 32 * 19);

const put = (b: Uint8Array) => fs.writeFileSync(path.join(dir, "orak-2026-01-01-00-00-00.bin"), b, { mode: 0o600 });
const stale = Buffer.from(old);
stale[FLASH.keys + 99] ^= 1, stale[FLASH.app + 50] ^= 1;
const parts = install((at, n) => old.subarray(at, at + n), fs.readFileSync(QEMU_IMAGE), old).parts;
const updated = Buffer.from(old);
for (const p of parts) updated.set(p.bytes, p.at);

if (half === "refuse") {
  const l = await startLoader(old, 7487, 1_500_000);
  refused(await phone(l, "flash", "--yes"), /no saved copy/, l, "without a copy it refuses");
  put(stale);
  refused(await phone(l, "flash", "--yes"), /spiffs.*896 KB.*copy doesn't hold what is there now/, l, "with a copy from before the files changed it refuses");
  put(old);
  refused(await phone(l, "flash"), /nobody said yes/, l, "with a good copy it says what it will clear, and does nothing until somebody says yes");
  l.stop();
} else if (half === "save") {
  const l = await startLoader(old, 7489, 1_500_000);
  put(stale);
  const s = await phone(l, "save"), made = path.join(dir, copies().at(-1)!);
  check(s.ok && /2 of 32 pieces/.test(s.said) && /It holds Orak for X Layer/.test(s.said) && copies().length === 2 && fs.readFileSync(made).equals(old) && (fs.statSync(made).mode & 0o777) === 0o600, "save reads the two pieces that differ, knows Orak for X Layer, and the new copy is every byte of the phone");
  const again = await phone(l, "save");
  check(again.ok && /still exactly what is on the phone/.test(again.said) && copies().length === 2 && l.now().equals(old), "save again says the copy still fits, and makes no other one");
  l.stop();
} else if (half === "flash") {
  const l = await startLoader(old, 7491, 1_500_000);
  put(old);
  const f = await phone(l, "flash", "--yes"), now = l.now();
  check(f.ok && /"spiffs" area, 896 KB. 8 KB of that will be cleared/.test(f.said) && now.equals(updated), "with a good copy and a yes, Orak Stellar is on it, and nothing else changed");
  check(now.subarray(FLASH.nvs, FLASH.nvsEnd).equals(old.subarray(FLASH.nvs, FLASH.nvsEnd)) && now.subarray(FLASH.keysEnd, FLASH.end).equals(old.subarray(FLASH.keysEnd, FLASH.end)), `the old wallet and ${files.length / KB - 8} KB of files are still there, byte for byte`);
  l.stop();
  // it starts, and is used
  fs.mkdirSync(QEMU_STATE, { recursive: true });
  const was = path.join(QEMU_STATE, "phone-old.bin");
  fs.writeFileSync(was, now);
  const q = await startQemuOrak("phone-old", 7493, { as: true }), hello = await q.link.getHello();
  check(!hello.has_keys && !hello.locked, "it starts there, without keys and without asking for the old PIN");
  const keys = q.link.wait((m) => m.t === "new_keys" || m.t === "error", 60_000, "new keys");
  q.link.send({ t: "new_keys" });
  await q.link.wait((m) => m.t === "at" && m.screen === "words", 30_000, "the words' screen").catch(() => {});
  await q.link.touch(PANEL.hold.x, PANEL.hold.y, PANEL.holdMs);
  const m = await keys;
  await q.stop();
  const used = fs.readFileSync(was);
  check(m.t === "new_keys" && used.subarray(FLASH.keys, FLASH.keysEnd).includes("OVK1") && wallet(used).equals(wallet(old)), "it makes keys of its own there, and the old wallet's settings are still what they were");
  fs.rmSync(was);
} else {
  put(old);
  // a phone that was updated and used, and whose way back stopped once in the middle
  updated.write("OVK1", FLASH.keys), crypto.randomFillSync(updated, FLASH.keys + 4, 4000), crypto.randomFillSync(updated, FLASH.nvs + 3000, 500), updated.fill(0xff, FLASH.dump);
  old.copy(updated, 0x20000, 0x20000, 0x60000);
  const l = await startLoader(updated, 7495, 1_500_000), r = await phone(l, "back");
  check(r.ok && /All 32 pieces are as in the copy/.test(r.said) && l.now().equals(old), `back: ${/(\d+) of 32 pieces are not/.exec(r.said)?.[1]} of 32 pieces differed, were written and compared, and all 4 MB are as they were`);
  l.stop();
}
process.exit(0);

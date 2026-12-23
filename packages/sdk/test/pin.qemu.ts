// The PIN and the vault on the ESP32 firmware in Espressif QEMU (NOT the phone): an update of an Orak that already has keys, the
// plug pulled again and again, a crash with the opened keys in memory, and the wipe. After each step the whole 4 MB flash is
// searched for the keys and the words.
//   pnpm test:pin:qemu     after firmware/tools/get-qemu.sh and firmware/tools/build.sh qemu
//   pnpm test:pin:qemu set locked   only those parts, of: update, unread, table, set, locked, crash, ten. Each passes or fails on its own; the last
//                          three start from the phone that `set` locked, and only if it has the same firmware
//   PIN_IMAGE=<merged.bin> another image than the one that was just built, to see a part fail on it
//   OLD_IMAGE=<merged.bin> an image from before the vault (d9cccda or older), for the update. Without it that part can't run, and the test fails
//   SHOTS=<folder>         keeps its screens
// The words are SEP-0005's published test phrase. No network. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { mnemonicToEntropy, mnemonicToSeedSync } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { FLASH, PANEL, QEMU_IMAGE, QEMU_STATE, powerFor, startQemuOrak, firmwareOf, updateFlash, type QemuOrak } from "../src/index.js";
import { SEP5_24, independentKeys, typeAll } from "./backup-words.js";

const IMAGE = process.env.PIN_IMAGE || QEMU_IMAGE, PORT = 7473, NAME = "pin", FILE = path.join(QEMU_STATE, `${NAME}.bin`), PIN = "271828", KEYS = independentKeys(SEP5_24);
const SLOW = 60_000; // GitHub's two cores need 5 s and more where a Mac needs one
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const check = (ok: boolean, what: string) => {
  if (!ok) throw new Error(`FAIL: ${what}`);
  console.log(`ok   ${what}`);
};
/** `n` moments to pull the plug, from before a change until after it. How long it takes is measured each time: computers differ. */
const across = (from: number, to: number, n: number) => Array.from({ length: n }, (_, i) => Math.max(20, Math.round(from + ((to - from) * i) / (n - 1))));
const at16 = (n: number[]) => Uint8Array.from(n.flatMap((x) => [x & 255, x >> 8]));
/** Everything that would give the account away, in every form this firmware has it in. */
const SECRETS: Record<string, Uint8Array> = {
  "the 32 bytes the words stand for": mnemonicToEntropy(SEP5_24, wordlist),
  "the seed": mnemonicToSeedSync(SEP5_24),
  "today's secret key": KEYS.edSecret,
  "the quantum-safe key's seed": KEYS.xi,
  "the words": new TextEncoder().encode(SEP5_24.split(" ").slice(0, 3).join(" ")),
  "the words' numbers": at16(SEP5_24.split(" ").slice(0, 6).map((w) => wordlist.indexOf(w))),
};
const flash = () => fs.readFileSync(FILE);
const found = (b = flash()) => Object.entries(SECRETS).flatMap(([name, s]) => {
  const at = b.indexOf(s);
  return at < 0 ? [] : [`${name} at 0x${at.toString(16)}`];
});
const within = (b: Buffer, x: Uint8Array, from: number, to: number) => b.indexOf(x) >= from && b.indexOf(x) < to;
const nothing = (when: string) => check(found().length === 0, `${when}: no key and no word anywhere in the 4 MB${found().length ? `, but ${found().join(", ")}` : ""}`);
/** The vault's record in the flash: its PIN flag, its rounds and the tries that are open. */
function record(b = flash()) {
  const s = [FLASH.keys, FLASH.keys + 4096].filter((a) => b.toString("latin1", a, a + 4) === "OVK1").sort((x, y) => b.readUInt32LE(y + 4) - b.readUInt32LE(x + 4))[0];
  if (s === undefined) return null;
  let open = b.readUInt32LE(s + 12);
  for (let i = 0; i < 448; i++) {
    const [tried, opened] = [b.readUInt32LE(s + 0x200 + i * 8), b.readUInt32LE(s + 0x204 + i * 8)];
    if (tried !== 0xffffffff) open = opened === 0 ? 0 : open + 1;
  }
  return { pin: !!(b.readUInt32LE(s + 8) & 1), rounds: b.readUInt32LE(s + 16), open };
}

let q!: QemuOrak;
const start = async (opts: Parameters<typeof startQemuOrak>[2] = {}) => (q = await startQemuOrak(NAME, PORT, { as: true, ...opts }));
const on = async (screen: string, ms = 90_000) => {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await wait(250)) if ((await q.link.screen(SLOW)) === screen) return true;
  return false;
};
const shot = async (name: string) => process.env.SHOTS && void (await q.screenshot(path.join(process.env.SHOTS, `${name}.png`)));
const type = async (keys: string) => {
  for (const k of keys) {
    const up = q.link.wait((m) => m.t === "key_up", SLOW, `the ${k} key`);
    q.link.send({ t: "key", k, ms: 60 });
    await up;
  }
};
/** Six digits, and with three tries left the hold that goes with them. */
const enter = async (pin: string) => {
  const left = 10 - record()!.open;
  await type(pin);
  if (left > 3) return;
  const up = q.link.wait((m) => m.t === "key_up", SLOW, "the hold");
  q.link.send({ t: "key", k: "#", ms: PANEL.holdMs });
  await up;
};
/** It went off in the middle of a check: it says so, and does the work of one on nothing before it takes the next PIN. */
const goOn = async () => {
  const tries = record()!.open;
  if (!(await on("pin_power"))) throw new Error("FAIL: it doesn't say that a check was cut short");
  await type("#");
  if (!(await on("pin", 240_000))) throw new Error(`FAIL: trying out the power never came to an end: it shows ${await q.link.screen(SLOW)}`);
  if (record()!.open !== tries) throw new Error(`FAIL: trying out the power cost or gave back a try: ${tries} open before, ${record()!.open} after`);
};
const says = (...t: string[]) => q.link.wait((m) => t.includes(m.t), 120_000, t.join(" or "));
const holdUntil = async (screen: string, key: string) => {
  for (let i = 0; i < 8 && (await q.link.screen(SLOW)) === screen; i++) {
    q.link.send({ t: "key", k: key, ms: PANEL.holdMs + 200 });
    await wait(3000);
  }
};
const unlock = async () => {
  const up = says("unlocked");
  await enter(PIN);
  return up;
};
const keep = (b: Buffer) => fs.writeFileSync(FILE, b);
/** The phone as `set` leaves it: the test's words, its PIN on, no try open. The parts after it start from here. */
const LOCKED = path.join(QEMU_STATE, `${NAME}-locked.bin`);
const lockedPhone = () => {
  const b = fs.existsSync(LOCKED) ? fs.readFileSync(LOCKED) : undefined, [, now] = firmwareOf(fs.readFileSync(QEMU_IMAGE));
  if (!b?.subarray(now.at, now.at + now.bytes.length).equals(now.bytes)) throw new Error("FAIL: no locked phone with this firmware yet. Run the part `set` first");
  keep(b);
  if (!record()?.pin || record()!.open) throw new Error("FAIL: that phone isn't locked, or has tries open");
};

/** A part that couldn't run. The others still do, but then the test as a whole has not passed. */
let missing: string | undefined;
async function update() {
  const old = process.env.OLD_IMAGE;
  if (!old) return void (missing = "an update from before the vault: OLD_IMAGE isn't set");
  console.log("\nAn Orak with keys, on the old firmware and the old partition table:");
  fs.copyFileSync(old, FILE);
  await start();
  const back = says("restored");
  await q.link.restore(SEP5_24);
  await wait(3000);
  await holdUntil("restore", "#");
  await back;
  await q.stop();
  const before = flash(), ent = SECRETS["the 32 bytes the words stand for"];
  check(within(before, ent, FLASH.nvs, FLASH.nvsEnd), "the old firmware kept the keys readable in NVS, and this search finds them");
  fs.writeFileSync(path.join(QEMU_STATE, "old.bin"), before);

  // only the app, onto the old partition table
  const [, app] = firmwareOf(fs.readFileSync(QEMU_IMAGE)), half = Buffer.from(before);
  half.set(app.bytes.subarray(FLASH.app - FLASH.nvsEnd), FLASH.app);
  keep(half);
  await start();
  check((await on("no_keys")) && !q.link.hello!.has_keys, "the new app alone, without its partition table, opens nothing");
  await shot("1-half-an-update");
  const no = says("error");
  q.link.send({ t: "new_keys" });
  check(/memory doesn't answer/.test((await no).error), "and makes no new keys either");
  await q.stop();
  const after = flash();
  check(after.subarray(FLASH.nvs, FLASH.nvsEnd).equals(before.subarray(FLASH.nvs, FLASH.nvsEnd)) && after.subarray(FLASH.keys).equals(before.subarray(FLASH.keys)), "it changed no stored byte");

  // the whole update, with the plug pulled during its first starts
  const updated = () => {
    keep(before);
    if (updateFlash(FILE) !== "ours") throw new Error("FAIL: the install took it for a phone without keys of ours");
  };
  const isOld = (b = flash()) => b.subarray(0, FLASH.keys).indexOf(ent) >= 0, isMoved = (b = flash()) => b.indexOf(ent, FLASH.keys) >= 0;
  updated();
  const from = await powerFor(NAME, PORT, SLOW, () => isMoved());
  updated();
  const to = await powerFor(NAME, PORT, SLOW, () => !isOld());
  const left = { before: 0, both: 0, after: 0 };
  let cuts = 0;
  // eight by the clock, a start being faster or slower each time; two at the moment the new copy is there, and two at the moment the old one is gone
  for (const [ms, done] of [...across(from * 0.4, to * 1.3, 8).map((ms) => [ms] as const), ...[isMoved, isMoved, () => !isOld(), () => !isOld()].map((d) => [SLOW, () => d()] as const)]) {
    updated();
    for (let i = 0; i < 2; i++) { // cut, and cut again while it puts things right
      await powerFor(NAME, PORT, i && done ? from : ms, i ? undefined : done);
      if (!i) left[!isMoved() ? "before" : isOld() ? "both" : "after"]++;
      cuts++;
    }
    await start();
    await on("home");
    if ((await q.link.keys()).address !== KEYS.address) throw new Error(`FAIL: other keys after a cut at ${ms} ms`);
    await q.stop();
    const b = flash();
    if (b.subarray(0, FLASH.keys).indexOf(ent) >= 0) throw new Error(`FAIL: the old copy is still there after a cut at ${ms} ms`);
  }
  check(left.before > 0 && left.after > 0, `the whole update keeps the same keys, with the plug pulled ${cuts} times in its first starts: ${left.before} times before they had moved, ${left.both} times with both copies there, ${left.after} times after`);
  const now = flash(), nvs = [...before.subarray(FLASH.nvs, FLASH.nvsEnd)].filter((x, i) => x !== now[FLASH.nvs + i]).length;
  check(within(now, ent, FLASH.keys, FLASH.keysEnd) && now.indexOf(ent, now.indexOf(ent) + 1) < 0, `they moved from NVS to the vault, and are nowhere else (${nvs} bytes of NVS changed)`);

  // The same phone, but its wallet is another firmware's: that NVS page, with the name of the space it is in changed.
  const other = Buffer.from(before), e = other.indexOf("orak-xlm\0", FLASH.nvs) - 8, crc = () => zlib.crc32(Buffer.concat([other.subarray(e, e + 4), other.subarray(e + 8, e + 32)]), 0xffffffff);
  if (crc() !== other.readUInt32LE(e + 4)) throw new Error("FAIL: that isn't an NVS entry as this test knows them");
  other.write("orak-sol", e + 8, "latin1");
  other.writeUInt32LE(crc(), e + 4);
  keep(other);
  check(updateFlash(FILE) === "other", "a phone with another firmware's wallet: the install says so");
  await start();
  check(await on("no_keys"), "Orak Stellar starts on it without keys");
  const made = says("restored");
  await type("#" + typeAll(SEP5_24));
  await on("restore");
  await wait(3000);
  await holdUntil("restore", "#");
  await made;
  await on("home");
  await type("*#" + PIN);
  const set = says("pin");
  await type(PIN);
  await set;
  await q.stop();
  const then = flash(), gone = [...other.subarray(FLASH.nvs, FLASH.nvsEnd)].map((x, i) => [x, then[FLASH.nvs + i], i]).filter(([x, y]) => x !== 0xff && x !== y);
  check(gone.every(([, , i]) => i % 4096 >= 32 && i % 4096 < 64) && within(then, ent, FLASH.nvs, FLASH.nvsEnd), `with keys and a PIN of its own on it, that wallet still has every byte it had (${gone.length} bytes of NVS's own bookkeeping changed)`);
}

/** An Orak with keys from before the vault, and a part of its settings that can't be read. Older firmware took itself for a new phone
 *  there, and ESP-IDF erased what it couldn't read before any of our code ran. */
async function unread() {
  console.log("\nAn update onto settings that can't be read:");
  const file = path.join(QEMU_STATE, "old.bin");
  if (!fs.existsSync(file)) throw new Error("FAIL: no old Orak yet. Run the part `update` first");
  const old = fs.readFileSync(file), page = old.indexOf("orak-xlm\0", FLASH.nvs) & ~4095;
  const at = old.indexOf("ent\0", page + 32) - 8, stored = (b: Buffer) => Buffer.concat([b.subarray(FLASH.nvs, FLASH.nvsEnd), b.subarray(FLASH.keys)]);
  if (page < FLASH.nvs || page >= FLASH.nvsEnd || at < page) throw new Error("FAIL: that old Orak has no wallet in its settings");
  const phone = () => {
    keep(old);
    if (updateFlash(FILE, fs.readFileSync(IMAGE)) !== "ours") throw new Error("FAIL: the install took it for a phone without keys of ours");
    return flash();
  };
  // an older, full page before the wallet's. One wrong bit in its state (0xfc to 0xf8) says that it is being cleared, and then ESP-IDF erases the newest
  const older = (b: Buffer, state: number) => {
    const q = page === FLASH.nvs ? page + 4096 : FLASH.nvs;
    if (b.subarray(q, q + 4096).some((x) => x !== 0xff)) throw new Error("FAIL: that old Orak has more settings than this test knows");
    b.copy(b, q, page, page + 32);
    b.fill(0, q + 32, q + 4096);
    b[q] = state;
    b[page + 4] = 1; // the wallet's page is the second one
    b.writeUInt32LE(zlib.crc32(b.subarray(page + 4, page + 28), 0xffffffff), page + 28);
  };
  const hurt: [string, (b: Buffer) => void][] = [
    ["one wrong bit in the header of its page", (b) => (b[page + 4] ^= 1)],
    ["one wrong bit in the wallet's own entry", (b) => (b[at + 9] ^= 1)],
    ["one wrong bit in the wallet itself", (b) => (b[at + 32] ^= 1)],
    ["one wrong bit in the name of its space", (b) => (b[page + 64 + 8] ^= 1)],
    ["one wrong bit in the state of another page", (b) => older(b, 0xf8)],
  ];
  for (const [what, damage] of hurt) {
    const b = phone();
    damage(b);
    keep(b);
    for (let i = 0; i < 2; i++) { // and at the start after it
      await start();
      if (!(await on("no_keys"))) throw new Error(`FAIL: ${what}: it shows ${await q.link.screen(SLOW)}`);
      for (const ask of ["new_keys", "restore"]) {
        const no = q.link.wait((m) => m.t === "error", 15_000, "a refusal").catch(() => null);
        q.link.send({ t: ask });
        const m = await no;
        if (!m || !/may be keys on this Orak/.test(m.error)) throw new Error(`FAIL: ${what}: asked for ${ask}, it ${m ? `says "${m.error}"` : `shows ${await q.link.screen(SLOW)}`}`);
      }
      if (!i && what === hurt[0][0]) await shot("1b-settings-unread");
      await q.stop();
      if (!stored(flash()).equals(stored(b))) throw new Error(`FAIL: ${what}: it changed the settings or the vault`);
    }
    check(true, `${what}: it makes no new keys and takes no words, and two starts change no stored byte`);
  }
  // the same phone without damage, and one that never had a wallet: neither is stopped by this
  phone();
  await start();
  check((await on("home")) && (await q.link.keys()).address === KEYS.address, "without damage the same phone has its keys");
  await q.stop();
  const two = phone();
  older(two, 0xfc);
  keep(two);
  await start();
  check((await on("home")) && (await q.link.keys()).address === KEYS.address, "also with that other page, when its state is right");
  await q.stop();
  const bare = phone();
  bare.fill(0xff, FLASH.nvs, FLASH.nvsEnd);
  keep(bare);
  await start();
  await on("no_keys");
  q.link.send({ t: "new_keys" });
  check(await on("words"), "and a phone with empty settings makes new keys");
}

/** The partition table's own checksum, after a change to an entry. */
const seal = (b: Buffer) => {
  const md5 = b.indexOf(Buffer.concat([Buffer.from([0xeb, 0xeb]), Buffer.alloc(14, 0xff)]), FLASH.table);
  if (md5 < 0 || md5 > FLASH.nvs) throw new Error("FAIL: that partition table has no checksum");
  crypto.createHash("md5").update(b.subarray(FLASH.table, md5)).digest().copy(b, md5 + 16);
};

/** This firmware with keys, under a partition table that isn't its own: the "keys" of another edition, an older layout, or none. */
async function table() {
  console.log("\nThis firmware under another partition table:");
  const file = path.join(QEMU_STATE, "old.bin");
  if (!fs.existsSync(file)) throw new Error("FAIL: no old Orak yet. Run the part `update` first");
  const old = fs.readFileSync(file), ent = SECRETS["the 32 bytes the words stand for"], home = async () => (await on("home")) && (await q.link.keys()).address === KEYS.address;
  keep(old);
  if (updateFlash(FILE, fs.readFileSync(IMAGE)) !== "ours") throw new Error("FAIL: the install took it for a phone without keys of ours");
  const unmoved = flash(); // the wallet is still in the settings
  await start();
  check((await home()) && within(flash(), ent, FLASH.keys, FLASH.keysEnd), "its own table: the keys are at 0x310000, and it opens them");
  await q.stop();
  const mine = flash(), entry = (b: Buffer) => b.indexOf("keys\0", FLASH.table) - 12;
  // the two editions beside it have a wallet each, in the same kind of vault. Here they are copies of this one, so opening one would show
  for (const at of [0x312000, 0x314000]) mine.copy(mine, at, FLASH.keys, FLASH.keysEnd);
  const to = (at: number, size = 0x2000) => (b: Buffer) => (b.writeUInt32LE(at, entry(b) + 4), b.writeUInt32LE(size, entry(b) + 8), seal(b));
  const older = (b: Buffer) => old.copy(b, FLASH.table, FLASH.table, FLASH.nvs);
  const cases: [string, Buffer, (b: Buffer) => void][] = [
    ["Orak Solana's table", mine, to(0x312000)],
    ["Orak Base's table", mine, to(0x314000)],
    ["a place of another size", mine, to(FLASH.keys, 0x1000)],
    ["an older Orak Stellar's table", mine, older],
    ["an older Orak Stellar's table, and the wallet still in the settings", unmoved, older],
    ["a table without a place for keys", mine, (b) => {
      const e = entry(b), end = b.indexOf(Buffer.from([0xeb, 0xeb, 0xff, 0xff]), FLASH.table);
      b.copy(b, e, e + 32, end + 32);
      b.fill(0xff, end, end + 32);
      seal(b);
    }],
  ];
  for (const [what, phone, change] of cases) {
    const b = Buffer.from(phone);
    change(b);
    if (b.equals(phone)) throw new Error(`FAIL: ${what}: the table is still this firmware's own`);
    keep(b);
    for (let i = 0; i < 2; i++) { // and at the start after it
      await start();
      if (!(await on("no_keys")) || q.link.hello!.has_keys) throw new Error(`FAIL: ${what}: it shows ${await q.link.screen(SLOW)}`);
      for (const ask of ["new_keys", "restore"]) {
        const no = q.link.wait((m) => m.t === "error", 15_000, "a refusal").catch(() => null);
        q.link.send({ t: ask });
        const m = await no;
        if (!m || !/memory doesn't answer/.test(m.error)) throw new Error(`FAIL: ${what}: asked for ${ask}, it ${m ? `says "${m.error}"` : `shows ${await q.link.screen(SLOW)}`}`);
      }
      await type("#");
      if ((await q.link.screen(SLOW)) !== "no_keys") throw new Error(`FAIL: ${what}: # leads to ${await q.link.screen(SLOW)}`);
      if (!i && what === cases[0][0]) await shot("1c-another-table");
      await q.stop();
      const now = flash(), at = now.findIndex((x, k) => x !== b[k]);
      if (at >= 0) throw new Error(`FAIL: ${what}: it changed the flash at 0x${at.toString(16)}`);
    }
    phone.copy(b, FLASH.table, FLASH.table, FLASH.nvs);
    keep(b);
    await start();
    check(await home(), `${what}: it opens nothing, makes no keys, takes no words, and two starts change no byte of the 4 MB. With its own table back it has its keys`);
    await q.stop();
  }
}

async function set() {
  console.log("\nA new Orak, its words typed on it, and a PIN:");
  await start({ fresh: true });
  await on("no_keys");
  const back = says("restored");
  await type("#" + typeAll(SEP5_24));
  check(await on("restore"), "24 words are in");
  await wait(3000);
  await holdUntil("restore", "#");
  await back;
  await on("home");
  await shot("2-home");
  await type("*");
  await shot("3-no-pin-yet");
  await type("#" + PIN.slice(0, 3));
  await shot("4-choose");
  await type(PIN.slice(3));
  await wait(300);
  const open = flash(); // two sectors, still without a PIN
  const done = says("pin"), t0 = Date.now();
  await type(PIN);
  check((await done).pin === true, `the PIN is set, ${Date.now() - t0} ms after its last digits`);
  const takes = Date.now() - t0;
  await shot("5-on");
  const r = record()!;
  check(r.pin && r.rounds >= 10_000, `${r.rounds.toLocaleString("en-US")} rounds: what this QEMU does in 1.5 s, not what the phone will`);
  nothing("with a PIN on");
  const locked = flash();

  // the plug, while a PIN is being set
  let kept = 0, was = 0;
  for (const ms of across(60, takes + 600, 7)) {
    await q.cut();
    keep(open);
    await start();
    await on("home");
    await type("*#" + PIN + PIN);
    await wait(ms);
    await q.cut();
    await start();
    if (q.link.hello!.locked) was++, await unlock();
    else kept++;
    await on("home");
    if ((await q.link.keys()).address !== KEYS.address) throw new Error(`FAIL: keys lost by a cut ${ms} ms into setting a PIN`);
  }
  check(kept > 0 && was > 0, `the plug pulled while it was being set: ${kept} times no PIN yet, ${was} times the PIN was on, and the same keys each time`);
  await q.cut();
  fs.writeFileSync(LOCKED, locked);
}

async function locked() {
  console.log("\nLocked:");
  lockedPhone();
  await start();
  check((await q.link.screen(SLOW)) === "pin" && q.link.hello!.locked === true && !q.link.hello!.address, "it starts locked and names no address");
  await shot("6-locked");
  for (let n = 1; n <= 4; n++) {
    await type("000000");
    await wait(n % 2 ? 60 : 500); // before it can have finished checking
    await q.cut();
    if (record()!.open !== n) throw new Error(`FAIL: ${record()!.open} tries counted after ${n}`);
    await start();
    if (n === 1) {
      await on("pin_power");
      await shot("6b-went-off");
    }
    await goOn();
  }
  check(true, "a wrong PIN with the plug pulled before the answer counts, 4 times out of 4, and the next start says so");
  await type("000000");
  await wait(6000);
  await shot("7-wrong");
  // the right one, with the plug pulled while it is being checked: the count goes up like any other, and only an opened key clears it
  let counted = 0, opened = 0, held = false;
  for (const ms of [60, 500, 1100]) {
    const tries = record()!.open;
    if (tries === 7) {
      await type(PIN);
      await wait(4000);
      check((held = record()!.open === 7), "with three tries left six digits alone check nothing");
      await shot("7b-hold");
      await type("*".repeat(6));
    }
    await enter(PIN);
    await wait(ms);
    await q.cut();
    const now = record()!.open;
    if (now === tries + 1) counted++;
    else if (now === 0) opened++;
    else throw new Error(`FAIL: ${tries} tries became ${now}`);
    await start();
    if (!q.link.hello!.locked) throw new Error("FAIL: it started open");
    if (now) await goOn();
  }
  if (!held) throw new Error("FAIL: it never got down to three tries, so the hold wasn't checked");
  check(counted > 0, `the right one with the plug pulled while it is being checked: ${counted} times it counts as a try, ${opened} times it had already opened`);
  const t1 = Date.now();
  check((await unlock()).address === KEYS.address, `the right one opens the same keys, ${Date.now() - t1} ms from its first digit`);
  await wait(500);
  check(record()!.open === 0, "and only then the tries start again");
  await shot("8-menu-of-home");
}

async function crash() {
  console.log("\nA crash while the opened keys are on a task's stack:");
  lockedPhone();
  const normal = flash();
  const now = async () => {
    const n = q.link.log.length, says = () => q.link.log.slice(n).some((l) => l.line.includes("abort() was called"));
    q.link.send({ t: "crash" });
    await wait(300);
    await type(PIN);
    for (const t0 = Date.now(); !says() && Date.now() - t0 < 120_000; ) await wait(50); // the keys open first, and that takes a while
    if (!says()) throw new Error("FAIL: it didn't crash");
  };
  // the partition table as the Arduino core has it, with room for a crash dump: proves that this search would find one
  const table = Buffer.from(normal), entry = table.indexOf("olddump\0", 0x8000) - 12;
  table[entry + 2] = 1; // type data
  table[entry + 3] = 3; // subtype coredump
  seal(table);
  keep(table);
  await start({ once: true });
  await now();
  await Promise.race([q.ended, wait(120_000)]);
  const dumped = found().filter((f) => Number(f.split(" at ")[1]) >= FLASH.dump);
  check(dumped.length > 0, `with a crash-dump partition the dump holds ${dumped.join(", ")}`);
  const dirty = flash();
  keep(normal);
  await start();
  await now();
  await q.link.getHello(SLOW); // it restarts by itself
  await goOn();
  nothing("with this firmware's own partition table, after the same crash");
  check(flash().subarray(FLASH.dump).every((x) => x === 0xff), "no dump was written");
  await q.cut();
  normal.copy(dirty, 0, 0, FLASH.dump); // this firmware on a phone that has an old dump
  keep(dirty);
  check(found().length > 0, "an old dump that an earlier firmware left is there");
  await start();
  await on("pin");
  nothing("one start of this firmware later");
  check((await unlock()).address === KEYS.address, "and the PIN still opens the same keys");
}

async function ten() {
  console.log("\nTen wrong ones:");
  lockedPhone();
  await start();
  for (let i = 0; i < 9; i++) {
    await enter("111111");
    for (const t0 = Date.now(); record()!.open < i + 1 && Date.now() - t0 < SLOW; ) await wait(50);
    await wait(2500);
  }
  await shot("9-one-left");
  await q.cut();
  const last = flash();
  await start();
  await enter("111111");
  const t2 = Date.now();
  while (record() && Date.now() - t2 < SLOW) await wait(10);
  const wipe = Date.now() - t2;
  await q.cut();
  let gone = 0;
  for (const ms of across(20, wipe + 300, 6)) {
    keep(last);
    await start();
    await enter("111111");
    await wait(ms);
    await q.cut();
    await start();
    if (q.link.hello!.has_keys) throw new Error(`FAIL: an eleventh try after a cut ${ms} ms into the tenth`);
    gone++;
    await q.cut();
    if (record() || found().length) throw new Error(`FAIL: something is left after a cut ${ms} ms into the wipe`);
  }
  check(true, `the tenth erases the keys, also when the plug is pulled during it: ${gone} of ${gone}`);
  keep(last);
  await start();
  const wiped = says("wiped");
  await enter("111111");
  await wiped;
  await wait(500);
  await shot("10-erased");
  nothing("erased");
  const stored = flash();
  stored.fill(0, FLASH.app, FLASH.keys); // the app itself has those four letters in it
  check(!stored.includes("OVK1"), "nor any trace of the vault's record");
}

const PARTS = { update, unread, table, set, locked, crash, ten }, asked = process.argv.slice(2) as (keyof typeof PARTS)[];
try {
  const wrong = asked.find((x) => !(x in PARTS));
  if (wrong) throw new Error(`There is no part called ${wrong}. There are: ${Object.keys(PARTS).join(", ")}`);
  fs.mkdirSync(QEMU_STATE, { recursive: true });
  for (const name of asked.length ? asked : (Object.keys(PARTS) as (keyof typeof PARTS)[])) {
    await PARTS[name]();
    await q?.cut();
  }
  if (missing) throw new Error(`NOT PASSED: ${missing}`);
  console.log(`\nPASS in Espressif QEMU${asked.length ? `, only: ${asked.join(", ")}` : ""}. That says nothing about the phone.`);
} finally {
  await q?.stop();
}
process.exit(0);

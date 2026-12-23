// What `pnpm phone flash` may write, on made-up phones. The same rule runs on real images in pin.qemu.ts.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { describe, expect, it } from "vitest";
import { FLASH, firmwareOf, install, partitions } from "../src/flash.js";

const entry = (type: number, sub: number, at: number, size: number, name: string) => {
  const b = Buffer.alloc(32);
  b.writeUInt16LE(0x50aa);
  b[2] = type, b[3] = sub;
  b.writeUInt32LE(at, 4), b.writeUInt32LE(size, 8);
  b.write(name, 12);
  return b;
};
const phone = (vault: boolean, nvs = 0x5000) => {
  const b = Buffer.alloc(FLASH.end, 0xff);
  b.fill(1, 0x1000, 0x7000);
  b.fill(2, FLASH.app, FLASH.app + 5000);
  Buffer.concat([entry(1, 2, 0x9000, nvs, "nvs"), entry(0, 0x10, 0x10000, 0x300000, "app0"),
    ...(vault ? [entry(0x40, 1, FLASH.keys, 0x2000, "keys"), entry(0x40, 2, FLASH.dump, 0x10000, "olddump")] : [entry(1, 0x82, FLASH.keys, 0xe0000, "spiffs"), entry(1, 3, FLASH.dump, 0x10000, "coredump")])]).copy(b, FLASH.table);
  return b;
};
const image = phone(true), plan = (p: Buffer, copy?: Buffer) => install((at, n) => p.subarray(at, at + n), image, copy);
/** Byte for byte, without the matcher that walks 4 MB one number at a time. */
const same = (a: { at: number; bytes: Uint8Array }[], b: { at: number; bytes: Uint8Array }[]) => a.length === b.length && a.every((p, i) => p.at === b[i].at && Buffer.compare(p.bytes, b[i].bytes) === 0);
const touches = (parts: { at: number; bytes: Uint8Array }[], from: number, to: number) => parts.some((p) => p.at < to && p.at + p.bytes.length > from);

describe("an install on a phone that is already in use", () => {
  it("writes the firmware and nothing a phone has stored", () => {
    for (const p of [phone(true), phone(false)]) {
      p.write("orak-xlm", 0x9048);
      const { parts, was } = plan(p);
      expect(was).toBe("ours");
      expect(same(parts, firmwareOf(image))).toBe(true);
      expect([touches(parts, FLASH.nvs, FLASH.nvsEnd), touches(parts, FLASH.keys, FLASH.end)]).toEqual([false, false]);
      expect(touches(parts, FLASH.table, FLASH.table + 0xc00) && touches(parts, FLASH.app, FLASH.app + 5000)).toBe(true);
    }
  });
  it("knows the vault even when a timing image has put the old table back", () => {
    const p = phone(false);
    p.write("OVK1", FLASH.keys + 4096);
    p.fill(0, FLASH.keys + 4100, FLASH.keys + 4200);
    expect(plan(p).was).toBe("ours");
  });
  it("leaves another firmware's wallet in NVS", () => {
    const p = phone(false);
    p.write("orak-sol", 0x9048);
    const { parts, was } = plan(p);
    expect([was, touches(parts, FLASH.nvs, FLASH.nvsEnd)]).toEqual(["other", false]);
  });
  describe("whose files lie where the keys go", () => {
    const p = phone(false);
    p[FLASH.keys + 5000] = 7;
    it("is refused without a copy, or with one of something else, or of less than all of it", () => {
      expect(() => plan(p)).toThrow(/spiffs.*896 KB.*no copy.*Nothing was changed/);
      const older = Buffer.from(p), otherTable = Buffer.from(p);
      older[FLASH.keys + 1] = 9;
      otherTable[FLASH.table + 200] = 9;
      for (const copy of [older, otherTable, p.subarray(0, FLASH.keysEnd)]) expect(() => plan(p, copy)).toThrow(/doesn't hold what is there now.*Nothing was changed/);
    });
    it("clears those 8 KB when the copy holds them, and names the area; nothing else of the files, and not the wallet", () => {
      const { parts, was, over } = plan(p, Buffer.from(p));
      expect([was, over?.name, over?.size]).toEqual(["other", "spiffs", 0xe0000]);
      expect(same(parts, [...firmwareOf(image), { at: FLASH.keys, bytes: new Uint8Array(0x2000).fill(0xff) }])).toBe(true);
      expect([touches(parts, FLASH.nvs, FLASH.nvsEnd), touches(parts, FLASH.keysEnd, FLASH.end)]).toEqual([false, false]);
    });
    it("is refused even with a copy when keys of ours may be there, or no file area is", () => {
      const ours = Buffer.from(p), bare = Buffer.from(p);
      ours.write("OVK1", FLASH.keys);
      bare.fill(0xff, FLASH.table + 64, FLASH.table + 128);
      for (const q of [ours, bare]) expect(() => plan(q, Buffer.from(q))).toThrow(/doesn't know.*Nothing was changed/);
    });
  });
  it("gives a phone with another layout, or an empty chip, the whole image", () => {
    for (const p of [phone(false, 0x6000), Buffer.alloc(FLASH.end, 0xff)]) {
      const { was, parts } = plan(p);
      expect([was, same(parts, [{ at: 0, bytes: image }])]).toEqual(["new", true]);
    }
  });
  it("reads a partition table", () => expect(partitions(image.subarray(FLASH.table, FLASH.table + 0xc00)).map((p) => p.name)).toEqual(["nvs", "app0", "keys", "olddump"]));
});

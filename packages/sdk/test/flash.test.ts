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
const image = phone(true), plan = (p: Buffer) => install((at, n) => p.subarray(at, at + n), image);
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
  it("refuses when something unknown is where the keys go", () => {
    const p = phone(false);
    p[FLASH.keys + 5000] = 7;
    expect(() => plan(p)).toThrow(/Nothing was changed/);
  });
  it("gives a phone with another layout, or an empty chip, the whole image", () => {
    for (const p of [phone(false, 0x6000), Buffer.alloc(FLASH.end, 0xff)]) {
      const { was, parts } = plan(p);
      expect([was, same(parts, [{ at: 0, bytes: image }])]).toEqual(["new", true]);
    }
  });
  it("reads a partition table", () => expect(partitions(image.subarray(FLASH.table, FLASH.table + 0xc00)).map((p) => p.name)).toEqual(["nvs", "app0", "keys", "olddump"]));
});

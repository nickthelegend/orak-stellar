// `pnpm phone` reads and writes the phone's flash in pieces, because a cable can lose a byte. Here that code and the real esptool talk to the
// ESP32's own boot loader in Espressif QEMU (NOT the phone) through a cable that loses one byte in every 170,000.
//   pnpm test:cable:qemu      after firmware/tools/get-qemu.sh; it needs python3 and esptool (arduino-cli core install esp32:esp32@3.3.10)
// Reading and writing each have a chip of their own and run side by side. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { check, halves, startLoader } from "./loader.js";
import { differs, readFlash, writeFlash } from "./phone.js";

const half = process.argv[2], KB = 1024, PIECE = 128 * KB;
if (!half) await halves(fileURLToPath(import.meta.url), ["read", "write"]);
const before = crypto.randomBytes(4 * KB * KB); // nothing on it can be guessed, or squeezed into fewer bytes
const l = await startLoader(before, half === "read" ? 7483 : 7485, 170_000);
process.env.ORAK_ESPTOOL = l.esptool;
if (half === "read") {
  const from = 0x30000, n = 264 * KB, got = readFlash(l.port, from, n);
  check(l.lost() > 0 && got.equals(before.subarray(from, from + n)), `reading: ${n / KB} KB in 3 pieces, ${l.lost()} lost on the way, and every byte is right`);
  const other = Buffer.from(before);
  other[2 * PIECE + 77] ^= 1, other[31 * PIECE + PIECE - 1] ^= 1;
  check(differs(l.port, other).join() === [2 * PIECE, 31 * PIECE].join(), "comparing: of all 4 MB, exactly the two pieces with one other bit are named, by the chip's own MD5");
  check(l.now().equals(before), "reading and comparing changed nothing");
} else {
  const parts = [{ at: 0x1000, bytes: crypto.randomBytes(28 * KB) }, { at: 0x10000, bytes: crypto.randomBytes(160 * KB) }], want = Buffer.from(before);
  for (const p of parts) want.set(p.bytes, p.at);
  writeFlash(l.port, parts);
  check(l.lost() > 0 && l.now().equals(want), `writing: 188 KB in 3 pieces, ${l.lost()} lost on the way, and the flash is right, with nothing changed between the parts`);
}
l.stop();
process.exit(0);

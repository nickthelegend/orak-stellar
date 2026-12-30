// Offline checks on the production download and erase gate. No hardware or QEMU.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { partitions, FLASH } from "orak-stellar-sdk";
import { Board, checkedImage } from "../src/flash/install.ts";

const note = JSON.parse(readFileSync("src/flash/image.json", "utf8"));
const bytes = new Uint8Array(readFileSync("public" + note.file));

test("the production download matches the page and identifies the device firmware", async () => {
  const data = await checkedImage(bytes.buffer, note.sha256);
  const app = Buffer.from(data.subarray(FLASH.app, FLASH.keys));
  assert.equal(note.signer, "device");
  assert.equal(note.board, "HW-951 ESP32-WROOM-32");
  assert.ok(app.includes(note.board) && app.includes(`"t":"hello","fw":"${note.fw}"`));
  assert.ok(!app.includes("injected over serial"));
  assert.equal(data[0x1000], 0xe9);
  assert.equal(app[0], 0xe9);
});

test("the merged image leaves NVS, keys, files and crash space erased", () => {
  const table = partitions(bytes.subarray(FLASH.table, FLASH.nvs));
  assert.deepEqual(table.map(p => [p.name, p.at]), [
    ["nvs", FLASH.nvs], ["otadata", FLASH.nvsEnd], ["app0", FLASH.app], ["keys", FLASH.keys], ["olddump", FLASH.dump],
  ]);
  assert.ok(bytes.subarray(FLASH.nvs, FLASH.nvsEnd).every(b => b === 255));
  assert.ok(bytes.subarray(FLASH.keys).every(b => b === 255));
});

test("one changed byte fails before writing", async () => {
  const bad = bytes.slice();
  bad[FLASH.app + 100] ^= 1;
  await assert.rejects(checkedImage(bad.buffer, note.sha256), /checksum failed/);
});

test("even a matching hash cannot authorize a partial install", async () => {
  const short = bytes.slice(0, FLASH.keys);
  const sum = createHash("sha256").update(short).digest("hex");
  await assert.rejects(checkedImage(short.buffer, sum), /checksum failed/);
});

test("typing ERASE cannot skip reading the chip", async () => {
  const board = new Board({ getInfo: () => ({}) });
  await assert.rejects(board.install("ERASE", assert.fail), /Read the board/);
});

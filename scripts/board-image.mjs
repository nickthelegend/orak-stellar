// Check the Arduino merge against its four inputs. Never package a dump or a simulator image.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { join } from "node:path";

const root = "firmware/build/device", read = (name) => readFileSync(join(root, name));
const options = JSON.parse(read("build.options.json"));
if (options["compiler.optimization_flags"] !== "-Os" || !options.customBuildProperties.includes("-DORAK_QEMU=0 ") ||
    options.fqbn !== "esp32:esp32:esp32:PartitionScheme=huge_app,FlashMode=qio")
  throw new Error("Use the optimized device build from firmware/tools/build.sh.");
const prefix = "orak_stellar.ino", image = read(prefix + ".merged.bin");
const expected = Buffer.alloc(0x400000, 0xff);
const parts = [
  [0x1000, prefix + ".bootloader.bin", "bootloader.bin", 0x8000],
  [0x8000, prefix + ".partitions.bin", "partitions.bin", 0x9000],
  [0xe000, "boot_app0.bin", "boot_app0.bin", 0x10000],
  [0x10000, prefix + ".bin", "app.bin", 0x310000],
];
for (const [offset, file, , limit] of parts) {
  const data = read(file);
  if (!data.length || offset + data.length > limit) throw new Error(`Check the size of ${file}.`);
  expected.set(data, offset);
}
const app = read(prefix + ".bin"), board = "HW-951 ESP32-WROOM-32";
const fw = app.toString("latin1").match(/"t":"hello","fw":"(orak-stellar [\d.]+)"/)?.[1];
if (!image.equals(expected) || !fw || !app.includes(board) || app.includes("injected over serial") ||
    image[0x1000] !== 0xe9 || app[0] !== 0xe9 || !read(prefix + ".partitions.bin").includes("keys\0"))
  throw new Error("Rebuild the HW-951 device image from source. Check the merge and board.");
const file = "orak-hw-951.bin";
const note = { file: "/orak/" + file, board, fw, signer: "device", sha256: createHash("sha256").update(image).digest("hex") };
const manifest = "apps/web/src/flash/image.json", asset = "apps/web/public" + note.file;
const json = JSON.stringify(note, null, 2) + "\n";
const [mode, out] = process.argv.slice(2);
if (mode === "--site") {
  writeFileSync(asset, image);
  writeFileSync(manifest, json);
} else if (mode === "--release" && out) {
  for (const [, source, name] of parts) copyFileSync(join(root, source), join(out, name));
  writeFileSync(join(out, file), image);
} else throw new Error("Choose --site or --release DIRECTORY.");
console.log(json);

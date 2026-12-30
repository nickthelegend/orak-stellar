#!/usr/bin/env node
// Packs dist/ twice: store/orak-extension-store.zip for the Chrome Web Store, which gives its copy an ID by itself, and the download on our site,
// whose manifest has the public key that its ID comes from. The same files give the same zip, byte for byte: sorted, no dates, no compression
// that differs. Then the page's own note of it, with the SHA-256. Copyright (c) 2026 Nivesh Gajengi. MIT License.
//   pnpm --filter orak-stellar-extension build && pnpm --filter orak-stellar-extension pack      `--check`: compares, writes nothing
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { crc32 } from "node:zlib";
import { KEY } from "../manifest.mjs";

const at = (f) => fileURLToPath(new URL(`../${f}`, import.meta.url)), DIST = at("dist"), check = process.argv.includes("--check");
if (!fs.existsSync(path.join(DIST, "manifest.json"))) throw new Error("build it first: pnpm --filter orak-stellar-extension build");
const files = fs.readdirSync(DIST, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => path.relative(DIST, path.join(f.parentPath, f.name)).split(path.sep).join("/")).filter((f) => !path.basename(f).startsWith(".")).sort();

/** A zip of stored files. Its dates are all January 1, 1980, the earliest a zip can say. */
export function zip(entries) {
  const parts = [], list = [];
  let at = 0;
  for (const [name, data] of entries) {
    const n = Buffer.from(name), h = Buffer.alloc(30), c = Buffer.alloc(46), sum = crc32(data);
    h.writeUInt32LE(0x04034b50, 0), h.writeUInt16LE(20, 4), h.writeUInt16LE(0x21, 12), h.writeUInt32LE(sum, 14), h.writeUInt32LE(data.length, 18), h.writeUInt32LE(data.length, 22), h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0), c.writeUInt16LE(0x0314, 4), c.writeUInt16LE(20, 6), c.writeUInt16LE(0x21, 14), c.writeUInt32LE(sum, 16), c.writeUInt32LE(data.length, 20), c.writeUInt32LE(data.length, 24), c.writeUInt16LE(n.length, 28), c.writeUInt32LE((0o100644 << 16) >>> 0, 38), c.writeUInt32LE(at, 42);
    parts.push(h, n, data), list.push(c, n), (at += 30 + n.length + data.length);
  }
  const dir = Buffer.concat(list), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0), end.writeUInt16LE(entries.length, 8), end.writeUInt16LE(entries.length, 10), end.writeUInt32LE(dir.length, 12), end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, end]);
}
const manifest = JSON.parse(fs.readFileSync(path.join(DIST, "manifest.json"), "utf8")), { manifest_version, ...rest } = manifest;
const withKey = Buffer.from(JSON.stringify({ manifest_version, key: KEY, ...rest }, null, 2) + "\n"), read = (f) => fs.readFileSync(path.join(DIST, f));
const store = zip(files.map((f) => [f, read(f)])), down = zip(files.map((f) => [`orak-extension/${f}`, f === "manifest.json" ? withKey : read(f)]));
const note = { file: "/orak/orak-extension.zip", version: manifest.version, bytes: down.length, sha256: createHash("sha256").update(down).digest("hex") };
const out = [["store/orak-extension-store.zip", store], ["../web/public/orak/orak-extension.zip", down], ["../web/public/orak/extension.json", Buffer.from(JSON.stringify(note, null, 2) + "\n")]];
for (const [f, data] of out) {
  if (!check) fs.writeFileSync(at(f), data);
  else if (!fs.existsSync(at(f)) || !fs.readFileSync(at(f)).equals(data)) console.error(`${f} isn't what this source builds. Pack it again.`), (process.exitCode = 1);
}
console.log(`${files.length} files, version ${note.version}\nstore     ${createHash("sha256").update(store).digest("hex")}  ${store.length} bytes\ndownload  ${note.sha256}  ${note.bytes} bytes`);

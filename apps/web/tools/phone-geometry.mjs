#!/usr/bin/env node
// Reads the flip phone's model and writes the few measurements the page needs before the model has loaded: where the
// screen and the keys are, in millimetres from the hinge. The live screen, the taps and the poster all use them.
//   node tools/phone-geometry.mjs <orak-flip.glb, before compression>
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const src = process.argv[2];
if (!src) {
  console.error("usage: node tools/phone-geometry.mjs <orak-flip.glb>");
  process.exit(1);
}
const b = fs.readFileSync(src);
const g = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
const node = (name) => g.nodes.find((n) => n.name === name) ?? (console.error(`the model has no "${name}" node`), process.exit(1));
const mm = (v) => Math.round(v * 1e5) / 100;
const box = (n) => {
  const a = g.accessors[g.meshes[n.mesh].primitives[0].attributes.POSITION];
  return { min: a.min.map(mm), max: a.max.map(mm) };
};
const at = (n) => (n.translation ?? [0, 0, 0]).map(mm);
const s = node("Screen"), sb = box(s), sp = at(s);
const keys = {};
for (const k of ["1", "2", "3", "4", "5", "6", "7", "8", "9", "star", "0", "hash"]) keys[{ star: "*", hash: "#" }[k] ?? k] = at(node(`Key_${k}`));
const top = box(node("Top_Case")), tp = at(node("Top_Case")), bot = box(node("Bottom_Case")), bp = at(node("Bottom_Case"));
const out = {
  axis: at(node("Top"))[2],
  screen: { x: sp[0], y: sp[1], z: sp[2], w: sb.max[0] - sb.min[0], h: sb.max[1] - sb.min[1] },
  keys,
  width: top.max[0] - top.min[0],
  top: tp[1] + top.max[1],
  bottom: bp[1] + bot.min[1],
};
const to = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/orak/phone/geometry.json");
fs.writeFileSync(to, JSON.stringify(out, null, 2) + "\n");
console.log(out);

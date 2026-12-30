// Copies the recorded testnet runs (demos/results/*.json, public data only) and the Orak's own screen captures
// (demos/shots/*.png, the firmware's frame buffer: Espressif QEMU, and the browser build for demos 9 and 10) into the web app, so the site shows real runs even without a bridge.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const res = path.join(repo, "demos/results");
const out = path.join(repo, "apps/web/src/data/runs.json");
const runs = fs.existsSync(res)
  ? fs.readdirSync(res).filter((f) => /^\d+-.*\.json$/.test(f) && !f.startsWith("8-")).sort((a, b) => parseInt(a) - parseInt(b)).map((f) => JSON.parse(fs.readFileSync(path.join(res, f), "utf8")))
  : [];
for (const r of runs) for (const s of r.steps ?? []) delete s.tx?.returnValue;
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(runs, null, 1) + "\n");
// what `pnpm phone` measured on the real phone; {} until there is one
const phone = path.join(res, "phone.json");
fs.writeFileSync(path.join(path.dirname(out), "phone.json"), fs.existsSync(phone) ? fs.readFileSync(phone) : "{}\n");
const shots = path.join(repo, "demos/shots");
const dst = path.join(repo, "apps/web/public/device");
fs.mkdirSync(dst, { recursive: true });
let n = 0;
if (fs.existsSync(shots)) for (const f of fs.readdirSync(shots)) if (f.endsWith(".png")) { fs.copyFileSync(path.join(shots, f), path.join(dst, f)); n++; }
console.log(`web data: ${runs.length} runs, ${n} device screens`);

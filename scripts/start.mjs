#!/usr/bin/env node
// pnpm start: builds the web app if it is missing or out of date, then serves it with the bridge on one port. The browser
// does the rest (the software Orak, the account, testnet). Ctrl-C stops everything. No keys, no Rust, no emulator needed.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const die = (m) => {
  console.error(m);
  process.exit(1);
};
if (Number(process.versions.node.split(".")[0]) < 20) die(`Node 20 or newer is needed; this is ${process.version}.`);
if (!fs.existsSync(path.join(root, "node_modules"))) die("Run `pnpm install` first.");

const newest = (p) => {
  if (!fs.existsSync(p)) return 0;
  const st = fs.statSync(p);
  if (!st.isDirectory()) return st.mtimeMs;
  return fs.readdirSync(p).reduce((m, f) => (f.startsWith("._") || f === "node_modules" ? m : Math.max(m, newest(path.join(p, f)))), 0);
};
let child;
const run = (args, env = {}) =>
  new Promise((done) => {
    child = spawn("pnpm", args, { cwd: root, stdio: "inherit", env: { ...process.env, ...env }, shell: process.platform === "win32" });
    child.on("error", (e) => die(`could not run pnpm: ${e.message}`));
    child.on("exit", (code) => done(code ?? 0));
  });
let stopping = false;
for (const sig of ["SIGINT", "SIGTERM"])
  process.on(sig, () => {
    stopping = true; // Ctrl-C reaches the child too (same terminal); a plain kill does not, so pass it on
    child?.kill(sig);
  });

const built = path.join(root, "apps/web/dist/index.html");
const age = fs.existsSync(built) ? fs.statSync(built).mtimeMs : 0;
const sources = ["apps/web/src", "apps/web/public", "apps/web/index.html", "apps/web/package.json", "packages/sdk/src", "demos/results"];
if (sources.some((s) => newest(path.join(root, s)) > age)) {
  console.log("Building the web app (about 20 seconds, only when something changed)…");
  if ((await run(["--silent", "--filter", "orak-stellar-web", "build"])) !== 0) stopping ? process.exit(0) : die("The web build failed; the reason is above.");
}
if (!stopping) {
  const code = await run(["--silent", "--filter", "orak-stellar-bridge", "web"]);
  process.exit(stopping ? 0 : code);
}

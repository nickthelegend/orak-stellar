#!/usr/bin/env node
// pnpm start: installs what is missing, builds the web app if it is out of date, then serves it with the bridge on one port. The browser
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

const newest = (p) => {
  if (!fs.existsSync(p)) return 0;
  const st = fs.statSync(p);
  if (!st.isDirectory()) return st.mtimeMs;
  return fs.readdirSync(p).reduce((m, f) => (f.startsWith("._") || f === "node_modules" ? m : Math.max(m, newest(path.join(p, f)))), 0);
};
let child;
const run = (cmd, args, cwd = root) =>
  new Promise((done) => {
    child = spawn(cmd, args, { cwd, stdio: "inherit", shell: process.platform === "win32" && cmd === "pnpm" });
    child.on("error", (e) => die(`could not run ${cmd}: ${e.message}`));
    child.on("exit", (code) => done(code ?? 0));
  });
let stopping = false;
for (const sig of ["SIGINT", "SIGTERM"])
  process.on(sig, () => {
    stopping = true; // Ctrl-C reaches the child too (same terminal); a plain kill does not, so pass it on
    child?.kill(sig);
  });

if (!fs.existsSync(path.join(root, "node_modules/.modules.yaml"))) {
  console.log("Installing packages (first run only)…");
  if ((await run("pnpm", ["install", "--frozen-lockfile"])) !== 0) stopping ? process.exit(0) : die("pnpm install failed; the reason is above.");
}
const built = path.join(root, "apps/web/dist/index.html");
const age = fs.existsSync(built) ? fs.statSync(built).mtimeMs : 0;
const sources = ["apps/web/src", "apps/web/public", "apps/web/index.html", "apps/web/package.json", "packages/sdk/src", "packages/agent/src", "packages/wallet/src", "demos/results"];
if (sources.some((s) => newest(path.join(root, s)) > age)) {
  console.log("Building the web app (a few seconds, only when something changed)…");
  if ((await run("pnpm", ["--silent", "--filter", "orak-stellar-web", "build"])) !== 0) stopping ? process.exit(0) : die("The web build failed; the reason is above.");
}
if (!stopping) {
  // node itself, not a chain of wrappers, so a stop signal reaches the server
  const code = await run(process.execPath, ["--import", "tsx", "src/server.ts", "--web"], path.join(root, "packages/bridge"));
  process.exit(stopping ? 0 : code);
}

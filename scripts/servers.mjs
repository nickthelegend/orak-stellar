#!/usr/bin/env node
// Does every server of this repo start, answer and stop? `pnpm test:servers`, and the first thing `pnpm verify` does.
// Type checks pass on a file that has lost its end. This doesn't: it starts each server the way it is really started, asks
// every route of the bridge for one answer, sends the stop signal, and wants a clean end.
// It opens no USB port, starts no emulator, sends no transaction, and gives the servers no ANTHROPIC_API_KEY, so it never asks Claude.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bridge = path.join(root, "packages/bridge"), web = path.join(root, "apps/web");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((r) => {
  const s = net.createServer().listen(0, "127.0.0.1", () => {
    const { port } = s.address();
    s.close(() => r(port));
  });
});
if (!fs.existsSync(path.join(root, "node_modules/.modules.yaml"))) {
  console.log("Installing packages (first run only)…");
  if (spawnSync("pnpm", ["install", "--frozen-lockfile"], { cwd: root, stdio: "inherit", shell: process.platform === "win32" }).status !== 0) process.exit(1);
}

// What each route says without an Orak, an account or a key: [method, path, body, status, what must be in the answer]
const post = (p, status, says, body = {}) => ["POST", p, body, status, says];
const get = (p, status, says) => ["GET", p, undefined, status, says];
const nobody = "id=not-an-account";
const ROUTES = [
  get("/api/status", 200, '"network":"testnet"'),
  get("/api/pending", 200, "null"),
  get("/api/results", 200, '"steps"'),
  get(`/api/account?${nobody}`, 500, '"error"'),
  get(`/api/activity?${nobody}`, 500, '"error"'),
  get("/api/screen.png", 404, "only the QEMU Orak has a screen"),
  post("/api/send", 400, "destination must be", { to: "nobody", amount: "1" }),
  post("/api/allowance", 409, "Plug in your Orak", { off: true }),
  get("/api/agent", 200, '"ready":false'),
  post("/api/agent/think", 503, "Setup required: ANTHROPIC_API_KEY", { messages: [{ role: "user", content: "Is anybody there?" }] }),
  post("/api/agent/page", 403, "opens pages from stellar.org only", { url: "https://example.com/" }),
  post("/api/qemu/hold", 409, "Hold Sign on the Orak itself"),
  post("/api/reject", 409, "Reject on the Orak itself"),
  get("/api/there-is-no-such-thing", 404, "no such endpoint"),
  post("/relay", 502, "the relay can't be reached"),
];
const NOT_ASKED = { "/api/usb": "it opens this computer's serial ports, which restarts a phone that is plugged in" };
const built = fs.existsSync(path.join(web, "dist/index.html"));
const page = built ? get("/", 200, '<div id="root"') : get("/", 503, "Setup required: build the web app");

const failed = [];
const env = { ...process.env, ORAK_ACCOUNT: "not-an-account", ORAK_RELAY: "http://127.0.0.1:9/relay" /* nobody is there: this test asks nobody outside */ };
delete env.ANTHROPIC_API_KEY;
delete env.ORAK_AGENT_SITES;
/** Starts it, asks, stops it. */
async function server(name, cwd, args, portIn, asks) {
  const port = await freePort(), more = portIn(port);
  const p = spawn(process.execPath, [...args, ...(more.args ?? [])], { cwd, env: { ...env, ...more.env }, stdio: ["ignore", "pipe", "pipe"] });
  const ended = new Promise((r) => p.once("exit", (code, signal) => r(code ?? signal)));
  let out = "", said = "", over;
  void ended.then((x) => (over = x));
  for (const s of [p.stdout, p.stderr]) s.on("data", (d) => (out += d));
  const bad = [], at = `http://127.0.0.1:${port}`;
  let up = false;
  for (const t0 = Date.now(); !up && over === undefined && Date.now() - t0 < 60_000; ) up = await fetch(at, { method: "HEAD" }).then(() => true, () => wait(100).then(() => false));
  if (!up) bad.push(over === undefined ? "it didn't answer within a minute" : `it ended by itself (${over}) and never answered`);
  else
    for (let [method, p, body, status, says] of asks) {
      if (p instanceof RegExp) p = said.match(p)?.[1] ?? "/what the last answer should have linked to"; // the next one is in the last answer
      const r = await fetch(at + p, { method, body: body && JSON.stringify(body), signal: AbortSignal.timeout(30_000) }).then(async (r) => [r.status, await r.text()], (e) => [0, e.message]);
      if (r[0] !== status || !r[1].includes(says)) bad.push(`${method} ${p}: wanted ${status} with ${says}, got ${r[0]} ${r[1].slice(0, 160)}`);
      said = r[1];
    }
  if (over !== undefined) up && bad.push(`it ended by itself (${over})`);
  else {
    p.kill("SIGTERM");
    const slow = setTimeout(() => (bad.push("it didn't stop within 10 s of being asked"), p.kill("SIGKILL")), 10_000);
    const code = await ended;
    clearTimeout(slow);
    if (code !== 0 && code !== 143 && code !== "SIGTERM" && !bad.length) bad.push(`it stopped with ${code}`);
  }
  console.log(`${bad.length ? "FAIL" : "ok  "}  ${name}: ${bad.length ? bad.join("\n        ") : `started, ${asks.length} answer${asks.length === 1 ? "" : "s"}, stopped`}`);
  if (bad.length) {
    failed.push(name);
    if (out.trim()) console.log(out.trim().split("\n").slice(-8).map((l) => `        | ${l}`).join("\n"));
  }
}

// a new route has to be asked here too
const code = fs.readFileSync(path.join(bridge, "src/server.ts"), "utf8");
const known = new Set([...ROUTES.map((r) => r[1].split("?")[0]), ...Object.keys(NOT_ASKED)]);
const unknown = [...new Set([...code.matchAll(/=== "(\/api\/[^"]+)"/g)].map((m) => m[1]))].filter((p) => !known.has(p));
if (unknown.length) {
  failed.push("routes");
  console.log(`FAIL  the bridge has routes that this test doesn't ask: ${unknown.join(", ")}`);
}

const tsx = ["--import", "tsx", "src/server.ts"], port = (n) => ({ env: { ORAK_BRIDGE_PORT: String(n) } });
await server("pnpm start's server, and Docker's", bridge, [...tsx, "--web"], port, [page, ...ROUTES]);
// these two only have to start and answer: any question about their Orak would open a USB port or start the emulator
await server("pnpm bridge, for an Orak on USB", bridge, tsx, port, [get("/api/pending", 200, "null")]);
await server("pnpm bridge --qemu", bridge, [...tsx, "--qemu"], port, [get("/api/pending", 200, "null")]);
// Vite bundles the libraries on a clone's first start, and one that is asked to stop meanwhile hangs. It answers for a library once they are done.
const VITE_LIB = get(/"(\/node_modules\/\.vite\/deps\/[^"]+)"/, 200, "export");
await server("the web app's dev server", web, ["node_modules/vite/bin/vite.js"], (n) => ({ args: ["--host", "127.0.0.1", "--port", String(n), "--strictPort"] }), [get("/", 200, '<div id="root"'), get("/src/main.tsx", 200, "createRoot"), VITE_LIB]);
for (const [p, why] of Object.entries(NOT_ASKED)) console.log(`--    ${p} isn't asked: ${why}`);
if (!built) console.log("--    the web app isn't built here, so the page itself wasn't asked for: pnpm start builds it");
if (failed.length) {
  console.log(`\nFAIL  ${failed.join(", ")}`);
  process.exit(1);
}

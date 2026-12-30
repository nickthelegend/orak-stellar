// What the extension may do, held together with what its store texts say about it, and with what it is told to load.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TESTNET } from "orak-stellar-sdk";
import { EXTENSION_IDS } from "orak-stellar-wallet/extension";
import { describe, expect, it } from "vitest";
import { RELAY as AT, SITE } from "../src/config";
// @ts-expect-error a plain module
import { KEY, RELAY, TALKS_TO, manifest } from "../manifest.mjs";

const at = (f: string) => fileURLToPath(new URL(`../${f}`, import.meta.url)), text = (f: string) => fs.readFileSync(at(f), "utf8");
const png = (f: string) => { const b = fs.readFileSync(at(f)); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };

it("opens accounts with the same contract as the site, the one with friends", () => {
  const sum = (f: string) => createHash("sha256").update(fs.readFileSync(at(f))).digest("hex");
  expect(sum("public/account-contract.wasm")).toBe(sum("../web/public/orak/orak_account_v2.wasm"));
});

describe("the manifest", () => {
  it("asks for one host and no permission", () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest).not.toHaveProperty("permissions");
    expect(manifest).not.toHaveProperty("optional_permissions");
    expect(manifest).not.toHaveProperty("optional_host_permissions");
    expect(manifest).not.toHaveProperty("content_scripts");
    expect(manifest).not.toHaveProperty("web_accessible_resources");
    expect(manifest.host_permissions).toEqual([`${RELAY}/*`]);
    expect(AT).toBe(`${RELAY}/relay`);
    expect(manifest.homepage_url).toBe(SITE);
  });
  it("runs nothing but its own files, and talks to four servers", () => {
    const csp = Object.fromEntries(manifest.content_security_policy.extension_pages.split("; ").map((x: string) => [x.split(" ")[0], x.split(" ").slice(1)]));
    expect(csp["default-src"]).toEqual(["'none'"]);
    expect(csp["script-src"]).toEqual(["'self'"]);
    expect(csp["frame-ancestors"]).toEqual(["'none'"]);
    expect(csp["connect-src"]).toEqual(["'self'", ...TALKS_TO]);
    expect(TALKS_TO).toEqual([RELAY, TESTNET.rpc, TESTNET.horizon, TESTNET.friendbot].map((x: string) => new URL(x).origin));
  });
  it("answers pages on https and on this computer only", () => {
    expect(manifest.externally_connectable).toEqual({ matches: ["https://*/*", "http://localhost/*", "http://127.0.0.1/*", "http://*.localhost/*"] });
  });
  it("has the ID that the wallet module looks for", () => {
    const id = [...createHash("sha256").update(Buffer.from(KEY, "base64")).digest().subarray(0, 16)].map((b) => String.fromCharCode(97 + (b >> 4), 97 + (b & 15))).join("");
    expect(EXTENSION_IDS).toContain(id);
  });
  it("fits the store", () => {
    expect(manifest.name.length).toBeLessThanOrEqual(75);
    expect(manifest.description.length).toBeLessThanOrEqual(132);
    for (const [n, f] of Object.entries(manifest.icons)) expect(png(`public/${f}`)).toEqual([Number(n), Number(n)]);
  });
});

describe("the source", () => {
  const files = fs.readdirSync(at("src"), { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f)).map((f) => text(path.join("src", f)));
  it("loads and runs no code from anywhere else", () => {
    for (const f of files) expect(f).not.toMatch(/\beval\(|new Function|importScripts|innerHTML|document\.write|dangerouslySet/);
  });
  it("uses only what needs no permission", () => {
    const used = new Set(files.flatMap((f) => [...f.matchAll(/chrome\.(\w+)/g)].map((m) => m[1])));
    expect([...used].sort()).toEqual(["action", "runtime", "tabs", "windows"]);
  });
});

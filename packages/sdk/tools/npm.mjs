// The SDK as a package for npm, under its public name. The repository keeps its own names: everything here happens in a copy.
// Left out: the emulator and the installer (they need this repository's firmware), tests, source maps.
//   node packages/sdk/tools/npm.mjs [folder for the .tgz]      Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const sdk = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), repo = path.resolve(sdk, "../..");
const out = path.resolve(process.argv[2] ?? "."), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "orak-sdk-")), pkg = path.join(tmp, "package");
const LEFT_OUT = ["qemu", "flash"], REPO = "https://github.com/nickthelegend/orak-stellar";

fs.mkdirSync(pkg);
fs.cpSync(path.join(sdk, "src"), path.join(tmp, "src"), { recursive: true, filter: (f) => !LEFT_OUT.includes(path.basename(f, ".ts")) });
fs.symlinkSync(path.join(sdk, "node_modules"), path.join(tmp, "node_modules"));
fs.writeFileSync(path.join(tmp, "package.json"), '{"type":"module"}');
const index = path.join(tmp, "src/index.ts");
fs.writeFileSync(index, fs.readFileSync(index, "utf8").split("\n").filter((l) => !LEFT_OUT.some((n) => l.includes(`"./${n}.js"`))).join("\n"));
execFileSync(path.join(sdk, "node_modules/.bin/tsc"), [
  "--target", "ES2022", "--module", "NodeNext", "--moduleResolution", "NodeNext", "--strict", "--skipLibCheck", "--esModuleInterop", "--types", "node",
  "--declaration", "--sourceMap", "false", "--rootDir", "src", "--outDir", "package/dist", "src/index.ts", "src/browser.ts",
], { cwd: tmp, stdio: "inherit" });

const { version, license, dependencies: { serialport, ...dependencies } } = JSON.parse(fs.readFileSync(path.join(sdk, "package.json"), "utf8"));
const entry = (name) => ({ types: `./dist/${name}.d.ts`, default: `./dist/${name}.js` });
fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({
  name: "orak-sdk",
  version,
  description: "Ask an Orak, a post-quantum hardware wallet for Stellar, to sign with ed25519 and ML-DSA-65. Testnet only.",
  keywords: ["stellar", "soroban", "post-quantum", "ml-dsa", "ml-dsa-65", "hardware-wallet", "smart-account", "orak"],
  license,
  author: "Nivesh Gajengi",
  homepage: "https://orak-stellar.vercel.app",
  repository: { type: "git", url: `git+${REPO}.git`, directory: "packages/sdk" },
  bugs: `${REPO}/issues`,
  type: "module",
  main: "./dist/index.js",
  types: "./dist/index.d.ts",
  exports: { ".": entry("index"), "./browser": entry("browser"), "./package.json": "./package.json" },
  files: ["dist"],
  sideEffects: false,
  engines: { node: ">=22" },
  dependencies,
  optionalDependencies: { serialport }, // only for an Orak on this computer's USB
}, null, 2) + "\n");
fs.copyFileSync(path.join(sdk, "npm/README.md"), path.join(pkg, "README.md"));
fs.copyFileSync(path.join(repo, "LICENSE"), path.join(pkg, "LICENSE"));

// nothing of this computer, and nothing secret
for (const e of fs.readdirSync(pkg, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())) {
  const f = path.join(path.relative(pkg, e.parentPath), e.name), s = fs.readFileSync(path.join(e.parentPath, e.name), "utf8");
  if (/\.(map|wasm|bin)$/.test(f) || /\/Users\/|\/Volumes\/|\/home\/|PRIVATE KEY|sk-ant-|\bS[A-Z2-7]{55}\b|workspace:|sourceMappingURL/.test(s) || s.includes(tmp)) throw new Error(`${f} must not go out`);
}
fs.mkdirSync(out, { recursive: true });
execFileSync("npm", ["pack", "--pack-destination", out], { cwd: pkg, stdio: "inherit" });
fs.rmSync(tmp, { recursive: true });

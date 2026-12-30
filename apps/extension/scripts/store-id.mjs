#!/usr/bin/env node
// Tells the wallet module the ID that the Chrome Web Store gave its copy of the extension. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";

const id = process.argv[2] ?? "", at = new URL("../../../packages/wallet/src/extension.ts", import.meta.url);
if (!/^[a-p]{32}$/.test(id)) throw new Error("an extension's ID is 32 letters from a to p");
const was = fs.readFileSync(at, "utf8"), now = was.includes(id) ? was : was.replace(/(EXTENSION_IDS = \[[^\]]*)\]/, `$1, "${id}"]`);
if (!now.includes(id)) throw new Error("EXTENSION_IDS isn't where it was in packages/wallet/src/extension.ts");
fs.writeFileSync(at, now);
console.log(now === was ? "It was there already." : `Added. Commit packages/wallet/src/extension.ts and release the site.`);

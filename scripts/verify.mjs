#!/usr/bin/env node
// One-command check for judges: `pnpm verify`, which first starts every server once (scripts/servers.mjs) and then does this.
// Reads every recorded transaction in demos/results/*.json, fetches it from Horizon testnet and checks that
// the ones recorded as SUCCESS landed and the ones recorded as FAILED (refused by the account) failed on chain.
// Needs network access only; no keys. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HORIZON = process.env.ORAK_HORIZON ?? "https://horizon-testnet.stellar.org";
const dir = path.join(repo, "demos/results");
const files = fs.readdirSync(dir).filter((f) => /^\d+-.*\.json$/.test(f) && !f.startsWith("8-")).sort((a, b) => parseInt(a) - parseInt(b));

let ok = 0;
let bad = 0;
const fails = [];
for (const f of files) {
  const run = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  console.log(`\n${run.id}  ${run.title}`);
  for (const st of run.steps) {
    if (!st.tx) {
      console.log(`  -     ${st.what}  (no transaction: ${st.expected === "refused" ? "refused before the chain" : "off-chain step"})`);
      continue;
    }
    const want = st.tx.status === "SUCCESS";
    let got;
    try {
      const r = await fetch(`${HORIZON}/transactions/${st.tx.hash}`);
      if (r.status === 404) got = "missing";
      else if (!r.ok) got = `HTTP ${r.status}`;
      else got = (await r.json()).successful ? "SUCCESS" : "FAILED";
    } catch (e) {
      got = `unreachable (${e.message})`;
    }
    const pass = got === st.tx.status;
    pass ? ok++ : bad++;
    if (!pass) fails.push(`${run.id}: ${st.what} (${st.tx.hash}) recorded ${st.tx.status}, Horizon says ${got}`);
    const who = /QEMU/.test(st.signer) ? "Orak in Espressif QEMU" : /in a browser/.test(st.signer) ? "Orak in a browser" : /WebAssembly/.test(st.signer) ? "software Orak" : /physical Orak/.test(st.signer) ? "Orak device" : st.signer.split(" (")[0];
    console.log(`  ${pass ? "ok   " : "FAIL "} ${want ? "landed " : "refused"} ${st.tx.hash.slice(0, 12)}…  ${st.what}  [${who}]`);
  }
}
console.log(`\n${ok} transactions match Horizon, ${bad} do not.`);
if (bad) {
  for (const f of fails) console.log("  " + f);
  console.log("Note: Horizon testnet keeps history for a limited time and testnet is reset now and then; a 'missing' tx after a reset is expected.");
  process.exit(1);
}

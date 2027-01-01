// Shared pieces of the testnet demos: the demo state (.demo/, gitignored: testnet keys and the one backup card), the
// virtual Oraks in Espressif QEMU, and the evidence files (demos/results/*.json, demos/shots/*.png, public data only).
// Nothing here prints a secret: keys and words are written to .demo/ and only their public parts are logged.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import path from "node:path";
import { generateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { Keypair } from "@stellar/stellar-sdk";
import {
  REPO,
  friendbot,
  server,
  startQemuOrak,
  type Keys,
  type QemuOrak,
  type TxRecord,
} from "orak-stellar-sdk";

export const DEMO_DIR = path.join(REPO, ".demo");
export const RESULTS = path.join(REPO, "demos/results");
export const SHOTS = path.join(REPO, "demos/shots");
const STATE = path.join(DEMO_DIR, "state.json");

export interface DemoState {
  payer?: string; // secret (S...), the laptop's fee-payer account
  alice?: string;
  merchant?: string;
  attacker?: string;
  agentSecret?: string; // hex, ed25519 seed of the agent's allowance key
  passkeySecret?: string; // hex, the software P-256 passkey
  oraks: Record<string, { address: string; pqFp: string; ed: string; pq: string; provisioned: "card" | "device-words" }>;
  vault?: { contractId: string; deployTx: string; wasmHash: string };
  treasury?: { contractId: string; deployTx: string };
}

export function loadState(): DemoState {
  fs.mkdirSync(DEMO_DIR, { recursive: true, mode: 0o700 });
  return fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, "utf8")) : { oraks: {} };
}
export function saveState(s: DemoState) {
  fs.writeFileSync(STATE, JSON.stringify(s, null, 2), { mode: 0o600 });
}

export async function account(s: DemoState, key: "payer" | "alice" | "merchant" | "attacker"): Promise<Keypair> {
  if (!s[key]) {
    const kp = Keypair.random();
    s[key] = kp.secret();
    saveState(s);
    await friendbot(kp.publicKey());
    console.log(`  funded ${key} ${kp.publicKey()} with friendbot`);
  }
  return Keypair.fromSecret(s[key]!);
}

/**
 * The backup card of a virtual Orak. Espressif QEMU does not keep the ESP32's NVS across a restart (the emulated
 * flash comes back erased at boot; see TESTING.md), so a virtual Orak that must survive between runs is restored
 * from its card each time it boots: same words, same keys. A real Orak makes its words itself, keeps them in its own
 * flash and shows them only on its screen; the "make new words" path is tested on the host harness and used in QEMU
 * only within one run (the replacement Orak in demo 5).
 */
export function backupCard(name: string): string {
  const f = path.join(DEMO_DIR, `backup-card-${name}.txt`);
  if (!fs.existsSync(f)) fs.writeFileSync(f, generateMnemonic(wordlist, 256) + "\n", { mode: 0o600 });
  return fs.readFileSync(f, "utf8").trim();
}

export const PORTS: Record<string, number> = { R: 5571, R2: 5576, T1: 5572, T2: 5573, T3: 5574, N: 5575, F: 5577 };

const fleet = new Map<string, QemuOrak>();

/** A virtual Orak with keys: from the backup card ("card") or from words the device made itself ("device-words"). */
export async function orak(
  s: DemoState,
  name: string,
  how: "card" | "device-words",
  opts: { fresh?: boolean; cardOf?: string } = {},
): Promise<{ q: QemuOrak; keys: Keys }> {
  let q = fleet.get(name);
  if (!q) {
    q = await startQemuOrak(name, PORTS[name], { fresh: opts.fresh });
    fleet.set(name, q);
    console.log(`  started ${name} in Espressif QEMU (pid ${q.pid}, ${q.link.transport.label}) - not the device`);
  }
  if (!q.link.hello!.has_keys) {
    const answer = how === "card" ? "restored" : "new_keys";
    const done = q.link.wait((m) => m.t === answer, 90000, how);
    if (how === "card") await q.link.restore(backupCard(opts.cardOf ?? name));
    else q.link.send({ t: "new_keys" }); // the words stay on the virtual screen; never captured
    // the hold only counts once the device has made the new ML-DSA key (a big job): retry the finger until it does
    let got = false;
    done.then(() => (got = true)).catch(() => {});
    for (let i = 0; i < 8 && !got; i++) {
      await new Promise((r) => setTimeout(r, 2500));
      if (!got) await q.link.touch(212, 437, 1600);
      await new Promise((r) => setTimeout(r, 2000));
    }
    await done;
    await q.link.getHello();
  }
  const keys = await q.link.keys();
  const known = s.oraks[name];
  if (known && !opts.fresh && (known.ed !== Buffer.from(keys.ed).toString("hex") || known.pq !== Buffer.from(keys.pq).toString("base64")))
    throw new Error(`virtual Orak ${name} came back with different keys than the account knows; refusing to go on`);
  s.oraks[name] = {
    address: keys.address,
    pqFp: keys.pqFingerprint,
    ed: Buffer.from(keys.ed).toString("hex"),
    pq: Buffer.from(keys.pq).toString("base64"),
    provisioned: how,
  };
  saveState(s);
  return { q, keys };
}

export async function stopOrak(name: string) {
  const q = fleet.get(name);
  if (q) {
    await q.stop();
    fleet.delete(name);
  }
}

export async function stopAll() {
  for (const [n] of fleet) await stopOrak(n);
}

export async function shot(q: QemuOrak, name: string) {
  const f = path.join(SHOTS, `${name}.png`);
  await q.screenshot(f);
  return path.relative(REPO, f);
}

export interface Step {
  what: string;
  signer: string; // "Espressif QEMU firmware (not the device)" | "physical Orak" | "agent key (software)" | ...
  expected: "accepted" | "refused";
  tx?: TxRecord;
  simulation?: { ok: boolean; error?: string; instructions?: number };
  device?: unknown;
  screenshots?: string[];
  note?: string;
}
export interface DemoResult {
  id: string;
  title: string;
  ranAt: string;
  network: "testnet";
  account?: string;
  steps: Step[];
  passed: boolean;
  blocked?: string;
}

export function writeResult(r: DemoResult) {
  fs.mkdirSync(RESULTS, { recursive: true });
  const plain = (_k: string, v: unknown) => (typeof v === "bigint" ? v.toString() : v);
  fs.writeFileSync(path.join(RESULTS, `${r.id}.json`), JSON.stringify(r, plain, 2) + "\n");
  console.log(`  wrote demos/results/${r.id}.json (${r.passed ? "PASS" : "FAIL"})`);
}

export function check(step: Step): boolean {
  const accepted = step.tx?.status === "SUCCESS" && step.tx.horizonChecked?.successful === true;
  const refusedOnChain = step.tx?.status === "FAILED" && step.tx.horizonChecked?.successful === false;
  const refusedOnDevice = !step.tx && step.expected === "refused";
  const ok = step.expected === "accepted" ? accepted : refusedOnChain || refusedOnDevice;
  console.log(
    `  ${ok ? "ok " : "BAD"} ${step.what}: ${step.tx ? `${step.tx.status} ${step.tx.hash}` : "no transaction"}${
      step.simulation?.error ? ` | ${step.simulation.error.split("\n")[0].slice(0, 140)}` : ""
    }`,
  );
  return ok;
}

export const QEMU_SIGNER = "Orak Stellar firmware in Espressif QEMU (not the device)";
export { server };

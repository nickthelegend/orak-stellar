// A Falcon-512 payment on Stellar testnet, end to end: the ESP32 chip code (in Espressif QEMU, not the board) makes its
// own Falcon key and signs; the computer only ever holds the ed25519 key. Then a thief with that ed25519 key tries.
// Copyright (c) 2026 Nivesh Gajengi. MIT licence.   Run: node_modules/.bin/tsx live.mts
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Asset, Keypair, Operation } from "@stellar/stellar-sdk";
import * as c from "../../packages/sdk/src/chain.js";
import { addr, bytes, i128, none, struct } from "../../packages/sdk/src/scval.js";
import { TESTNET, txUrl } from "../../packages/sdk/src/network.js";

const root = path.resolve(import.meta.dirname, "../.."), build = path.join(root, "firmware-spike/build");
const QEMU = process.env.QEMU;
if (!QEMU) throw new Error("Setup required: set QEMU to qemu-system-xtensa (firmware-spike/qemu.sh downloads it)");
const DOMAIN = Buffer.from("orak-stellar/falcon-512/v1"), XLM = 10_000_000n;
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");

const chip = spawn(QEMU, ["-nographic", "-machine", "esp32", "-m", "4M", "-icount", "shift=0", "-drive",
  `file=${build}/${process.env.IMAGE ?? "falcon"}/falcon_spike.ino.merged.bin,if=mtd,format=raw,snapshot=on`, "-nic", "none", "-serial", "stdio", "-monitor", "none"], { stdio: ["pipe", "pipe", "ignore"] });
process.on("exit", () => chip.kill());
let text = "";
chip.stdout.on("data", (d) => (text += d));
async function line(name: string, from = 0, ms = 110_000): Promise<Buffer> {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((f) => setTimeout(f, 50))) {
    if (/GATE FAIL|GATE REFUSED|Guru Meditation/.test(text.slice(from))) throw new Error(text.slice(-400));
    const m = text.slice(from).match(new RegExp(`GATE ${name} ([0-9a-f]+)\\r?\\n`));
    if (m) return Buffer.from(m[1], "hex");
  }
  throw new Error(`the chip didn't send ${name}: ${text.slice(-300)}`);
}
async function falcon(payload: Uint8Array) {
  const from = text.length;
  for (const part of `SIGN ${hex(payload)}\n`.match(/.{1,16}|\n/gs)!) chip.stdin.write(part), await new Promise((f) => setTimeout(f, 5));
  return line("live_sig", from, 20_000);
}

const pk = await line("live_pk"); // printed after the chip has passed its own checks
console.log(text.match(/GATE sign runs.*/)?.[0], "|", text.match(/GATE stack.*/)?.[0]);
const s = c.server(), payer = Keypair.random(), ed = Keypair.random(), shop = Keypair.random(), thief = Keypair.random();
await Promise.all([payer, shop, thief].map((k) => c.friendbot(k.publicKey())));
const wasm = readFileSync(path.join(build, "orak_falcon_account.wasm"));
const up = await c.uploadWasm(s, payer, wasm);
if (up.tx && up.tx.status !== "SUCCESS") throw new Error(`upload ${up.tx.status}: ${up.tx.hash}`);
if (up.tx) await new Promise((f) => setTimeout(f, 8000)); // the RPC can lag a ledger behind
const { contractId, tx: deploy } = await c.deployContract(s, payer, up.wasmHash, [struct({ ed: bytes(ed.rawPublicKey()), falcon: bytes(pk) })], randomBytes(32));
const sac = Asset.native().contractId(TESTNET.passphrase);
const pay = (to: string, n: bigint) => ({ contract: sac, fn: "transfer", args: [addr(contractId), addr(to), i128(n * XLM)] });
const fund = await c.submitSimple(s, payer, Operation.invokeContractFunction({ contract: sac, function: "transfer", args: [addr(payer.publicKey()), addr(contractId), i128(100n * XLM)] }));
const edSig = (p: Uint8Array) => ed.sign(Buffer.concat([DOMAIN, p]));
const proof = (p: Uint8Array, f?: Uint8Array) => struct({ ed: bytes(edSig(p)), falcon: f ? bytes(f) : none() });

const good = await c.invokeAuthorized(s, { payer, account: contractId, ...pay(shop.publicKey(), 25n), sign: async (r) => proof(r.payload, await falcon(r.payload)) });
if (good.tx?.status !== "SUCCESS") throw new Error(JSON.stringify(good.simulation));
// the thief has the real ed25519 key and no chip
const stolen = await c.submitRefused(s, { payer: thief, account: contractId, ...pay(thief.publicKey(), 50n), sign: async (r) => proof(r.payload) });
const forged = await c.whyRefused(s, { payer: thief, account: contractId, ...pay(thief.publicKey(), 50n), sign: async (r) => proof(r.payload, Buffer.concat([Buffer.from([0x39]), randomBytes(665)])) });
const other = await falcon(randomBytes(32)); // a real signature of this chip, for something else
const replay = await c.whyRefused(s, { payer: thief, account: contractId, ...pay(thief.publicKey(), 50n), sign: async (r) => proof(r.payload, other) });
if (!forged || !replay) throw new Error("a wrong Falcon signature was ACCEPTED");
const sized = async (h: string) => { const r: any = await (await fetch(`${TESTNET.horizon}/transactions/${h}`)).json(); return { bytes: Buffer.from(r.envelope_xdr, "base64").length, fee_xlm: Number(r.fee_charged) / 1e7, successful: r.successful }; };
const out = {
  when: new Date().toISOString(), network: "testnet", signer: "ESP32 chip code in Espressif QEMU, not the board", account: contractId, wasmHash: hex(up.wasmHash),
  falconPublicKey: hex(pk), upload: up.tx?.hash, deploy: deploy.hash, fund: fund.hash,
  paid: { what: "25 XLM, ed25519 + Falcon-512", tx: good.tx.hash, instructions: good.simulation.instructions, ...(await sized(good.tx.hash)) },
  stolenKeyAlone: { what: "50 XLM with the real ed25519 key only", tx: stolen.tx!.hash, error: stolen.simulation.error, ...(await sized(stolen.tx!.hash)) },
  notSent: { madeUpFalcon: forged, realSignatureForSomethingElse: replay },
};
writeFileSync(path.join(root, "spikes/falcon/live.json"), JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify({ ...out, falconPublicKey: undefined }, null, 2), "\n", txUrl(out.paid.tx), "\n", txUrl(out.stolenKeyAlone.tx));
process.exit(0);

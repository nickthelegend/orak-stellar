// One Orak, one account, both quantum-safe signatures, on Stellar testnet: a payment with ML-DSA-65, the same one with Falcon-512,
// and a thief who has the real ed25519 key. The Orak is its firmware in Espressif QEMU, not the phone.
//   pnpm demo:falcon     writes demos/results/falcon.json and demos/shots/falcon-*.png
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { mnemonicToEntropy } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import {
  REPO, TESTNET, addr, contractUrl, deployContract, ed25519FromEntropy, ed25519Half, ed25519OnlySigner, friendbot, i128, invokeAuthorized, none,
  orak as orakVal, orakSigner, pqFingerprint, proofOrak, server, submitRefused, toHex, txUrl, u32, u64, uploadWasm, vec, whyRefused, type PqScheme, type Signed,
} from "orak-stellar-sdk";
import { RESULTS, account, backupCard, loadState, orak, shot, stopAll } from "./lib.js";

const WASM = path.join(REPO, "apps/web/public/orak/orak_account_falcon.wasm"), XLM = 10_000_000n;
const st = loadState(), s = server(), t0 = Date.now();
const say = (...a: unknown[]) => console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(3)} s `, ...a);
const sized = async (h: string) => {
  const r: any = await (await fetch(`${TESTNET.horizon}/transactions/${h}`)).json();
  return { bytes: Buffer.from(r.envelope_xdr, "base64").length, feeXlm: Number(r.fee_charged) / 1e7, successful: r.successful as boolean };
};

const [payer, alice, thief] = await Promise.all([account(st, "payer"), account(st, "alice"), account(st, "attacker")]);
const { q, keys: two } = await orak(st, "F", "card", { fresh: true });
const keys = { ...two, falcon: await q.link.falconKey() };
say(`one Orak: ${keys.address}, ML-DSA ${keys.pqFingerprint}, Falcon ${pqFingerprint(keys.falcon)}`);

const up = await uploadWasm(s, payer, fs.readFileSync(WASM));
if (up.tx && up.tx.status !== "SUCCESS") throw new Error(`upload ${up.tx.status}: ${up.tx.hash}`);
if (up.tx) await new Promise((r) => setTimeout(r, 8000)); // the RPC can be a ledger behind
const { contractId, tx: deploy } = await deployContract(s, payer, up.wasmHash, [vec([orakVal(keys)]), u32(1), none(), addr(TESTNET.xlmSac), i128(50n * XLM), u64(3600)], randomBytes(32));
if (deploy.status !== "SUCCESS") throw new Error(`deploy ${deploy.status}: ${deploy.hash}`);
await friendbot(contractId);
say(`its account: ${contractId}`);

const transfer = (to: string, xlm: bigint) => ({ contract: TESTNET.xlmSac, fn: "transfer", args: [addr(contractId), addr(to), i128(xlm * XLM)] });
async function pay(pq: PqScheme, name: string) {
  let signed: Signed | undefined;
  const out = await invokeAuthorized(s, {
    payer, account: contractId, ...transfer(alice.publicKey(), 25n),
    sign: orakSigner([{
      slot: 0, link: q.link, keys, pq, claim: { to: alice.publicKey(), amount: "25", label: "Alice" },
      onReview: async () => void (await shot(q, `falcon-${name}-review`)),
      onSigned: async (x) => { signed = x; await new Promise((r) => setTimeout(r, 400)); await shot(q, `falcon-${name}-signed`); },
    }]),
  });
  if (out.tx?.status !== "SUCCESS") throw new Error(`${pq}: ${JSON.stringify(out.simulation)}`);
  const r = { what: `25 XLM, ed25519 + ${pq === "falcon-512" ? "Falcon-512" : "ML-DSA-65"}`, tx: out.tx.hash, signatureBytes: signed!.pq.length, instructions: out.simulation.instructions, ...(await sized(out.tx.hash)) };
  say(`paid, ${r.what}: ${r.signatureBytes}-byte signature, ${txUrl(r.tx)}`);
  return r;
}
const mldsa = await pay("ml-dsa-65", "mldsa"), falcon = await pay("falcon-512", "falcon");

const stolen = ed25519FromEntropy(mnemonicToEntropy(backupCard("F"), wordlist)); // what malware on the laptop could have got from a wallet without an Orak
const theft = await submitRefused(s, { payer: thief, account: contractId, ...transfer(thief.publicKey(), 50n), sign: ed25519OnlySigner(0, stolen) });
if (!theft.tx || theft.tx.status === "SUCCESS") throw new Error("the theft was not refused on chain");
const made = (pq: Uint8Array) => whyRefused(s, { payer: thief, account: contractId, ...transfer(thief.publicKey(), 50n), sign: async (r) => proofOrak([{ device: 0, ed: ed25519Half(r.payload, stolen), pq }]) });
const notSent = { madeUpFalcon: await made(Buffer.concat([Buffer.from([0x39]), randomBytes(665)])), madeUpMldsa: await made(randomBytes(3309)) };
if (!notSent.madeUpFalcon || !notSent.madeUpMldsa) throw new Error("a made-up signature was ACCEPTED");
say(`the thief's try failed: ${txUrl(theft.tx.hash)}`);

const out = {
  when: new Date().toISOString(), network: "testnet", signer: "the Orak's firmware in Espressif QEMU, not the phone", account: contractId, explorer: contractUrl(contractId), wasmHash: toHex(up.wasmHash),
  orak: { address: keys.address, mldsa: keys.pqFingerprint, falcon: pqFingerprint(keys.falcon) }, upload: up.tx?.hash, deploy: deploy.hash,
  paid: { mldsa, falcon }, stolenKeyAlone: { what: "50 XLM with the real ed25519 key only", tx: theft.tx.hash, error: theft.simulation.error, ...(await sized(theft.tx.hash)) }, notSent,
};
fs.writeFileSync(path.join(RESULTS, "falcon.json"), JSON.stringify(out, null, 2) + "\n");
await stopAll();
say("done");
process.exit(0);

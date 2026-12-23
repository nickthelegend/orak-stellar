// The signatures the landing page draws, byte for byte as they are on testnet: apps/web/src/data/signatures.json. The two of one recorded
// payment, and the one a thief had for 5,000 XLM. Nothing is written down before each one is checked against the keys its account was opened
// with: Stellar refused the thief for the signature that was missing, and that alone doesn't say that the other one was genuine.
//   pnpm --filter orak-stellar-demos exec tsx ../packages/sdk/tools/signature-bytes.mts     Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import { TransactionBuilder, authorizeEntry, type xdr } from "@stellar/stellar-sdk";
import { ORAK_CONTEXT, TESTNET } from "../src/index.js";
import { ed25519 } from "@noble/curves/ed25519.js";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";

const run = (id: string) => JSON.parse(fs.readFileSync(new URL(`../../../demos/results/${id}.json`, import.meta.url), "utf8")).steps as { what: string; tx: { hash: string; explorer: string } }[];
/** Every run of bytes in it, however deep. */
const bytes = (v: unknown): Uint8Array[] => (v instanceof Uint8Array ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(bytes) : []);
const long = (all: Uint8Array[], n: number) => all.filter((b) => b.length === n);
async function onChain(hash: string) {
  const r = await fetch(`https://horizon-testnet.stellar.org/transactions/${hash}`), tx = await r.json();
  if (!r.ok) throw new Error(`${hash}: HTTP ${r.status}`);
  const op = TransactionBuilder.fromXDR(tx.envelope_xdr, TESTNET.passphrase).operations[0] as { auth?: xdr.SorobanAuthorizationEntry[] };
  return { ok: tx.successful as boolean, at: tx.created_at as string, op };
}
/** The approval in a transaction: its signatures, and what they had to sign. */
async function proof(hash: string, successful: boolean) {
  const { ok, at, op } = await onChain(hash), entry = op.auth!.find((a) => long(bytes(a.credentials), 64).length === 1)!;
  if (ok !== successful) throw new Error(`${hash}: successful is ${ok}`);
  const own = bytes(entry.credentials), c = entry.credentials as unknown as Record<string, { signatureExpirationLedger: number }>;
  let payload!: Uint8Array;
  await authorizeEntry(entry, (async (_: unknown, p: Uint8Array) => { payload = p; throw new Error("only asked"); }) as never, (c.address ?? c.addressV2).signatureExpirationLedger, TESTNET.passphrase).catch((e: Error) => { if (e.message !== "only asked") throw e; });
  return { at, payload, ed: long(own, 64)[0], pq: long(own, 3309)[0] as Uint8Array | undefined };
}
const context = new TextEncoder().encode(ORAK_CONTEXT);
/** Which of the keys an account was opened with made it. */
const genuine = async (opened: string, p: Awaited<ReturnType<typeof proof>>) => {
  const all = bytes((await onChain(opened)).op), msg = Uint8Array.from([...context, ...p.payload]);
  if (!long(all, 32).some((k) => { try { return ed25519.verify(p.ed, msg, k); } catch { return false; } })) throw new Error("the ed25519 signature is not this account's");
  if (p.pq && !long(all, 1952).some((k) => ml_dsa65.verify(p.pq!, p.payload, k, { context }))) throw new Error("the ML-DSA-65 signature is not this account's");
};
const find = (id: string, what: RegExp) => run(id).find((s) => what.test(s.what))!.tx;

const paid = run("2-address-swap")[1].tx, refused = find("9-browser-orak", /with your real ed25519 key/);
const a = await proof(paid.hash, true), b = await proof(refused.hash, false);
await genuine(find("0-setup", /deploy the personal vault/).hash, a);
await genuine(find("9-browser-orak", /Opened your account/).hash, b);
if (!a.pq || b.pq) throw new Error("the payment has two signatures, and the refused one has one");
const b64 = (x: Uint8Array) => Buffer.from(x).toString("base64");
fs.writeFileSync(new URL("../../../apps/web/src/data/signatures.json", import.meta.url), JSON.stringify({ paid: { hash: paid.hash, explorer: paid.explorer, at: a.at, ed: b64(a.ed), pq: b64(a.pq) }, refused: { hash: refused.hash, explorer: refused.explorer, at: b.at, ed: b64(b.ed) } }) + "\n");
console.log(`paid ${paid.hash}: ${a.ed.length} + ${a.pq.length} bytes, both genuine\nrefused ${refused.hash}: ${b.ed.length} bytes, genuine, and no second one`);

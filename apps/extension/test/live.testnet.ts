// The extension's own parts in a row on testnet, without a browser: an account is opened, a site's transaction and a site's approval are read,
// asked over our relay, held on the real firmware, sent, and found again on the ledger.
//   pnpm --filter orak-stellar-extension test:live        about a minute, faucet money
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import https from "node:https";
import { BASE_FEE, Keypair, Operation, TransactionBuilder, nativeToScVal, rpc, type Transaction, type xdr } from "@stellar/stellar-sdk";
import { PANEL, TESTNET, addr } from "orak-stellar-sdk";
import { Ring, answer as listens, friendbot, fromB64, memoryFlash, newPass, sendAndWait, toB64 } from "orak-stellar-sdk/browser";
import { authorizeContract } from "orak-stellar-wallet/authorize";
import { expect, it, vi } from "vitest";
import { wasmOrak } from "../../../packages/sdk/test/hands.js";
import type { Asked } from "../src/db";
import { RELAY } from "../src/config";

const kept = new Map<string, unknown>();
vi.mock("../src/db", () => {
  const get = async (k: string) => kept.get(k), put = async (k: string, v: unknown) => void kept.set(k, structuredClone(v));
  return { get, put, drop: async (...ks: string[]) => ks.forEach((k) => kept.delete(k)), change: async (k: string, f: (x: unknown[]) => unknown) => put(k, f((kept.get(k) as unknown[]) ?? [])), note: async (a: Asked) => put("asks", [a, ...((kept.get("asks") as Asked[]) ?? []).filter((x) => x.id !== a.id)]) };
});
const { Far } = await import("../src/far"), { asOrak } = await import("../src/line"), { answer, keep, ready } = await import("../src/answer"), { chain, holds, notIts, openAccount } = await import("../src/account"), { lookFor } = await import("../src/landed");
const real = globalThis.fetch;
// Two things a browser does by itself: it serves the package's own file, and it lets a request to the relay wait while others go past it. Node's
// fetch keeps those in a line behind each other.
const past = (u: string, o: RequestInit) => new Promise<Response>((ok, no) => {
  const q = https.request(u, { method: "POST", headers: { "content-type": "application/json" }, signal: o.signal ?? undefined }, (r) => {
    const parts: Buffer[] = [];
    r.on("data", (d) => parts.push(d)).on("end", () => ok(new Response(Buffer.concat(parts), { status: r.statusCode })));
  });
  q.on("error", no).end(o.body);
});
globalThis.fetch = ((u: string, o?: RequestInit) => (u === "account-contract.wasm" ? Promise.resolve(new Response(fs.readFileSync(new URL("../public/account-contract.wasm", import.meta.url)))) : u === RELAY ? past(u, o!) : real(u, o))) as typeof fetch;

it("an account, a whole transaction, an approval, and what the ledger says", async () => {
  const far = await Far.start(), ring = await Ring.start("phone", await newPass(far.code!.split("#")[1]), { url: RELAY }), flash = memoryFlash();
  const { o, run, press } = await wasmOrak(flash), ticks = setInterval(() => run(64), 8), end = listens(ring, o, () => (flash.load()?.length ?? 0) > 4), hold = () => press(PANEL.hold, PANEL.holdMs);
  await far.until(() => far.at === "on");
  const made = far.makeKeys();
  await far.until(() => far.screen === "words");
  hold();
  const orak = asOrak(await made, "phone"), account = (orak.account = await openAccount(orak, 60, () => {}));
  console.log("account", account, await holds(account));
  expect(await notIts(account, orak)).toBeNull();

  const till = Keypair.random();
  await friendbot(till.publicKey());
  const build = async (op: xdr.Operation) => new TransactionBuilder(await chain.getAccount(till.publicKey()), { fee: BASE_FEE, networkPassphrase: TESTNET.passphrase }).addOperation(op).setTimeout(900).build();
  const sim = async (tx: Transaction) => { const x = await chain.simulateTransaction(tx); if (rpc.Api.isSimulationError(x)) throw new Error(x.error); return x; };
  const pay = () => Operation.invokeContractFunction({ contract: TESTNET.xlmSac, function: "transfer", args: [addr(account), addr(till.publicKey()), nativeToScVal(20_000_000n, { type: "i128" })] });
  const send = async (tx: Transaction) => (tx.sign(till), (await sendAndWait(chain, tx)).hash), hashes: string[] = [];
  const asks = async (id: string, q: object) => {
    const ask = { id, at: Date.now(), origin: "https://shop.example", q: { ...q, address: account, network: TESTNET.passphrase } } as Parameters<typeof ready>[0], r = await ready(ask, account);
    far.asked = far.done = false;
    const signed = answer(ask, r, orak, far);
    await far.until(() => far.asked);
    hold();
    const x = await signed;
    await keep(ask, account, r, "signed");
    return x;
  };
  const tx = await build(pay()), whole = rpc.assembleTransaction(tx, await sim(tx)).build();
  hashes.push(await send(TransactionBuilder.fromXdr(await asks("1", { t: "transaction", xdr: whole.toXDR() }), TESTNET.passphrase) as Transaction));
  console.log("whole transaction", hashes[0]);

  const tx2 = await build(pay()), s2 = await sim(tx2), until = s2.latestLedger + 120;
  const auth = await Promise.all(s2.result!.auth.map((e) => authorizeContract(e, async (p: xdr.HashIdPreimage) => fromB64(await asks("2", { t: "entry", entry: toB64(p.toXdr()) })) as never, until, TESTNET.passphrase)));
  const ready2 = await build(Operation.invokeHostFunction({ func: (tx2.operations[0] as unknown as { func: xdr.HostFunction }).func, auth }));
  hashes.push(await send(rpc.assembleTransaction(ready2, await sim(ready2)).build()));
  console.log("approval", hashes[1]);

  for (let i = 0; i < 10 && (await lookFor(chain)); i++) await new Promise((r) => setTimeout(r, 3000));
  expect((kept.get("asks") as Asked[]).map((a) => [a.end, a.hash])).toEqual([["landed", hashes[1]], ["landed", hashes[0]]]);
  console.log("left", await holds(account));
  clearInterval(ticks), end(), ring.stop(), far.stop();
}, 240_000);

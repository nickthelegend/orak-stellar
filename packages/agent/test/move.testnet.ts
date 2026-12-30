// Two old accounts move into one Orak account, on testnet: a sample as the page makes one, and one that also holds an asset and has XLM on
// offer. Then the Orak pays with what came in. And what must stop: a wallet that changes the receiver, an account with two keys, one that
// has less by now, one that isn't there. Real: every account, transfer and signature. Not here: a browser, or Freighter; the old key is a
// key of this script's. The Orak is the firmware as WebAssembly, not the phone. Run by hand: pnpm test:move:testnet
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Asset, Keypair, Networks, Operation, TransactionBuilder, type xdr } from "@stellar/stellar-sdk";
import { TESTNET, balanceOf, friendbot, keySigner, planMove, sampleAccount, sendMove, stepsFor, type Move } from "orak-stellar-sdk";
import { check, s, withAccount, xlm } from "./orak.js";

const { account, approve } = await withAccount();
const inOrak = () => balanceOf(s, TESTNET.xlmSac, account), inOld = (g: string) => balanceOf(s, TESTNET.xlmSac, g), n = (x: bigint) => (Number(x) / 1e7).toLocaleString("en-US", { maximumFractionDigits: 7 });
const says = (m: Move) => `${n(m.amount)} XLM moves, about ${n(m.stays)} stays${m.others.map((o) => `, with ${o.amount} ${o.code}`).join("")}, fee ${n(m.fee)}`;
const why = (p: Promise<unknown>) => p.then(() => "it went through", (e: Error) => e.message);
/** What an old account did before: classic operations, signed by its own key. */
async function classic(key: Keypair, ...ops: xdr.Operation[]) {
  const b = new TransactionBuilder(await s.getAccount(key.publicKey()), { fee: "10000", networkPassphrase: Networks.TESTNET });
  for (const op of ops) b.addOperation(op);
  const tx = b.setTimeout(120).build();
  tx.sign(key);
  const r = await s.sendTransaction(tx), got = await s.pollTransaction(r.hash, { attempts: 40 });
  if (got.status !== "SUCCESS") throw new Error(`${r.hash}: ${got.status}`);
}
/** Moves it, and compares both sides with what the plan said. */
async function move(key: Keypair, m: Move, what: string) {
  const [a, b] = [await inOrak(), await inOld(key.publicKey())], tx = await sendMove(s, m, keySigner(key));
  check(tx.status === "SUCCESS" && !!tx.horizonChecked?.successful, `${what}: landed, and Horizon says so`);
  console.log(`      ${tx.hash}  (${xlm(tx.feeCharged)})`);
  const [c, d] = [await inOrak(), await inOld(key.publicKey())], fee = BigInt(tx.feeCharged!);
  check(c - a === m.amount && b - d === m.amount + fee && fee <= m.most, `exactly ${n(m.amount)} XLM arrived, the old account paid ${n(fee)} for it and keeps ${n(d)}`);
}

const sample = await sampleAccount(s), one = await planMove(s, sample.publicKey(), account);
check(one.amount > 9_990_0000000n && one.others.length === 0 && one.stays >= 1_0000000n, `a sample old account: ${says(one)}`);
await move(sample, one, "the sample");
check(/^Nothing can move/.test(await why(planMove(s, sample.publicKey(), account))), "asked once more, it has nothing left to give");

const lived = await sampleAccount(s), issuer = await sampleAccount(s), old = new Asset("OLD", issuer.publicKey());
await classic(lived, Operation.changeTrust({ asset: old }));
await classic(issuer, Operation.payment({ destination: lived.publicKey(), asset: old, amount: "5" }));
await classic(lived, Operation.manageSellOffer({ selling: Asset.native(), buying: old, amount: "100", price: "1000" }));
const two = await planMove(s, lived.publicKey(), account);
check(two.stays >= 102_0000000n && two.others.length === 1 && two.others[0].code === "OLD" && two.others[0].amount === "5", `one with a past: ${says(two)}`);

const seq = async () => (await s.getAccount(lived.publicKey())).sequenceNumber(), was = await seq(), before = await inOrak();
const thief = async () => { // a wallet that swaps the receiver and signs that instead
  const t = await planMove(s, lived.publicKey(), TESTNET.usdcSac, two.amount);
  return keySigner(lived)(t.tx.toXdr());
};
const swapped = await why(sendMove(s, two, thief));
check(/another transaction. Nothing was sent/.test(swapped) && (await seq()) === was && (await inOrak()) === before, `a wallet that signs for another receiver: "${swapped}"`);
await move(lived, two, "the one with a past");
const less = await why(planMove(s, lived.publicKey(), account, two.amount));
check(/has less now/.test(less), `the amount somebody saw before is gone: "${less}"`);

const guarded = await sampleAccount(s);
await classic(guarded, Operation.setOptions({ signer: { ed25519PublicKey: issuer.publicKey(), weight: 1 }, lowThreshold: 1, medThreshold: 2, highThreshold: 2 }));
const both = await why(planMove(s, guarded.publicKey(), account)), gone = await why(planMove(s, Keypair.random().publicKey(), account));
check(/more than one key/.test(both), `an account with two keys: "${both}"`);
check(/isn’t on testnet/.test(gone), `one that isn't there: "${gone}"`);

const shop = Keypair.random().publicKey();
await friendbot(shop);
const [pays] = await stepsFor(s, account, shop, "15000", "XLM", "a shop");
await approve(pays); // more than the faucet ever gave this account
check((await inOld(shop)) === 25_000n * 10_000_000n, "the Orak pays 15,000 XLM of it, more than the account began with");
console.log("\nPASS on testnet. The old keys were this script's own, and the Orak was the firmware as WebAssembly.");
process.exit(0);

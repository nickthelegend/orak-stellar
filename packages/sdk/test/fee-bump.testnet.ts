// The fee bump on Stellar testnet, with the connection cut while it is on its way. Run by hand: pnpm test:fees:testnet
// It opens one account and asks for one key swap, on throwaway faucet money. Everything is sent for real; only this side's
// connection is broken: replies that did arrive are thrown away. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import { Asset, Keypair, Operation, TransactionBuilder, hash } from "@stellar/stellar-sdk";
import {
  FEE_LIMIT, FeeTooHighError, OrakLink, REPO, SoftwareOrak, TESTNET, addr, deployContract, deployCost, friendbot, hashesOf, horizonCheck, i128,
  invokeAuthorized, memoryFlash, none, orak as orakVal, orakSigner, server, spendable, topUp, u32, u64, vec, type Payable,
} from "../src/index.js";

const s = server(), web = `${REPO}/apps/web/public/orak/`, xlm = (n: bigint | number | string) => Number(n) / 1e7;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "ok   " : "FAIL "} ${what}`);
  if (!ok) process.exitCode = 1;
};
/** An Orak of its own: the firmware, with fresh random keys that only this process ever has. */
async function newOrak() {
  const o = await SoftwareOrak.start(fs.readFileSync(web + "orak.wasm"), { flash: memoryFlash(crypto.getRandomValues(new Uint8Array(32))) });
  setInterval(() => o.tick(), 15).unref();
  const link = new OrakLink(o);
  for (let i = 0; i < 60 && !link.hello?.has_keys; i++) await link.getHello(20_000), await new Promise((r) => setTimeout(r, 300));
  return { o, link, keys: await link.keys() };
}

// ---- the broken line: the next reply to a send, and the next status checks, are lost after the network answered
const cut = { reply: 0, status: 0 }, sent: Payable[] = [];
const send = s.sendTransaction.bind(s), get = s.getTransaction.bind(s);
s.sendTransaction = async (t) => {
  const r = await send(t);
  sent.push(t as Payable);
  if (cut.reply-- > 0) throw new TypeError("fetch failed");
  return r;
};
s.getTransaction = (async (h: string) => {
  const r = await get(h);
  if (cut.status-- > 0) throw new TypeError("fetch failed");
  return r;
}) as typeof s.getTransaction;
const seq = async (k: Keypair) => BigInt((await s.getAccount(k.publicKey())).sequenceNumber());

/** Runs it on the broken line, then asks Horizon what really happened. */
async function once(name: string, payer: Keypair, go: () => Promise<{ hash: string; status: string; feeCharged?: string } | undefined>) {
  const [money, at] = [await spendable(s, payer.publicKey()), await seq(payer)];
  sent.length = 0;
  Object.assign(cut, { reply: 1, status: 4 });
  const rec = (await go())!, all = [...new Set(sent.map((t) => hashesOf(t)[0]))], wide = "innerTransaction" in sent[0];
  Object.assign(cut, { reply: 0, status: 0 });
  const [outer, inner] = hashesOf(sent[0]), paid = money - (await spendable(s, payer.publicKey()));
  console.log(`\n${name}\n      ${outer}  ${rec.status}, ${xlm(rec.feeCharged!)} XLM charged${wide ? `\n      ${inner}  the transaction inside, offering ${(sent[0] as any).innerTransaction.fee}` : "  (it fit a normal transaction)"}`);
  check(rec.status === "SUCCESS" && rec.hash === outer && (await horizonCheck(outer)).successful, "Horizon has it as landed");
  if (wide) check((await horizonCheck(inner)).successful, "Horizon knows the inner hash too");
  check(sent.length === 2 && all.length === 1, `offered ${sent.length} times after a lost reply, always the same signed transaction`);
  check((await seq(payer)) === at + 1n && paid === BigInt(rec.feeCharged!), `one transaction used, ${xlm(paid)} XLM paid once`);
  return wide;
}

const payer = Keypair.random(), a = await newOrak(), wasmHash = hash(fs.readFileSync(web + "orak_account.wasm"));
const rules = [vec([orakVal(a.keys)]), u32(1), none(), addr(TESTNET.xlmSac), i128(500_000_000n), u64(60)];
await friendbot(payer.publicKey());
const cost = await deployCost(s, wasmHash, rules);
// this wallet has plenty at any price: it pays for an account and for a key swap, which costs about as much
const lacks = BigInt(Math.ceil(cost * 2.5 * 1e7)) - (await spendable(s, payer.publicKey()));
if (lacks > 0n) await topUp(s, payer.publicKey(), lacks);
console.log(`Opening costs ${cost.toFixed(2)} XLM; a normal transaction can offer ${xlm(FEE_LIMIT)}.`);

let account = "", asked = 0;
await once("Open an account", payer, async () => {
  const d = await deployContract(s, payer, wasmHash, rules, crypto.getRandomValues(new Uint8Array(32)), { shown: cost, show: (x) => console.log(`      shown first: ${x.toFixed(2)} XLM`), ask: async () => true, topUp: (now) => void (now && asked++) });
  account = d.contractId;
  return d.tx;
});
check(asked === 0, "it had enough, so nothing was asked of the faucet");
console.log(`      account ${account}`);

const b = await newOrak();
const sign = orakSigner([{ slot: 0, link: a.link, keys: a.keys, waitMs: 60_000, onReview: async () => void setTimeout(() => (a.o.key("#", true), setTimeout(() => a.o.key("#", false), 1600)), 900) }]);
await once("Ask for a key swap, held to sign on the Orak", payer, async () =>
  (await invokeAuthorized(s, { payer, account, contract: account, fn: "propose_rotation", args: [u32(0), orakVal(b.keys)], sign, fee: { show: () => {}, ask: async (x) => (console.log(`      asked first: ${x.toFixed(2)} XLM`), true) } })).tx);

// ---- a page key that can't pay for it: it gets more test XLM by itself, then opens the account
// Whatever storage costs today, it is left with three quarters of the price, or with all the faucet gave when that is less.
const poor = Keypair.random(), who = poor.publicKey(), stop = { show: () => {}, ask: async () => true };
await friendbot(who);
const price = await deployCost(s, wasmHash, rules), all = await spendable(s, who), keeps = BigInt(Math.floor(price * 0.75 * 1e7)), extra = all - keeps - 10_000n;
const give = new TransactionBuilder(await s.getAccount(who), { fee: "10000", networkPassphrase: TESTNET.passphrase }).addOperation(Operation.payment({ destination: payer.publicKey(), asset: Asset.native(), amount: xlm(extra > 0n ? extra : 1n).toFixed(7) })).setTimeout(60).build();
give.sign(poor);
await horizonCheck((await send(give)).hash);
sent.length = 0;
let said = 0;
const hand = xlm(await spendable(s, who)), needs = Math.max(1, Math.ceil((price * 1.05 - hand) / 9_999)); // one brings 9,999 XLM
console.log(`\nOpen an account for ${price.toFixed(2)} XLM with ${hand} XLM in hand`);
const saved = await deployContract(s, poor, wasmHash, rules, crypto.getRandomValues(new Uint8Array(32)), { ...stop, topUp: (now) => void (now && said++) });
const merges = sent.filter((t) => hashesOf(t)[0] !== saved.tx.hash).map((t) => hashesOf(t)[0]);
for (const m of merges) console.log(`      ${m}  topped up by a merge`);
console.log(`      ${saved.tx.hash}  ${saved.tx.status}, ${xlm(saved.tx.feeCharged!)} XLM charged`);
check(saved.tx.status === "SUCCESS" && merges.length === needs && said === 1 && (await Promise.all(merges.map((m) => horizonCheck(m)))).every((x) => x.successful), `${needs === 1 ? "one top-up" : `${needs} top-ups`}, then the account opened`);

// ---- the same at 4,000 XLM per KB: testnet's own reply, with its price scaled up
const sim = s.simulateTransaction.bind(s), k = 42_908 / (await deployCost(s, wasmHash, rules)), before = await seq(poor);
s.simulateTransaction = (async (t: Parameters<typeof sim>[0]) => {
  const q = await sim(t);
  return "minResourceFee" in q ? { ...q, minResourceFee: String(Math.round(Number(q.minResourceFee) * k)) } : q;
}) as typeof s.simulateTransaction;
sent.length = 0;
const no = await deployContract(s, poor, wasmHash, rules, crypto.getRandomValues(new Uint8Array(32)), stop).then(() => null, (e) => e);
console.log(`\nOpen a second one, with storage at 4,000 XLM per KB\n      "${no?.message}"`);
check(no instanceof FeeTooHighError && !sent.length && (await seq(poor)) === before, "stopped before anything was sent, or asked of the faucet");
process.exit();

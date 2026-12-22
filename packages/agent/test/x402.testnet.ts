// The agent's key pays Stellar's own x402 demo service (https://stellar.org/x402-demo) from an Orak account, on testnet, until the
// account's contract stops it. No AI in here: this is the payment by itself. Run by hand: pnpm test:x402:testnet
// Real: the service, its facilitator, the account, the allowance the Orak approved, every payment. The Orak is the firmware as
// WebAssembly, not the phone. Throwaway faucet money. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import { Keypair, hash } from "@stellar/stellar-sdk";
import {
  OrakLink, REPO, SoftwareOrak, TESTNET, addr, allowanceStep, balanceOf, deployContract, friendbot, i128, invokeAuthorized, memoryFlash, none,
  orak as orakVal, orakSigner, server, stepsFor, submitRefused, u32, u64, vec, viewAs, whyRefused, type Review,
} from "orak-stellar-sdk";
import { RefusedError, asCall, ask, firstPayment, pay } from "../src/x402.js";

const URL = "https://stellar.org/x402-demo/api/protected/testnet";
const s = server(), web = `${REPO}/apps/web/public/orak/`, xlm = (f?: string) => `${(Number(f) / 1e7).toFixed(4)} XLM fee`;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "ok   " : "FAIL "} ${what}`);
  if (!ok) process.exit(1);
};
const first = await ask(URL);
if (!("offer" in first)) throw new Error(`${URL} asks for no payment any more: ${first.page.status}`);
const offer = first.offer;
check(offer.asset === "USDC", `Stellar's demo service asks ${Number(offer.units) / 1e7} ${offer.asset}, to ${offer.to}`);

const o = await SoftwareOrak.start(fs.readFileSync(web + "orak.wasm"), { flash: memoryFlash(crypto.getRandomValues(new Uint8Array(32))) });
setInterval(() => o.tick(), 15).unref();
const link = new OrakLink(o);
for (let i = 0; i < 60 && !link.hello?.has_keys; i++) await link.getHello(20_000), await new Promise((r) => setTimeout(r, 300));
const keys = await link.keys(), fee = { show: () => {}, ask: async () => true };
const payer = Keypair.random(), agent = Keypair.random();
await friendbot(payer.publicKey());
const { contractId: account } = await deployContract(s, payer, hash(fs.readFileSync(web + "orak_account.wasm")), [vec([orakVal(keys)]), u32(1), none(), addr(TESTNET.xlmSac), i128(500_000_000n), u64(60)], crypto.getRandomValues(new Uint8Array(32)), fee);
await friendbot(account);
console.log(`      account ${account}`);

type Ask = { contract: string; fn: string; args: any[]; claim?: any; title: string };
async function approve(x: Ask) {
  let shown!: Review;
  const sign = orakSigner([{ slot: 0, link, keys, claim: x.claim, waitMs: 60_000, onReview: async (r: Review) => { shown = r; setTimeout(() => (o.key("#", true), setTimeout(() => o.key("#", false), 1600)), 900); } }]);
  const { tx, simulation } = await invokeAuthorized(s, { payer, account, contract: x.contract, fn: x.fn, args: x.args, sign, fee });
  if (tx?.status !== "SUCCESS" || !tx.horizonChecked?.successful) throw new Error(`${x.title}: ${tx?.hash ?? simulation?.error}`);
  console.log(`      ${tx.hash}  ${x.title}  (${xlm(tx.feeCharged)})`);
  return shown;
}
// it needs test USDC: a swap on Soroswap, as for a shop's link, but kept
await approve((await stepsFor(s, account, offer.to, "0.1", "USDC"))[0]);
const cents = (n: bigint) => String(Number(n) / 1e7);
const allow = await allowanceStep(s, account, { to: offer.to, each: cents(offer.units), day: cents((offer.units * 5n) / 2n), asset: "USDC", key: agent.publicKey(), label: "stellar.org" });
const shown = await approve(allow);
check(shown.to === offer.to && !shown.mismatch, `the Orak read the allowance from its bytes: "${shown.title}", only to the service's address`);

const had = await balanceOf(s, TESTNET.usdcSac, account), from = {
  account, key: agent.rawSecretKey(),
  start: async () => {
    const { tx } = await firstPayment(s, payer, { account, key: agent.rawSecretKey() }, offer, fee);
    console.log(`      ${tx!.hash}  0.0000001 USDC first: it writes the account's record of the day, which the service won't pay for  (${xlm(tx!.feeCharged)})`);
  },
};
for (let i = 1; i <= 2; i++) {
  const got = await pay(offer, from);
  check(got.status === 200 && !!got.tx, `payment ${i}: the service took it and gave the page (${got.type.split(";")[0]}, ${got.text.length} characters)`);
    const on = await fetch(`${TESTNET.horizon}/transactions/${got.tx}`).then((r) => r.json() as any);
  console.log(`      ${got.tx}  0.01 USDC for the page  (${xlm(on.fee_charged)}, paid by ${on.fee_account.slice(0, 6)}…)`);
  check(on.successful === true && on.fee_account !== payer.publicKey(), "Horizon: successful, and the service's side paid the fee");
}
check(had - (await balanceOf(s, TESTNET.usdcSac, account)) === offer.units * 2n + 1n, `the account paid exactly twice ${cents(offer.units)} USDC, and that 0.0000001`);
const over = await pay(offer, from).then(() => undefined, (e: Error) => e);
check(over instanceof RefusedError, "payment 3: it is refused before it reaches the service; this code has no limit of its own");
const why = await whyRefused(s, asCall(offer, from, payer));
check(/#7\)/.test(why ?? ""), `by the account's contract: ${why?.split(" |")[0]}, over the agent's cap`);
const onChain = await submitRefused(s, { ...asCall(offer, from, payer), fee });
console.log(`      ${onChain.tx!.hash}  the same payment, sent anyway: FAILED`);
check(had - (await balanceOf(s, TESTNET.usdcSac, account)) === offer.units * 2n + 1n, `nothing more left the account; it spent ${(Number(((await viewAs(s, account, "spent_today")) as any).agent) / 1e7).toFixed(7)} USDC today`);
console.log("\nPASS on testnet. The Orak was the firmware as WebAssembly, which says nothing about the phone.");
process.exit(0);

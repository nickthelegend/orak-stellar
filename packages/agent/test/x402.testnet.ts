// The agent's key pays Stellar's own x402 demo service (https://stellar.org/x402-demo) from an Orak account, on testnet, until the
// account's contract stops it. No AI in here: this is the payment by itself. Run by hand: pnpm test:x402:testnet
// Real: the service, its facilitator, the account, the allowance the Orak approved, every payment. The Orak is the firmware as
// WebAssembly, not the phone. Throwaway faucet money. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { submitRefused, viewAs, whyRefused, TESTNET } from "orak-stellar-sdk";
import { RefusedError, asCall, firstPayment, pay } from "../src/x402.js";
import { check, fee, s, usdc, withAllowance, xlm } from "./orak.js";

const { offer, payer, account, key } = await withAllowance();
let first = 0n; // only while storage is dear: then the service won't pay for the account's first record
const had = await usdc(account), from = {
  account, key,
  start: async () => {
    const { tx } = await firstPayment(s, payer, { account, key }, offer, fee);
    first = 1n;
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
check(had - (await usdc(account)) === offer.units * 2n + first, `the account paid exactly twice 0.01 USDC${first ? ", and that 0.0000001" : ""}`);
const over = await pay(offer, from).then(() => undefined, (e: Error) => e);
check(over instanceof RefusedError, "payment 3: it is refused before it reaches the service; this code has no limit of its own");
const why = await whyRefused(s, asCall(offer, from, payer));
check(/#7\)/.test(why ?? ""), `by the account's contract: ${why?.split(" |")[0]}, over the agent's cap`);
const onChain = await submitRefused(s, { ...asCall(offer, from, payer), fee });
console.log(`      ${onChain.tx!.hash}  the same payment, sent anyway: FAILED`);
check(had - (await usdc(account)) === offer.units * 2n + first, `nothing more left the account; it spent ${(Number(((await viewAs(s, account, "spent_today")) as any).agent) / 1e7).toFixed(7)} USDC today`);
console.log("\nPASS on testnet. The Orak was the firmware as WebAssembly, which says nothing about the phone.");
process.exit(0);

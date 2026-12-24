// What the live tests start with, all of it real and on testnet: an Orak (the firmware as WebAssembly, not the phone) and an account it
// owns; for an agent also some test USDC, and an allowance it approved for a new agent key. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import { Keypair, hash } from "@stellar/stellar-sdk";
import {
  OrakLink, REPO, SoftwareOrak, TESTNET, addr, allowanceSteps, balanceOf, deployContract, friendbot, i128, invokeAuthorized, memoryFlash, none,
  orak as orakVal, orakSigner, server, u32, u64, vec, type Review, type Step,
} from "orak-stellar-sdk";
import { STELLAR_DEMO } from "../src/agent.js";
import { ask } from "../src/x402.js";

export const s = server(), fee = { show: () => {}, ask: async () => true };
export const xlm = (f?: string) => `${(Number(f) / 1e7).toFixed(4)} XLM fee`;
export const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "ok   " : "FAIL "} ${what}`);
  if (!ok) process.exit(1);
};
export const usdc = (account: string) => balanceOf(s, TESTNET.usdcSac, account);

export async function withAccount() {
  const first = await ask(STELLAR_DEMO);
  if (!("offer" in first)) throw new Error(`${STELLAR_DEMO} asks for no payment any more: ${first.page.status}`);
  const offer = first.offer, web = `${REPO}/apps/web/public/orak/`, coins = (n: bigint) => String(Number(n) / 1e7);
  check(offer.asset === "USDC", `Stellar's demo service asks ${coins(offer.units)} ${offer.asset}, to ${offer.to}`);

  const o = await SoftwareOrak.start(fs.readFileSync(web + "orak.wasm"), { flash: memoryFlash(crypto.getRandomValues(new Uint8Array(32))) });
  setInterval(() => o.tick(), 15).unref();
  const link = new OrakLink(o);
  for (let i = 0; i < 60 && !link.hello?.has_keys; i++) await link.getHello(20_000), await new Promise((r) => setTimeout(r, 300));
  const keys = await link.keys(), payer = Keypair.random();
  await friendbot(payer.publicKey());
  const { contractId: account } = await deployContract(s, payer, hash(fs.readFileSync(web + "orak_account.wasm")), [vec([orakVal(keys)]), u32(1), none(), addr(TESTNET.xlmSac), i128(500_000_000n), u64(60)], crypto.getRandomValues(new Uint8Array(32)), fee);
  await friendbot(account);
  console.log(`      account ${account}`);
  /** the finger: it holds # once the screen has been there for a moment */
  const hold = () => void setTimeout(() => (o.key("#", true), setTimeout(() => o.key("#", false), 1600)), 900);
  const approve = async (x: Omit<Step, "kind">, seen?: (r: Review) => void) => {
    const sign = orakSigner([{ slot: 0, link, keys, claim: x.claim, waitMs: 60_000, onReview: (r: Review) => (seen?.(r), hold()) }]);
    const { tx, simulation } = await invokeAuthorized(s, { payer, account, contract: x.contract, fn: x.fn, args: x.args, sign, fee });
    if (tx?.status !== "SUCCESS" || !tx.horizonChecked?.successful) throw new Error(`${x.title}: ${tx?.hash ?? simulation?.error}`);
    console.log(`      ${tx.hash}  ${x.title}  (${xlm(tx.feeCharged)})`);
  };
  return { offer, payer, account, link, keys, hold, approve, coins };
}

export async function withAllowance() {
  const { offer, payer, account, approve, coins } = await withAccount(), agent = Keypair.random();
  // two and a half payments a day, so the third is one too many. The account has no USDC yet, so a swap on Soroswap comes first.
  const steps = await allowanceSteps(s, account, { to: offer.to, each: coins(offer.units), day: coins((offer.units * 5n) / 2n), asset: "USDC", key: agent.publicKey(), label: "stellar.org" });
  check(steps.length === 2 && steps[0].kind === "swap" && steps[1].kind === "allow", "two approvals on the Orak: a swap for USDC, then the allowance");
  let shown!: Review;
  for (const x of steps) await approve(x, (r) => (shown = r));
  check(shown.to === offer.to && !shown.mismatch, `the Orak read the allowance from its bytes: "${shown.title}", only to the service's address`);
  return { offer, payer, account, key: agent.rawSecretKey() as Uint8Array };
}

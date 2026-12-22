// Paying a shop in USDC with XLM: Soroswap's own router on testnet, somebody else's contract. It pays out only to the account that
// pays in, so there are two approvals: swap, then pay. Nothing of ours is deployed. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Asset, MuxedAccount, type rpc, type xdr } from "@stellar/stellar-sdk";
import { viewAs } from "./chain.js";
import { TESTNET } from "./network.js";
import type { Claim } from "./protocol.js";
import { addr, i128, u64, vec } from "./scval.js";
import { units } from "./sep7.js";

/** https://github.com/soroswap/core/blob/main/public/testnet.contracts.json. The Orak has this id built in, and reads only its swaps. */
export const SOROSWAP_ROUTER = "CCJUD55AG6W5HAI5LRVNKAE5WDP5XGZBUDS5WNTIVDU7O264UZZE7BRD";
/** Circle's USDC on testnet */
export const USDC = { code: "USDC", issuer: TESTNET.usdcIssuer };

/** The contract that moves an asset. */
export const tokenId = (a: { code: string; issuer?: string }) => (a.issuer ? new Asset(a.code, a.issuer).contractId(TESTNET.passphrase) : TESTNET.xlmSac);

/** An account's balance of a token, in units. A contract account that never had it has 0. */
export async function balanceOf(s: rpc.Server, token: string, account: string): Promise<bigint> {
  return BigInt((await viewAs(s, token, "balance", [addr(account)])) ?? 0);
}

/** What `out` of a token costs in another right now, plus 1% for a price that moves before it lands. Throws when Soroswap has no such pair. */
export async function quote(s: rpc.Server, from: string, to: string, out: bigint): Promise<bigint> {
  const [pays] = (await viewAs(s, SOROSWAP_ROUTER, "router_get_amounts_in", [i128(out), vec([addr(from), addr(to)])])) as bigint[];
  return pays + pays / 100n + 1n;
}

/** Exactly `pays` of one token for at least `gets` of another. What it pays is fixed by the approval; the network refuses less than `gets`. */
export function swapCall(account: string, from: string, to: string, pays: bigint, gets: bigint): { contract: string; fn: string; args: xdr.ScVal[] } {
  const args = [i128(pays), i128(gets), vec([addr(from), addr(to)]), addr(account), u64(Math.floor(Date.now() / 1000) + 15 * 60)];
  return { contract: SOROSWAP_ROUTER, fn: "swap_exact_tokens_for_tokens", args };
}

/** One approval on the Orak. */
export interface Step {
  kind: "swap" | "pay";
  title: string;
  amount: string;
  asset: string;
  to?: string;
  contract: string;
  fn: string;
  args: xdr.ScVal[];
  claim?: Claim;
}
export const plain = (units: bigint) => `${units / 10_000_000n}.${String(units % 10_000_000n).padStart(7, "0")}`.replace(/\.?0+$/, "");

/** Can this address be paid in this token? A classic account needs a trustline for it, and says so with the token contract's error 13. */
export async function takes(s: rpc.Server, token: string, to: string): Promise<boolean> {
  if (token === TESTNET.xlmSac || to.startsWith("C")) return true;
  const g = to.startsWith("M") ? MuxedAccount.fromAddress(to, "0").baseAccount().accountId() : to;
  return balanceOf(s, token, g).then(() => true, (e: Error) => { if (/#13\)/.test(e.message)) return false; throw e; });
}

/** The approvals a payment takes: one, or a swap first when the account has too little of the shop's token. */
export async function stepsFor(s: rpc.Server, account: string, to: string, amount: string, asset: "XLM" | "USDC", label?: string): Promise<Step[]> {
  const token = asset === "USDC" ? TESTNET.usdcSac : TESTNET.xlmSac, wants = units(amount);
  const pay: Step = {
    kind: "pay", title: `Send ${amount} ${asset}${label ? ` to ${label}` : ""}`, amount, asset, to,
    contract: token, fn: "transfer", args: [addr(account), addr(to), i128(wants)], claim: { to, amount, asset, label },
  };
  if (asset === "XLM") return [pay];
  if (!(await takes(s, token, to))) throw new Error(`That address can’t take ${asset} yet.`); // before anything is swapped
  if ((await balanceOf(s, token, account)) >= wants) return [pay];
  return [await swapStep(s, account, wants), pay];
}
/** One approval that turns some of the account's XLM into this much USDC. */
export async function swapStep(s: rpc.Server, account: string, wants: bigint): Promise<Step> {
  const pays = await quote(s, TESTNET.xlmSac, TESTNET.usdcSac, wants), xlm = plain(pays);
  if ((await balanceOf(s, TESTNET.xlmSac, account)) < pays) throw new Error(`That takes ${xlm} XLM. The account has less.`);
  return { kind: "swap", title: `Swap ${xlm} XLM for ${plain(wants)} USDC`, amount: xlm, asset: "XLM", ...swapCall(account, TESTNET.xlmSac, TESTNET.usdcSac, pays, wants) };
}

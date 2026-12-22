// An allowance: one agent key may pay one address, up to so much each time and so much a day (UTC). The account contract keeps
// the caps; setting and removing them takes the Orak. Its screen shows everything written here, or it won't sign.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { StrKey, type rpc } from "@stellar/stellar-sdk";
import { TESTNET } from "./network.js";
import type { Claim } from "./protocol.js";
import { agentPolicy, none } from "./scval.js";
import { units } from "./sep7.js";
import { balanceOf, swapStep, takes, type Step } from "./swap.js";

export interface AllowanceAsk {
  /** the only address it may pay */
  to: string;
  /** the most for one payment, and for a day */
  each: string;
  day: string;
  asset: "XLM" | "USDC";
  /** the agent's own key, as its G address */
  key: string;
  label?: string;
}
/** One approval on the Orak, not a payment. */
export type AllowanceStep = Omit<Step, "kind"> & { kind: "allow" | "disallow"; claim?: Claim };

const NUMBER = /^\d{1,12}(\.\d{1,7})?$/;
/** What is wrong with it, in words for the person, or nothing. */
export function wrongAllowance(a: AllowanceAsk): string | undefined {
  if (!StrKey.isValidEd25519PublicKey(a.to) && !StrKey.isValidContract(a.to)) return "Who may it pay? A G or C address.";
  if (!StrKey.isValidEd25519PublicKey(a.key)) return "The agent’s key is a G address.";
  if (![a.each, a.day].every((x) => NUMBER.test(x) && units(x) > 0n)) return "Both limits need an amount.";
  if (units(a.day) < units(a.each)) return "A day can’t be less than one payment.";
}

export async function allowanceStep(s: rpc.Server, account: string, a: AllowanceAsk): Promise<AllowanceStep> {
  const wrong = wrongAllowance(a);
  if (wrong) throw new Error(wrong);
  const token = a.asset === "USDC" ? TESTNET.usdcSac : TESTNET.xlmSac;
  if (!(await takes(s, token, a.to))) throw new Error(`That address can’t take ${a.asset} yet.`);
  return {
    kind: "allow", title: `Let an agent pay ${a.label ?? "one address"}, up to ${a.day} ${a.asset} a day`, amount: a.each, asset: a.asset, to: a.to,
    contract: account, fn: "set_agent", args: [agentPolicy({ key: StrKey.decodeEd25519PublicKey(a.key), token, recipients: [a.to], perPayment: units(a.each), perDay: units(a.day) })],
    claim: { to: a.to, amount: a.each, asset: a.asset, label: a.label, day: a.day },
  };
}
/** The approvals an allowance takes: one, or a swap first when it is in USDC and the account hasn't enough for one day. The swap is for four. */
export async function allowanceSteps(s: rpc.Server, account: string, a: AllowanceAsk): Promise<(Step | AllowanceStep)[]> {
  const allow = await allowanceStep(s, account, a), day = units(a.day);
  return a.asset === "USDC" && (await balanceOf(s, TESTNET.usdcSac, account)) < day ? [await swapStep(s, account, day * 4n), allow] : [allow];
}
export const noAllowanceStep = (account: string): AllowanceStep => ({ kind: "disallow", title: "Turn the agent off", amount: "", asset: "", contract: account, fn: "set_agent", args: [none()] });

// What another app may put in front of an Orak (/sign, packages/wallet). The Orak itself decides what it can read: payments in XLM and USDC,
// swaps on Soroswap, its account's own settings. Two things it would sign after a hold are stopped before it here. No other app has any
// business asking for a new key or a new passkey: that is done on Orak's own page. And an Orak may sign for more than one account, a shared one
// for example, while its screen shows how much and to whom: an app that was given one account gets nothing out of another. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Address, hash, xdr } from "@stellar/stellar-sdk";
import { toHex } from "./bytes.js";
import { TESTNET } from "./network.js";

/** Where a call names whose money it moves: the only two calls with money in them that an Orak signs. */
const WHOSE = new Map([["transfer", 0], ["swap_exact_tokens_for_tokens", 3]]);
/** What a friend does to somebody else's account: lock it, or say yes to its new Orak. Only the friend's page asks, beside the code to compare. */
const FRIENDS = new Set(["friend_lock", "bring_back"]);

/** Why an app's request goes no further, or null: then the Orak reads it. `entry`: a HashIdPreimage, base64 XDR. `account`: the one it was given. */
export function notForApps(entry: unknown, account: string): string | null {
  try {
    const p = xdr.HashIdPreimage.fromXdr(entry as string, "base64");
    const a = p.type === "envelopeTypeSorobanAuthorization" ? p.sorobanAuthorization : p.type === "envelopeTypeSorobanAuthorizationWithAddress" ? p.sorobanAuthorizationWithAddress : null;
    if (!a) return "it isn't an approval for a contract call";
    if (a.networkId.toXdr("hex") !== toHex(hash(new TextEncoder().encode(TESTNET.passphrase)))) return "it isn't for Stellar's testnet";
    const all = (i: xdr.SorobanAuthorizedInvocation): xdr.SorobanAuthorizedInvocation[] => [i, ...i.subInvocations.flatMap(all)];
    const calls = all(a.invocation).flatMap((i) => (i.function.type === "sorobanAuthorizedFunctionTypeContractFn" ? [i.function.contractFn] : []));
    if (calls.some((c) => Address.fromScAddress(c.contractAddress).toString() === account)) return "an app can't change this account";
    if (calls.some((c) => FRIENDS.has(String(c.functionName)))) return "an app can't act as somebody's friend";
    const mine = (v?: xdr.ScVal) => v?.type === "scvAddress" && Address.fromScVal(v).toString() === account;
    if ("address" in a && Address.fromScAddress(a.address).toString() !== account) return "it pays from another account";
    return calls.some((c) => { const at = WHOSE.get(String(c.functionName)); return at !== undefined && !mine(c.args[at]); }) ? "it pays from another account" : null;
  } catch {
    return "it can't be read";
  }
}

// What another app may put in front of an Orak (/sign, packages/wallet). The Orak itself decides what it can read: payments in XLM and USDC,
// swaps on Soroswap, its account's own settings. The last of these it signs after a hold, but no other app has any business asking for
// them: a new key or a new passkey is asked for on Orak's own page only. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Address, hash, xdr } from "@stellar/stellar-sdk";
import { toHex } from "./bytes.js";
import { TESTNET } from "./network.js";

/** Why an app's request goes no further, or null: then the Orak reads it. `entry`: a HashIdPreimage, base64 XDR. */
export function notForApps(entry: unknown, account: string): string | null {
  try {
    const p = xdr.HashIdPreimage.fromXdr(entry as string, "base64");
    const a = p.type === "envelopeTypeSorobanAuthorization" ? p.sorobanAuthorization : p.type === "envelopeTypeSorobanAuthorizationWithAddress" ? p.sorobanAuthorizationWithAddress : null;
    if (!a) return "it isn't an approval for a contract call";
    if (a.networkId.toXdr("hex") !== toHex(hash(new TextEncoder().encode(TESTNET.passphrase)))) return "it isn't for Stellar's testnet";
    const on = (i: xdr.SorobanAuthorizedInvocation): boolean =>
      (i.function.type === "sorobanAuthorizedFunctionTypeContractFn" && Address.fromScAddress(i.function.contractFn.contractAddress).toString() === account) || i.subInvocations.some(on);
    return on(a.invocation) ? "an app can't change this account" : null;
  } catch {
    return "it can't be read";
  }
}

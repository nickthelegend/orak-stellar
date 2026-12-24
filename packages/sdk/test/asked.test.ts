// What another app may put in front of an Orak: everything the Orak can judge by itself, and nothing that changes the account.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Address, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { notForApps } from "../src/asked.js";
import { ACCOUNT, preimage, transferInvocation } from "./asks.js";

const ALICE = "GCHEI4PQEFJOA27MNZRPQNLGURS6KASW76X5UZCUZIXCOJLKXYCXOR2W";
const pay = (inside: xdr.SorobanAuthorizedInvocation[] = []) => new xdr.SorobanAuthorizedInvocation({ function: transferInvocation(ACCOUNT, ALICE, 10n).function, subInvocations: inside });
const setting = (fn: string) => new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({ contractAddress: new Address(ACCOUNT).toScAddress(), functionName: fn, args: [] })), subInvocations: [] });
const b64 = (inv: xdr.SorobanAuthorizedInvocation, withAddress = true) => Buffer.from(preimage(inv, withAddress)).toString("base64");

describe("what another app may ask", () => {
  it.each([true, false])("a payment goes on to the Orak (address in it: %s)", (withAddress) => expect(notForApps(b64(pay(), withAddress), ACCOUNT)).toBeNull());
  it.each(["propose_rotation", "cancel_rotation", "set_agent", "set_passkey", "set_daily_limit", "a_new_one"])("%s on this account doesn't", (fn) => {
    expect(notForApps(b64(setting(fn)), ACCOUNT)).toBe("an app can't change this account");
    expect(notForApps(b64(setting(fn), false), ACCOUNT)).toBe("an app can't change this account");
    expect(notForApps(b64(pay([pay([setting(fn)])])), ACCOUNT)).toBe("an app can't change this account");
  });
  it("another network's doesn't", () => {
    const p = Buffer.from(preimage(pay(), true)); // the network's id comes right after the four bytes of its type
    p[4] ^= 1;
    expect(notForApps(p.toString("base64"), ACCOUNT)).toBe("it isn't for Stellar's testnet");
  });
  it.each<[string, unknown]>([["nothing", undefined], ["text", "hello"], ["a number", 7], ["half of one", b64(pay()).slice(0, 80)], ["a transaction's hash preimage", xdr.HashIdPreimage.envelopeTypeOpId(new xdr.HashIdPreimageOperationId({ sourceAccount: xdr.PublicKey.publicKeyTypeEd25519(new Uint8Array(32) as never), seqNum: 1n as never, opNum: 0 })).toXdr("base64")]])("%s doesn't", (_, x) => {
    expect(notForApps(x, ACCOUNT)).toMatch(/^it (can't be read|isn't an approval for a contract call)$/);
  });
});

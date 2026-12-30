// What another app may put in front of an Orak: everything the Orak can judge by itself, and nothing that changes the account.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Address, StrKey, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { notForApps } from "../src/asked.js";
import { TESTNET } from "../src/index.js";
import { SOROSWAP_ROUTER, swapCall } from "../src/swap.js";
import { ACCOUNT, preimage, transferInvocation } from "./asks.js";

const ALICE = "GCHEI4PQEFJOA27MNZRPQNLGURS6KASW76X5UZCUZIXCOJLKXYCXOR2W";
const pay = (inside: xdr.SorobanAuthorizedInvocation[] = []) => new xdr.SorobanAuthorizedInvocation({ function: transferInvocation(ACCOUNT, ALICE, 10n).function, subInvocations: inside });
const setting = (fn: string) => new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({ contractAddress: new Address(ACCOUNT).toScAddress(), functionName: fn, args: [] })), subInvocations: [] });
const b64 = (inv: xdr.SorobanAuthorizedInvocation, withAddress = true) => Buffer.from(preimage(inv, withAddress)).toString("base64");

describe("what another app may ask", () => {
  it.each([true, false])("a payment goes on to the Orak (address in it: %s)", (withAddress) => expect(notForApps(b64(pay(), withAddress), ACCOUNT)).toBeNull());
  it.each(["propose_rotation", "cancel_rotation", "set_agent", "set_passkey", "set_daily_limit", "set_friends", "unlock", "a_new_one"])("%s on this account doesn't", (fn) => {
    expect(notForApps(b64(setting(fn)), ACCOUNT)).toBe("an app can't change this account");
    expect(notForApps(b64(setting(fn), false), ACCOUNT)).toBe("an app can't change this account");
    expect(notForApps(b64(pay([pay([setting(fn)])])), ACCOUNT)).toBe("an app can't change this account");
  });
  it.each(["friend_lock", "bring_back"])("%s on a friend's account doesn't either, not even inside a payment", (fn) => {
    const theirs = new xdr.SorobanAuthorizedInvocation({ subInvocations: [], function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({
      contractAddress: new Address(StrKey.encodeContract(Buffer.alloc(32, 8))).toScAddress(), functionName: fn, args: [new Address(ACCOUNT).toScVal()],
    })) });
    for (const x of [theirs, pay([theirs])]) for (const how of [true, false]) expect(notForApps(b64(x, how), ACCOUNT)).toBe("an app can't act as somebody's friend");
  });
  describe("whose money it moves", () => {
    const SHARED = StrKey.encodeContract(Buffer.alloc(32, 8)), ELSE = "it pays from another account"; // an account that the same Orak also signs for
    const call = (on: string, functionName: string, args: xdr.ScVal[], inside: xdr.SorobanAuthorizedInvocation[] = []) =>
      new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({ contractAddress: new Address(on).toScAddress(), functionName, args })), subInvocations: inside });
    const swap = (owner: string, payer = owner) => {
      const { contract, fn, args } = swapCall(owner, TESTNET.xlmSac, TESTNET.usdcSac, 100n, 9n);
      return call(contract, fn, args, [transferInvocation(payer, SOROSWAP_ROUTER, 100n)]);
    };
    it.each([true, false])("a payment out of a shared account is not for an app that was given this one (address in it: %s)", (withAddress) => {
      expect(notForApps(b64(transferInvocation(SHARED, ALICE, 10n), withAddress), ACCOUNT)).toBe(ELSE);
      expect(notForApps(b64(transferInvocation(SHARED, ALICE, 10n, TESTNET.usdcSac), withAddress), ACCOUNT)).toBe(ELSE);
      expect(notForApps(b64(pay([transferInvocation(SHARED, ALICE, 10n)]), withAddress), ACCOUNT)).toBe(ELSE);
    });
    it.each([true, false])("a swap goes on when both the swap and its payment are this account's (address in it: %s)", (withAddress) => {
      expect(notForApps(b64(swap(ACCOUNT), withAddress), ACCOUNT)).toBeNull();
      for (const x of [swap(SHARED), swap(SHARED, ACCOUNT), swap(ACCOUNT, SHARED)]) expect(notForApps(b64(x, withAddress), ACCOUNT)).toBe(ELSE);
    });
    it("the address in the approval has to be this account too, whatever is called", () => {
      for (const x of [transferInvocation(SHARED, ALICE, 10n), pay(), call(SOROSWAP_ROUTER, "deposit", [])]) expect(notForApps(b64(x), SHARED)).toBe(ELSE); // `preimage` always writes ACCOUNT
    });
    it("a sender that isn't an address, or isn't there, is another account", () => {
      for (const args of [[], [nativeToScVal(7n, { type: "i128" })], [xdr.ScVal.scvVoid(), new Address(ACCOUNT).toScVal()]]) expect(notForApps(b64(call(TESTNET.xlmSac, "transfer", args)), ACCOUNT)).toBe(ELSE);
    });
    it("a call without money in it goes on: the Orak has its own reason", () => {
      for (const fn of ["deposit", "approve", "constructor", "toString"]) expect(notForApps(b64(call(SHARED, fn, [])), ACCOUNT)).toBeNull();
    });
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

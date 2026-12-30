// What passes and what doesn't, on real XDR. The Orak's own reader (firmware, tested in packages/sdk) has the last word; this one must never be
// the more generous of the two. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Account, Address, Asset, BASE_FEE, FeeBumpTransaction, Keypair, MuxedAccount, Networks, Operation, StrKey, TransactionBuilder, hash, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { SOROSWAP_ROUTER, TESTNET } from "orak-stellar-sdk";
import { describe, expect, it } from "vitest";
import { ACCOUNT, preimage, transferInvocation } from "../../../packages/sdk/test/asks.js";
import { Wont, agrees, checkNetwork, readEntry, readTransaction } from "../src/read";
import { noncesIn } from "../src/landed";

const TO = Keypair.random().publicKey(), OTHER = StrKey.encodeContract(new Uint8Array(32).fill(8));
const b64 = (inv: xdr.SorobanAuthorizedInvocation, withAddress = true) => Buffer.from(preimage(inv, withAddress)).toString("base64");
const i128 = (n: bigint) => nativeToScVal(n, { type: "i128" }), adr = (a: string) => new Address(a).toScVal();
const call = (at: string, functionName: string, args: xdr.ScVal[], subInvocations: xdr.SorobanAuthorizedInvocation[] = []) =>
  new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({ contractAddress: new Address(at).toScAddress(), functionName, args })), subInvocations });
const why = (f: () => unknown) => {
  try { f(); } catch (e) { if (e instanceof Wont) return e.why; throw e; }
  return "it passed";
};
const swap = (o: { give?: bigint; inside?: bigint; from?: string; into?: string; to?: string; payer?: string; more?: boolean } = {}) => {
  const { give = 100_000_000n, inside = give, from = TESTNET.xlmSac, into = TESTNET.usdcSac, to = ACCOUNT, payer = ACCOUNT } = o, one = transferInvocation(payer, OTHER, inside, from);
  return call(SOROSWAP_ROUTER, "swap_exact_tokens_for_tokens", [i128(give), i128(12_500_000n), xdr.ScVal.scvVec([adr(from), adr(into)]), adr(to), nativeToScVal(1_800_000_000n, { type: "u64" })], o.more ? [one, one] : [one]);
};

describe("one approval", () => {
  it.each([true, false])("a payment (address in it: %s)", (withAddress) => {
    expect(readEntry(b64(transferInvocation(ACCOUNT, TO, 125_000_000n), withAddress), ACCOUNT)).toEqual({ kind: "pay", amount: "12.5", asset: "XLM", to: TO, nonce: "42", until: 6_300_000 });
  });
  it("test USDC, and the number in an M address", () => {
    const m = new MuxedAccount(new Account(TO, "0"), "7788").accountId();
    expect(readEntry(b64(transferInvocation(ACCOUNT, m, 1n, TESTNET.usdcSac)), ACCOUNT)).toMatchObject({ amount: "0.0000001", asset: "USDC", to: m, memo: "7788" });
  });
  it("a swap", () => {
    expect(readEntry(b64(swap()), ACCOUNT)).toEqual({ kind: "swap", amount: "10", asset: "XLM", get: "1.25", getAsset: "USDC", nonce: "42", until: 6_300_000 });
  });
  it.each<[string, xdr.SorobanAuthorizedInvocation, string]>([
    ["a token it doesn't know", transferInvocation(ACCOUNT, TO, 1n, OTHER), "a payment in a token it doesn't know"],
    ["somebody else's money", transferInvocation(OTHER, TO, 1n), "it pays from another account"],
    ["nothing", transferInvocation(ACCOUNT, TO, 0n), "it can't be read"],
    ["less than nothing", transferInvocation(ACCOUNT, TO, -5n), "it can't be read"],
    ["a payment with a payment in it", call(TESTNET.xlmSac, "transfer", [adr(ACCOUNT), adr(TO), i128(1n)], [transferInvocation(ACCOUNT, TO, 9n)]), "a payment with something else in it"],
    ["an allowance", call(TESTNET.xlmSac, "approve", [adr(ACCOUNT), adr(TO), i128(1n)]), "it calls approve"],
    ["a call it doesn't know, with a payment in it", call(OTHER, "gift", [], [transferInvocation(ACCOUNT, TO, 9n)]), "it calls gift"],
    ["this account's own settings", call(ACCOUNT, "set_limit", []), "an app can't change this account"],
    ["a new list of friends", call(ACCOUNT, "set_friends", [xdr.ScVal.scvVec([adr(TO), adr(OTHER)]), xdr.ScVal.scvU32(2)]), "an app can't change this account"],
    ["an unlock", call(ACCOUNT, "unlock", []), "an app can't change this account"],
    ["a lock on a friend's account", call(OTHER, "friend_lock", [adr(ACCOUNT)]), "an app can't act as somebody's friend"],
    ["a yes to a friend's new Orak", call(OTHER, "bring_back", [adr(ACCOUNT), xdr.ScVal.scvU32(1), xdr.ScVal.scvU32(0), xdr.ScVal.scvVoid()]), "an app can't act as somebody's friend"],
    ["a payment with a lock in it", call(TESTNET.xlmSac, "transfer", [adr(ACCOUNT), adr(TO), i128(1n)], [call(OTHER, "friend_lock", [adr(ACCOUNT)])]), "an app can't act as somebody's friend"],
    ["a swap that pays more than it says", swap({ inside: 200_000_000n }), "a swap it can't read"],
    ["a swap for somebody else", swap({ to: OTHER }), "it pays from another account"],
    ["a swap into a token it doesn't know", swap({ into: OTHER }), "a swap it can't read"],
    ["a swap into itself", swap({ into: TESTNET.xlmSac }), "a swap it can't read"],
    ["a swap with two payments", swap({ more: true }), "a swap it can't read"],
    ["a swap at another exchange", call(OTHER, "swap_exact_tokens_for_tokens", swap().function.type === "sorobanAuthorizedFunctionTypeContractFn" ? (swap().function as any).contractFn.args : []), "it calls swap_exact_tokens_for_tokens"],
  ])("not %s", (_, inv, reason) => expect(why(() => readEntry(b64(inv), ACCOUNT))).toBe(reason));
  it("not for mainnet, and it says that this is real money", () => {
    const p = Buffer.from(preimage(transferInvocation(ACCOUNT, TO, 1n)));
    Buffer.from(hash(new TextEncoder().encode(Networks.PUBLIC))).copy(p, 4);
    expect(why(() => readEntry(p.toString("base64"), ACCOUNT))).toBe("it is for mainnet, with real money");
    p[4] ^= 1;
    expect(why(() => readEntry(p.toString("base64"), ACCOUNT))).toBe("it isn't for Stellar's testnet");
    expect(why(() => checkNetwork(Networks.PUBLIC))).toBe("it is for mainnet, with real money");
    expect(why(() => checkNetwork(TESTNET.passphrase))).toBe("it passed");
    expect(why(() => checkNetwork(undefined))).toBe("it passed");
  });
  it("not what can't be read", () => {
    const whole = b64(transferInvocation(ACCOUNT, TO, 1n));
    for (const x of ["AAAA", whole.slice(0, 80), Buffer.from("hello").toString("base64")]) expect(why(() => readEntry(x, ACCOUNT))).toBe("it can't be read");
  });
});

describe("a whole transaction", () => {
  const SENDER = Keypair.random().publicKey();
  const entryFor = (inv: xdr.SorobanAuthorizedInvocation, who = ACCOUNT) =>
    new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(new xdr.SorobanAddressCredentials({ address: new Address(who).toScAddress(), nonce: 42n, signatureExpirationLedger: 0, signature: xdr.ScVal.scvVoid() })), rootInvocation: inv });
  const build = (ops: ReturnType<typeof Operation.payment>[]) => {
    const b = new TransactionBuilder(new Account(SENDER, "7"), { fee: BASE_FEE, networkPassphrase: TESTNET.passphrase }).setTimeout(300);
    for (const o of ops) b.addOperation(o);
    return b.build();
  };
  const runs = (inv: xdr.SorobanAuthorizedInvocation, auth: xdr.SorobanAuthorizationEntry[]) => Operation.invokeHostFunction({ func: xdr.HostFunction.hostFunctionTypeInvokeContract((inv.function as any).contractFn), auth });
  const pay = transferInvocation(ACCOUNT, TO, 5n);

  it("one call, with exactly this account's approval of it", () => {
    const x = readTransaction(build([runs(pay, [entryFor(pay)])]).toXDR(), ACCOUNT);
    expect(x.tx.source).toBe(SENDER);
    expect(x.entry.rootInvocation.toXdr("base64")).toBe(pay.toXdr("base64"));
  });
  it("its one-time number is found again in what was sent", () => {
    const tx = build([runs(pay, [entryFor(pay)])]);
    expect(noncesIn(tx.toEnvelope(), ACCOUNT)).toEqual(["42"]);
    expect(noncesIn(tx.toEnvelope(), OTHER)).toEqual([]);
  });
  const plain = Operation.payment({ destination: TO, asset: Asset.native(), amount: "1" });
  it.each<[string, () => string, string]>([
    ["an ordinary payment", () => build([plain]).toXDR(), "it isn't from this account"],
    ["two things in one", () => build([runs(pay, [entryFor(pay)]), plain]).toXDR(), "it does more than one thing"],
    ["nobody's approval", () => build([runs(pay, [])]).toXDR(), "it asks nothing of this account"],
    ["another account's approval", () => build([runs(pay, [entryFor(pay, OTHER)])]).toXDR(), "it asks nothing of this account"],
    ["a second approval beside it", () => build([runs(pay, [entryFor(pay), entryFor(pay, OTHER)])]).toXDR(), "somebody else approves something in it"],
    ["a call around the payment", () => build([runs(call(OTHER, "gift", []), [entryFor(pay)])]).toXDR(), "it does more than it shows"],
    ["another amount than the approval", () => build([runs(transferInvocation(ACCOUNT, TO, 6n), [entryFor(pay)])]).toXDR(), "it does more than it shows"],
    ["a transaction in a transaction", () => { const tx = build([plain]); tx.sign(Keypair.random()); const fee = TransactionBuilder.buildFeeBumpTransaction(Keypair.random(), "200", tx, TESTNET.passphrase); expect(fee).toBeInstanceOf(FeeBumpTransaction); return fee.toXDR(); }, "it is wrapped in another transaction"],
    ["what can't be read", () => "AAAA", "it can't be read"],
  ])("not %s", (_, x, reason) => expect(why(() => readTransaction(x(), ACCOUNT))).toBe(reason));
});

describe("beside what the Orak read", () => {
  const r = readEntry(b64(transferInvocation(ACCOUNT, TO, 125_000_000n)), ACCOUNT), o = { amount: "12.5", asset: "XLM", to: TO, mismatch: false };
  it("the same, or it is refused", () => {
    expect(agrees(r, o)).toBe(true);
    for (const x of [{ amount: "125" }, { asset: "USDC" }, { to: OTHER }, { mismatch: true }]) expect(agrees(r, { ...o, ...x })).toBe(false);
  });
});

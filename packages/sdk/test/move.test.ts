// What an old account can give away, and what a wallet may hand back: on ledger entries and transactions made here, without a network.
// That the transfer itself lands: `pnpm test:move:testnet`. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Account, Asset, Keypair, Networks, Operation, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { keySigner, movable, planMove, readOld, signedMove } from "../src/move.js";

const old = Keypair.random(), other = Keypair.random(), XLM = 10_000_000n;
/** An account's entry on the ledger, as the RPC gives it: through its bytes. */
function entry({ balance = 10_000n * XLM, things = 0, weights = [1, 0, 0, 0], selling, sponsoring = 0, sponsored = 0 }: { balance?: bigint; things?: number; weights?: number[]; selling?: bigint; sponsoring?: number; sponsored?: number } = {}) {
  const v2 = new xdr.AccountEntryExtensionV2({ numSponsored: sponsored, numSponsoring: sponsoring, signerSponsoringIDs: [], ext: xdr.AccountEntryExtensionV2Ext.v0() });
  const more = selling !== undefined || sponsoring || sponsored;
  const v1 = new xdr.AccountEntryExtensionV1({ liabilities: new xdr.Liabilities({ buying: 0n, selling: selling ?? 0n }), ext: xdr.AccountEntryExtensionV1Ext.v2(v2) });
  const e = new xdr.AccountEntry({ accountId: old.xdrPublicKey(), balance, seqNum: 7n, numSubEntries: things, inflationDest: null, flags: 0, homeDomain: "", thresholds: new Uint8Array(weights), signers: [], ext: more ? xdr.AccountEntryExt.v1(v1) : xdr.AccountEntryExt.v0() });
  return xdr.AccountEntry.fromXdr(e.toXdr());
}
const free = (x: Parameters<typeof entry>[0]) => readOld(old.publicKey(), entry(x)).free;

describe("what can leave an old account", () => {
  it("all but the 1 XLM every account keeps", () => expect(readOld(old.publicKey(), entry())).toEqual({ address: old.publicKey(), has: 10_000n * XLM, free: 9_999n * XLM }));
  it("half an XLM less for each thing it holds: an asset, an offer, a signer", () => expect(free({ things: 3 })).toBe(10_000n * XLM - 25_000_000n));
  it("what it pays for others stays, and what others pay for it doesn't count", () => {
    expect(free({ things: 2, sponsoring: 4 })).toBe(10_000n * XLM - 40_000_000n);
    expect(free({ things: 2, sponsored: 2 })).toBe(9_999n * XLM);
  });
  it("XLM that is on offer stays", () => expect(free({ things: 1, selling: 100n * XLM })).toBe(9_900n * XLM - 15_000_000n));
  it("nothing, when it has no more than it must keep", () => {
    expect(free({ balance: XLM })).toBe(0n);
    expect(free({ balance: 12_000_000n, things: 4 })).toBe(0n);
  });
  it("stops at an account that takes more than its own key, before anybody is asked", () => {
    expect(() => readOld(old.publicKey(), entry({ weights: [1, 1, 2, 2] }))).toThrow("more than one key");
    expect(() => readOld(old.publicKey(), entry({ weights: [0, 1, 1, 1] }))).toThrow("switched off");
    expect(readOld(old.publicKey(), entry({ weights: [2, 1, 2, 3] })).free).toBe(9_999n * XLM);
  });
  it("an amount in hundredths, after the fee, and never below nothing", () => {
    expect(movable(9_999n * XLM, 1_234_567n)).toBe(99_988_700_000n);
    expect(movable(1_300_000n, 1_250_000n)).toBe(0n);
    expect(movable(1_000_000n, 1_250_000n)).toBe(0n);
  });
  it("takes an old address and an Orak's, not the other way round", async () => {
    const nobody = undefined as never, c = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
    await expect(planMove(nobody, c, c)).rejects.toThrow("starts with G");
    await expect(planMove(nobody, old.publicKey(), other.publicKey())).rejects.toThrow("not an Orak account");
  });
});

describe("what a wallet gives back", () => {
  const made = (to = other.publicKey(), amount = "5", net: string = Networks.TESTNET) =>
    new TransactionBuilder(new Account(old.publicKey(), "7"), { fee: "100", networkPassphrase: net, timebounds: { minTime: 0, maxTime: 2_000_000_000 } }).addOperation(Operation.payment({ destination: to, asset: Asset.native(), amount })).build();
  const m = { from: old.publicKey(), tx: made() };
  it("the same transaction, signed by the old key", async () => {
    const back = signedMove(m, await keySigner(old)(m.tx.toXdr()));
    expect(back.signatures).toHaveLength(1);
    expect([...back.hash()]).toEqual([...m.tx.hash()]);
    expect(m.tx.signatures).toHaveLength(0); // the plan itself stays unsigned
  });
  it("not another receiver, another amount or another network", async () => {
    for (const t of [made(old.publicKey()), made(other.publicKey(), "6"), made(other.publicKey(), "5", Networks.PUBLIC)]) {
      t.sign(old);
      expect(() => signedMove(m, t.toXdr())).toThrow(/Nothing was sent/);
    }
  });
  it("not wrapped in one that somebody else pays for", async () => {
    const t = made();
    t.sign(old);
    const outer = TransactionBuilder.buildFeeBumpTransaction(other, "200", t, Networks.TESTNET);
    outer.sign(other);
    expect(() => signedMove(m, outer.toXdr())).toThrow("another transaction");
  });
  it("not unsigned, and not signed by another account of the same wallet", async () => {
    expect(() => signedMove(m, m.tx.toXdr())).toThrow("didn’t sign it");
    const t = made();
    t.sign(other);
    expect(() => signedMove(m, t.toXdr())).toThrow("didn’t sign it");
  });
});

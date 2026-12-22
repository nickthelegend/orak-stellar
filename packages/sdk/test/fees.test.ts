// The fee rules, on real XDR and with no network: what "insufficient refundable fee" looks like, and the 32-bit limit.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Account, Keypair, Operation, SorobanDataBuilder, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { FEE_LIMIT, FeeRoseError, FeeTooHighError, TESTNET, mustAsk, ranShort, withFee } from "../src/index.js";

/** A TransactionResult as the network sends it: fee, txFAILED, one invokeHostFunction with this result code. */
const failed = (code: number) => {
  const b = Buffer.alloc(32);
  b.writeBigInt64BE(1_000_000n, 0);
  [-1, 1, 0, 24, code, 0].forEach((n, i) => b.writeInt32BE(n, 8 + 4 * i));
  return xdr.TransactionResult.fromXdr(b);
};

const tx = () =>
  new TransactionBuilder(new Account(Keypair.random().publicKey(), "0"), { fee: "10000", networkPassphrase: TESTNET.passphrase })
    .addOperation(Operation.invokeContractFunction({ contract: TESTNET.xlmSac, function: "decimals", args: [] }))
    .setTimeout(60)
    .build();
const sim = (stroops: number) => ({ _parsed: true, id: "1", latestLedger: 1, events: [], minResourceFee: String(stroops), transactionData: new SorobanDataBuilder(), result: { auth: [], retval: xdr.ScVal.scvVoid() } }) as any;

describe("network fees", () => {
  it("retries only for the network's own 'insufficient refundable fee'", () => {
    expect(ranShort(failed(-5))).toBe(true);
    for (const other of [-1, -2, -3, -4]) expect(ranShort(failed(other))).toBe(false); // malformed, trapped, over budget, archived
    expect(ranShort(undefined)).toBe(false);
  });
  it("offers a flat 10 XLM on top of the simulation", () => {
    expect(Number(withFee(tx(), sim(29_000)).fee)).toBe(29_000 + 100_000_000 + 10_000);
  });
  it("never offers more than a transaction can carry", () => {
    expect(Number(withFee(tx(), sim(FEE_LIMIT - 20_000)).fee)).toBe(FEE_LIMIT);
  });
  it("asks again when a fee is more than 25% over the one shown", () => {
    expect(mustAsk(124.9, 100)).toBe(false);
    expect(mustAsk(125.1, 100)).toBe(true);
    expect(mustAsk(0.0031)).toBe(false); // nothing shown yet: a payment goes through
    expect(mustAsk(4.2)).toBe(true); // anything over 1 XLM doesn't
    expect(new FeeRoseError(160, 120).message).toBe("The network fee rose from 120 to 160 XLM. Nothing was sent.");
  });
  it("never offers more than 25% over the fee that was shown", () => {
    const [shown, asked] = [0.004, 30_000]; // a payment: 0.004 XLM with the inclusion bid
    expect(Number(withFee(tx(), sim(asked), undefined, shown).fee)).toBe(50_000); // not 0.004 + 10 XLM
    expect(Number(withFee(tx(), sim(1_320_000_000), undefined, 132.001).fee)).toBe(1_320_000_000 + 100_000_000 + 10_000); // room for the margin
  });
  it("says so plainly when the network asks for more than that", () => {
    expect(() => withFee(tx(), sim(5_120_000_000))).toThrow(FeeTooHighError);
    expect(() => withFee(tx(), sim(5_120_000_000))).toThrow(/This needs 513 XLM, the limit is 429/);
  });
});

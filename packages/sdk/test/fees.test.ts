// The fee rules, on real XDR and with no network: what "insufficient refundable fee" looks like, the 32-bit limit, and the fee
// bump past it. The dropped connections are real ones, to a server on this machine; fee-bump.testnet.ts does it on testnet.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import http from "node:http";
import { Account, FeeBumpTransaction, Keypair, Operation, SorobanDataBuilder, Transaction, TransactionBuilder, rpc, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { FEE_LIMIT, FeeRoseError, FeeTooHighError, SentError, TESTNET, feeMargin, follow, hashesOf, mustAsk, ranShort, withFee, type Payable } from "../src/index.js";

/** A TransactionResult as the network sends it: fee, txFAILED, one invokeHostFunction with this result code. */
const failed = (code: number) => {
  const b = Buffer.alloc(32);
  b.writeBigInt64BE(1_000_000n, 0);
  [-1, 1, 0, 24, code, 0].forEach((n, i) => b.writeInt32BE(n, 8 + 4 * i));
  return xdr.TransactionResult.fromXdr(b);
};

const payer = Keypair.random();
const tx = () =>
  new TransactionBuilder(new Account(payer.publicKey(), "0"), { fee: "10000", networkPassphrase: TESTNET.passphrase })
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
  it("offers 10 XLM on top of the simulation, or 5% when that is more", () => {
    expect(Number(withFee(payer, tx(), sim(29_000)).fee)).toBe(29_000 + 100_000_000 + 10_000);
    expect(Number(withFee(payer, tx(), sim(400_000_000_000)).fee)).toBe(420_000_000_000 + 10_000);
    expect(Number(withFee(payer, tx(), sim(400_000_000_000), { spare: 3 }).fee)).toBe(460_000_000_000 + 10_000); // the one retry
  });
  it("has room for a small fee that is seven times higher one ledger later", () => {
    const [simulated, charged] = [0.005 * 1e7, 0.035 * 1e7]; // seen on testnet, in a contract that extends its storage on every call
    expect(feeMargin(simulated)).toBe(1_000_000);
    expect(feeMargin(100 * 1e7)).toBe(5 * 1e7);
    expect(simulated + feeMargin(simulated)).toBeGreaterThan(charged);
    expect(Number(withFee(payer, tx(), sim(simulated), { shown: 0.006 }).fee)).toBeGreaterThan(charged + 10_000);
    expect(mustAsk(0.036, 0.006)).toBe(false); // and nobody is asked about three hundredths of an XLM
    expect(mustAsk(0.107, 0.006)).toBe(true);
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
    expect(Number(withFee(payer, tx(), sim(asked), { shown }).fee)).toBe(1_040_000); // 0.1 XLM over a small one, not 10
    expect(Number(withFee(payer, tx(), sim(1_320_000_000), { shown: 132.001 }).fee)).toBe(1_320_000_000 + 100_000_000 + 10_000); // room for the margin
  });
});

/** The resource fee the envelope names: what the network checks the outer fee against. */
const named = (t: Transaction) => {
  const e = t.toEnvelope();
  if (e.type !== "envelopeTypeTx" || e.value.tx.ext.type !== "sorobanData") throw new Error("no Soroban data");
  return Number(e.value.tx.ext.value.resourceFee);
};
const signedBy = (t: Payable) => t.signatures.length === 1 && payer.verify(t.hash(), t.signatures[0].signature);

describe("fees past 429 XLM", () => {
  it("just under the limit: a normal transaction, offering all it can", () => {
    for (const asked of [FEE_LIMIT - 20_000, FEE_LIMIT - 10_000]) {
      const t = withFee(payer, tx(), sim(asked));
      expect(t).toBeInstanceOf(Transaction);
      expect(Number(t.fee)).toBe(FEE_LIMIT);
      expect(hashesOf(t)).toHaveLength(1);
      expect(signedBy(t)).toBe(true);
    }
  });
  it("just over it: the same call in a fee bump, both signed, the inner one offering 0", () => {
    const asked = FEE_LIMIT - 10_000 + 1, plain = tx(), t = withFee(payer, plain, sim(asked)) as FeeBumpTransaction;
    expect(t).toBeInstanceOf(FeeBumpTransaction);
    const inner = t.innerTransaction;
    expect([Number(inner.fee), named(inner), Number(t.fee)]).toEqual([0, asked + feeMargin(asked), asked + feeMargin(asked) + 10_000]);
    expect([signedBy(t), signedBy(inner)]).toEqual([true, true]);
    expect([inner.sequence, inner.timeBounds, JSON.stringify(inner.operations)]).toEqual([plain.sequence, plain.timeBounds, JSON.stringify(plain.operations)]);
    const back = TransactionBuilder.fromXDR(t.toXDR(), TESTNET.passphrase) as FeeBumpTransaction;
    expect(hashesOf(back)).toEqual(hashesOf(t));
    expect(new Set(hashesOf(t)).size).toBe(2);
  });
  it("keeps the same promises: what was shown, and what the payer has", () => {
    expect(Number(withFee(payer, tx(), sim(6_000_000_000), { shown: 485 }).fee)).toBe(485 * 1.25 * 1e7); // 606.25, not 610
    expect(Number(withFee(payer, tx(), sim(6_000_000_000), { has: 603 }).fee)).toBe(603 * 1e7);
  });
  it("says so plainly when the payer can't cover it", () => {
    expect(new FeeTooHighError(60_000.4, 49_995).message).toBe("Testnet is too dear now: 60,001 XLM. We can get 49,995.");
  });
  it("reads the network's 'insufficient refundable fee' inside a fee bump too", () => {
    const at = (code: number) => {
      const b = Buffer.alloc(80); // fee, txFEE_BUMP_INNER_FAILED, inner hash, then the inner result
      b.writeBigInt64BE(7_000_000_000n, 0);
      b.writeInt32BE(-13, 8);
      [-1, 1, 0, 24, code, 0].forEach((n, i) => b.writeInt32BE(n, 52 + 4 * i));
      return xdr.TransactionResult.fromXdr(b);
    };
    expect(ranShort(at(-5))).toBe(true);
    expect(ranShort(at(-2))).toBe(false);
  });
  it("after dropped connections it keeps asking for both hashes, and never says it failed", async () => {
    const asked: string[] = [];
    let n = 0;
    const srv = http.createServer((req, res) => {
      let b = "";
      req.on("data", (d) => (b += d)).on("end", () => {
        const j = JSON.parse(b);
        asked.push(j.params.hash);
        if (n++ < 3) return req.socket.destroy(); // the line goes dead
        res.setHeader("content-type", "application/json").end(JSON.stringify({ jsonrpc: "2.0", id: j.id, result: { status: "NOT_FOUND", latestLedger: 1, latestLedgerCloseTime: "1", oldestLedger: 1, oldestLedgerCloseTime: "1" } }));
      });
    });
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
    try {
      const s = new rpc.Server(`http://127.0.0.1:${(srv.address() as { port: number }).port}`, { allowHttp: true }), hashes = hashesOf(withFee(payer, tx(), sim(6_000_000_000)));
      const e = await follow(s, hashes, 4000).catch((e) => e);
      expect(e).toBeInstanceOf(SentError);
      expect(e.hash).toBe(hashes[0]);
      expect(e.message).toMatch(/may have gone through/);
      expect(new Set(asked)).toEqual(new Set(hashes));
      expect(asked.length).toBeGreaterThan(4);
    } finally {
      srv.close();
    }
  }, 15_000);
});

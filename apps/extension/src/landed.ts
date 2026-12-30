// What became of an approval. The site sends the transaction, so the extension looks on the ledger for it: a payment out of this account whose
// transaction carries this approval's one-time number. Nothing a site says is taken for it. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Address, xdr, type rpc } from "@stellar/stellar-sdk";
import { TESTNET, toB64 } from "orak-stellar-sdk/browser";
import { change, get, type Asked } from "./db";
import { ownerOf } from "./read";

type Inner = { address?: { nonce: bigint }; addressV2?: { nonce: bigint } };
/** The one-time numbers of the approvals of `account` in a transaction. */
export function noncesIn(envelope: xdr.TransactionEnvelope, account: string): string[] {
  const e = envelope as unknown as { v1?: { tx: xdr.Transaction }; feeBump?: { tx: { innerTx: { v1?: { tx: xdr.Transaction } } } } }, tx = e.v1?.tx ?? e.feeBump?.tx.innerTx.v1?.tx;
  return (tx?.operations ?? []).flatMap((op) => {
    const b = op.body as unknown as { invokeHostFunctionOp?: { auth: xdr.SorobanAuthorizationEntry[] } };
    return (b.invokeHostFunctionOp?.auth ?? []).filter((a) => ownerOf(a) === account).map((a) => {
      const c = a.credentials as unknown as Inner;
      return String((c.address ?? c.addressV2)!.nonce);
    });
  });
}

/** Looks for the asks that a site was given an approval for, and writes down what it finds. True: some are still open. */
export async function lookFor(s: rpc.Server): Promise<boolean> {
  const open = ((await get("asks")) ?? []).filter((a) => a.end === "signed" && a.nonce && a.from);
  if (!open.length) return false;
  const latest = (await s.getLatestLedger()).sequence, found = new Map<string, Partial<Asked>>();
  for (const account of new Set(open.map((a) => a.account))) {
    const mine = open.filter((a) => a.account === account), from = Math.min(...mine.map((a) => a.from!));
    const me = toB64(new Address(account).toScVal().toXdr()), sent = toB64(xdr.ScVal.scvSymbol("transfer").toXdr());
    const { events } = await s.getEvents({ startLedger: Math.max(from, latest - 100_000), endLedger: latest + 1, filters: [{ type: "contract", contractIds: [TESTNET.xlmSac, TESTNET.usdcSac], topics: [[sent, me, "*", "*"]] }], limit: 100 });
    for (const hash of new Set(events.map((e) => e.txHash))) {
      const t = await s.getTransaction(hash);
      if (t.status !== "SUCCESS") continue;
      const has = noncesIn(t.envelopeXdr, account);
      for (const a of mine) if (has.includes(a.nonce!)) found.set(a.id, { end: "landed", hash });
    }
    for (const a of mine) if (!found.has(a.id) && a.until && latest > a.until + 1) found.set(a.id, { end: "lapsed" }); // it can't be used any more
  }
  if (found.size) await change("asks", (was) => was.map((a) => (found.has(a.id) ? { ...a, ...found.get(a.id) } : a)));
  return open.length > found.size;
}

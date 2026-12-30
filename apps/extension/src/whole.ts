// The approval inside a whole transaction: what the Orak is shown, and the transaction as it goes back to the site. The sender's own signature
// isn't in it: putting the approval in changes what the sender signs, so that comes after. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Operation, TransactionBuilder, authorizeEntry, buildAuthorizationEntryPreimage, rpc, type xdr } from "@stellar/stellar-sdk";
import { TESTNET, toB64 } from "orak-stellar-sdk/browser";
import type { Whole } from "./read";

/** An approval is good for ten minutes: 120 ledgers. */
const LEDGERS = 120;
/** The bytes that the Orak reads and signs for the approval in this transaction, good until `until`. */
export async function asked(s: rpc.Server, w: Whole): Promise<{ entry: string; until: number }> {
  const until = (await s.getLatestLedger()).sequence + LEDGERS;
  return { until, entry: toB64(buildAuthorizationEntryPreimage(w.entry, until, TESTNET.passphrase).toXdr()) };
}

/** The same transaction with the approval in it, and what running it costs worked out by testnet. Throws when testnet would refuse it. */
export async function complete(s: rpc.Server, w: Whole, until: number, signature: xdr.ScVal): Promise<string> {
  const signed = await authorizeEntry(w.entry, async () => ({ signatureScVal: signature }), until, TESTNET.passphrase);
  const op = w.tx.operations[0] as unknown as { func: xdr.HostFunction; source?: string };
  const tx = TransactionBuilder.cloneFrom(w.tx).clearOperations().addOperation(Operation.invokeHostFunction({ func: op.func, auth: [signed], source: op.source })).build();
  const sim = await s.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error("Testnet would refuse this payment. Nothing was given.");
  return rpc.assembleTransaction(tx, sim).build().toXDR();
}

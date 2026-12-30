// A shop on testnet, as any site could build one: Stellar Wallets Kit, our module in it, and Stellar's SDK. The shop asks for a payment, the
// wallet approves it, and the shop sends it and pays the fee from faucet money. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { KitEventType, StellarWalletsKit, type Networks as KitNetworks } from "@creit.tech/stellar-wallets-kit";
import { BASE_FEE, Keypair, Operation, TransactionBuilder, nativeToScVal, rpc, type Transaction, type xdr } from "@stellar/stellar-sdk";
import { TESTNET, addr, friendbot, fromB64, sendAndWait, server, toB64 } from "orak-stellar-sdk/browser";
import { OrakModule } from "orak-stellar-wallet";
import { authorizeContract } from "orak-stellar-wallet/authorize";

export const s = server();
let begun = false;
/** Once, when the page opens. */
export function begin(onLeave: () => void) {
  if (begun) return;
  begun = true;
  StellarWalletsKit.init({ network: TESTNET.passphrase as KitNetworks, modules: [new OrakModule({ base: location.origin })] });
  StellarWalletsKit.on(KitEventType.DISCONNECT, onLeave);
}
export const connect = async () => (await StellarWalletsKit.authModal()).address;
export const leave = () => StellarWalletsKit.disconnect();

/** The till: a key for this visit, filled by the faucet. It sends the payments and gets the money. */
let till: Promise<Keypair> | undefined;
export const openTill = () =>
  (till ??= (async () => {
    const k = Keypair.random();
    await friendbot(k.publicKey());
    return k;
  })().catch((e) => ((till = undefined), Promise.reject(e))));

const build = async (k: Keypair, op: xdr.Operation) => new TransactionBuilder(await s.getAccount(k.publicKey()), { fee: BASE_FEE, networkPassphrase: TESTNET.passphrase }).addOperation(op).setTimeout(900).build();
async function run(tx: Transaction) {
  const sim = await s.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error("Testnet refuses this payment.");
  return sim;
}
const call = (from: string, k: Keypair, stroops: bigint) => Operation.invokeContractFunction({ contract: TESTNET.xlmSac, function: "transfer", args: [addr(from), addr(k.publicKey()), nativeToScVal(stroops, { type: "i128" })] });
const send = async (tx: Transaction, k: Keypair) => (tx.sign(k), (await sendAndWait(s, tx)).hash);

/** The wallet approves the payment alone; the shop puts that into its own transaction. */
export async function payByApproval(from: string, stroops: bigint, asks: () => void): Promise<string> {
  const k = await openTill(), tx = await build(k, call(from, k, stroops)), sim = await run(tx), until = sim.latestLedger + 120;
  asks();
  const auth = await Promise.all(sim.result!.auth.map((e) => authorizeContract(e, async (preimage: xdr.HashIdPreimage) => fromB64((await StellarWalletsKit.signAuthEntry(toB64(preimage.toXdr()), { address: from, networkPassphrase: TESTNET.passphrase })).signedAuthEntry) as never, until, TESTNET.passphrase)));
  const op = tx.operations[0] as unknown as { func: xdr.HostFunction }, ready = await build(k, Operation.invokeHostFunction({ func: op.func, auth }));
  return send(rpc.assembleTransaction(ready, await run(ready)).build(), k);
}
/** The wallet gets the shop's whole transaction and hands it back with its approval in it. */
export async function payByTransaction(from: string, stroops: bigint, asks: () => void): Promise<string> {
  const k = await openTill(), tx = await build(k, call(from, k, stroops)), whole = rpc.assembleTransaction(tx, await run(tx)).build();
  asks();
  const { signedTxXdr } = await StellarWalletsKit.signTransaction(whole.toXDR(), { address: from, networkPassphrase: TESTNET.passphrase });
  return send(TransactionBuilder.fromXdr(signedTxXdr, TESTNET.passphrase) as Transaction, k);
}

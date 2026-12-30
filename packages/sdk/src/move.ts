// An old Stellar account's XLM moves into an Orak account: one transfer that the old key approves once, in its wallet. The Orak has no
// part in it, because receiving takes no approval. Only XLM moves. What the network makes the old account keep stays there, and so do its
// other assets, all of it still under the old key: `Move` says how much, before anybody approves. Testnet only.
//   const move = await planMove(server(), "G…", "C…");       // nothing is signed and nothing is sent
//   const tx = await sendMove(server(), move, (xdr) => wallet.sign(xdr));
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Account, Keypair, Operation, StrKey, Transaction, TransactionBuilder, rpc, xdr } from "@stellar/stellar-sdk";
import { friendbot, sendAndWait, type TxRecord } from "./chain.js";
import { FEE_LIMIT, feeMargin } from "./fee-bump.js";
import { TESTNET } from "./network.js";
import { addr, i128 } from "./scval.js";

/** Why it can't be moved. Nothing was signed and nothing was sent. */
export class CantMoveError extends Error {}
/** Whoever holds the old key said no. */
export class NotApprovedError extends Error {}

/** What an account keeps for itself, and for each thing it holds, in stroops. */
const RESERVE = 5_000_000n, INCLUSION = 10_000n;
/** Amounts are cut to a hundredth of an XLM, so that the one on the page is the one in the wallet. */
const CENT = 100_000n;
/** A wallet's window may stay open this long before the approval is worth nothing, in seconds. */
const OPEN_FOR = 600;
const coins = (n: bigint) => (Number(n) / 1e7).toLocaleString("en-US", { maximumFractionDigits: 7 });

export interface OldAccount {
  address: string;
  /** all its XLM, in stroops */
  has: bigint;
  /** as much of it as can leave */
  free: bigint;
}
/** What an account's own entry on the ledger says. Throws when its one key isn't enough to move anything. */
export function readOld(address: string, a: xdr.AccountEntry): OldAccount {
  const v1 = a.ext.type === "v1" ? a.ext.value : undefined, v2 = v1?.ext.type === "v2" ? v1.ext.value : undefined;
  const [master, , medium] = a.thresholds.value as Uint8Array;
  if (!master || master < medium) throw new CantMoveError(master ? "This account takes more than one key." : "This account’s own key is switched off.");
  const holds = BigInt(2 + a.numSubEntries + (v2?.numSponsoring ?? 0) - (v2?.numSponsored ?? 0)), has = BigInt(a.balance);
  const free = has - holds * RESERVE - BigInt(v1?.liabilities.selling ?? 0);
  return { address, has, free: free > 0n ? free : 0n };
}

/** How much moves when `offer` is set aside for the network's fee: all that can, cut to a hundredth. */
export const movable = (free: bigint, offer: bigint) => (free > offer ? ((free - offer) / CENT) * CENT : 0n);

export interface Move {
  from: string;
  into: string;
  /** what moves, in stroops */
  amount: bigint;
  /** the network's fee, as it simulated it, and the most it may take. The old account pays it, and gets back what isn't used */
  fee: bigint;
  most: bigint;
  /** the XLM that is left in the old account when it costs what was simulated */
  stays: bigint;
  /** what else is in there. None of it moves */
  others: { code: string; amount: string }[];
  /** what the old key is asked to sign */
  tx: Transaction;
}

async function entryOf(s: rpc.Server, address: string) {
  const key = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId: Keypair.fromPublicKey(address).xdrPublicKey() }));
  const [e] = (await s.getLedgerEntries(key)).entries; // the library's own getAccountEntry says "not found" for a lost connection too
  if (!e) throw new CantMoveError("This account isn’t on testnet.");
  if (e.val.type !== "account") throw new Error(`the ledger gave a ${e.val.type} for ${address}`);
  return e.val.value;
}
/** Its other assets, from Horizon: the RPC can't list them. */
async function othersOf(address: string): Promise<Move["others"]> {
  const r = await fetch(`${TESTNET.horizon}/accounts/${address}`);
  if (!r.ok) throw new Error(`Testnet didn’t say what else is in that account (HTTP ${r.status}).`);
  const { balances } = (await r.json()) as { balances: { asset_type: string; asset_code?: string; balance: string }[] };
  return balances.filter((b) => b.asset_type !== "native" && Number(b.balance) > 0).map((b) => ({ code: b.asset_code ?? "pool shares", amount: String(Number(b.balance)) }));
}

/** Reads the old account and builds the transfer, without its signature. `amount`: exactly this much, as somebody has seen it already; if that
 *  no longer works it throws, and never moves another amount instead. */
export async function planMove(s: rpc.Server, from: string, into: string, amount?: bigint): Promise<Move> {
  if (!StrKey.isValidEd25519PublicKey(from)) throw new CantMoveError("That isn’t an old account: its address starts with G.");
  if (!StrKey.isValidContract(into)) throw new Error(`not an Orak account: ${into}`);
  const entry = await entryOf(s, from), old = readOld(from, entry);
  const build = async (units: bigint) => {
    const tx = new TransactionBuilder(new Account(from, String(entry.seqNum)), { fee: String(INCLUSION), networkPassphrase: TESTNET.passphrase })
      .addOperation(Operation.invokeContractFunction({ contract: TESTNET.xlmSac, function: "transfer", args: [addr(from), addr(into), i128(units)] }))
      .setTimeout(OPEN_FOR)
      .build();
    const sim = await s.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) throw new Error(`simulation failed: ${sim.error}`);
    return { tx, sim, least: BigInt(sim.minResourceFee) };
  };
  const nothing = () => new CantMoveError(`Nothing can move: this account has ${coins(old.has)} XLM and must keep ${coins(old.has - old.free)}.`);
  if (old.free < CENT || (amount !== undefined && amount > old.free)) throw amount === undefined ? nothing() : new CantMoveError("The old account has less now. Look again.");
  const spare = (least: bigint) => least + BigInt(feeMargin(Number(least)));
  let give = amount;
  if (give === undefined) {
    const { least } = await build(CENT);
    give = movable(old.free, spare(least) + INCLUSION);
    if (give <= 0n) throw nothing();
  }
  const { tx, sim, least } = await build(give), room = old.free - give - INCLUSION; // the network sets the whole offer aside first
  if (room < least) throw new CantMoveError("The network fee rose. Look again.");
  const resource = spare(least) < room ? spare(least) : room;
  if (resource + INCLUSION > BigInt(FEE_LIMIT)) throw new CantMoveError(`Testnet is too dear now: ${coins(least)} XLM.`);
  sim.transactionData.setResourceFee(Number(resource));
  const fee = least + INCLUSION;
  return { from, into, amount: give, fee, most: resource + INCLUSION, stays: old.has - give - fee, others: entry.numSubEntries ? await othersOf(from) : [], tx: rpc.assembleTransaction(tx, sim).build() };
}

/** Signs the transaction it is given, as base64, and gives it back signed: somebody's wallet, or a key the page made itself. */
export type TxSigner = (tx: string) => Promise<string>;
export const keySigner = (key: Keypair): TxSigner => async (tx) => {
  const t = TransactionBuilder.fromXdr(tx, TESTNET.passphrase);
  t.sign(key);
  return t.toXdr();
};

/** What came back from a wallet: the very transaction it was given, with the old key's signature on it. */
export function signedMove(m: Pick<Move, "from" | "tx">, back: string): Transaction {
  const t = TransactionBuilder.fromXdr(back, TESTNET.passphrase), want = m.tx.hash(), old = Keypair.fromPublicKey(m.from);
  if (!(t instanceof Transaction) || t.hash().some((x, i) => x !== want[i])) throw new Error("The wallet gave back another transaction. Nothing was sent.");
  if (!t.signatures.some((x) => old.verify(want, x.signature.value))) throw new Error("The old account’s key didn’t sign it. Nothing was sent.");
  return t;
}

/** Asks the old key once, sends the transfer, and checks it on Horizon. A record that says FAILED moved nothing. */
export const sendMove = async (s: rpc.Server, m: Move, sign: TxSigner, onSent?: (hash: string) => void): Promise<TxRecord> =>
  sendAndWait(s, signedMove(m, await sign(m.tx.toXdr())), undefined, onSent);

/** An ordinary testnet account for whoever has none here: a new key, and the faucet's 10,000 XLM. It is a sample, and has to be called one. */
export async function sampleAccount(s: rpc.Server): Promise<Keypair> {
  const key = Keypair.random();
  await friendbot(key.publicKey());
  for (let i = 0; ; i++) {
    try {
      return await entryOf(s, key.publicKey()), key;
    } catch (e) {
      if (!(e instanceof CantMoveError) || i > 20) throw e; // the RPC can be a ledger behind the faucet
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
}

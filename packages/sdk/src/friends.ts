// Trusted friends: the people an account's owner picked, who can lock it and bring it back with a new Orak, and can't spend, see or move a
// coin (contracts/orak-account/src/friends.rs). The calls, what a page may say about them, and a friend's own transaction: a friend
// is any Stellar address, so theirs is signed by their wallet, or by their Orak like everything else (chain.ts, invokeAuthorized).
// Names aren't in here: the chain gets addresses. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { sha256 } from "@noble/hashes/sha2.js";
import { Account, Keypair, Operation, StrKey, Transaction, TransactionBuilder, rpc, type xdr } from "@stellar/stellar-sdk";
import { sendAndWait, type TxRecord } from "./chain.js";
import { FEE_LIMIT, feeMargin } from "./fee-bump.js";
import type { TxSigner } from "./move.js";
import { FALCON512_PK, MLDSA65_PK, TESTNET } from "./network.js";
import { addr, orak, u32, vec, type OrakKeys } from "./scval.js";

export const MIN_FRIENDS = 2, MAX_FRIENDS = 5;
/** How long a vote counts, and how long a lock holds back a swap that friends didn't start, in seconds. */
export const VOTE_LASTS = 7 * 86_400, LOCK_HOLDS = 30 * 86_400;

export interface Call { contract: string; fn: string; args: xdr.ScVal[] }
/** The owner's: each takes the account's Orak. An empty list means no friends. */
export const setFriends = (account: string, who: string[], need: number): Call => ({ contract: account, fn: "set_friends", args: [vec(who.map(addr)), u32(who.length ? need : 0)] });
export const unlock = (account: string): Call => ({ contract: account, fn: "unlock", args: [] });
/** A friend's: each takes that friend's own key. */
export const friendLock = (account: string, friend: string): Call => ({ contract: account, fn: "friend_lock", args: [addr(friend)] });
export const bringBack = (account: string, friend: string, round: number, slot: number, next: OrakKeys): Call =>
  ({ contract: account, fn: "bring_back", args: [addr(friend), u32(round), u32(slot), orak(next)] });

/** Why this address can't join the others already picked, in words; undefined when it can. */
export function wrongFriend(account: string, others: string[], address: string): string | undefined {
  if (!StrKey.isValidEd25519PublicKey(address) && !StrKey.isValidContract(address)) return "Each friend needs a G or C address.";
  if (address === account) return "That’s this account itself.";
  if (others.includes(address)) return "The same address is there twice.";
}

/** What is wrong with a list, in words for the person, or nothing. The contract refuses the same ones. */
export function wrongFriends(account: string, who: string[], need: number): string | undefined {
  if (!who.length) return undefined;
  for (const [i, a] of who.entries()) {
    const no = wrongFriend(account, who.slice(0, i), a);
    if (no) return no;
  }
  if (who.length < MIN_FRIENDS || who.length > MAX_FRIENDS) return `Pick ${MIN_FRIENDS} to ${MAX_FRIENDS} friends.`;
  if (!Number.isInteger(need) || need < MIN_FRIENDS || need > who.length) return `At least ${MIN_FRIENDS} must agree.`;
}

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
/** What a vote on chain counts for: one new Orak, in one slot. */
export function orakHash(slot: number, k: OrakKeys): Uint8Array {
  if (k.ed.length !== 32 || k.pq.length !== MLDSA65_PK || (k.falcon && k.falcon.length !== FALCON512_PK)) throw new Error("not an Orak’s keys");
  const b = new Uint8Array(4 + 32 + MLDSA65_PK + (k.falcon?.length ?? 0));
  new DataView(b.buffer).setUint32(0, slot);
  b.set(k.ed, 4), b.set(k.pq, 36);
  if (k.falcon) b.set(k.falcon, 36 + MLDSA65_PK);
  return sha256(b);
}
/** The same hash for people to read out to each other: its first 60 bits, as "ABCD-EFGH-IJKL". Both pages and a friend's Orak show it. */
export function codeOf(hash: Uint8Array): string {
  let v = 0n;
  for (const x of hash.subarray(0, 8)) v = (v << 8n) | BigInt(x);
  const c = Array.from({ length: 12 }, (_, i) => B32[Number((v >> BigInt(59 - 5 * i)) & 31n)]).join("");
  return `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}`;
}
export const orakCode = (slot: number, k: OrakKeys) => codeOf(orakHash(slot, k));

/** A friend's call as a transaction from their own ordinary account, which pays its fee, for their wallet to sign. */
export async function friendTx(s: rpc.Server, friend: string, call: Call): Promise<Transaction> {
  if (!StrKey.isValidEd25519PublicKey(friend)) throw new Error("A friend’s wallet has a G address.");
  const a = await s.getAccount(friend);
  const tx = new TransactionBuilder(new Account(a.accountId(), a.sequenceNumber()), { fee: "10000", networkPassphrase: TESTNET.passphrase })
    .addOperation(Operation.invokeContractFunction({ contract: call.contract, function: call.fn, args: call.args }))
    .setTimeout(600)
    .build();
  const sim = await s.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`simulation failed: ${sim.error}`);
  const least = Number(sim.minResourceFee);
  sim.transactionData.setResourceFee(Math.min(least + feeMargin(least), FEE_LIMIT - 10_000));
  return rpc.assembleTransaction(tx, sim).build();
}
/** Asks the friend's key once and sends it. What comes back has to be the very transaction it was given, signed by that friend. */
export async function friendSends(s: rpc.Server, friend: string, call: Call, sign: TxSigner, onSent?: (hash: string) => void): Promise<TxRecord> {
  const tx = await friendTx(s, friend, call), want = tx.hash();
  const t = TransactionBuilder.fromXdr(await sign(tx.toXdr()), TESTNET.passphrase), key = Keypair.fromPublicKey(friend);
  if (!(t instanceof Transaction) || t.hash().some((x, i) => x !== want[i])) throw new Error("The wallet gave back another transaction. Nothing was sent.");
  if (!t.signatures.some((x) => key.verify(want, x.signature.value))) throw new Error("Your key didn’t sign it. Nothing was sent.");
  return sendAndWait(s, t, undefined, onSent);
}

export interface Vote { friend: string; /** the new Orak it is for, in hex, and as the code people read out */ orak: string; code: string; at: number }
export interface FriendsInfo { who: string[]; need: number; round: number; /** the ones that still count, now */ votes: Vote[] }
export interface LockInfo { by: string; at: number }
/** An account from before friends has no such list, and can't get one: its contract doesn't change. */
export const NO_FRIENDS = /non-existent contract function|MissingValue/;
export function readFriends(f: any, now = Date.now() / 1000): FriendsInfo {
  return {
    who: f.who, need: Number(f.need), round: Number(f.round),
    votes: (f.votes as any[]).map((v) => ({ friend: v.friend, orak: Array.from(v.orak as Uint8Array, (x) => x.toString(16).padStart(2, "0")).join(""), code: codeOf(v.orak), at: Number(v.at) })).filter((v) => now - v.at < VOTE_LASTS),
  };
}

// What a site puts in front of the Orak, in words. The Orak reads the same bytes by itself and has the last word; this is what the extension
// shows beside it, and what it stops before it gets there: whatever can't be read in full, whatever isn't for testnet, whatever isn't this
// account's own money. Only two things pass: a payment in XLM or test USDC, and a swap between the two on Soroswap.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Address, FeeBumpTransaction, Networks, StrKey, TransactionBuilder, hash, scValToNative, xdr, type Transaction } from "@stellar/stellar-sdk";
import { SOROSWAP_ROUTER, TESTNET, notForApps, plain, toHex } from "orak-stellar-sdk/browser";

export interface Reading { kind: "pay" | "swap"; amount: string; asset: string; /** who gets it, in full */ to?: string; /** the number an M address carries */ memo?: string; /** a swap: at least this much back */ get?: string; getAsset?: string; /** this approval's one-time number, and the last ledger it is good for */ nonce: string; until: number }
/** Why an ask goes no further. `line`: for the person. The site is told `why`, after "Orak won't sign: ". */
export class Wont extends Error {
  constructor(readonly why: string, readonly line = `${why[0].toUpperCase()}${why.slice(1)}.`) {
    super(`Orak won't sign: ${why}`);
  }
}

const netId = (passphrase: string) => toHex(hash(new TextEncoder().encode(passphrase)));
const TEST = netId(TESTNET.passphrase), REAL = netId(Networks.PUBLIC);
const wrongNet = (real: boolean) => (real ? new Wont("it is for mainnet, with real money", "It asks for real money. Orak is on testnet.") : new Wont("it isn't for Stellar's testnet", "It’s for another network."));
/** What a site says the network is, before anything is read. */
export function checkNetwork(passphrase: unknown) {
  if (passphrase !== undefined && passphrase !== TESTNET.passphrase) throw wrongNet(passphrase === Networks.PUBLIC);
}

const ASSETS = new Map<string, string>([[TESTNET.xlmSac, "XLM"], [TESTNET.usdcSac, "USDC"]]);
const contractOf = (c: { contractAddress: xdr.ScAddress }) => Address.fromScAddress(c.contractAddress).toString();
const addressIn = (v?: xdr.ScVal) => (v?.type === "scvAddress" ? Address.fromScVal(v).toString() : undefined);
const units = (v?: xdr.ScVal) => (v?.type === "scvI128" ? BigInt(scValToNative(v)) : undefined);

/** One authorization, as SEP-43 has it: a HashIdPreimage in base64 XDR. Throws Wont. */
export function readEntry(entry: string, account: string): Reading {
  let p: xdr.HashIdPreimage;
  try {
    p = xdr.HashIdPreimage.fromXdr(entry, "base64");
  } catch {
    throw new Wont("it can't be read", "Orak can’t read this.");
  }
  const a = p.type === "envelopeTypeSorobanAuthorization" ? p.sorobanAuthorization : p.type === "envelopeTypeSorobanAuthorizationWithAddress" ? p.sorobanAuthorizationWithAddress : null;
  if (!a) throw new Wont("it isn't an approval for a contract call", "Orak can’t read this.");
  const net = a.networkId.toXdr("hex");
  if (net !== TEST) throw wrongNet(net === REAL);
  const never = notForApps(entry, account);
  if (never) throw new Wont(never);
  return { ...readCall(a.invocation, account), nonce: String(a.nonce), until: Number(a.signatureExpirationLedger) };
}

/** The call an approval is for, with everything inside it. */
function readCall(i: xdr.SorobanAuthorizedInvocation, account: string): Omit<Reading, "nonce" | "until"> {
  if (i.function.type !== "sorobanAuthorizedFunctionTypeContractFn") throw new Wont("it makes a new contract");
  const c = i.function.contractFn, at = contractOf(c), fn = String(c.functionName), inside = i.subInvocations;
  if (fn === "transfer" && c.args.length === 3) {
    const asset = ASSETS.get(at), to = addressIn(c.args[1]), amount = units(c.args[2]);
    if (!asset) throw new Wont("a payment in a token it doesn't know", "It’s a token Orak doesn’t know.");
    if (inside.length) throw new Wont("a payment with something else in it", "Something else is hidden in it.");
    if (addressIn(c.args[0]) !== account) throw new Wont("it pays from another account");
    if (!to || amount === undefined || amount <= 0n) throw new Wont("it can't be read", "Orak can’t read this.");
    const memo = to.startsWith("M") ? { memo: String(new DataView(Uint8Array.from(StrKey.decodeMed25519PublicKey(to)).buffer).getBigUint64(32)) } : {};
    return { kind: "pay", amount: plain(amount), asset, to, ...memo };
  }
  if (fn === "swap_exact_tokens_for_tokens" && at === SOROSWAP_ROUTER && c.args.length === 5) {
    const [pays, gets, path, to] = c.args, way = path.type === "scvVec" ? (path.vec ?? []).map(addressIn) : [], [from, into] = way, one = inside[0];
    const give = units(pays), least = units(gets), asset = ASSETS.get(from ?? ""), getAsset = ASSETS.get(into ?? "");
    const p = one?.function.type === "sorobanAuthorizedFunctionTypeContractFn" ? one.function.contractFn : undefined;
    // inside it, the one payment it makes: exactly that much, from the same account
    const same = inside.length === 1 && p && !one.subInvocations.length && contractOf(p) === from && String(p.functionName) === "transfer" && p.args.length === 3 && addressIn(p.args[0]) === account && units(p.args[2]) === give;
    if (way.length === 2 && asset && getAsset && asset !== getAsset && addressIn(to) === account && give !== undefined && give > 0n && least !== undefined && least >= 0n && same)
      return { kind: "swap", amount: plain(give), asset, get: plain(least), getAsset };
    throw new Wont("a swap it can't read", "Orak can’t read this swap.");
  }
  throw new Wont(`it calls ${fn}`, `It calls “${fn}”. Orak can’t read that.`);
}

/** A whole transaction that somebody else sends, with one approval of this account in it. */
export interface Whole { tx: Transaction; entry: xdr.SorobanAuthorizationEntry }
/** Takes a transaction apart. It may do one thing only, and that has to be exactly what this account approves. Throws Wont. */
export function readTransaction(envelope: string, account: string): Whole {
  let tx: Transaction | FeeBumpTransaction;
  try {
    tx = TransactionBuilder.fromXdr(envelope, TESTNET.passphrase);
  } catch {
    throw new Wont("it can't be read", "Orak can’t read this.");
  }
  if (tx instanceof FeeBumpTransaction) throw new Wont("it is wrapped in another transaction");
  if (tx.operations.length !== 1) throw new Wont("it does more than one thing");
  const op = tx.operations[0] as { type: string; source?: string; func?: xdr.HostFunction; auth?: xdr.SorobanAuthorizationEntry[] };
  if (op.type !== "invokeHostFunction" || op.func?.type !== "hostFunctionTypeInvokeContract") throw new Wont("it isn't from this account", "It isn’t from your account.");
  const auth = op.auth ?? [];
  if (auth.length !== 1) throw new Wont(auth.length ? "somebody else approves something in it" : "it asks nothing of this account");
  const [entry] = auth, who = ownerOf(entry), call = entry.rootInvocation.function;
  if (who !== account) throw new Wont("it asks nothing of this account");
  // what runs is what is approved: a call around it could do more than the approval shows
  if (call.type !== "sorobanAuthorizedFunctionTypeContractFn" || call.contractFn.toXdr("base64") !== op.func.invokeContract.toXdr("base64")) throw new Wont("it does more than it shows");
  return { tx, entry };
}
type Owned = { address?: { address: xdr.ScAddress }; addressV2?: { address: xdr.ScAddress } };
/** Whose approval an entry is. Undefined: of the account that sends the transaction. */
export function ownerOf(e: xdr.SorobanAuthorizationEntry): string | undefined {
  const c = e.credentials as unknown as Owned, a = c.address ?? c.addressV2;
  return a && Address.fromScAddress(a.address).toString();
}

/** Did the Orak read the same thing? What it says is in its `review`. */
export const agrees = (r: Reading, o: { amount: string; asset: string; to: string; mismatch: boolean }) =>
  !o.mismatch && o.amount === r.amount && o.asset === r.asset && (r.kind === "swap" || o.to === r.to);

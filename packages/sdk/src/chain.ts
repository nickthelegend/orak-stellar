// Soroban on testnet: deploy the Orak account, invoke with signed auth entries, submit a refused attempt so the chain
// itself rejects it, and check every transaction on Horizon. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import {
  Account,
  Address,
  authorizeEntry,
  Keypair,
  Operation,
  SorobanDataBuilder,
  StrKey,
  TransactionBuilder,
  hash,
  rpc,
  scValToNative,
  xdr,
  type Transaction,
} from "@stellar/stellar-sdk";
import { toB64, toHex } from "./bytes.js";
import { FEE_LIMIT, SentError, feeMargin, payWith, sendOnce, spendable, type Payable } from "./fee-bump.js";
import { TESTNET, horizonTxUrl, txUrl } from "./network.js";
import { AcceptedError } from "./limit.js";
import { PatientServer } from "./patient.js";
import { EACH, MOST, topUp, topUpsUsed } from "./top-up.js";

export const server = (): rpc.Server => new PatientServer(TESTNET.rpc);
const NOBODY = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

// ------------------------------------------------------------------ fees
const XLM = 10_000_000, INCLUSION = 10_000;
/** What the faucet gives a new account, less the 1 XLM it has to keep; and what one top-up adds. */
const FAUCET = 9_999, TOP_UP = Number(EACH) / XLM;
/** The price of storage moves with every ledger, so what a transaction lands on can cost more than what was simulated.
 *  This much is offered on top (stroops in, stroops out), and the network gives back what it doesn't use. */
const margin = (cost: number) => Math.max(10 * XLM, feeMargin(cost));

/** The payer can't bring this much together, not even with every top-up it may still have. */
export class FeeTooHighError extends Error {
  constructor(readonly xlm: number, readonly most: number) {
    super(`Testnet is too dear now: ${Math.ceil(xlm).toLocaleString("en-US")} XLM. We can get ${Math.floor(most).toLocaleString("en-US")}.`);
  }
}
/** What the network asks for a simulated transaction, in XLM. */
const costOf = (sim: rpc.Api.SimulateTransactionSuccessResponse) => (Number(sim.minResourceFee) + INCLUSION) / XLM;
/** Shows a person what a transaction costs, and asks again when that stops being true. */
export interface FeeWatch {
  /** the cost they have already seen, in XLM */
  shown?: number;
  show(xlm: number): void;
  /** "It costs this much now. Send anyway?" Without it, a cost that rose stops the transaction. */
  ask?(xlm: number, was?: number): Promise<boolean>;
  /** true while the payer is getting more test XLM from the faucet (see top-up.ts) */
  topUp?(now: boolean): void;
}
/** A fee may end up this much over the one shown before somebody has to be asked: a quarter, or 0.1 XLM for a small one. */
const agreed = (shown: number) => Math.max(shown * 1.25, shown + 0.1);
/** With nothing shown yet, anything over this is worth asking about: a payment costs under 0.01 XLM. */
const UNSEEN = 1;
export const mustAsk = (xlm: number, shown?: number) => xlm > (shown === undefined ? UNSEEN : agreed(shown));

export class FeeRoseError extends Error {
  constructor(readonly xlm: number, readonly was?: number) {
    super(was === undefined ? `This costs ${Math.ceil(xlm)} XLM in network fees. Nothing was sent.` : `The network fee rose from ${was.toPrecision(3)} to ${xlm.toPrecision(3)} XLM. Nothing was sent.`);
  }
}

/** How much a payer with `has` is missing for a fee, in XLM: nothing, or enough for the fee and its margin. Throws when that is more
 *  than it can still get after `used` top-ups. */
export function missing(cost: number, has: number, used: number): number {
  if (cost <= has) return 0;
  const most = has + Math.max(0, MOST - used) * TOP_UP;
  if (cost > most) throw new FeeTooHighError(cost, most);
  return Math.min(cost + margin(cost * XLM) / XLM, most) - has;
}
/** What the payer has for a fee, and what it is missing. */
async function purse(s: rpc.Server, payer: Keypair, cost: number) {
  const who = payer.publicKey(), has = Number(await spendable(s, who)) / XLM;
  return { has, short: cost > has ? missing(cost, has, await topUpsUsed(who, TESTNET.horizon)) : 0 };
}
/** Gets the payer the test XLM it is missing. */
async function fill(s: rpc.Server, payer: Keypair, short: number, fee?: FeeWatch) {
  fee?.topUp?.(true);
  try {
    await topUp(s, payer.publicKey(), BigInt(Math.floor(short * XLM)), { horizon: TESTNET.horizon });
  } finally {
    fee?.topUp?.(false);
  }
}

/** The simulated transaction with its fee, plus the margin (`spare` times over), signed. Never more than the payer has, and never more than
 *  somebody who was shown a fee has agreed to: what isn't offered can't be charged. A fee that fits a normal transaction
 *  stays in one; see fee-bump.ts for the rest. */
export function withFee(payer: Keypair, tx: Transaction, sim: rpc.Api.SimulateTransactionSuccessResponse, { spare = 1, shown = Infinity, has = Infinity } = {}): Payable {
  const least = Number(sim.minResourceFee), most = Math.min(has * XLM, agreed(shown) * XLM, least + INCLUSION > FEE_LIMIT ? Infinity : FEE_LIMIT) - INCLUSION;
  return payWith(payer, tx, sim, Math.max(least, Math.min(least + spare * margin(least), Math.floor(most))));
}
/** The network's own words for a storage price that rose past the fee on offer. */
export const ranShort = (result: unknown) => /insufficient_?refundable_?fee/i.test(JSON.stringify(result, (_k, v) => (typeof v === "bigint" ? String(v) : v)) ?? "");

/** What one auth entry asks the signer for. */
export interface AuthRequest {
  entry: xdr.SorobanAuthorizationEntry;
  preimage: Uint8Array; // HashIdPreimage XDR (type 9, or 10 when the credentials bind the address), what the Orak decodes
  payload: Uint8Array; // sha256(preimage), what every signature covers
  validUntil: number;
}
/** Returns the account's Proof ScVal for this entry. */
export type AuthSigner = (req: AuthRequest) => Promise<xdr.ScVal>;

export interface TxRecord {
  hash: string;
  status: "SUCCESS" | "FAILED";
  ledger?: number;
  explorer: string;
  horizon: string;
  instructions?: number; // simulated CPU instructions (RPC), the budget the tx declared
  feeCharged?: string;
  horizonChecked?: { successful: boolean; ledger: number; createdAt: string; feeCharged: string; operationCount: number };
  returnValue?: unknown;
  error?: string;
  /** it failed only because storage got dearer between the simulation and the ledger */
  ranShort?: boolean;
}

async function freshSource(s: rpc.Server, payer: Keypair) {
  const a = await s.getAccount(payer.publicKey());
  return new Account(a.accountId(), a.sequenceNumber());
}

function hostFn(fnArgs: { contract: string; fn: string; args: xdr.ScVal[] }) {
  return xdr.HostFunction.hostFunctionTypeInvokeContract(
    new xdr.InvokeContractArgs({
      contractAddress: new Address(fnArgs.contract).toScAddress(),
      functionName: fnArgs.fn,
      args: fnArgs.args,
    }),
  );
}

/** Horizon's own record of the transaction (successful flag, ledger, fee): the independent check. */
export async function horizonCheck(h: string, timeoutMs = 60000): Promise<NonNullable<TxRecord["horizonChecked"]>> {
  const t0 = Date.now();
  for (;;) {
    // a lost connection while asking about something already sent is no answer, so it is asked again
    const r = await fetch(horizonTxUrl(h)).catch((e) => ({ ok: false as const, status: (e as Error)?.message ?? String(e) }));
    if (r.ok) {
      const j: any = await r.json();
      return {
        successful: j.successful,
        ledger: j.ledger,
        createdAt: j.created_at,
        feeCharged: j.fee_charged,
        operationCount: j.operation_count,
      };
    }
    if (Date.now() - t0 > timeoutMs) throw new SentError(h, `Horizon has no record of ${h} (${r.status})`);
    await new Promise((r) => setTimeout(r, 2000));
  }
}

/** Sends a signed transaction, follows it, and checks it on Horizon. */
export async function sendAndWait(s: rpc.Server, tx: Payable, instructions?: number, onSent?: (hash: string) => void): Promise<TxRecord> {
  const { hash: id, got } = await sendOnce(s, tx, onSent);
  const rec: TxRecord = {
    hash: id,
    status: got.status === rpc.Api.GetTransactionStatus.SUCCESS ? "SUCCESS" : "FAILED",
    ledger: (got as any).ledger,
    explorer: txUrl(id),
    horizon: horizonTxUrl(id),
    instructions,
  };
  if (got.status === rpc.Api.GetTransactionStatus.SUCCESS && got.returnValue)
    rec.returnValue = scValToNative(got.returnValue);
  if (got.status === rpc.Api.GetTransactionStatus.FAILED) {
    const x: any = (got as any).resultXdr;
    rec.ranShort = ranShort(x);
    rec.error = rec.ranShort ? "insufficient refundable fee" : String(x?.result?.type ?? "txFAILED");
  }
  rec.horizonChecked = await horizonCheck(id);
  rec.feeCharged = rec.horizonChecked.feeCharged;
  if (rec.horizonChecked.successful !== (rec.status === "SUCCESS"))
    throw new Error(`RPC and Horizon disagree about ${id}`);
  return rec;
}

const build = async (s: rpc.Server, payer: Keypair, op: xdr.Operation) =>
  new TransactionBuilder(await freshSource(s, payer), { fee: String(INCLUSION), networkPassphrase: TESTNET.passphrase }).addOperation(op).setTimeout(180).build();

/** Offers a simulated transaction to the network. If storage got dearer than what was offered on the way, and only then,
 *  it is simulated and sent once more: a failed transaction uses up no approval, so nobody signs again. */
async function land(s: rpc.Server, payer: Keypair, op: xdr.Operation, tx: Transaction, sim: rpc.Api.SimulateTransactionSuccessResponse, fee?: FeeWatch, onSent?: (hash: string) => void) {
  let shown = fee?.shown;
  const again = async () => {
    tx = await build(s, payer, op);
    const r = await s.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(r)) throw new Error(`simulation failed: ${r.error}`);
    sim = r;
  };
  for (let retried = false; ; retried = true) {
    let has: number;
    for (;;) {
      const now = costOf(sim), p = await purse(s, payer, now);
      has = p.has;
      if (fee && mustAsk(now, shown)) {
        if (!(await fee.ask?.(now, shown))) throw new FeeRoseError(now, shown);
        shown = now;
      } else if (p.short) await fill(s, payer, p.short, fee);
      else break;
      await again(); // either took its time, and the price moves with every ledger
    }
    shown ??= fee && costOf(sim);
    fee?.show(costOf(sim));
    const ready = withFee(payer, tx, sim, { spare: retried ? 3 : 1, shown, has });
    const rec = await sendAndWait(s, ready, Number(sim.transactionData.build().resources.instructions), onSent);
    if (!rec.ranShort || retried) return rec;
    await again();
  }
}

/** Simulate, assemble and submit a transaction whose only auth is the payer's own (deploys, plain transfers). */
export async function submitSimple(s: rpc.Server, payer: Keypair, op: xdr.Operation, fee?: FeeWatch): Promise<TxRecord> {
  const tx = await build(s, payer, op);
  const sim = await s.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`simulation failed: ${sim.error}`);
  return land(s, payer, op, tx, sim, fee);
}

export interface InvokeOptions {
  payer: Keypair; // the fee payer (the laptop's own testnet account): it never authorizes the account's spends
  account: string; // the Orak account C...
  contract: string;
  fn: string;
  args: xdr.ScVal[];
  sign: AuthSigner;
  /** shows the network fee once it is signed, and asks again if it rises */
  fee?: FeeWatch;
  /** called when the signed transaction has left for the network, before it lands */
  onSent?: (hash: string) => void;
}

export interface InvokeOutcome {
  /** the simulation with the signed entries: what the account's __check_auth said */
  simulation: { ok: boolean; error?: string; instructions?: number };
  tx?: TxRecord;
  requests: AuthRequest[];
}

function credentialAddress(e: xdr.SorobanAuthorizationEntry): string | null {
  const c: any = e.credentials;
  const a = c.address ?? c.addressV2 ?? c.addressWithDelegates?.addressCredentials;
  return a ? Address.fromScAddress(a.address).toString() : null;
}
function credentialNonce(e: xdr.SorobanAuthorizationEntry): bigint {
  const c: any = e.credentials;
  const a = c.address ?? c.addressV2 ?? c.addressWithDelegates?.addressCredentials;
  return a.nonce;
}

/** Stops what this payer could never pay for, before anybody signs. The network's fee is far too high at that point: it prices the
 *  approval's one-time number at the longest life storage can have (180 days), as its expiry isn't known yet. An approval that
 *  stores nothing else (turning off an agent) shows how much of it that is. */
async function inReach(s: rpc.Server, o: Pick<InvokeOptions, "payer" | "account">, unsigned: number) {
  if (unsigned <= Number(await spendable(s, o.payer.publicKey())) / XLM) return;
  const sim = await s.simulateTransaction(await build(s, o.payer, Operation.invokeContractFunction({ contract: o.account, function: "set_agent", args: [xdr.ScVal.scvVoid()] })));
  if (!rpc.Api.isSimulationError(sim)) await purse(s, o.payer, unsigned - costOf(sim));
}

/** The same, for a call nobody has asked for yet, so a page can say it before it offers the button. Throws FeeTooHighError. */
export async function canPay(s: rpc.Server, o: Pick<InvokeOptions, "payer" | "account" | "contract" | "fn" | "args">) {
  const sim = await s.simulateTransaction(await build(s, o.payer, Operation.invokeContractFunction({ contract: o.contract, function: o.fn, args: o.args })));
  if (!rpc.Api.isSimulationError(sim)) await inReach(s, o, costOf(sim));
}

async function signEntries(s: rpc.Server, o: InvokeOptions, entries: xdr.SorobanAuthorizationEntry[]) {
  const latest = await s.getLatestLedger();
  const validUntil = latest.sequence + 120;
  const requests: AuthRequest[] = [];
  const signed: xdr.SorobanAuthorizationEntry[] = [];
  for (const e of entries) {
    if (credentialAddress(e) !== o.account) {
      signed.push(e);
      continue;
    }
    signed.push(
      await authorizeEntry(
        e,
        async (preimage: any, payload: Uint8Array) => {
          const req: AuthRequest = { entry: e, preimage: preimage.toXdr(), payload, validUntil };
          requests.push(req);
          return { signatureScVal: await o.sign(req) };
        },
        validUntil,
        TESTNET.passphrase,
      ),
    );
  }
  if (!requests.length) throw new Error(`the call ${o.fn} asks nothing of ${o.account}`);
  return { signed, requests };
}

/**
 * Invoke `contract.fn(args)` with the Orak account's authorization. If the account accepts the proof, the transaction
 * is submitted and checked on Horizon. If it refuses, nothing is submitted (see `submitRefused` to put a refusal on
 * chain).
 */
export async function invokeAuthorized(s: rpc.Server, o: InvokeOptions): Promise<InvokeOutcome> {
  const tx1 = await build(s, o.payer, Operation.invokeContractFunction({ contract: o.contract, function: o.fn, args: o.args }));
  const sim1 = await s.simulateTransaction(tx1);
  if (rpc.Api.isSimulationError(sim1)) throw new Error(`recording simulation failed: ${sim1.error}`);
  await inReach(s, o, costOf(sim1));
  const { signed, requests } = await signEntries(s, o, sim1.result!.auth);
  const op = Operation.invokeHostFunction({ func: hostFn(o), auth: signed });
  const tx2 = await build(s, o.payer, op);
  const sim2 = await s.simulateTransaction(tx2);
  if (rpc.Api.isSimulationError(sim2)) {
    return { simulation: { ok: false, error: contractErrorIn(sim2) ?? sim2.error }, requests };
  }
  const instructions = Number(sim2.transactionData.build().resources.instructions);
  const rec = await land(s, o.payer, op, tx2, sim2, o.fee, o.onSent);
  return { simulation: { ok: true, instructions }, tx: rec, requests };
}

/** What the account says to a signed call, without sending it: nothing when it accepts, else its error, e.g. "Error(Contract, #7)". */
export async function whyRefused(s: rpc.Server, o: InvokeOptions): Promise<string | undefined> {
  const sim1 = await s.simulateTransaction(await build(s, o.payer, Operation.invokeContractFunction({ contract: o.contract, function: o.fn, args: o.args })));
  if (rpc.Api.isSimulationError(sim1)) throw new Error(`recording simulation failed: ${sim1.error}`);
  const { signed } = await signEntries(s, o, sim1.result!.auth);
  const sim2 = await s.simulateTransaction(await build(s, o.payer, Operation.invokeHostFunction({ func: hostFn(o), auth: signed })));
  return rpc.Api.isSimulationError(sim2) ? contractErrorIn(sim2) ?? sim2.error : undefined;
}

/** The account's own error code from a refused simulation's diagnostic events, e.g. "Error(Contract, #1)". */
function contractErrorIn(sim: rpc.Api.SimulateTransactionErrorResponse): string | undefined {
  const json = JSON.stringify((sim.events ?? []).map((e: any) => e.toXdrObject?.() ?? e), (_k, v) =>
    typeof v === "bigint" ? String(v) : v instanceof Uint8Array ? "" : v,
  );
  const m = json.match(/"error":\{"type":0,"contractCode":(\d+)\}/);
  return m ? `Error(Contract, #${m[1]}) | ${sim.error.split("\n")[0]}` : undefined;
}

/** The ledger keys the account's __check_auth touches, which a recording simulation leaves out. */
async function accountFootprint(s: rpc.Server, account: string, nonce: bigint) {
  const instanceKey = xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Address(account).toScAddress(),
      key: xdr.ScVal.scvLedgerKeyContractInstance(),
      durability: xdr.ContractDataDurability.persistent,
    }),
  );
  const got = await s.getLedgerEntries(instanceKey);
  if (!got.entries.length) throw new Error(`no contract instance for ${account}`);
  const inst: any = (got.entries[0].val as any).contractData.val.instance;
  const codeKey = xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: inst.executable.wasmHash }));
  const nonceKey = xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Address(account).toScAddress(),
      key: xdr.ScVal.scvLedgerKeyNonce(new xdr.ScNonceKey({ nonce })),
      durability: xdr.ContractDataDurability.temporary,
    }),
  );
  return { instanceKey, codeKey, nonceKey };
}

/**
 * Put a refused authorization on chain: the simulation already says the account refuses it, so the footprint is built
 * by hand (the recording simulation's, plus the account's instance, code and nonce) and the transaction is submitted
 * anyway. The network runs __check_auth, which refuses, and the transaction lands as FAILED with a real hash.
 */
export async function submitRefused(s: rpc.Server, o: InvokeOptions): Promise<InvokeOutcome> {
  const base = () =>
    freshSource(s, o.payer).then((src) =>
      new TransactionBuilder(src, { fee: "10000", networkPassphrase: TESTNET.passphrase }).setTimeout(180),
    );
  const tx1 = (await base()).addOperation(Operation.invokeContractFunction({ contract: o.contract, function: o.fn, args: o.args })).build();
  const sim1 = await s.simulateTransaction(tx1);
  if (rpc.Api.isSimulationError(sim1)) throw new Error(`recording simulation failed: ${sim1.error}`);
  const { signed, requests } = await signEntries(s, o, sim1.result!.auth);
  const probe = (await base()).addOperation(Operation.invokeHostFunction({ func: hostFn(o), auth: signed })).build();
  const sim2 = await s.simulateTransaction(probe);
  const simulation = rpc.Api.isSimulationError(sim2)
    ? { ok: false, error: contractErrorIn(sim2) ?? sim2.error }
    : { ok: true, instructions: Number(sim2.transactionData.build().resources.instructions) };
  if (simulation.ok) throw new AcceptedError();

  const nonce = credentialNonce(signed.find((e) => credentialAddress(e) === o.account)!);
  const fp = await accountFootprint(s, o.account, nonce);
  const data = sim1.transactionData;
  const built = data.build();
  const res = built.resources;
  // the recording simulation may already list some of these (P30 lists the account instance); every key once, RW wins
  const k = (x: xdr.LedgerKey) => toB64(x.toXdr());
  const rwMap = new Map([...res.footprint.readWrite, fp.instanceKey, fp.nonceKey].map((x) => [k(x), x]));
  const roMap = new Map([...res.footprint.readOnly, fp.codeKey].filter((x) => !rwMap.has(k(x))).map((x) => [k(x), x]));
  const ro = [...roMap.values()];
  const rw = [...rwMap.values()];
  const cpu = Number(res.instructions) + 12_000_000;
  const readBytes = Number(res.diskReadBytes) + 40_000;
  const writeBytes = Number(res.writeBytes) + 4_000;
  // A refused transaction stores nothing, so it is only charged for running: about 0.003 XLM, whatever storage costs.
  const resourceFee = XLM;
  const { short } = await purse(s, o.payer, (resourceFee + INCLUSION) / XLM);
  if (short) await fill(s, o.payer, short, o.fee);
  const sorobanData = new SorobanDataBuilder(built)
    .setReadOnly(ro)
    .setReadWrite(rw)
    .setResources(cpu, readBytes, writeBytes)
    .setResourceFee(resourceFee)
    .build();
  const tx = (await base())
    .setSorobanData(sorobanData)
    .addOperation(Operation.invokeHostFunction({ func: hostFn(o), auth: signed }))
    .build();
  const withFee = TransactionBuilder.cloneFrom(tx, { fee: String(resourceFee + 10000), sorobanData }).build();
  withFee.sign(o.payer);
  const rec = await sendAndWait(s, withFee, cpu, o.onSent);
  if (rec.status !== "FAILED") throw new Error(`the refused authorization landed as ${rec.status}: ${rec.hash}`);
  return { simulation, tx: rec, requests };
}

/** 10,000 testnet XLM for a G account or a contract. Returns the funding tx, or undefined if it was funded before. A faucet that breaks off is
 *  asked again, twice at most: it funds an address once, however often it is asked. */
export async function friendbot(pub: string, waits = [1000, 3000]): Promise<string | undefined> {
  const r = await fetch(`${TESTNET.friendbot}?addr=${pub}`).catch((e: Error) => e), broken = r instanceof Error || r.status >= 500 || r.status === 429;
  if (broken && waits.length) return await new Promise((f) => setTimeout(f, waits[0])), friendbot(pub, waits.slice(1));
  if (r instanceof Error) throw r;
  if (!r.ok && r.status !== 400) throw new Error(`friendbot: HTTP ${r.status}`);
  return r.ok ? ((await r.json()) as { hash?: string }).hash : undefined;
}

export async function uploadWasm(s: rpc.Server, payer: Keypair, wasm: Uint8Array): Promise<{ wasmHash: Uint8Array; tx?: TxRecord }> {
  const wasmHash = hash(wasm);
  try {
    await s.getLedgerEntries(xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: wasmHash }))).then((r) => {
      if (r.entries.length) throw Object.assign(new Error("exists"), { exists: true });
    });
  } catch (e: any) {
    if (e.exists) return { wasmHash };
    throw e;
  }
  const tx = await submitSimple(s, payer, Operation.uploadContractWasm({ wasm }));
  return { wasmHash, tx };
}

export async function deployContract(
  s: rpc.Server,
  payer: Keypair,
  wasmHash: Uint8Array,
  constructorArgs: xdr.ScVal[],
  salt: Uint8Array,
  fee?: FeeWatch,
): Promise<{ contractId: string; tx: TxRecord }> {
  const tx = await submitSimple(
    s,
    payer,
    Operation.createCustomContract({ address: new Address(payer.publicKey()), wasmHash, constructorArgs, salt }),
    fee,
  );
  if (tx.status !== "SUCCESS") throw new Error(`deploy failed: ${tx.hash}`);
  return { contractId: String(tx.returnValue), tx };
}

/** The address a deploy by `deployer` with `salt` will get, before it is deployed. */
export function contractIdFor(deployer: string, salt: Uint8Array): string {
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({
      networkId: hash(new TextEncoder().encode(TESTNET.passphrase) as any),
      contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(
        new xdr.ContractIdPreimageFromAddress({ address: new Address(deployer).toScAddress(), salt: salt as any }),
      ),
    }),
  );
  return StrKey.encodeContract(hash(preimage.toXdr() as any) as any);
}

/** What opening a contract would cost right now, in XLM: a simulation for the all-zero address, so nobody has to exist yet.
 *  Throws when that is more than a new payer can get, top-ups included. */
export async function deployCost(s: rpc.Server, wasmHash: Uint8Array, constructorArgs: xdr.ScVal[]): Promise<number> {
  const tx = new TransactionBuilder(new Account(NOBODY, "0"), { fee: String(INCLUSION), networkPassphrase: TESTNET.passphrase })
    .addOperation(Operation.createCustomContract({ address: new Address(NOBODY), wasmHash, constructorArgs, salt: new Uint8Array(32) }))
    .setTimeout(60)
    .build();
  const sim = await s.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`simulation failed: ${sim.error}`);
  missing(costOf(sim), FAUCET, 0);
  return costOf(sim);
}

/** Read-only call that needs no account of its own: the RPC simulates it for the all-zero address. */
export async function viewAs(s: rpc.Server, contract: string, fn: string, args: xdr.ScVal[] = []) {
  const nobody = new Account(NOBODY, "0");
  const tx = new TransactionBuilder(nobody, { fee: "100", networkPassphrase: TESTNET.passphrase })
    .addOperation(Operation.invokeContractFunction({ contract, function: fn, args }))
    .setTimeout(60)
    .build();
  const sim = await s.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${fn}: ${sim.error.split("\n")[0]}`);
  return sim.result?.retval ? scValToNative(sim.result.retval) : undefined;
}

/** Read-only call (simulation only). */
export async function view(s: rpc.Server, payer: Keypair, contract: string, fn: string, args: xdr.ScVal[] = []) {
  const tx = new TransactionBuilder(await freshSource(s, payer), { fee: "100", networkPassphrase: TESTNET.passphrase })
    .addOperation(Operation.invokeContractFunction({ contract, function: fn, args }))
    .setTimeout(60)
    .build();
  const sim = await s.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`${fn}: ${sim.error}`);
  return sim.result?.retval ? scValToNative(sim.result.retval) : undefined;
}

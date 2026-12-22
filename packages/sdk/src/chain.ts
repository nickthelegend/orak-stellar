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
import { TESTNET, horizonTxUrl, txUrl } from "./network.js";

export const server = () => new rpc.Server(TESTNET.rpc);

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

export async function waitFor(s: rpc.Server, h: string, timeoutMs = 90000): Promise<rpc.Api.GetTransactionResponse> {
  const t0 = Date.now();
  for (;;) {
    const r = await s.getTransaction(h);
    if (r.status !== rpc.Api.GetTransactionStatus.NOT_FOUND) return r;
    if (Date.now() - t0 > timeoutMs) throw new Error(`tx ${h} not seen after ${timeoutMs} ms`);
    await new Promise((r) => setTimeout(r, 1500));
  }
}

/** Horizon's own record of the transaction (successful flag, ledger, fee): the independent check. */
export async function horizonCheck(h: string, timeoutMs = 60000): Promise<NonNullable<TxRecord["horizonChecked"]>> {
  const t0 = Date.now();
  for (;;) {
    const r = await fetch(horizonTxUrl(h));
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
    if (Date.now() - t0 > timeoutMs) throw new Error(`Horizon has no record of ${h} (HTTP ${r.status})`);
    await new Promise((r) => setTimeout(r, 2000));
  }
}

async function sendAndWait(s: rpc.Server, tx: Transaction, instructions?: number, onSent?: (hash: string) => void): Promise<TxRecord> {
  const sent = await s.sendTransaction(tx);
  if (sent.status === "ERROR" || sent.status === "DUPLICATE" || sent.status === "TRY_AGAIN_LATER")
    throw new Error(
      `sendTransaction ${sent.status}: ${(sent.errorResult as any)?.result?.type ?? ""} ${
        (sent as any).diagnosticEvents?.map((e: any) => JSON.stringify(e.toXdrObject?.() ?? e, (_k, v) => (typeof v === "bigint" ? String(v) : v instanceof Uint8Array ? toHex(v) : v))).join(" ; ") ?? ""
      }`,
    );
  onSent?.(sent.hash);
  const got = await waitFor(s, sent.hash);
  const rec: TxRecord = {
    hash: sent.hash,
    status: got.status === rpc.Api.GetTransactionStatus.SUCCESS ? "SUCCESS" : "FAILED",
    ledger: (got as any).ledger,
    explorer: txUrl(sent.hash),
    horizon: horizonTxUrl(sent.hash),
    instructions,
  };
  if (got.status === rpc.Api.GetTransactionStatus.SUCCESS && got.returnValue)
    rec.returnValue = scValToNative(got.returnValue);
  if (got.status === rpc.Api.GetTransactionStatus.FAILED)
    rec.error = String((got as any).resultXdr?.result?.type ?? "txFAILED");
  rec.horizonChecked = await horizonCheck(sent.hash);
  rec.feeCharged = rec.horizonChecked.feeCharged;
  if (rec.horizonChecked.successful !== (rec.status === "SUCCESS"))
    throw new Error(`RPC and Horizon disagree about ${sent.hash}`);
  return rec;
}

/** Simulate, assemble and submit a transaction whose only auth is the payer's own (deploys, plain transfers). */
export async function submitSimple(s: rpc.Server, payer: Keypair, op: xdr.Operation): Promise<TxRecord> {
  const tx = new TransactionBuilder(await freshSource(s, payer), { fee: "10000", networkPassphrase: TESTNET.passphrase })
    .addOperation(op)
    .setTimeout(120)
    .build();
  const sim = await s.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(`simulation failed: ${sim.error}`);
  const ready = rpc.assembleTransaction(tx, sim).build();
  ready.sign(payer);
  return sendAndWait(s, ready, Number(sim.transactionData.build().resources.instructions));
}

export interface InvokeOptions {
  payer: Keypair; // the fee payer (the laptop's own testnet account): it never authorizes the account's spends
  account: string; // the Orak account C...
  contract: string;
  fn: string;
  args: xdr.ScVal[];
  sign: AuthSigner;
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
  const base = () =>
    freshSource(s, o.payer).then((src) =>
      new TransactionBuilder(src, { fee: "10000", networkPassphrase: TESTNET.passphrase }).setTimeout(180),
    );
  const tx1 = (await base()).addOperation(Operation.invokeContractFunction({ contract: o.contract, function: o.fn, args: o.args })).build();
  const sim1 = await s.simulateTransaction(tx1);
  if (rpc.Api.isSimulationError(sim1)) throw new Error(`recording simulation failed: ${sim1.error}`);
  const { signed, requests } = await signEntries(s, o, sim1.result!.auth);
  const tx2 = (await base())
    .addOperation(Operation.invokeHostFunction({ func: hostFn(o), auth: signed }))
    .build();
  const sim2 = await s.simulateTransaction(tx2);
  if (rpc.Api.isSimulationError(sim2)) {
    return { simulation: { ok: false, error: contractErrorIn(sim2) ?? sim2.error }, requests };
  }
  const instructions = Number(sim2.transactionData.build().resources.instructions);
  const ready = rpc.assembleTransaction(tx2, sim2).build();
  ready.sign(o.payer);
  const rec = await sendAndWait(s, ready, instructions, o.onSent);
  return { simulation: { ok: true, instructions }, tx: rec, requests };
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
  if (simulation.ok) throw new Error("submitRefused: the account accepts this proof; use invokeAuthorized");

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
  const resourceFee = Number(built.resourceFee) * 4 + 3_000_000;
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

/** 10,000 testnet XLM for a G account or a contract. Returns the funding tx, or undefined if it was funded before. */
export async function friendbot(pub: string): Promise<string | undefined> {
  const r = await fetch(`${TESTNET.friendbot}?addr=${pub}`);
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
): Promise<{ contractId: string; tx: TxRecord }> {
  const tx = await submitSimple(
    s,
    payer,
    Operation.createCustomContract({ address: new Address(payer.publicKey()), wasmHash, constructorArgs, salt }),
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

/** Read-only call that needs no account of its own: the RPC simulates it for the all-zero address. */
export async function viewAs(s: rpc.Server, contract: string, fn: string, args: xdr.ScVal[] = []) {
  const nobody = new Account("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF", "0");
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

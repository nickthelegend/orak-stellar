// Your Orak account in this browser: a real account contract on Stellar testnet whose only signer is the software Orak.
// The page plays the laptop. It pays the fees from its own friendbot-funded key, builds every transaction and asks the
// Orak; it can never spend the account's money by itself. Everything here talks to the public testnet RPC, Horizon and
// friendbot, and a failure is shown, never papered over. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useSyncExternalStore } from "react";
import { Keypair, Operation, hash, type xdr } from "@stellar/stellar-sdk";
import {
  FeeTooHighError,
  MLDSA65_PK,
  OrakError,
  SentError,
  TESTNET,
  accountInfo,
  addr,
  bytes,
  canPay,
  contractIdFor,
  deployContract,
  deployCost,
  ed25519FromEntropy,
  ed25519Half,
  ed25519OnlySigner,
  friendbot,
  fromB64,
  i128,
  invokeAuthorized,
  none,
  orak as orakVal,
  orakSigner,
  proofOrak,
  server,
  stepsFor,
  submitRefused,
  submitSimple,
  toB64,
  u32,
  u64,
  uploadWasm,
  vec,
  readKeys,
  viewAs,
  txUrl,
  type AccountInfo,
  type AuthSigner,
  type Claim,
  type FeeWatch,
  type InvokeOutcome,
  type Review,
  type TxRecord,
} from "orak-stellar-sdk/browser";
import { RUNS } from "../data";
import { SoftDevice, browserFlash, forgetDevice, hasDevice } from "./engine";
import { createPasskey, passkeySigner, type SavedPasskey } from "./passkey";

export const TIMELOCK = 60; // seconds; the demo vault uses 120, a real account would use days
const DAILY_LIMIT = 50n;
const swap = RUNS.find((r) => r.id.startsWith("2-"));
/** Two real testnet accounts from the recorded demos: the friend you mean to pay, and the attacker. */
export const ALICE: string = (swap?.steps[1]?.device as any)?.[0]?.review?.to ?? "";
export const ATTACKER: string = (swap?.steps[0]?.device as any)?.to ?? "";

/** `fee`: what the network really charged, in XLM, from Horizon */
export interface TxRef { hash: string; explorer: string; fee?: number }
/** A fee that rose, or is worth a look: nothing is sent until somebody answers. */
export interface FeeAsk { xlm: number; was?: number; answer(yes: boolean): void }
export interface LogRow { at: number; kind: string; what: string; by: string; result: "landed" | "refused" | "stopped"; tx?: TxRef; why?: string }
export type OpenStep = "payer" | "deploy" | "fund";
export interface Opening { step: OpenStep | "done"; txs: Partial<Record<OpenStep, TxRef>>; error?: string }
export type Phase = "asking" | "review" | "signed" | "sent" | "landed" | "refused" | "stopped" | "error";
export interface Run {
  kind: string;
  title: string;
  phase: Phase;
  amount?: string;
  asset?: string;
  to?: string;
  /** a swap comes first: which approval this is, of how many */
  of?: [number, number];
  /** the halves of the approval that were attached: true = genuine, false = missing or forged */
  halves?: { ed: boolean; pq: boolean };
  review?: Review;
  signMs?: number;
  /** network fee in XLM, simulated once it is signed. The page's own fee payer pays it, not the account */
  cost?: number;
  tx?: TxRef;
  instructions?: number;
  error?: string;
}
interface Saved {
  v: 1;
  payer: string;
  account?: string;
  /** which software Orak holds slot 0, and which one it replaced */
  current: string;
  previous?: string;
  otherIs?: "new" | "old";
  passkey?: SavedPasskey;
  opened?: Opening["txs"];
  last?: { ed: string; pq: string; amount: string };
  log: LogRow[];
}
export interface State {
  ready: boolean;
  bootError?: string;
  device: SoftDevice | null;
  /** the replacement, while a key swap is under way, or the replaced one afterwards */
  other: SoftDevice | null;
  otherIs?: "new" | "old";
  account?: string;
  info: AccountInfo | null;
  infoError?: string;
  opening: Opening | null;
  /** what opening an account costs right now, in XLM (null: testnet didn't say), or why it can't be done */
  openCost?: number | null;
  tooDear?: string;
  /** why this account's payer can't pay for a key swap now, top-ups included */
  swapDear?: string;
  feeAsk?: FeeAsk;
  /** the fee payer is getting more test XLM from the faucet */
  toppingUp?: boolean;
  run: Run | null;
  passkey?: SavedPasskey;
  log: LogRow[];
}

const KEY = "orak.soft.account.v1";
const s = server();
let saved: Saved | null = null;
let state: State = { ready: false, device: null, other: null, info: null, opening: null, run: null, log: [] };
const subs = new Set<() => void>();
const set = (p: Partial<State>) => {
  state = { ...state, ...p };
  for (const f of subs) f();
};
const setRun = (p: Partial<Run>) => set({ run: { ...(state.run as Run), ...p } });
const save = (p: Partial<Saved>) => {
  saved = { ...(saved as Saved), ...p };
  localStorage.setItem(KEY, JSON.stringify(saved));
};
const log = (row: Omit<LogRow, "at">) => {
  save({ log: [{ ...row, at: Date.now() }, ...(saved?.log ?? [])].slice(0, 60) });
  set({ log: saved!.log });
};
const ref = (t: TxRecord): TxRef => ({ hash: t.hash, explorer: t.explorer, fee: t.feeCharged ? Number(t.feeCharged) / 1e7 : undefined });

export const useOrak = () => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => state);
export const stroops = (x: string) => {
  const [w, f = ""] = x.split(".");
  return BigInt(w || "0") * 10_000_000n + BigInt((f + "0000000").slice(0, 7));
};

const NAMES: Record<string, string> = {
  "1": "PqSignatureMissing", "2": "BelowThreshold", "3": "UnknownDevice", "4": "NeedsOrak", "5": "OverDailyLimit",
  "8": "NoPasskey", "10": "BadWebAuthn", "13": "NoRotation", "14": "TimelockActive", "15": "RotationPending",
};
/** The account's own reason, in one line. */
export function why(error = ""): string {
  const n = error.match(/Contract, #(\d+)/)?.[1];
  if (n) return `the account said ${NAMES[n] ?? `error ${n}`}`;
  return /Crypto|Auth/.test(error) ? "the network's own signature check failed" : error.split("\n")[0].slice(0, 200);
}
/** A request that failed. If it had already been sent, the page keeps the link to it and asks the account what is true. */
const failed = (e: unknown, phase: Phase = "error") => {
  setRun({ phase, error: readable(e), ...(e instanceof SentError && { tx: { hash: e.hash, explorer: txUrl(e.hash) } }) });
  if (e instanceof FeeTooHighError && state.run?.kind === "propose") set({ swapDear: e.message });
  if (e instanceof SentError) void refresh();
};
const readable = (e: unknown) => {
  const m = (e as Error)?.message ?? String(e);
  return /Failed to fetch|NetworkError|Load failed/i.test(m) ? "Can’t reach testnet. Check your connection." : m;
};

// ------------------------------------------------------------------ starting up
let booting: Promise<void> | undefined;
export function boot() {
  return (booting ??= (async () => {
    try {
      const raw = localStorage.getItem(KEY);
      saved = raw ? JSON.parse(raw) : null;
      const device = await SoftDevice.start(browserFlash(saved?.current ?? "a"));
      const other = saved?.previous && hasDevice(saved.previous) ? await SoftDevice.start(browserFlash(saved.previous)) : null;
      device.onRestored = restored;
      set({ ready: true, device, other, otherIs: saved?.otherIs, account: saved?.account, passkey: saved?.passkey, log: saved?.log ?? [], bootError: undefined });
      if (saved?.account) void refresh();
      else void priceOpening();
    } catch (e) {
      booting = undefined;
      set({ bootError: readable(e) });
    }
  })());
}

export async function refresh() {
  if (!saved?.account) return;
  try {
    set({ info: await accountInfo(s, saved.account), infoError: undefined });
  } catch (e) {
    set({ infoError: readable(e) });
  }
}

/** Forgets the throwaway keys and the account in this browser. The account stays on testnet; nobody can sign for it. */
export function startOver() {
  for (const n of new Set([saved?.current ?? "a", saved?.previous].filter(Boolean) as string[])) forgetDevice(n);
  localStorage.removeItem(KEY);
  state.device?.stop();
  state.other?.stop();
  saved = null;
  booting = undefined;
  set({ ready: false, device: null, other: null, otherIs: undefined, account: undefined, info: null, opening: null, openCost: undefined, tooDear: undefined, swapDear: undefined, feeAsk: undefined, run: null, passkey: undefined, log: [] });
  return boot();
}

// ------------------------------------------------------------------ opening the account
let funding: Promise<string | undefined> | undefined;
const payer = () => Keypair.fromSecret(saved!.payer);

const begin = () => {
  if (!saved) save({ v: 1, payer: Keypair.random().secret(), current: "a", log: [] });
};
/** Keys typed on the Orak as 24 words, instead of made there. An account of theirs that this browser knows stays as it is. */
const restored = () => (saved?.account ? undefined : open());

/** Step one: the Orak makes its keys (you hold "I wrote them") while friendbot funds this page's fee payer. */
export async function makeKeys() {
  begin();
  funding = friendbot(payer().publicKey());
  funding.catch(() => {}); // reported when open() awaits it
  await state.device!.makeKeys();
  await open();
}

/** The account contract's code, and what its constructor gets: this Orak, one signature, 50 XLM a day, a 60 s timelock. */
const code = () =>
  fetch("/orak/orak_account.wasm").then(async (r) => {
    if (!r.ok) throw new Error(`the account contract's code did not load (HTTP ${r.status})`);
    return new Uint8Array(await r.arrayBuffer());
  });
const rules = (keys: { ed: Uint8Array; pq: Uint8Array }) => [vec([orakVal(keys)]), u32(1), none(), addr(TESTNET.xlmSac), i128(DAILY_LIMIT * 10_000_000n), u64(TIMELOCK)];

/** Asks the network what an account costs before anyone makes one: keys of the right size are all it needs. */
export async function priceOpening() {
  try {
    const slow = new Promise<never>((_, no) => setTimeout(() => no(new Error("testnet took too long")), 15_000));
    set({ openCost: await Promise.race([slow, deployCost(s, hash(await code()), rules({ ed: new Uint8Array(32), pq: new Uint8Array(MLDSA65_PK) }))]), tooDear: undefined });
  } catch (e) {
    set({ openCost: null, tooDear: e instanceof FeeTooHighError ? e.message : undefined }); // anything else: opening says it
  }
}

/** Step two: deploy the account contract with this Orak as its only signer, and fund it. Safe to run again. */
export async function open() {
  const keys = state.device?.keys;
  if (!keys) return;
  begin();
  const txs: Opening["txs"] = { ...saved!.opened };
  const at = (step: Opening["step"], error?: string) => set({ opening: { step, txs: { ...txs }, error } });
  let step: OpenStep = "payer";
  try {
    at(step);
    const hash = await (funding ?? friendbot(payer().publicKey()));
    funding = undefined;
    if (hash) txs.payer = { hash, explorer: txUrl(hash) };
    at((step = "deploy"));
    const salt = crypto.getRandomValues(new Uint8Array(32));
    const id = contractIdFor(payer().publicKey(), salt);
    const fund = friendbot(id); // a contract address can hold XLM before its code is deployed
    fund.catch(() => {});
    const { wasmHash } = await uploadWasm(s, payer(), await code()); // already on testnet: uploads only if it has expired
    const d = await deployContract(s, payer(), wasmHash, rules(keys), salt, { shown: state.openCost ?? undefined, show: (openCost) => set({ openCost }), ask: askFee, topUp });
    if (d.contractId !== id) throw new Error(`the account landed at ${d.contractId}, not ${id}`);
    txs.deploy = ref(d.tx);
    at((step = "fund"));
    const f = await fund.catch(() => friendbot(id));
    if (f) txs.fund = { hash: f, explorer: txUrl(f) };
    save({ account: id, opened: txs });
    set({ account: id });
    log({ kind: "open", what: "Opened your account, with this Orak as its only signer", by: "fee payer", result: "landed", tx: txs.deploy });
    await refresh();
    at("done");
  } catch (e) {
    funding = undefined;
    if (e instanceof SentError) txs[step] = { hash: e.hash, explorer: txUrl(e.hash) };
    at(step, readable(e));
  }
}

// ------------------------------------------------------------------ asking the Orak
interface Ask { kind: string; title: string; by?: string; contract: string; fn: string; args: xdr.ScVal[]; device: SoftDevice; claim?: Claim; amount?: string; asset?: string; to?: string; of?: [number, number]; expectRefusal?: boolean; keep?: boolean }

const askFee: NonNullable<FeeWatch["ask"]> = (xlm, was) =>
  new Promise((done) => set({ feeAsk: { xlm, was, answer: (yes) => (set({ feeAsk: undefined }), done(yes)) } }));
const topUp = (toppingUp: boolean) => set({ toppingUp });
const fee: FeeWatch = { show: (cost) => setRun({ cost }), ask: askFee, topUp };
const busy = () => !!state.run && ["asking", "review", "signed", "sent"].includes(state.run.phase);

async function ask(a: Ask): Promise<TxRecord | null> {
  if (busy()) throw new Error("the Orak is busy with another request");
  if (a.device.locked) throw new Error("Type your PIN on the Orak first.");
  set({ run: { kind: a.kind, title: a.title, phase: "asking", amount: a.amount, asset: a.asset, to: a.to, of: a.of } });
  await a.device.dismiss();
  const sign: AuthSigner = orakSigner([
    {
      slot: 0,
      link: a.device.link,
      keys: a.device.keys!,
      claim: a.claim,
      waitMs: 9 * 60_000, // the authorization itself expires after about ten minutes
      onReview: (review) => setRun({ phase: "review", review }),
      onSigned: (x) => {
        setRun({ phase: "signed", halves: { ed: true, pq: true }, signMs: x.signMs });
        if (a.keep) save({ last: { ed: toB64(x.ed), pq: toB64(x.pq), amount: a.amount ?? "" } });
      },
    },
  ]);
  const go = a.expectRefusal ? submitRefused : invokeAuthorized;
  try {
    const out = await go(s, { payer: payer(), account: saved!.account!, contract: a.contract, fn: a.fn, args: a.args, sign, fee, onSent: (h) => setRun({ phase: "sent", tx: { hash: h, explorer: txUrl(h) } }) });
    return finish(a, out);
  } catch (e) {
    const stopped = e instanceof OrakError && (e.kind === "rejected" || e.kind === "refused");
    failed(e, stopped ? "stopped" : "error");
    if (stopped) log({ kind: a.kind, what: a.title, by: a.by ?? "your Orak", result: "stopped", why: state.run?.review?.mismatch ? "the Orak would not sign" : "rejected on the Orak" });
    return null;
  }
}

function finish(a: { kind: string; title: string; by?: string }, out: InvokeOutcome): TxRecord | null {
  const tx = out.tx && ref(out.tx);
  if (out.tx?.status === "SUCCESS") {
    setRun({ phase: "landed", tx, instructions: out.simulation.instructions });
    log({ kind: a.kind, what: a.title, by: a.by ?? "your Orak", result: "landed", tx });
    void refresh();
    return out.tx;
  }
  setRun({ phase: "refused", tx, error: out.simulation.error });
  log({ kind: a.kind, what: a.title, by: a.by ?? "your Orak", result: "refused", tx, why: why(out.simulation.error) });
  return null;
}

const transfer = (to: string, amount: string) => ({
  contract: TESTNET.xlmSac,
  fn: "transfer",
  args: [addr(saved!.account!), addr(to), i128(stroops(amount))],
  amount,
  to,
});

/** A payment. A shop that wants USDC from an account without any takes a swap first, so two approvals. */
export async function pay(to: string, amount: string, label?: string, asset: "XLM" | "USDC" = "XLM"): Promise<TxRecord | null> {
  if (busy()) throw new Error("the Orak is busy with another request");
  const steps = await stepsFor(s, saved!.account!, to, amount, asset, label);
  let tx: TxRecord | null = null;
  for (const [i, x] of steps.entries()) {
    tx = await ask({ ...x, device: state.device!, keep: x.kind === "pay" && asset === "XLM", of: steps.length > 1 ? [i + 1, steps.length] : undefined });
    if (!tx) return null;
  }
  return tx;
}
/** What a payment in USDC takes from this account in XLM. Nothing, when it has the USDC. */
export async function price(to: string, amount: string, asset: "XLM" | "USDC"): Promise<number | undefined> {
  const [first] = await stepsFor(s, saved!.account!, to, amount, asset);
  return first.kind === "swap" ? Number(first.amount) : undefined;
}

export const clearRun = () => !busy() && set({ run: null });

// ------------------------------------------------------------------ attacks, by this page on your own account
/** Malware swaps the destination after you pressed Send. `lies`: it also tells the Orak the wrong address. */
export const attackSwap = (lies: boolean) =>
  ask({
    kind: lies ? "lie" : "swap",
    title: lies ? "Malware pays itself and tells the Orak so" : "Malware swaps Alice's address for its own",
    device: state.device!,
    claim: lies ? { to: ATTACKER, amount: "25" } : { to: ALICE, amount: "25", label: "Alice" },
    ...transfer(ATTACKER, "25"),
  });

async function forge(kind: string, title: string, amount: string, halves: Run["halves"], sign: AuthSigner) {
  if (busy()) throw new Error("the Orak is busy with another request");
  set({ run: { kind, title, phase: "asking", amount, to: ATTACKER, halves } });
  void state.device?.dismiss(); // the Orak takes no part in this
  try {
    const { contract, fn, args } = transfer(ATTACKER, amount);
    const out = await submitRefused(s, { payer: payer(), account: saved!.account!, contract, fn, args, sign, onSent: (h) => setRun({ phase: "sent", tx: { hash: h, explorer: txUrl(h) } }) });
    finish({ kind, title, by: "the attacker" }, out);
  } catch (e) {
    failed(e);
  }
}

/** The page reads the software Orak's storage, so it can really take the ed25519 half: the quantum-computer case. A PIN keeps
 *  it out: what is stored then is encrypted. */
const stolen = () => {
  const entropy = readKeys(browserFlash(saved!.current).load());
  if (!entropy) throw new Error("Your PIN kept this page out. Remove it to try.");
  return ed25519FromEntropy(entropy);
};

export const attackStolenKey = async () =>
  forge("steal", "The attacker signs 5,000 XLM with your real ed25519 key", "5000", { ed: true, pq: false }, ed25519OnlySigner(0, stolen()));

export const attackFakePq = async () => {
  const secret = stolen();
  return forge("fake", "The attacker adds a made-up ML-DSA-65 signature", "5000", { ed: true, pq: false }, async (req) =>
    proofOrak([{ device: 0, ed: ed25519Half(req.payload, secret), pq: crypto.getRandomValues(new Uint8Array(3309)) }]),
  );
};

export const hasLast = () => !!saved?.last;
export const attackReplay = () => {
  const last = saved?.last;
  if (!last) return;
  return forge("replay", `The attacker reuses your last approval for 5,000 XLM`, "5000", { ed: false, pq: false }, async () =>
    proofOrak([{ device: 0, ed: fromB64(last.ed), pq: fromB64(last.pq) }]),
  );
};

// ------------------------------------------------------------------ replacing the Orak
const self = () => ({ contract: saved!.account!, args: [] as xdr.ScVal[] });

/** Your Orak approves a passkey on this device as the recovery key. It may start a key swap; it can't finish one early. */
export async function addPasskey() {
  const k = await createPasskey();
  const tx = await ask({ ...self(), kind: "passkey", title: "Set a recovery passkey", device: state.device!, fn: "set_passkey", args: [bytes(fromB64(k.pub))] });
  if (tx) {
    save({ passkey: k });
    set({ passkey: k });
  }
}

/** The new Orak boots empty and makes its own 24 words. */
export async function newOrak() {
  const name = saved!.current === "a" ? "b" : "a";
  if (saved!.previous === name) forgetDevice(name);
  state.other?.stop();
  save({ previous: undefined, otherIs: "new" });
  forgetDevice(name);
  const other = await SoftDevice.start(browserFlash(name));
  other.onRestored = () => (save({ previous: name }), set({}));
  set({ other, otherIs: "new", run: null });
  await other.makeKeys();
  save({ previous: name });
  set({}); // the device object now has keys
}

/** Says before anybody starts a key swap whether this account's payer can pay for it: keys of the right size are all it needs. */
export async function priceSwap() {
  try {
    const next = orakVal({ ed: new Uint8Array(32), pq: new Uint8Array(MLDSA65_PK) });
    await canPay(s, { payer: payer(), account: saved!.account!, contract: saved!.account!, fn: "propose_rotation", args: [u32(0), next] });
    set({ swapDear: undefined });
  } catch (e) {
    set({ swapDear: e instanceof FeeTooHighError ? e.message : undefined }); // anything else: asking for the swap says it
  }
}

export async function proposeSwap(by: "orak" | "passkey") {
  const next = state.other!.keys!;
  const base = { ...self(), fn: "propose_rotation", args: [u32(0), orakVal(next)] };
  if (by === "orak") return void (await ask({ ...base, kind: "propose", title: "Ask for the key swap", device: state.device! }));
  if (busy()) return;
  const title = "Ask for the key swap, with the passkey";
  set({ run: { kind: "propose", title, phase: "asking" } });
  try {
    const out = await invokeAuthorized(s, { payer: payer(), account: saved!.account!, contract: base.contract, fn: base.fn, args: base.args, sign: passkeySigner(saved!.passkey!), fee, onSent: (h) => setRun({ phase: "sent", tx: { hash: h, explorer: txUrl(h) } }) });
    finish({ kind: "propose", title, by: "your passkey" }, out);
  } catch (e) {
    failed(e);
  }
}

export const cancelSwap = () => ask({ ...self(), kind: "cancel", title: "Cancel the key swap", device: state.device!, fn: "cancel_rotation" });

/** Anyone may finish a swap once the timelock has passed; here the page's fee payer does. */
export async function finishSwap() {
  if (busy()) return;
  const id = saved!.account!;
  const title = "Finish the key swap";
  set({ run: { kind: "finish", title, phase: "asking" } });
  try {
    // the ledger's clock decides, not this computer's: ask until the account agrees
    for (let i = 0; ; i++) {
      try {
        await viewAs(s, id, "finish_rotation");
        break;
      } catch (e) {
        if (i > 20 || !/#14|TimelockActive|Contract/.test((e as Error).message)) throw e;
        await new Promise((r) => setTimeout(r, 2500));
      }
    }
    const tx = await submitSimple(s, payer(), Operation.invokeContractFunction({ contract: id, function: "finish_rotation", args: [] }), fee);
    if (tx.status !== "SUCCESS") throw new Error(`the swap did not finish: ${tx.hash}`);
    const [now, before] = [saved!.previous!, saved!.current];
    save({ current: now, previous: before, otherIs: "old", last: undefined });
    set({ device: state.other, other: state.device, otherIs: "old" });
    setRun({ phase: "landed", tx: ref(tx) });
    log({ kind: "finish", what: "The new Orak took the old one's place", by: "anyone, after the timelock", result: "landed", tx: ref(tx) });
    await refresh();
  } catch (e) {
    failed(e);
  }
}

/** The replaced Orak still signs, and the account no longer listens. */
export const tryOldOrak = () =>
  ask({ kind: "old", title: "The old Orak tries to send 5 XLM", by: "the old Orak", device: state.other!, claim: { to: ALICE, amount: "5", label: "Alice" }, expectRefusal: true, ...transfer(ALICE, "5") });

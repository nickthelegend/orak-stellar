// Your Orak account in this browser: a real account contract on Stellar testnet whose only signer is an Orak: the software one
// in this page, one on the phone in your hand, or a real one on this computer's USB port.
// The page plays the laptop. It pays the fees from its own friendbot-funded key, builds every transaction and asks the
// Orak; it can never spend the account's money by itself. Everything here talks to the public testnet RPC, Horizon and
// friendbot, and a failure is shown, never papered over. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useSyncExternalStore } from "react";
import { Keypair, Operation, hash, type xdr } from "@stellar/stellar-sdk";
import {
  FALCON512_PK,
  AcceptedError,
  FeeTooHighError,
  MLDSA65_PK,
  NotApprovedError,
  OrakError,
  Ring,
  SentError,
  TESTNET,
  accountInfo,
  addr,
  askForPort,
  agentSigner,
  allowanceSteps,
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
  keySigner,
  knownPorts,
  newCode,
  newPass,
  noAllowanceStep,
  none,
  onPortBack,
  orak as orakVal,
  orakSigner,
  payWithin,
  payloadOf,
  planMove,
  proofOrak,
  sampleAccount,
  sendMove,
  server,
  stepsFor,
  submitRefused,
  submitSimple,
  toB64,
  toHex,
  u32,
  u64,
  uploadWasm,
  vec,
  isBusy,
  readKeys,
  viewAs,
  friendSends,
  orakFor,
  orakHash,
  setFriends,
  unlock,
  txUrl,
  type Call,
  type AccountInfo,
  type AllowanceAsk,
  type AuthRequest,
  type AuthSigner,
  type Claim,
  type FeeWatch,
  type InvokeOutcome,
  type Move,
  type Review,
  type RingPass,
  type TxRecord,
  type TxSigner,
  type WebSerialPort,
  DAY, TRY_WAIT, WAITS,
  type OrakKeys,
  type PqScheme,
} from "orak-stellar-sdk/browser";
import { LOCAL } from "../api";
import { RUNS } from "../data";
import { MOVED, SOFT, recordInUse, recordOf, switchRecord } from "../live";
import type { Device } from "./device";
import { SoftDevice, browserFlash, forgetDevice, hasDevice } from "./engine";
import { forgetPass, keepPass, keptPass, oneTab } from "./pass";
import { keepFriends, testFriend, type Friend } from "./friends";
import { PhoneDevice } from "./phone-device";
import { UsbDevice } from "./usb";
import { createPasskey, passkeySigner, type SavedPasskey } from "./passkey";

const DAILY_LIMIT = 50n;
const swap = RUNS.find((r) => r.id.startsWith("2-"));
/** Two real testnet accounts from the recorded demos: the friend you mean to pay, and the attacker. */
export const ALICE: string = (swap?.steps[1]?.device as any)?.[0]?.review?.to ?? "";
export const ATTACKER: string = (swap?.steps[0]?.device as any)?.to ?? "";

/** `fee`: what the network really charged, in XLM, from Horizon */
export interface TxRef { hash: string; explorer: string; fee?: number }
/** A fee that rose, or is worth a look: nothing is sent until somebody answers. */
export interface FeeAsk { xlm: number; was?: number; answer(yes: boolean): void }
export interface LogRow { at: number; kind: string; what: string; by: string; result: "landed" | "refused" | "stopped"; tx?: TxRef; why?: string; /** the screen it was read on, as a picture: only the newest few keep theirs */ shot?: string }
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
  /** the Orak it is on now: 0 is yours, 1 and 2 are the treasury's others */
  on?: number;
  /** the treasury's Oraks whose signatures are here, both halves checked */
  signedBy?: number[];
  /** the halves of the approval that were attached: true = genuine, false = missing or forged */
  halves?: { ed: boolean; pq: boolean };
  /** the two signatures themselves: as the Orak made them, or what a thief sent in their place (null: it had none) */
  made?: { ed: Uint8Array; pq: Uint8Array | null };
  /** which quantum-safe signature it was asked for, when it isn't ML-DSA-65 */
  pq?: PqScheme;
  review?: Review;
  signMs?: number;
  /** network fee in XLM, simulated once it is signed. The page's own fee payer pays it, not the account */
  cost?: number;
  tx?: TxRef;
  /** an old account that moved in: the XLM it kept */
  stays?: number;
  instructions?: number;
  error?: string;
}
interface Saved {
  v: 1;
  payer: string;
  account?: string;
  /** the address of the Orak outside this page that signs, or once signed, for this account */
  usb?: string;
  /** somebody else's Orak is gone, and this one is to take its place: the account that friends are asked for, until it is this one's */
  lost?: string;
  /** that one is on a phone */
  phone?: boolean;
  /** seconds a new Orak waits in the account that is being opened */
  wait?: number;
  /** that account takes Falcon-512 too */
  falcon?: boolean;
  /** which Orak holds slot 0 ("usb": the one outside this page, else the name of a software one), and which one it replaced */
  current: string;
  previous?: string;
  otherIs?: "new" | "old";
  passkey?: SavedPasskey;
  /** this browser's own agent: a throwaway ed25519 seed that can spend an allowance and nothing else */
  agent?: string;
  /** the account three Oraks share: any two of them pay from it. `first`: which of your Oraks is its number 1 */
  treasury?: string;
  first?: string;
  opened?: Opening["txs"];
  last?: { ed: string; pq: string; amount: string };
  log: LogRow[];
}
/** The Orak outside this page: on this computer's USB port, or on a phone. "pin": it waits for its PIN; "empty": it has no keys yet;
 *  "gone": this account is its own, and it isn't here. */
export interface Usb { state: "off" | "opening" | "pin" | "empty" | "on" | "gone"; error?: string; /** a chip in an emulator */ emulated?: boolean; /** it is on a phone */ phone?: boolean; /** that phone went dark */ away?: boolean }
export interface State {
  ready: boolean;
  bootError?: string;
  /** the account in use belongs to an Orak outside this page */
  real: boolean;
  usb: Usb;
  /** a phone is being asked in: with the address its camera reads, until it is there */
  pairing?: { code?: string };
  device: Device | null;
  /** the replacement, while a key swap is under way, or the replaced one afterwards */
  other: Device | null;
  otherIs?: "new" | "old";
  account?: string;
  /** the account that this new Orak asks friends for, until it is its own */
  lost?: string;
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
  /** the treasury, its other two Oraks, and what opening it costs (null: testnet didn't say) */
  treasury?: string;
  treasuryInfo: AccountInfo | null;
  crew: [SoftDevice | null, SoftDevice | null];
  teamCost?: number | null;
  teamDear?: string;
  log: LogRow[];
}

/** where the treasury's other two Oraks keep their keys */
const CREW = ["t2", "t3"] as const;
const s = server();
/** the record in use; "" while a real Orak has no keys, and so no address, yet */
let key = SOFT;
let saved: Saved | null = null;
let usb: UsbDevice | PhoneDevice | null = null;
/** Software Oraks that belong to a real Orak's account keep their keys under a name of their own. */
const flashName = (name: string) => (key === SOFT ? name : `${name}.${key.slice(9, 25)}`);
const flash = (name: string) => browserFlash(flashName(name));
const BLANK = { device: null, other: null, otherIs: undefined, account: undefined, lost: undefined, info: null, infoError: undefined, opening: null, openCost: undefined, tooDear: undefined, swapDear: undefined, feeAsk: undefined, run: null, passkey: undefined, treasury: undefined, treasuryInfo: null, crew: [null, null] as [null, null], teamCost: undefined, teamDear: undefined, log: [] };
let state: State = { ...BLANK, ready: false, real: false, usb: { state: "off" } };
const subs = new Set<() => void>();
const set = (p: Partial<State>) => {
  state = { ...state, ...p };
  for (const f of subs) f();
};
const setRun = (p: Partial<Run>) => set({ run: { ...(state.run as Run), ...p } });
const save = (p: Partial<Saved>) => {
  saved = { ...(saved as Saved), ...p };
  if (key) localStorage.setItem(key, JSON.stringify(saved));
};
const log = (row: Omit<LogRow, "at">) => {
  save({ log: [{ ...row, at: Date.now() }, ...(saved?.log ?? [])].slice(0, 60).map((x, i) => (i < 8 || !x.shot ? x : { ...x, shot: undefined })) });
  set({ log: saved!.log });
};
const ref = (t: TxRecord): TxRef => ({ hash: t.hash, explorer: t.explorer, fee: t.feeCharged ? Number(t.feeCharged) / 1e7 : undefined });

/** An Orak gives its keys a moment after its screen changed (24 words typed in, a PIN): the page looks again when they are there. */
const useKeys = (d: Device | null) => useSyncExternalStore(d?.subscribe ?? idle, () => d?.keys ?? null);
const idle = () => () => {};
export const useOrak = () => {
  const o = useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => state);
  useKeys(o.device);
  useKeys(o.other);
  return o;
};
export const stroops = (x: string) => {
  const [w, f = ""] = x.split(".");
  return BigInt(w || "0") * 10_000_000n + BigInt((f + "0000000").slice(0, 7));
};

const NAMES: Record<string, string> = {
  "1": "PqSignatureMissing", "2": "BelowThreshold", "3": "UnknownDevice", "4": "NeedsOrak", "5": "OverDailyLimit",
  "6": "NotAllowlisted", "7": "OverAgentCap", "8": "NoPasskey", "9": "NoAgent", "10": "BadWebAuthn", "13": "NoRotation", "14": "TimelockActive", "15": "RotationPending",
  "16": "NotFriend", "17": "Locked", "18": "NotLocked", "19": "AlreadyVoted", "20": "OldRound", "21": "BadFriends",
  "30": "FalconSignatureWrong", "31": "NoSuchSignature",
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
  if (e instanceof OrakError && usb?.kind === "phone" && e.kind === "timeout") return "Your phone didn’t answer.";
  if (e instanceof AcceptedError) return "Your account would accept this now. Nothing was sent. Try again.";
  return /Failed to fetch|NetworkError|Load failed/i.test(m) ? "Can’t reach testnet. Check your connection." : isBusy(m) ? "Testnet is busy. Try again in a moment." : m;
};

// ------------------------------------------------------------------ starting up
let booting: Promise<void> | undefined;
export function boot() {
  return (booting ??= (async () => {
    try {
      key = recordInUse();
      await load();
      // a port this browser still remembers needs no click: a reload keeps the Orak
      if (state.real || saved?.usb || tabsRing()) await back();
      onPortBack(() => state.usb.state === "gone" && void back());
    } catch (e) {
      booting = undefined;
      set({ bootError: readable(e) });
    }
  })());
}

const wake = async (name: string): Promise<Device | null> => (name === "usb" ? (usb?.keys && (!saved?.usb || usb.keys.address === saved.usb) ? usb : null) : SoftDevice.start(flash(name)));
/** Reads the record in use and wakes its Oraks. */
async function load() {
  const raw = key && localStorage.getItem(key);
  saved = raw ? JSON.parse(raw) : null;
  const mine = key, device = key ? await wake(saved?.current ?? (key === SOFT ? "a" : "usb")) : usb;
  const other = saved?.previous && (saved.previous === "usb" || hasDevice(flashName(saved.previous))) ? await wake(saved.previous) : null;
  const crew = (await Promise.all(CREW.map((n) => (key && hasDevice(flashName(n)) ? SoftDevice.start(flash(n)) : null)))) as State["crew"];
  if (mine !== key) return void [device, other, ...crew].forEach((d) => d !== usb && d?.stop()); // another record took over meanwhile
  if (device) device.onRestored = restored;
  set({ ...BLANK, ready: true, bootError: undefined, real: key !== SOFT, device, other, otherIs: saved?.otherIs, account: saved?.account, lost: saved?.lost, passkey: saved?.passkey, treasury: saved?.treasury, crew, log: saved?.log ?? [], usb: usb ? state.usb : { ...state.usb, state: off(), phone: saved?.phone } });
  if (saved?.account || saved?.lost) void refresh();
  else void priceOpening();
}
/** Another account takes the page over. */
async function enter(k: string) {
  for (const d of [state.device, state.other, ...state.crew]) if (d !== usb) d?.stop();
  key = k;
  if (k) switchRecord(k);
  await load();
  dispatchEvent(new Event(MOVED));
}

// ------------------------------------------------------------------ an Orak outside this page
/** Nobody is there: is that worth a word? */
const off = () => (key !== SOFT || saved?.current === "usb" ? "gone" : "off");
/** Opens the browser's own list of ports and talks to the Orak on the one the person picks. Only from a click. */
export async function connect(known?: WebSerialPort) {
  if ((state.usb.state === "opening" && !state.usb.phone) || busy()) return;
  try {
    const port = known ?? (await askForPort());
    if (!port) return;
    hangUp();
    usb?.stop();
    set({ usb: { state: "opening" } });
    usb = await UsbDevice.start(port);
  } catch (e) {
    usb = null;
    return set({ usb: { state: off(), error: readable(e) } });
  }
  const d = usb;
  d.subscribe(() => void plugged(d));
  await plugged(d);
}

/** Which phone this tab has: the name it is kept under (pass.ts), nothing that opens anything. It goes with the tab. */
const RING = "orak.ring.v2";
const tabsRing = (room?: string | null): string | null => {
  try { room ? sessionStorage.setItem(RING, room) : room === null && sessionStorage.removeItem(RING); return sessionStorage.getItem(RING); } catch { return null; }
};
/** Where a phone opens Orak. It can't reach this computer's own localhost, so then it opens the page online; the same relay stands between the two. */
const PHONE_AT = LOCAL ? "https://orak-stellar.vercel.app" : typeof window === "undefined" ? "" : location.origin;
let ring: Ring | null = null, alone: (() => void) | undefined;
if (typeof window !== "undefined") { // the phone hears at once that this page is gone
  addEventListener("pagehide", () => ring?.leave());
  addEventListener("pageshow", (e) => e.persisted && ring?.back());
}
/** Shows a code for a phone to scan. With `pass`: finds the phone that scanned one before this page was reloaded. */
export async function askPhone(pass?: RingPass) {
  if (busy()) return;
  if (!pass) hangUp();
  set({ usb: { state: "opening", phone: true }, pairing: pass ? undefined : {} });
  let r: Ring | undefined;
  try {
    const code = pass ? "" : newCode(); // on the screen, and nowhere else
    r = ring = await Ring.start("laptop", pass ?? (await newPass(code)));
    const at = r, tell = () => ring === at && !usb && set({ usb: { state: "opening", phone: true, away: at.state === "away" || at.state === "offline" }, ...(state.pairing && { pairing: at.sealed.pass.other ? {} : { code: `${PHONE_AT}/ring#${code}` } }) });
    at.on("state", tell);
    at.on("fresh", () => ring === at && (tabsRing(at.sealed.room), tell()));
    await keepPass(at.sealed.room, at);
    alone = oneTab(`orak.ring.${at.sealed.room}`, () => ring === at && (at.stop(), hangUp("Your phone is in another tab.", true)));
    tell();
    const d = await PhoneDevice.start(at);
    if (ring !== at) return;
    usb?.stop(); // a cable, until now
    usb = d;
    d.subscribe(() => void plugged(d));
    await plugged(d);
  } catch (e) {
    if (ring !== (r ?? null)) return; // another code took its place, or nobody wants one any more
    hangUp(r && !pass ? "That code is over." : r ? readable(e) : "No line to phones now. Use this Orak.");
  }
}
/** No phone, and no code for one. `moved`: another tab has it now, and keeps what it needs for that. */
export function hangUp(error?: string, moved = false) {
  const r = ring, room = tabsRing();
  ring = null;
  alone = alone?.() as undefined;
  tabsRing(null);
  if (room && !moved) void forgetPass(room);
  if (usb?.kind === "phone") usb.stop();
  else void r?.close();
  if (state.usb.phone) set({ pairing: undefined, usb: { state: off(), phone: true, error } });
}

/** The phone that this tab knows, or the ports this browser remembers and that are there now. */
async function back() {
  const pass = await keptPass(tabsRing());
  if (pass?.other) return void askPhone(pass); // it may be asleep: nothing here waits for it
  if (saved?.phone) return;
  for (const port of await knownPorts()) {
    await connect(port);
    if (usb) return;
  }
}
async function plugged(d: UsbDevice | PhoneDevice) {
  if (d !== usb) return;
  const phone = d.kind === "phone", was = state.usb.state, is = { emulated: d.emulated, phone, away: d.away };
  if (d.gone) {
    usb = null;
    if (phone) tabsRing(null);
    return set({ pairing: undefined, usb: { state: off(), phone }, ...(state.device === d && { device: null }), ...(state.other === d && { other: null }) });
  }
  if (d.locked) return void ((was !== "pin" || phone) && set({ pairing: undefined, usb: { state: "pin", ...is } }));
  if (!d.keys) {
    set({ pairing: undefined, usb: { state: "empty", ...is, error: was === "empty" ? state.usb.error : undefined } });
    if (state.device === d) return;
    await enter("");
    if (phone) await makeKeys().catch((e) => set({ usb: { ...state.usb, error: readable(e) } })); // that is why somebody scanned it
    return;
  }
  const same = !saved?.usb || saved.usb === d.keys.address;
  if (was === "on" && same) return set({ usb: { state: "on", ...is } });
  const k = recordOf(d.keys.address);
  set({ pairing: undefined, usb: { state: "on", ...is } });
  // keys made or typed on it just now belong to the account that is being opened; otherwise it brings its own
  if (key || localStorage.getItem(k)) {
    await enter(k);
    if (phone && !saved?.account) {
      if (saved && chosen) save({ wait: chosen }); // /try showed it
      void open();
    } // its keys are older than this laptop's record of them
    return;
  }
  key = k;
  switchRecord(k);
  if (saved) save({ usb: d.keys.address });
  set({ real: true });
}
/** Back to the Orak in this browser; one on a cable stays connected. */
export const toBrowserOrak = () => (hangUp(), enter(SOFT));
export const toRealOrak = () => (usb?.keys ? enter(recordOf(usb.keys.address)) : connect());

export async function refresh() {
  const id = saved?.account ?? saved?.lost;
  if (!saved || !id) return;
  try {
    const [info, treasuryInfo] = await Promise.all([accountInfo(s, id), saved.treasury ? accountInfo(s, saved.treasury) : null]);
    set({ info, treasuryInfo, infoError: undefined });
  } catch (e) {
    set({ infoError: readable(e) });
  }
}

/** Forgets the throwaway keys and the account in this browser. The account stays on testnet; nobody can sign for it. A real
 *  Orak keeps its keys: only the page forgets the account it opened for it. */
export function startOver() {
  for (const n of new Set([saved?.current ?? "a", saved?.previous, ...CREW])) if (n && n !== "usb") forgetDevice(flashName(n));
  if (key) localStorage.removeItem(key);
  set({ ready: false });
  return enter(key);
}

// ------------------------------------------------------------------ opening the account
let funding: Promise<string | undefined> | undefined;
const payer = () => Keypair.fromSecret(saved!.payer);

const begin = () => {
  if (!saved) save({ v: 1, payer: Keypair.random().secret(), current: key === SOFT ? "a" : "usb", usb: key === SOFT ? undefined : usb?.keys?.address, phone: usb?.kind === "phone" || undefined, log: [] });
};
/** Keys typed on the Orak as 24 words, instead of made there. An account of theirs that this browser knows stays as it is. */
const restored = () => (saved?.account || saved?.lost ? undefined : open());

/** The wait that the place on screen shows. It is written into this Orak's record at once, so that a second try or a reload opens with the same one. */
let chosen: number | undefined;
const pick = (first: number) => "orak.wait." + first;
/** /start is about the Orak outside this page: it leaves the record of the one in here alone. */
const settable = (first: number) => !!saved && !saved.account && (first === TRY_WAIT || key !== SOFT);
export function shownWait(first: number) {
  const known = [settable(first) ? saved!.wait : undefined, picked(first)].find((w) => w && WAITS.includes(w));
  return known ?? first;
}
/** What was picked here before a reload. */
const picked = (first: number, is?: number) => {
  try {
    if (is) sessionStorage.setItem(pick(first), String(is));
    return Number(sessionStorage.getItem(pick(first)));
  } catch {
    return 0; // a browser that keeps nothing
  }
};
export function chooseWait(secs: number, first: number) {
  chosen = secs;
  picked(first, secs);
  if (settable(first)) save({ wait: secs });
}
/** Whether the account that is about to open takes Falcon-512 as well. Kept as the wait is: a first visitor has no record to write it into yet. It can't be changed later. Only the Orak in this page is offered it: the one on USB has an older firmware. */
let both: boolean | undefined;
export const takesFalcon = () => key === SOFT && !saved?.account && (saved?.falcon ?? both ?? pickedBoth());
const pickedBoth = (is?: boolean) => {
  try {
    if (is !== undefined) sessionStorage.setItem("orak.falcon", is ? "1" : "");
    return !!sessionStorage.getItem("orak.falcon");
  } catch {
    return false; // a browser that keeps nothing
  }
};
export function chooseFalcon(on: boolean) {
  both = on;
  pickedBoth(on);
  if (saved && !saved.account) save({ falcon: on });
  void priceOpening();
}
const keepWait = () => {
  if (!saved!.wait) save({ wait: chosen ?? (key === SOFT ? TRY_WAIT : DAY) });
  if (saved!.falcon === undefined) save({ falcon: takesFalcon() });
  return saved!.wait!;
};

/** as large as a real one and with its first byte, without which the contract takes it for no key: for asking what it costs */
const FALCON_BLANK = new Uint8Array(FALCON512_PK).fill(9, 0, 1);
/** Step one: the Orak makes its keys (you hold "I wrote them") while friendbot funds this page's fee payer. */
export async function makeKeys() {
  begin();
  keepWait();
  funding = friendbot(payer().publicKey());
  funding.catch(() => {}); // reported when open() awaits it
  await state.device!.makeKeys();
  await open();
}

/** The account contract's code, with friends (orak_account.wasm beside it is what older accounts have), and what its constructor gets: this Orak, one signature, 50 XLM a day, and the wait that was picked. */
const code = (falcon = false) =>
  fetch(`/orak/orak_account_${falcon ? "falcon" : "v2"}.wasm`).then(async (r) => {
    if (!r.ok) throw new Error(`the account contract's code did not load (HTTP ${r.status})`);
    return new Uint8Array(await r.arrayBuffer());
  });
const rules = (keys: OrakKeys, wait: number, falcon = false) => [vec([orakVal(orakFor(keys, falcon))]), u32(1), none(), addr(TESTNET.xlmSac), i128(DAILY_LIMIT * 10_000_000n), u64(wait)];

/** Asks the network what an account costs before anyone makes one: keys of the right size are all it needs. */
export async function priceOpening() {
  try {
    const slow = new Promise<never>((_, no) => setTimeout(() => no(new Error("testnet took too long")), 15_000));
    set({ openCost: await Promise.race([slow, deployCost(s, hash(await code(takesFalcon())), rules({ ed: new Uint8Array(32), pq: new Uint8Array(MLDSA65_PK), falcon: FALCON_BLANK }, TRY_WAIT, takesFalcon()))]), tooDear: undefined });
  } catch (e) {
    set({ openCost: null, tooDear: e instanceof FeeTooHighError ? e.message : undefined }); // anything else: opening says it
  }
}

/** Step two: deploy the account contract with this Orak as its only signer, and fund it. Safe to run again. */
export async function open() {
  const keys = state.device?.keys;
  if (!keys) return;
  begin();
  const wait = keepWait();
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
    const { wasmHash } = await uploadWasm(s, payer(), await code(saved!.falcon)); // already on testnet: uploads only if it has expired
    const d = await deployContract(s, payer(), wasmHash, rules(keys, wait, saved!.falcon), salt, { shown: state.openCost ?? undefined, show: (openCost) => set({ openCost }), ask: askFee, topUp });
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
/** One Orak that must hold for a request, and its slot in the account. */
interface Holder { slot: number; device: Device }
interface Ask { kind: string; title: string; by?: string; contract: string; fn: string; args: xdr.ScVal[]; device: Device; /** the treasury asks these two, one after the other */ team?: Holder[]; account?: string; claim?: Claim; amount?: string; asset?: string; to?: string; of?: [number, number]; expectRefusal?: boolean; keep?: boolean; /** ML-DSA-65 when nothing is said */ pq?: PqScheme }

const askFee: NonNullable<FeeWatch["ask"]> = (xlm, was) =>
  new Promise((done) => set({ feeAsk: { xlm, was, answer: (yes) => (set({ feeAsk: undefined }), done(yes)) } }));
const topUp = (toppingUp: boolean) => set({ toppingUp });
const fee: FeeWatch = { show: (cost) => setRun({ cost }), ask: askFee, topUp };
const busy = () => !!state.run && ["asking", "review", "signed", "sent"].includes(state.run.phase);

async function ask(a: Ask): Promise<TxRecord | null> {
  if (busy()) throw new Error("the Orak is busy with another request");
  const holders = a.team ?? [{ slot: 0, device: a.device }], account = a.account ?? saved!.account!;
  if (holders.some((h) => h.device.away)) throw new Error("Wake your phone first.");
  if (holders.some((h) => h.device.locked)) throw new Error("Type your PIN on the Orak first.");
  set({ run: { kind: a.kind, title: a.title, phase: "asking", amount: a.amount, asset: a.asset, to: a.to, of: a.of, pq: a.pq, on: a.team && holders[0].slot } });
  for (const h of holders) await h.device.dismiss();
  const read: { by?: Device } = {}; // the Orak that read it last
  const sign: AuthSigner = orakSigner(
    holders.map(({ slot, device }, i) => ({
      slot,
      link: device.link,
      keys: device.keys!,
      claim: a.claim,
      pq: a.pq,
      waitMs: 9 * 60_000, // the authorization itself expires after about ten minutes
      onReview: (review) => {
        setRun({ phase: "review", review, ...(a.team && { on: slot }) });
        read.by = device;
      },
      onSigned: (x) => {
        if (a.team) setRun({ signedBy: [...(state.run?.signedBy ?? []), slot] });
        if (i < holders.length - 1) return; // the next Orak's turn
        setRun({ phase: "signed", halves: { ed: true, pq: true }, ...(!a.team && { made: { ed: x.ed, pq: x.pq } }), signMs: x.signMs });
        if (a.keep) save({ last: { ed: toB64(x.ed), pq: toB64(x.pq), amount: a.amount ?? "" } });
      },
    })),
  );
  const go = a.expectRefusal ? submitRefused : invokeAuthorized;
  try {
    const out = await go(s, { payer: payer(), account, contract: a.contract, fn: a.fn, args: a.args, sign, fee, onSent: (h) => setRun({ phase: "sent", tx: { hash: h, explorer: txUrl(h) } }) });
    return finish({ ...a, shot: read.by?.shot() }, out);
  } catch (e) {
    for (const h of holders) h.device.drop();
    const stopped = e instanceof OrakError && (e.kind === "rejected" || e.kind === "refused");
    failed(e, stopped ? "stopped" : "error");
    if (stopped) log({ kind: a.kind, what: a.title, by: a.by ?? "your Orak", result: "stopped", why: state.run?.review?.mismatch ? "the Orak would not sign" : "rejected on the Orak", shot: read.by?.shot() });
    return null;
  }
}

function finish(a: { kind: string; title: string; by?: string; shot?: string }, out: InvokeOutcome): TxRecord | null {
  const tx = out.tx && ref(out.tx);
  if (out.tx?.status === "SUCCESS") {
    setRun({ phase: "landed", tx, instructions: out.simulation.instructions });
    log({ kind: a.kind, what: a.title, by: a.by ?? "your Orak", result: "landed", tx, shot: a.shot });
    void refresh();
    dispatchEvent(new Event(MOVED));
    return out.tx;
  }
  setRun({ phase: "refused", tx, error: out.simulation.error });
  log({ kind: a.kind, what: a.title, by: a.by ?? "your Orak", result: "refused", tx, why: why(out.simulation.error), shot: a.shot });
  return null;
}

/** Another site asks for this account's approval of one call (/sign). The Orak reads it and a person holds; the site gets the two signatures
 *  and sends the payment itself, so nothing here claims to know what became of it. */
export async function approveFor(site: string, preimage: Uint8Array): Promise<string> {
  const device = state.device;
  if (busy()) throw new Error("the Orak is busy with another request");
  if (!saved?.account || !device?.keys) throw new Error("There is no account here yet.");
  set({ run: { kind: "site", title: site, phase: "asking" } });
  await device.dismiss();
  const sign = orakSigner([{
    slot: 0, link: device.link, keys: device.keys, waitMs: 9 * 60_000,
    onReview: (review) => setRun({ phase: "review", review, amount: review.amount, asset: review.asset, to: review.to }),
    onSigned: (x) => setRun({ phase: "signed", halves: { ed: true, pq: true }, signMs: x.signMs }),
  }]);
  try {
    return (await sign({ preimage, payload: payloadOf(preimage) } as AuthRequest)).toXdr("base64");
  } catch (e) {
    device.drop();
    failed(e, e instanceof OrakError && (e.kind === "rejected" || e.kind === "refused") ? "stopped" : "error");
    throw e;
  }
}

const transfer = (to: string, amount: string) => ({
  contract: TESTNET.xlmSac,
  fn: "transfer",
  args: [addr(saved!.account!), addr(to), i128(stroops(amount))],
  amount,
  to,
});

/** A payment. A shop that wants USDC from an account without any takes a swap first, so two approvals. */
export async function pay(to: string, amount: string, label?: string, asset: "XLM" | "USDC" = "XLM", two?: number[], pq?: PqScheme): Promise<TxRecord | null> {
  if (busy()) throw new Error("the Orak is busy with another request");
  const account = two ? saved!.treasury! : saved!.account!, team = two?.map((slot) => ({ slot, device: oraks()[slot]! }));
  const steps = await stepsFor(s, account, to, amount, asset, label);
  let tx: TxRecord | null = null;
  for (const [i, x] of steps.entries()) {
    tx = await ask({ ...x, pq, account, team, device: state.device!, by: two && `Oraks ${two.map((n) => n + 1).join(" and ")}`, keep: !two && !pq && x.kind === "pay" && asset === "XLM", of: steps.length > 1 ? [i + 1, steps.length] : undefined });
    if (!tx) return null;
  }
  return tx;
}
/** What a payment in USDC takes from this account in XLM. Nothing, when it has the USDC. */
export async function price(to: string, amount: string, asset: "XLM" | "USDC", from = saved!.account!): Promise<number | undefined> {
  const [first] = await stepsFor(s, from, to, amount, asset);
  return first.kind === "swap" ? Number(first.amount) : undefined;
}

// ------------------------------------------------------------------ an old account moves in
/** An old account with one ordinary key, and what of it moves. `sample`: a new faucet account whose key only this page has, until it is closed. */
export interface Old { sample: boolean; move: Move; sign: TxSigner }
/** Asks Freighter for its account, or makes a sample one, and reads what can move into this account. Nothing is signed. */
export async function findOld(sample: boolean): Promise<Old> {
  let from: string, sign: TxSigner;
  try {
    if (sample) {
      const key = await sampleAccount(s);
      [from, sign] = [key.publicKey(), keySigner(key)];
    } else {
      const { askFreighter, freighterSigner } = await import("./freighter");
      sign = freighterSigner((from = await askFreighter()));
    }
    return { sample, sign, move: await planMove(s, from, saved!.account!) };
  } catch (e) {
    throw new Error(readable(e));
  }
}
export const lookAgain = async (old: Old): Promise<Old> => ({ ...old, move: await planMove(s, old.move.from, saved!.account!) });

/** The old key approves it once and pays its fee. The Orak has no part in it: receiving takes no approval. Never another amount than `old` shows. */
export async function moveIn(old: Old): Promise<boolean> {
  if (busy()) return false;
  const amount = (Number(old.move.amount) / 1e7).toLocaleString("en-US", { maximumFractionDigits: 7 });
  set({ run: { kind: "move", title: `${amount} XLM moved in from ${old.sample ? "a sample" : "your"} old account`, phase: "asking", amount, asset: "XLM" } });
  try {
    const m = await planMove(s, old.move.from, saved!.account!, old.move.amount); // the page may have been open for long
    const rec = await sendMove(s, m, old.sign, (h) => setRun({ phase: "sent", tx: { hash: h, explorer: txUrl(h) } })), tx = ref(rec);
    if (rec.status !== "SUCCESS") return setRun({ phase: "error", tx, error: `${rec.ranShort ? "The network fee rose." : "Testnet refused it."} Nothing moved.` }), false;
    setRun({ phase: "landed", tx, stays: Number(m.stays + m.fee) / 1e7 - (tx.fee ?? 0) });
    log({ kind: "move", what: state.run!.title, by: "the old key", result: "landed", tx });
    void refresh();
    dispatchEvent(new Event(MOVED));
    return true;
  } catch (e) {
    failed(e, e instanceof NotApprovedError ? "stopped" : "error");
    return false;
  }
}

export const clearRun = () => !busy() && set({ run: null });

// ------------------------------------------------------------------ an agent's allowance
/** This browser's own agent. Its key is software by design: all it can ever spend is what the Orak allowed. */
const agentSecret = () => {
  if (!saved!.agent) save({ agent: toB64(crypto.getRandomValues(new Uint8Array(32))) });
  return fromB64(saved!.agent!);
};
/** Is this the key an account lists, in hex? */
export const agentIs = (hex: string) => toHex(Keypair.fromRawEd25519Seed(agentSecret() as never).rawPublicKey()) === hex;
export const agentAddress = () => Keypair.fromRawEd25519Seed(agentSecret() as never).publicKey();

export const setAllowance = async (a: AllowanceAsk) => {
  if (busy()) throw new Error("the Orak is busy with another request");
  const steps = await allowanceSteps(s, saved!.account!, a);
  let tx: TxRecord | null = null;
  for (const [i, x] of steps.entries()) if (!(tx = await ask({ ...x, device: state.device!, of: steps.length > 1 ? [i + 1, steps.length] : undefined }))) return null;
  return tx;
};
export const removeAllowance = () => ask({ ...noAllowanceStep(saved!.account!), device: state.device! });

/** The agent pays by itself, no Orak in the loop. Over a cap, the account contract refuses it, on chain. */
export async function agentPay(to: string, amount: string, asset: string, label?: string) {
  if (busy()) throw new Error("the Orak is busy with another request");
  const title = `The agent pays ${amount} ${asset}${label ? ` to ${label}` : ""}`, by = "the agent";
  set({ run: { kind: "agent", title, phase: "asking", amount, asset, to } });
  const o = {
    payer: payer(), account: saved!.account!, contract: asset === "USDC" ? TESTNET.usdcSac : TESTNET.xlmSac, fn: "transfer",
    args: [addr(saved!.account!), addr(to), i128(stroops(amount))], sign: agentSigner(agentSecret()), fee,
    onSent: (h: string) => setRun({ phase: "sent", tx: { hash: h, explorer: txUrl(h) } }),
  };
  try {
    const out = await invokeAuthorized(s, o);
    finish({ kind: "agent", title, by }, out.simulation.ok ? out : await submitRefused(s, o));
  } catch (e) {
    failed(e);
  }
}

/** A small payment with the passkey alone: the Orak isn't asked. More than is left of the day's limit is sent all the same, and the account refuses it. */
export async function passPay(to: string, amount: string, label?: string) {
  if (busy()) throw new Error("the Orak is busy with another request");
  const title = `Send ${amount} XLM${label ? ` to ${label}` : ""}, with the passkey`, by = "your passkey";
  set({ run: { kind: "pass", title, phase: "asking", amount, asset: "XLM", to } });
  const o = {
    payer: payer(), account: saved!.account!, contract: TESTNET.xlmSac, fn: "transfer", args: [addr(saved!.account!), addr(to), i128(stroops(amount))],
    sign: passkeySigner(saved!.passkey!), fee, onSent: (h: string) => setRun({ phase: "sent", tx: { hash: h, explorer: txUrl(h) } }),
  };
  try {
    // the page may have been open since yesterday, or another tab has paid: the account says what is left, now
    const left = () => accountInfo(s, o.account).then((info) => (set({ info }), info.dailyLimitXlm - info.spentToday.passkeyXlm));
    finish({ kind: "pass", title, by }, await payWithin(Number(amount), left, () => invokeAuthorized(s, o), () => submitRefused(s, o)));
  } catch (e) {
    failed(e);
  }
}

/** What an agent's tools need from this browser: the account, the agent's own key, and the fee payer. No Orak, and no limit: the contract has that. */
export const agentHands = () => ({ s, account: saved!.account!, key: agentSecret(), payer: payer(), fee: { show: () => {}, ask: askFee, topUp } satisfies FeeWatch });
/** A payment the agent made, or was refused, for the account's own list. */
export const agentPaid = async (what: string, hash: string, landed: boolean) => {
  await refresh();
  log({ kind: "agent", what, by: "the agent", result: landed ? "landed" : "refused", tx: { hash, explorer: txUrl(hash) }, ...(!landed && { why: `the account said ${state.info?.locked ? "Locked" : "OverAgentCap"}` }) });
};

// ------------------------------------------------------------------ the treasury: three Oraks, any two pay
/** Orak 1 is yours; 2 and 3 are software Oraks of their own, each with its own 24 words. After a key swap on your own account the
 *  treasury still knows the Orak it was opened with: while this browser has that one, it signs; once it is gone, 2 and 3 do. */
export const oraks = (): (Device | null)[] => {
  const first = !saved?.first || saved.first === saved.current ? state.device : saved.first === saved.previous ? state.other : null;
  return [first, ...state.crew];
};
const teamRules = (keys: OrakKeys[]) => [vec(keys.map((k) => orakVal(orakFor(k, false)))), u32(2), none(), addr(TESTNET.xlmSac), i128(DAILY_LIMIT * 10_000_000n), u64(DAY)];

/** Asked before anybody makes a key: three keys of the right size are all it needs. */
export async function priceTreasury() {
  try {
    const blank = [0, 1, 2].map(() => ({ ed: new Uint8Array(32), pq: new Uint8Array(MLDSA65_PK) }));
    const xlm = await deployCost(s, hash(await code()), teamRules(blank));
    set({ teamCost: xlm, teamDear: undefined });
  } catch (e) {
    set({ teamCost: null, teamDear: e instanceof FeeTooHighError ? e.message : undefined });
  }
}

/** Orak 2 or 3 boots empty and makes its own 24 words. */
export async function makeCrew(i: 0 | 1) {
  state.crew[i]?.stop();
  forgetDevice(flashName(CREW[i]));
  const d = await SoftDevice.start(flash(CREW[i]));
  set({ crew: state.crew.map((x, n) => (n === i ? d : x)) as State["crew"] });
  await d.makeKeys();
  set({}); // the device object now has keys
}

/** Opens the treasury with the three public keys. The page's fee payer pays; no Orak has to sign for that. */
export async function openTreasury() {
  if (busy()) throw new Error("the Orak is busy with another request");
  const title = "Opened the treasury: three Oraks, any two pay";
  set({ run: { kind: "treasury", title, phase: "asking" } });
  try {
    const salt = crypto.getRandomValues(new Uint8Array(32)), { wasmHash } = await uploadWasm(s, payer(), await code());
    const d = await deployContract(s, payer(), wasmHash, teamRules(oraks().map((x) => x!.keys!)), salt, { ...fee, shown: state.teamCost ?? undefined });
    save({ treasury: d.contractId, first: saved!.current });
    set({ treasury: d.contractId });
    setRun({ phase: "landed", tx: ref(d.tx) });
    log({ kind: "treasury", what: title, by: "fee payer", result: "landed", tx: ref(d.tx) });
    await refresh();
  } catch (e) {
    failed(e);
  }
}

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

/** A real Orak's key is out of any page's reach. */
export const canSteal = () => saved?.current !== "usb";
/** The page reads the software Orak's storage, so it can really take the ed25519 half: the quantum-computer case. A PIN keeps
 *  it out: what is stored then is encrypted. */
const stolen = () => {
  if (!canSteal()) throw new Error("Its key is in the phone. This page can’t reach it.");
  const entropy = readKeys(flash(saved!.current).load());
  if (!entropy) throw new Error("Your PIN kept this page out. Remove it to try.");
  return ed25519FromEntropy(entropy);
};

export const attackStolenKey = async () => {
  const secret = stolen(), sign = ed25519OnlySigner(0, secret);
  return forge("steal", "The attacker signs 5,000 XLM with your real ed25519 key", "5000", { ed: true, pq: false }, (req) => (setRun({ made: { ed: ed25519Half(req.payload, secret), pq: null } }), sign(req)));
};

export const attackFakePq = async () => {
  const secret = stolen();
  return forge("fake", "The attacker adds a made-up ML-DSA-65 signature", "5000", { ed: true, pq: false }, async (req) => {
    const made = { ed: ed25519Half(req.payload, secret), pq: crypto.getRandomValues(new Uint8Array(3309)) };
    setRun({ made });
    return proofOrak([{ device: 0, ...made }]);
  });
};

export const hasLast = () => !!saved?.last;
export const attackReplay = () => {
  const last = saved?.last;
  if (!last) return;
  return forge("replay", `The attacker reuses your last approval for 5,000 XLM`, "5000", { ed: false, pq: false }, async () => {
    const made = { ed: fromB64(last.ed), pq: fromB64(last.pq) };
    setRun({ made });
    return proofOrak([{ device: 0, ...made }]);
  });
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
  if (saved!.previous === name) forgetDevice(flashName(name));
  if (state.other !== usb) state.other?.stop();
  save({ previous: undefined, otherIs: "new" });
  forgetDevice(flashName(name));
  const other = await SoftDevice.start(flash(name));
  other.onRestored = () => (save({ previous: name }), set({}));
  set({ other, otherIs: "new", run: null });
  await other.makeKeys();
  save({ previous: name });
  set({}); // the device object now has keys
}

/** Says before anybody starts a key swap whether this account's payer can pay for it: keys of the right size are all it needs. */
export async function priceSwap() {
  try {
    const next = orakVal(orakFor({ ed: new Uint8Array(32), pq: new Uint8Array(MLDSA65_PK), falcon: FALCON_BLANK }, !!state.info?.falcon));
    await canPay(s, { payer: payer(), account: saved!.account!, contract: saved!.account!, fn: "propose_rotation", args: [u32(0), next] });
    set({ swapDear: undefined });
  } catch (e) {
    set({ swapDear: e instanceof FeeTooHighError ? e.message : undefined }); // anything else: asking for the swap says it
  }
}

export async function proposeSwap(by: "orak" | "passkey") {
  const next = orakFor(state.other!.keys!, !!state.info?.falcon);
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

// ------------------------------------------------------------------ friends who can lock it and bring it back
/** Three friends to try it with: ordinary testnet accounts from the faucet, whose keys this page makes and keeps. */
export async function testFriends(): Promise<Friend[]> {
  try {
    return await Promise.all(["Mia", "Sam", "Dad"].map(async (name) => {
      const k = await sampleAccount(s);
      return { name, address: k.publicKey(), secret: k.secret() };
    }));
  } catch (e) {
    throw new Error(readable(e));
  }
}
/** The whole list at once, on the Orak: its screen shows every address. Names stay here. */
export async function pickFriends(who: Friend[], need: number) {
  const id = saved!.account!;
  if (who.length) keepFriends(id, who);
  return ask({ ...setFriends(id, who.map((f) => f.address), need), kind: "friends", title: who.length ? "Set who can bring it back" : "Remove all friends", device: state.device! });
}
export const unlockIt = () => ask({ ...unlock(saved!.account!), kind: "unlock", title: "Unlock the account", device: state.device! });

/** What a friend signs with: a test key that this page made, Freighter, or the Orak account in this browser. */
export type Hand = "test" | "wallet" | "orak";
export const handOf = (account: string, friend: string): Hand => (testFriend(account, friend) ? "test" : friend === saved?.account ? "orak" : "wallet");
/** A friend locks somebody's account or says yes to its new Orak. The friend's own key signs, and the friend's account pays the fee. */
export async function help(account: string, friend: string, name: string, kind: "flock" | "yes", c: Call): Promise<boolean> {
  const title = kind === "flock" ? "Lock the account" : "Bring the account back", hand = handOf(account, friend);
  if (hand === "orak") return !!(await ask({ ...c, kind, title, device: state.device! }));
  if (busy()) return false;
  set({ run: { kind, title, phase: "asking" } });
  try {
    let sign: TxSigner;
    if (hand === "test") sign = keySigner(Keypair.fromSecret(testFriend(account, friend)!.secret!));
    else {
      const { askFreighter, freighterSigner } = await import("./freighter");
      if ((await askFreighter()) !== friend) throw new Error("Freighter is on another account.");
      sign = freighterSigner(friend);
    }
    const rec = await friendSends(s, friend, c, sign, (h) => setRun({ phase: "sent", tx: { hash: h, explorer: txUrl(h) } })), tx = ref(rec);
    if (rec.status !== "SUCCESS") return setRun({ phase: "error", tx, error: "The network refused it. Nothing changed." }), false;
    setRun({ phase: "landed", tx });
    if (saved?.account === account) log({ kind, what: `${name}: ${title}`, by: name, result: "landed", tx });
    void refresh();
    dispatchEvent(new Event(MOVED));
    return true;
  } catch (e) {
    if (/Contract, #/.test((e as Error).message)) setRun({ phase: "refused", error: (e as Error).message }), void refresh();
    else failed(e, e instanceof NotApprovedError ? "stopped" : "error");
    return false;
  }
}

/** This browser has a new Orak for an account whose Orak is gone, and asks that account's friends for it. */
export async function lostOne(account: string) {
  try {
    const info = await accountInfo(s, account);
    if (!info.friends?.who.length) throw new Error("That account has no friends.");
  } catch (e) {
    throw new Error(/MissingValue|non-existent|not found|does not exist/i.test((e as Error).message) ? "That isn’t an Orak account." : readable(e));
  }
  begin();
  save({ lost: account });
  funding = friendbot(payer().publicKey()); // whoever finishes the swap pays its fee
  funding.catch(() => {});
  set({ lost: account });
  await Promise.all([state.device!.keys ? undefined : state.device!.makeKeys(), refresh()]);
  set({}); // the device object now has keys
}
/** The old Orak was only under the sofa: the new one goes, before anybody was asked for it. */
export function foundIt() {
  if (state.otherIs !== "new") return;
  if (state.other !== usb) state.other?.stop();
  if (saved!.previous && saved!.previous !== "usb") forgetDevice(flashName(saved!.previous));
  save({ previous: undefined, otherIs: undefined });
  set({ other: null, otherIs: undefined, run: null });
}
export const giveUp = () => (save({ lost: undefined }), set({ lost: undefined, info: null }));

/** Anyone may finish a swap once the timelock has passed; here the page's fee payer does. */
export async function finishSwap() {
  if (busy()) return;
  const mine = saved!.account, id = mine ?? saved!.lost!;
  const title = "Finish the key swap";
  set({ run: { kind: "finish", title, phase: "asking" } });
  try {
    // anybody may finish any swap, so this page never does it for an Orak that isn't the one it has here
    const next = (mine ? state.other : state.device)?.keys, { rotation, falcon } = await accountInfo(s, id);
    if (rotation && (!next || rotation.orak !== toHex(orakHash(rotation.slot, orakFor(next, falcon))))) throw new Error("Another Orak wants in, not yours.");
    // the ledger's clock decides, not this computer's: ask until the account agrees
    for (let i = 0; ; i++) {
      try {
        await viewAs(s, id, "finish_rotation");
        break;
      } catch (e) {
        if (/#17/.test((e as Error).message)) throw new Error("A friend locked it. Unlock it with the Orak.");
        if (i > 20 || !/#14|TimelockActive|Contract/.test((e as Error).message)) throw e;
        await new Promise((r) => setTimeout(r, 2500));
      }
    }
    const tx = await submitSimple(s, payer(), Operation.invokeContractFunction({ contract: id, function: "finish_rotation", args: [] }), fee);
    if (tx.status !== "SUCCESS") throw new Error(`the swap did not finish: ${tx.hash}`);
    if (mine) {
      const [now, before] = [saved!.previous!, saved!.current];
      save({ current: now, previous: before, otherIs: "old", last: undefined });
      set({ device: state.other, other: state.device, otherIs: "old" });
    } else {
      save({ account: id, lost: undefined, opened: {} });
      set({ account: id, lost: undefined });
    }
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

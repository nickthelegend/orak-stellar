// The recorded testnet runs (demos/results, copied at build time by scripts/sync-web-data.mjs). Real hashes only.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import phoneJson from "./data/phone.json";
import runsJson from "./data/runs.json";

/** Measured on the real phone by `pnpm phone`. Empty until it has been plugged in. */
export const PHONE: { sign?: { runs: number; p50: number; p99: number; max: number }; pay?: { signMs: number; paid: { explorer: string } } } = phoneJson;

export interface Tx {
  hash: string;
  status: "SUCCESS" | "FAILED";
  ledger?: number;
  explorer: string;
  horizon: string;
  instructions?: number;
  feeCharged?: string;
  horizonChecked?: { successful: boolean; ledger: number; createdAt: string; feeCharged: string; operationCount: number };
}
export interface Step {
  what: string;
  signer: string;
  expected: "accepted" | "refused";
  tx?: Tx;
  simulation?: { ok: boolean; error?: string; instructions?: number };
  device?: any;
  screenshots?: string[];
  note?: string;
}
export interface Run { id: string; title: string; ranAt: string; network: string; account?: string; steps: Step[]; passed: boolean }

export const RUNS = (runsJson as unknown as Run[]).filter((r) => Array.isArray(r.steps));
export const DEMOS = RUNS.filter((r) => !/^[08]-/.test(r.id)); // 0 is the setup, 8 the cost table, made from the others
export const SETUP = RUNS.find((r) => r.id === "0-setup");
export const ALL_STEPS = RUNS.flatMap((r) => r.steps.map((s) => ({ ...s, run: r })));
export const TXS = ALL_STEPS.filter((s) => s.tx);
export const isOrak = (s: Step) => /QEMU|WebAssembly|physical Orak/.test(s.signer);
export const signerKind = (s: Step) =>
  /QEMU/.test(s.signer) ? "Espressif QEMU" : /in a browser/.test(s.signer) ? "Orak in a browser" : /WebAssembly/.test(s.signer) ? "Software Orak" : /physical Orak/.test(s.signer) ? "Orak device" : /passkey/i.test(s.signer) ? "Passkey" : /agent/i.test(s.signer) ? "Agent key" : /stranger/i.test(s.signer) ? "A stranger" : /friend/i.test(s.signer) ? "A friend" : /attacker/i.test(s.signer) ? "Attacker" : "Fee payer";

/** The runs in a few words each, for lists. Anything new shows in full until it is named here. */
const NAMES: Record<string, [string, string[]]> = {
  "0-setup": ["Setup", ["Contract uploaded", "Vault opened", "2,000 XLM in", "Agent allowance", "Treasury opened", "1,000 XLM in"]],
  "1-hacked-laptop": ["Hacked laptop", ["500 XLM, one key", "500 XLM, forged key", "25 XLM to Alice"]],
  "2-address-swap": ["Swapped address", ["20 XLM to a thief", "20 XLM to Alice"]],
  "3-daily-limit": ["Daily limit", ["Passkey, 20 XLM", "Passkey, 40 XLM", "Orak, 40 XLM"]],
  "4-agent-allowance": ["AI agent", ["4 XLM to the shop", "6 XLM, over its cap", "1 XLM to a stranger", "4 XLM to the shop", "1 XLM, day used up", "6 XLM, with the Orak"]],
  "5-restore-rotate": ["Lost Orak", ["10 XLM, restored", "Test account", "50 XLM in", "Thief asks to swap", "Owner cancels", "Owner asks to swap", "Too early", "Swapped", "5 XLM, new Orak", "5 XLM, old Orak"]],
  "6-two-of-three": ["Treasury", ["100 XLM, one Orak", "100 XLM, two Oraks"]],
  "7-sep7-merchant": ["Shop order", ["7.5 XLM, two coffees"]],
  "9-browser-orak": ["Browser", ["Account opened", "10,000 XLM in", "25 XLM to Alice", "Swapped address", "Stolen key", "Forged key", "Replay", "Lie", "Passkey added", "Asks to swap", "Cancelled", "Asks again", "New Orak in", "5 XLM, old Orak", "5 XLM, new Orak", "10 XLM to Alice"]],
  "10-friends": ["Trusted friends", ["Contract uploaded", "Account opened", "Passkey added", "Three friends set", "Passkey, 5 XLM", "Stranger tries to lock", "Mia locks it", "Passkey, locked out", "Orak, 25 XLM", "Mia says yes", "Mia, twice", "Sam says yes", "Old Orak cancels", "Dad, too late", "Dad says yes", "Mia says yes", "Too early", "New Orak in", "5 XLM, old Orak", "Unlocked", "5 XLM, new Orak", "Passkey, 5 XLM"]],
};
export const nameOf = (r: Run) => NAMES[r.id]?.[0] ?? r.title;
export const stepName = (r: Run, i: number) => NAMES[r.id]?.[1][i] ?? r.steps[i].what;
/** What became of a step: on the ledger, refused there, or never sent at all. */
export const ended = (s: Step): "landed" | "refused" | "never" => (s.tx ? (s.tx.status === "SUCCESS" ? "landed" : "refused") : "never");

const SHOWED: [RegExp, string][] = [[/signed/, "Signed"], [/rejected/, "Rejected"], [/swapped|wont-sign/, "Won’t sign"], [/home/, "Restored"], [/cancel/, "Cancel the swap"], [/passkey/, "Add a passkey"], [/friends/, "Set the friends"], [/unlocks/, "Unlock"], [/10-/, "Review"]];
/** Every picture of its screen the runs kept, in order. */
export const SCREENS = RUNS.flatMap((r) => r.steps.flatMap((s, i) => (s.screenshots ?? []).map((file) => ({ file, what: s.what, name: SHOWED.find(([re]) => re.test(file.split("/").pop()!))?.[1] ?? stepName(r, i) }))));

export const STATS = {
  txs: TXS.length,
  refusedOnChain: TXS.filter((s) => s.tx!.status === "FAILED").length,
  orakApprovals: TXS.filter((s) => isOrak(s) && s.tx!.status === "SUCCESS").length,
  demosPassed: DEMOS.filter((r) => r.passed).length,
  demos: DEMOS.length,
  vault: SETUP?.account,
  lastRun: RUNS.map((r) => r.ranAt).sort().pop(),
};
export const shortHash = (h: string) => `${h.slice(0, 6)}…${h.slice(-4)}`;
export const shortAddr = (a: string) => (a && a.length > 12 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a);
export const fmtXlm = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 7 });
/** What is left to spend: four decimals at most and never rounded up. The exact amount goes into the title. */
export const fmtLeft = (n: number) => fmtXlm(Math.floor(Math.round(n * 1e7) / 1e3) / 1e4);
export const shotUrl = (p: string) => "/device/" + p.split("/").pop();
/** The account's or the host's refusal in plain words; the raw error stays in the element's title. */
export function reason(error: string): string {
  const name = error.match(/Contract, #\d+\)\s*(\w+)/)?.[1];
  if (name) return `The account refused: ${name}`;
  const said = error.match(/^the account said (\w+)/)?.[1];
  if (said) return `The account refused: ${said}`;
  if (/Crypto|Auth|signature check failed/.test(error)) return "The network’s own signature check failed";
  return error.split("|")[0].slice(0, 140);
}
/** Alice's real testnet address, from the recorded payments to her. */
export const ALICE_ADDRESS = (RUNS.find((r) => r.id.startsWith("2-"))?.steps[1]?.device as any)?.[0]?.review?.to as string | undefined;

/** Who approved a recorded transaction, by the kinds the prices differ for. */
export function proofOf(s: Step) {
  if (/passkey/i.test(s.signer)) return /propos|key swap/i.test(s.what) ? "Passkey asks for a swap" : "Passkey";
  if (/agent/i.test(s.signer)) return "AI agent";
  if (/WebAssembly|QEMU/.test(s.signer) && /allowance|passkey|rotation|key swap|friends|unlocks|cancels/i.test(s.what)) return "Orak, new settings";
  if (/WebAssembly|QEMU/.test(s.signer)) return /T1 and T3|two virtual/.test(s.what) ? "Two Oraks" : "Orak";
  return "other";
}
export const med = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : 0);
/** The instructions one Stellar transaction may use. */
export const LIMIT = 100_000_000;
/** What an Orak's payment costs on testnet: the middle one of the recorded fees, in XLM. */
export const FEE = med(TXS.filter((s) => proofOf(s) === "Orak" && s.tx!.status === "SUCCESS").map((s) => Number(s.tx!.horizonChecked?.feeCharged ?? s.tx!.feeCharged ?? 0) / 1e7));
/** Checking one ML-DSA-65 signature in a contract, measured by the contract's own test (spikes/GATE.md). */
export const PQ_CHECK = 2_772_270;

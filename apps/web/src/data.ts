// The recorded testnet runs (demos/results, copied at build time by scripts/sync-web-data.mjs). Real hashes only.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import runsJson from "./data/runs.json";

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
export const DEMOS = RUNS.filter((r) => /^[1-79]-/.test(r.id)); // 8 is the cost table, made from the others
export const SETUP = RUNS.find((r) => r.id === "0-setup");
export const ALL_STEPS = RUNS.flatMap((r) => r.steps.map((s) => ({ ...s, run: r })));
export const TXS = ALL_STEPS.filter((s) => s.tx);
export const isOrak = (s: Step) => /QEMU|WebAssembly|physical Orak/.test(s.signer);
export const signerKind = (s: Step) =>
  /QEMU/.test(s.signer) ? "Espressif QEMU" : /WebAssembly/.test(s.signer) ? "Orak in a browser" : /physical Orak/.test(s.signer) ? "Orak device" : /passkey/i.test(s.signer) ? "Passkey" : /agent/i.test(s.signer) ? "Agent key" : /attacker/i.test(s.signer) ? "Attacker" : "Fee payer";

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

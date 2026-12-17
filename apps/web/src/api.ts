// The bridge API (packages/bridge, on 127.0.0.1:7457). The site works without it: it then shows the recorded
// testnet runs and a "Setup required" state for anything live. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useRef, useState } from "react";

export const BRIDGE = (import.meta.env.VITE_BRIDGE as string | undefined) ?? (location.port === "7457" || location.port === "5173" ? "" : "http://127.0.0.1:7457");

export interface Status {
  bridge: string;
  mode: "device" | "qemu";
  network: string;
  signer: null | { kind: "device" | "qemu"; label: string; address: string; pqFingerprint: string };
  account: string | null;
  treasury: string | null;
  payer: string | null;
}
export interface Account {
  id: string;
  explorer: string;
  balanceXlm: number;
  threshold: number;
  oraks: { slot: number; address: string; pqFingerprint: string }[];
  passkey: string | null;
  dailyLimitXlm: number;
  timelockSecs: number;
  spentToday: { day: number; passkeyXlm: number; agentXlm: number };
  agent: null | { key: string; recipients: string[]; perPaymentXlm: number; perDayXlm: number };
  rotation: null | { slot: number; eta: number };
  readAt: string;
}
export interface Activity { tx: string; explorer: string; ledger: number; at: string; from: string; to: string; direction: "in" | "out"; amountXlm: number }
export interface Pending {
  id: string;
  stage: "asking" | "review" | "submitting" | "done" | "rejected" | "error";
  review?: { id: string; title: string; to: string; amount: string; asset: string; network: string; mismatch: boolean; payload: string };
  tx?: { hash: string; status: string; explorer: string; ledger?: number; feeCharged?: string; instructions?: number };
  error?: string;
  signer?: string;
}

export class BridgeError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try {
    r = await fetch(BRIDGE + path, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  } catch {
    throw new BridgeError("The bridge is not running", 0);
  }
  const ct = r.headers.get("content-type") ?? "";
  if (!ct.includes("json")) throw new BridgeError("The bridge is not running", 0);
  const body = await r.json();
  if (!r.ok) throw new BridgeError(body.error ?? `HTTP ${r.status}`, r.status);
  return body as T;
}

export type Load<T> = { state: "loading" } | { state: "ok"; data: T } | { state: "error"; error: BridgeError };

/** Polls a bridge endpoint; every second error shape is kept so pages can draw a designed state. */
export function usePoll<T>(path: string | null, everyMs = 5000): Load<T> {
  const [s, set] = useState<Load<T>>({ state: "loading" });
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    if (!path) return;
    let t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const data = await api<T>(path);
        if (alive.current) set({ state: "ok", data });
      } catch (e) {
        if (alive.current) set({ state: "error", error: e as BridgeError });
      }
      if (alive.current && everyMs > 0) t = setTimeout(tick, everyMs);
    };
    tick();
    return () => {
      alive.current = false;
      clearTimeout(t);
    };
  }, [path, everyMs]);
  return s;
}

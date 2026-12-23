// The bridge API (packages/bridge). `pnpm start` serves this site and the API on one port. The bridge answers only pages on
// this computer, so a copy of the site hosted elsewhere never asks for it: accounts come from the testnet RPC, the
// software Orak signs in the browser, and Stellar's paid page comes through one forward in vercel.json. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useEffect, useRef, useState } from "react";

const env = import.meta.env.VITE_BRIDGE as string | undefined;
export const LOCAL = !!env || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
export const BRIDGE = env ?? (import.meta.env.DEV && location.port !== "5173" ? "http://127.0.0.1:7457" : "");

export interface Status {
  bridge: string;
  mode: "device" | "qemu";
  network: string;
  usb: boolean;
  /** an Orak is plugged in and waits for a person: for its PIN, or for keys */
  waits?: "pin" | "keys";
  signer: null | { kind: "device" | "qemu"; label: string; address: string; pqFingerprint: string };
  account: string | null;
  treasury: string | null;
  payer: string | null;
}
export interface Pending {
  id: string;
  stage: "asking" | "review" | "submitting" | "done" | "rejected" | "error";
  review?: { id: string; title: string; to: string; amount: string; asset: string; /** an allowance: the most in a day */ day?: string; network: string; mismatch: boolean; payload: string };
  tx?: { hash: string; status: string; explorer: string; ledger?: number; feeCharged?: string; instructions?: number };
  error?: string;
  signer?: string;
  cost?: number;
}

export class BridgeError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  if (!LOCAL) throw new BridgeError("The bridge runs on the computer the Orak is plugged into", 0);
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
        if (!LOCAL) return; // nothing to wait for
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

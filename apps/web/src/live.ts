// Live account data, read by this page from the public testnet RPC with the same code the bridge uses. No key, no bridge.
// The Stellar SDK loads only when something here is first read. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useCallback, useEffect, useRef, useState } from "react";
import type { AccountInfo, ActivityRow } from "orak-stellar-sdk/browser";

export type { AccountInfo, ActivityRow };
export type Live<T> = { state: "loading" } | { state: "ok"; data: T } | { state: "error"; error: string };

const sdk = () => import("orak-stellar-sdk/browser");
export const readAccount = async (id: string): Promise<AccountInfo> => {
  const m = await sdk();
  return m.accountInfo(m.server(), id);
};
export const readActivity = async (id: string): Promise<ActivityRow[]> => {
  const m = await sdk();
  return m.accountActivity(m.server(), id);
};

/** The account this browser's software Orak opened on /try, if any. Reads the address only. */
export function browserAccount(): string | undefined {
  try {
    return JSON.parse(localStorage.getItem("orak.soft.account.v1") ?? "{}").account;
  } catch {
    return undefined;
  }
}

/** The treasury it opened with three software Oraks, if any. */
export function browserTreasury(): string | undefined {
  try {
    return JSON.parse(localStorage.getItem("orak.soft.account.v1") ?? "{}").treasury;
  } catch {
    return undefined;
  }
}

/** Sent by this browser's own Orak when a transaction landed: what the page shows of the account is old from then on. */
export const MOVED = "orak:moved";

/** Reads now and then every `everyMs`, and when this browser moved something. Good data stays on screen if a later read fails; the first failure is shown. */
export function useLive<T>(read: (id: string) => Promise<T>, id: string | undefined, everyMs: number): [Live<T>, () => void] {
  const [s, set] = useState<Live<T> & { id?: string }>({ state: "loading" });
  const turn = useRef(0);
  const go = useCallback(async () => {
    if (!id) return;
    const mine = ++turn.current;
    try {
      const data = await read(id);
      if (mine === turn.current) set({ state: "ok", data, id });
    } catch (e) {
      const m = (e as Error).message;
      const error = /Failed to fetch|NetworkError|Load failed/i.test(m) ? "Can’t reach testnet. Check your connection." : m;
      if (mine === turn.current) set((old) => (old.state === "ok" && old.id === id ? old : { state: "error", error, id }));
    }
  }, [read, id]);
  useEffect(() => {
    set((old) => (old.id === id ? old : { state: "loading" }));
    void go();
    const t = setInterval(() => document.visibilityState === "visible" && void go(), everyMs);
    addEventListener(MOVED, go);
    return () => {
      turn.current++;
      clearInterval(t);
      removeEventListener(MOVED, go);
    };
  }, [go, id, everyMs]);
  return [s, go];
}

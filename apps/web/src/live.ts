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

/** What this browser remembers of an Orak: the account it opened, its fee payer, what it did. One such record for the browser
 *  Orak, and one for every real Orak that was plugged in here, by its address. */
export const SOFT = "orak.soft.account.v1";
const AT = "orak.at.v1";
export const usbRecord = (address: string) => `orak.usb.${address}.v1`;
const parse = (k: string) => {
  try {
    return JSON.parse(localStorage.getItem(k) ?? "{}");
  } catch {
    return {};
  }
};
/** The record in use, on every page. */
export const recordInUse = () => localStorage.getItem(AT) ?? SOFT;
export const switchRecord = (key: string) => (key === SOFT ? localStorage.removeItem(AT) : localStorage.setItem(AT, key));
export const readRecord = (key = recordInUse()): any => parse(key);
/** The record a real Orak belongs to: one that it joined by a key swap, or its own. */
export function recordOf(address: string): string {
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)!;
    if (/^orak\.(soft\.account|usb\.G[A-Z2-7]{55})\.v1$/.test(k) && parse(k).usb === address) return k;
  }
  return usbRecord(address);
}

/** The account of the Orak in use, if it opened one here. Reads the address only. */
export const browserAccount = (): string | undefined => readRecord().account;
/** The treasury it opened with two more software Oraks, if any. */
export const browserTreasury = (): string | undefined => readRecord().treasury;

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

// What the extension keeps, on this computer, in its own IndexedDB: public keys, addresses, the last balance, the sites that were allowed, the last asks, and for
// an hour the pairing, as keys that no script can read out. No key in here can spend anything. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import type { RingPass } from "orak-stellar-sdk/browser";

/** The Orak that answers. `practice`: the one in a tab of this browser. `usb`: a real one on a cable. `emulator`: the ESP32 in QEMU, on a cable. */
export interface Orak { kind: "phone" | "practice" | "usb" | "emulator"; address: string; ed: string; pq: string; fingerprint: string; account?: string }
/** A site that may see the account, and may ask. It may never do more than ask. */
export interface Site { origin: string; account: string; at: number }
/** One ask, and what became of it. `signed`: the site has the approval and sends it, or not. `landed`: it is on the ledger, `hash` says where. */
export interface Asked {
  id: string; at: number; site: string; account: string;
  kind?: "pay" | "swap"; amount?: string; asset?: string; to?: string; get?: string; getAsset?: string;
  end: "signed" | "landed" | "lapsed" | "no" | "wont"; why?: string;
  nonce?: string; from?: number; until?: number; hash?: string;
}
export interface Kept {
  orak: Orak; sites: Site[]; asks: Asked[];
  pass: { pass: RingPass; until: number };
  /** the account that belongs to an Orak, by the Orak's address */
  accounts: Record<string, string>;
  /** accounts that Orak's own site says it opened in this browser: tried when an Orak has none here yet */
  offered: string[];
  /** what the account held when testnet last said so */
  held: { account: string; xlm: number; usdc: number };
  /** the tab that has the practice Orak */
  tab: number;
}

const open = () =>
  new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open("orak", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kept");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
async function store<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((ok, no) => {
      const t = db.transaction("kept", mode), r = f(t.objectStore("kept"));
      t.oncomplete = () => ok(r.result);
      t.onabort = t.onerror = () => no(t.error);
    });
  } finally {
    db.close();
  }
}
/** Tells the extension's other pages that something in here changed. */
const news = () => {
  const c = new BroadcastChannel("orak.kept");
  c.postMessage(0);
  c.close();
};
export const onNews = (f: () => void) => {
  const c = new BroadcastChannel("orak.kept");
  c.onmessage = f;
  return () => c.close();
};

export const get = <K extends keyof Kept>(k: K) => store<Kept[K] | undefined>("readonly", (s) => s.get(k));
export async function put<K extends keyof Kept>(k: K, v: Kept[K]) {
  await store("readwrite", (s) => s.put(v, k));
  news();
}
export async function drop(...ks: (keyof Kept)[]) {
  for (const k of ks) await store("readwrite", (s) => s.delete(k));
  news();
}
/** Reads and writes in one transaction: the worker and a window may change the same list at the same moment. */
export async function change<K extends "sites" | "asks">(k: K, f: (was: Kept[K]) => Kept[K]) {
  const db = await open();
  try {
    await new Promise<void>((ok, no) => {
      const t = db.transaction("kept", "readwrite"), s = t.objectStore("kept"), r = s.get(k);
      r.onsuccess = () => s.put(f((r.result as Kept[K] | undefined) ?? ([] as unknown as Kept[K])), k);
      t.oncomplete = () => ok();
      t.onabort = t.onerror = () => no(t.error);
    });
  } finally {
    db.close();
  }
  news();
}

export const LAST = 30;
export const note = (a: Asked) => change("asks", (was) => [a, ...was.filter((x) => x.id !== a.id)].slice(0, LAST));
/** The pairing, if its hour isn't over. */
export async function keptPass(): Promise<RingPass | undefined> {
  const x = await get("pass");
  if (x && x.until > Date.now()) return x.pass;
  if (x) await drop("pass");
}
/** Another Orak, or none: every site has to be allowed anew, because it would see another account. */
export const forget = () => drop("orak", "pass", "sites", "asks", "held", "tab");

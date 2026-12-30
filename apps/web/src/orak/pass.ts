// What a browser keeps so that a laptop and a phone find each other again after a reload: its one-time P-256 pair and the code, as keys
// that no script can read out, in IndexedDB, until the room's hour is over. A session's keys and counters are never in here: every start
// of a page makes a new handshake and gets new ones (packages/sdk/src/ring.ts). Copyright (c) 2026 Nivesh Gajengi. MIT License.
import type { Ring, RingPass } from "orak-stellar-sdk/browser";

const HOUR = 60 * 60_000;
interface Kept { pass: RingPass; until: number }

async function store<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open("orak.ring", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("pass");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
  try {
    return await new Promise<T>((ok, no) => {
      const t = db.transaction("pass", mode), r = f(t.objectStore("pass"));
      t.oncomplete = () => ok(r.result);
      t.onabort = t.onerror = () => no(t.error);
    });
  } finally {
    db.close();
  }
}

export const forgetPass = (id: string) => store("readwrite", (s) => s.delete(id)).catch(() => {});
/** What is kept under `id`, if its hour isn't over. Whatever is older goes, whoever it belonged to. */
export async function keptPass(id: string | null): Promise<RingPass | null> {
  try {
    for (const k of await store("readonly", (s) => s.getAllKeys())) {
      const x = await store<Kept | undefined>("readonly", (s) => s.get(k));
      if (!x || x.until <= Date.now()) await forgetPass(String(k));
    }
    return (id && (await store<Kept | undefined>("readonly", (s) => s.get(id)))?.pass) || null;
  } catch {
    return null; // a private window may have no store: then a reload needs a new code
  }
}
const put = (id: string, pass: RingPass, until: number) => store("readwrite", (s) => s.put({ pass, until } satisfies Kept, id)).then(() => {}, () => {});

/** Keeps this side of `ring` under `id` from now until it is over, and not a minute longer. */
export async function keepPass(id: string, ring: Ring) {
  const { pass } = ring.sealed, save = () => put(id, pass, ring.until || Date.now() + HOUR), forget = () => void forgetPass(id);
  ring.on("fresh", () => void save()); // now it knows the other side's public key
  ring.on("state", (s) => (s === "over" || s === "taken") && forget());
  const end = setTimeout(forget, HOUR);
  ring.on("close", () => clearTimeout(end));
  if (ring.sealed.side === "phone" || pass.other) await save();
}

/** One tab at a time: two that say they are the same side would take each other's messages. The newest one has it. Returns how to stop. */
export function oneTab(name: string, lost: () => void): () => void {
  if (!("BroadcastChannel" in globalThis)) return () => {};
  const tabs = new BroadcastChannel(name);
  tabs.postMessage(0);
  tabs.onmessage = () => (tabs.close(), lost());
  return () => tabs.close();
}

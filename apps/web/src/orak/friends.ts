// The people who can bring an account back, as this browser knows them: a name for each address, and the keys of test friends, which are
// worth nothing. Names stay on this device: the chain gets addresses only. A friend's link has everything after its #, a part that no
// browser sends to any server. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { FALCON512_PK, MLDSA65_PK, fromB64, toB64Url, type OrakKeys } from "orak-stellar-sdk/browser";
import { shortAddr } from "../data";

export interface Friend { name: string; address: string; /** a test friend: its key is in this browser, and is worth nothing */ secret?: string }
const at = (account: string) => `orak.friends.${account}.v1`;
export function knownFriends(account?: string): Friend[] {
  try {
    const all = JSON.parse((account && localStorage.getItem(at(account))) || "[]");
    return Array.isArray(all) ? all : [];
  } catch {
    return [];
  }
}
/** Whoever was known before stays known: an account can go back to an older list, and a link that is out may still be opened. */
export const keepFriends = (account: string, now: Friend[]) =>
  localStorage.setItem(at(account), JSON.stringify([...now, ...knownFriends(account).filter((f) => !now.some((n) => n.address === f.address))].slice(0, 20)));
export const nameOf = (account: string | undefined, address: string) => knownFriends(account).find((f) => f.address === address)?.name || shortAddr(address);
export const testFriend = (account: string, address: string) => knownFriends(account).find((f) => f.address === address && f.secret);

/** What a friend's link says: whose account, which friend, and once an Orak is lost, the new one's keys (public, like any address). */
export interface Asked { account: string; friend: string; name: string; next?: OrakKeys }
export function linkFor(a: Asked): string {
  const q = new URLSearchParams({ a: a.account, f: a.friend, n: a.name });
  if (a.next) q.set("k", toB64Url(new Uint8Array([...a.next.ed, ...a.next.pq, ...(a.next.falcon ?? [])])));
  return `/friend#${q}`;
}
/** Null: somebody lost a part of it on the way. */
export function readLink(hash: string): Asked | null {
  const q = new URLSearchParams(hash.replace(/^#/, "")), account = q.get("a") ?? "", friend = q.get("f") ?? "", k = q.get("k");
  if (!/^C[A-Z2-7]{55}$/.test(account) || !/^[GC][A-Z2-7]{55}$/.test(friend)) return null;
  const name = (q.get("n") ?? "").trim().slice(0, 24);
  if (!k) return { account, friend, name };
  try {
    const b = fromB64(k.replaceAll("-", "+").replaceAll("_", "/"));
    const at = 32 + MLDSA65_PK, next = { ed: b.slice(0, 32), pq: b.slice(32, at) };
    return b.length === at ? { account, friend, name, next } : b.length === at + FALCON512_PK ? { account, friend, name, next: { ...next, falcon: b.slice(at) } } : null;
  } catch {
    return null;
  }
}

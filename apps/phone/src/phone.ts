// What the app tells the page, and what the page may ask of the app (Screens.kt). Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { useSyncExternalStore } from "react";

/** What the Orak read in the bytes. `refused`: why it won't sign them, and then nothing else. Behind the phone's lock there is only the id. */
export interface Ask {
  id: string;
  does?: "send" | "swap" | "allow" | "setting" | "rotate" | "friends" | "help" | "";
  title?: string;
  amount?: string;
  asset?: string;
  to?: string;
  memo?: string;
  get?: string;
  get_asset?: string;
  day?: string;
  agent?: string;
  detail?: string;
  from?: string;
  ledger?: string;
  /** given with an address, and that was compared with the bytes */
  name?: string;
  /** given with nothing to compare */
  calls_itself?: string;
  mismatch?: boolean;
  why?: string;
  /** an account's new friends: every address, with a space between them */
  friends?: string;
  /** a friend's yes: the new Orak's code, and whose account */
  code?: string;
  account?: string;
  refused?: string;
}
export interface Now {
  /** what the phone's bars take, and how large its owner has set the text */
  room: { top: number; bottom: number };
  text: number;
  /** the phone has a screen lock */
  lock: boolean;
  keys?: { address: string; mark: string; held: "chip" | "secure" | "software" };
  line: "" | "none" | "here" | "away" | "offline" | "over" | "taken";
  until: number;
  ask?: Ask;
  end: "" | "signed" | "rejected" | "refused";
  picked: boolean;
  /** Android's own window is asking for a finger, or the keys are at work */
  busy: boolean;
  fault: string;
  /** the phone's lock was removed, and the keys with it */
  gone: boolean;
  made: string;
  /** somebody opened a laptop's link */
  wants: boolean;
  notices: boolean;
  onlyOpen: boolean;
  quiet: boolean;
  version: string;
}
export interface Phone {
  ready(): void;
  make(): void;
  restore(): void;
  lockSettings(): void;
  scan(): void;
  answer(yes: boolean): void;
  hangUp(): void;
  seen(): void;
  pickUp(id: string): void;
  fold(id: string): void;
  lid(id: string, open: boolean): void;
  hold(id: string, on: boolean): void;
  sign(id: string): void;
  reject(id: string): void;
  dismiss(): void;
  tick(ms: number): void;
  notices(): void;
  erase(): void;
  heard(): void;
  backs(on: boolean): void;
}
declare global {
  interface Window {
    Phone: Phone;
    onPhone(now: Now): void;
    onBack(): void;
  }
}

let now: Now | null = null;
const told = new Set<() => void>(), backs: (() => void)[] = [];
window.onPhone = (n) => ((now = n), told.forEach((f) => f()));
window.onBack = () => backs.at(-1)?.();
export const useNow = () => useSyncExternalStore((f) => (told.add(f), () => void told.delete(f)), () => now);

/** The phone's back key does this for as long as it is there. Returns how to end it. */
export function onBack(what: () => void) {
  backs.push(what);
  window.Phone.backs(true);
  return () => {
    backs.splice(backs.indexOf(what), 1);
    window.Phone.backs(backs.length > 0);
  };
}

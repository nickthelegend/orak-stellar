// The desk between the sites and the Orak: who may ask, one ask at a time, and what each side is told. It never answers for a person: a yes
// comes out of the extension's own window or not at all, and whatever ends that window, that site or that line is a no.
// No Chrome in here (worker.ts has that), so all of it is tested. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { LINE, type SiteAsks, type SiteHears } from "orak-stellar-wallet/extension";
import type { Site } from "./db";

type No = Extract<SiteHears, { t: "no" }>;
/** What the window is told, and what it says. */
export type WindowHears = { t: "ask"; ask: OpenAsk } | { t: "gone"; why: "left" | "changed" } | { t: "given" } | { t: "over" };
export type WindowSays = { t: "yes"; answer?: { signed: string } } | { t: "no"; code: No["code"]; message: string } | { t: "still here" };
export interface OpenAsk { id: string; origin: string; q: Extract<SiteAsks, { t: "address" | "entry" | "transaction" }>; at: number }

/** As much of a chrome.runtime.Port as this needs. */
export interface Line<In, Out> {
  name: string;
  sender?: { id?: string; origin?: string; url?: string; frameId?: number; documentLifecycle?: string; tab?: { id?: number; windowId?: number } };
  postMessage(x: Out): void;
  disconnect(): void;
  onMessage: { addListener(f: (x: In) => void): void };
  onDisconnect: { addListener(f: () => void): void };
}
export type SiteLine = Line<unknown, SiteHears>;
export type WindowLine = Line<WindowSays, WindowHears>;

export interface Around {
  version: string;
  /** Orak's own site */
  home: string;
  account(): Promise<string | undefined>;
  sites(): Promise<Site[]>;
  allow(origin: string, account: string): Promise<void>;
  remove(origin: string): Promise<void>;
  offered(accounts: string[]): Promise<void>;
  /** opens the window for this ask; returns how to close it */
  open(ask: OpenAsk, near?: number): Promise<() => void>;
  /** how many asks are open: 0 or 1 */
  count(n: number): void;
}

/** The longest ask there is: a whole transaction with room to spare, in base64. */
const LONGEST = 64 * 1024, WINDOW_MS = 20_000;
const no = (code: No["code"], message: string): No => ({ t: "no", code, message });
export const SAYS = {
  frame: no(-3, "Orak answers no page inside another page."),
  who: no(-3, "Orak answers web pages on https."),
  shape: no(-3, "Orak doesn't know this request."),
  stranger: no(-3, "This site isn't connected to Orak."),
  other: no(-3, "Orak won't sign: another account is in use now. Connect again."),
  busy: no(-1, "Orak is busy with another request. Answer that one, then ask again."),
  changed: no(-3, "The site changed its request. Nothing was signed."),
  shut: no(-4, "Orak's window was closed. Nothing was signed."),
  window: no(-1, "Orak's window didn't open. Nothing was signed."),
} as const;

/** The site, as Chrome says it, or what it is told instead. A page can't write any of this. */
export function siteOf(s: SiteLine["sender"]): { origin: string } | { no: No } {
  if (!s || s.id || !s.tab || !s.origin || !s.url) return { no: SAYS.who };
  if (s.frameId !== 0 || (s.documentLifecycle && s.documentLifecycle !== "active")) return { no: SAYS.frame };
  try {
    const u = new URL(s.origin), here = u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname.endsWith(".localhost");
    if (u.origin !== s.origin || new URL(s.url).origin !== s.origin || !(u.protocol === "https:" || (u.protocol === "http:" && here))) return { no: SAYS.who };
    return { origin: u.origin };
  } catch {
    return { no: SAYS.who };
  }
}

const text = (x: unknown, most = 256): x is string => typeof x === "string" && x.length > 0 && x.length <= most;
const ACCOUNT = /^C[A-Z2-7]{55}$/, B64 = /^[A-Za-z0-9+/]+={0,2}$/;
/** The question, written out anew: known kinds, known fields, nothing else. What the site's own object says later doesn't matter. */
export function question(x: unknown): SiteAsks | null {
  const m = x as Record<string, unknown> | null, network = m?.network;
  if (!m || typeof m !== "object" || (network !== undefined && !text(network))) return null;
  switch (m.t) {
    case "here": return { t: "here" };
    case "leave": return { t: "leave" };
    case "address": return { t: "address", quiet: m.quiet === true };
    case "entry": return text(m.entry, LONGEST) && B64.test(m.entry) && text(m.address) ? { t: "entry", entry: m.entry, address: m.address, network } : null;
    case "transaction": return text(m.xdr, LONGEST) && B64.test(m.xdr) && text(m.address) ? { t: "transaction", xdr: m.xdr, address: m.address, network } : null;
    case "mine": return Array.isArray(m.accounts) && m.accounts.length <= 8 && m.accounts.every((a) => typeof a === "string" && ACCOUNT.test(a)) ? { t: "mine", accounts: [...m.accounts] as string[] } : null;
    default: return null;
  }
}

interface Open { ask: OpenAsk; site: SiteLine; window?: WindowLine; account: string; close?: () => void; late?: ReturnType<typeof setTimeout> }

export class Desk {
  private open?: Open;
  /** the window of the ask before: it may still show how that ended */
  private old?: () => void;
  constructor(private readonly o: Around) {}

  /** A site opened a line. */
  site(line: SiteLine) {
    const who = siteOf(line.sender);
    const tell = (x: SiteHears) => {
      try { line.postMessage(x); } catch { /* the page is gone */ }
    };
    if (line.name !== LINE || "no" in who) return void (tell("no" in who ? who.no : SAYS.shape), line.disconnect());
    let asked = false;
    line.onMessage.addListener((x) => {
      if (asked) return void (this.open?.site === line && this.end(SAYS.changed, { t: "gone", why: "changed" }));
      asked = true;
      const q = question(x);
      if (!q) return tell(SAYS.shape);
      this.hear(line, who.origin, q, tell).catch(() => (this.open?.site === line ? this.end(SAYS.window, { t: "over" }) : tell(SAYS.window)));
    });
    line.onDisconnect.addListener(() => this.open?.site === line && this.end(null, { t: "gone", why: "left" }));
  }

  private async hear(line: SiteLine, origin: string, q: SiteAsks, tell: (x: SiteHears) => void) {
    if (q.t === "here") return tell({ t: "here", version: this.o.version });
    if (q.t === "leave") return await this.o.remove(origin), tell({ t: "done" });
    if (q.t === "mine") return origin === this.o.home ? (await this.o.offered(q.accounts), tell({ t: "done" })) : tell(SAYS.shape);
    const [account, sites] = await Promise.all([this.o.account(), this.o.sites()]), allowed = !!account && sites.some((s) => s.origin === origin && s.account === account);
    if (q.t === "address" && allowed) return tell({ t: "address", address: account! });
    if (q.t === "address" && q.quiet) return tell(SAYS.stranger);
    if (q.t !== "address" && !allowed) return tell(SAYS.stranger);
    if (q.t !== "address" && q.address !== account) return tell(SAYS.other);
    if (this.open) return tell(SAYS.busy); // never in the place of the one that is on the screen
    const ask: OpenAsk = { id: crypto.randomUUID(), origin, q, at: Date.now() }, me: Open = (this.open = { ask, site: line, account: account ?? "" });
    this.o.count(1);
    this.old?.();
    this.old = undefined;
    me.late = setTimeout(() => this.open === me && !me.window && this.end(SAYS.window), WINDOW_MS);
    const close = await this.o.open(ask, line.sender?.tab?.windowId);
    if (this.open === me) me.close = close;
    else close(); // the site left while the window was opening
  }

  /** The extension's own window for an ask opened a line. */
  window(line: WindowLine) {
    const me = this.open;
    if (!me || line.name !== me.ask.id || me.window) return void (line.postMessage({ t: "over" }), line.disconnect());
    me.window = line;
    clearTimeout(me.late);
    line.onMessage.addListener((x) => {
      if (this.open !== me) return;
      if (x.t === "no") this.end(no(x.code, x.message));
      if (x.t === "yes") void this.yes(me, x.answer?.signed);
    });
    line.onDisconnect.addListener(() => {
      me.window = undefined;
      if (this.open === me) this.end(SAYS.shut);
    });
    line.postMessage({ t: "ask", ask: me.ask });
  }

  private async yes(me: Open, signed?: string) {
    const { q, origin } = me.ask;
    if (q.t !== "address") return signed ? this.end({ t: q.t, signed, address: me.account }, { t: "given" }) : this.end(SAYS.window, { t: "over" });
    const account = await this.o.account(); // a new Orak may have been connected in this very window
    if (this.open !== me) return;
    if (!account) return this.end(SAYS.stranger, { t: "over" });
    await this.o.allow(origin, account);
    if (this.open === me) this.end({ t: "address", address: account }, { t: "given" });
  }

  /** It is over: `site` hears this, and the window that. */
  private end(site: SiteHears | null, window?: WindowHears) {
    const me = this.open;
    if (!me) return;
    this.open = undefined;
    clearTimeout(me.late);
    this.o.count(0);
    try { if (site) me.site.postMessage(site); } catch { window = { t: "gone", why: "left" }; }
    try { if (window) me.window?.postMessage(window); } catch { /* the window is gone */ }
    if (me.window) this.old = me.close;
  }
}

// The Orak extension for Chrome, as a web page asks it. Chrome itself carries the question to the extension with this ID and to nobody else, and
// tells the extension which site is asking, so no page can speak for another one and nothing in a page can answer for the extension.
// One line is one question: closing it takes the question back. Copyright (c) 2026 Nivesh Gajengi. MIT License.

/** The ID of the download on our site. The Chrome Web Store gives its copy another one: it goes in here too, once there is one. */
export const EXTENSION_IDS = ["jhpbjiogjkpfengnfkhfamongfppmjff"];
/** The name of the line. Both sides check it. */
export const LINE = "orak-wallet/v1";

/** What a site can ask, one question to a line. */
export type SiteAsks =
  | { t: "here" }
  /** `quiet`: only if this site was allowed before; nothing opens */
  | { t: "address"; quiet?: boolean }
  | { t: "entry"; entry: string; address: string; network?: string }
  | { t: "transaction"; xdr: string; address: string; network?: string }
  /** the site forgets the account, and is forgotten */
  | { t: "leave" }
  /** Orak's own site has opened these accounts in this browser */
  | { t: "mine"; accounts: string[] };
export type SiteHears =
  | { t: "here"; version: string }
  | { t: "address"; address: string }
  | { t: "entry"; signed: string; address: string }
  | { t: "transaction"; signed: string; address: string }
  | { t: "done" }
  | { t: "no"; code: -1 | -2 | -3 | -4; message: string };

interface Port { postMessage(x: unknown): void; disconnect(): void; onMessage: { addListener(f: (x: SiteHears) => void): void }; onDisconnect: { addListener(f: () => void): void } }
interface Runtime { connect(id: string, o: { name: string }): Port; lastError?: { message?: string } }
const runtime = () => (globalThis as { chrome?: { runtime?: Runtime } }).chrome?.runtime;
/** Can this page talk to any extension at all? Known at once, without asking. */
export const canAsk = () => typeof runtime()?.connect === "function";

/** Asks once. `stop` takes the question back. Rejects with Error("gone") when nobody is there, or no longer. */
export function askExtension(id: string, q: SiteAsks, waitMs = 10 * 60_000): { said: Promise<SiteHears>; stop(): void } {
  let port: Port | undefined, stop = () => {};
  const said = new Promise<SiteHears>((done, no) => {
    const end = (f: () => void) => (clearTimeout(late), f(), port?.disconnect());
    const late = setTimeout(() => end(() => no(new Error("late"))), waitMs);
    stop = () => end(() => no(new Error("stopped")));
    try {
      port = runtime()!.connect(id, { name: LINE });
      port.onMessage.addListener((x) => end(() => done(x)));
      port.onDisconnect.addListener(() => (void runtime()?.lastError, clearTimeout(late), no(new Error("gone"))));
      port.postMessage(q);
    } catch {
      clearTimeout(late);
      no(new Error("gone"));
    }
  });
  return { said, stop: () => stop() };
}

/** The extension's ID, if it is in this browser. One that isn't there says so at once; one that sleeps has a second to wake. */
export async function findExtension(ids: readonly string[] = EXTENSION_IDS, waitMs = 1_000): Promise<string | null> {
  if (!canAsk()) return null;
  const there = await Promise.all(ids.map((id) => askExtension(id, { t: "here" }, waitMs).said.then((x) => x.t === "here", () => false)));
  return ids[there.indexOf(true)] ?? null;
}

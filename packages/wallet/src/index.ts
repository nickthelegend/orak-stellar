// An Orak pays in other apps: a module for Stellar Wallets Kit (https://github.com/Creit-Tech/Stellar-Wallets-Kit).
//
// IT SIGNS payments in XLM and USDC, and swaps between the two on Soroswap. IT REFUSES every other call, whole transactions and messages, and
// says why. So it fits a checkout, a tip jar or a page behind x402, and no lending, vaults, other tokens or other exchanges.
//
//   import { OrakModule } from "orak-stellar-wallet";
//   StellarWalletsKit.init({ network, modules: [new FreighterModule(), new OrakModule()] });
//
// The app never sees a key. The module opens Orak's own page in a small window; the Orak that is used there (in that browser, on a phone
// or on USB) reads the call by itself, and a person holds. What comes back is the approval or the reason why not, and nothing else: the app
// sends the transaction, and the Orak's page doesn't. An Orak account is a contract, so it signs authorization entries. No packages.
//
// With the Orak extension in the browser, that is asked instead of the page (extension.ts), and no window of ours opens over the site. It can also
// sign the one approval inside a whole transaction. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { EXTENSION_IDS, askExtension, canAsk, findExtension, type SiteAsks, type SiteHears } from "./extension.js";

export { EXTENSION_IDS, findExtension } from "./extension.js";

export const ORAK_ID = "orak";
const TESTNET = "Test SDF Network ; September 2015";
const CONTRACT = /^C[A-Z2-7]{55}$/, KEPT = "orak:wallet-kit:address";
/** The last message comes and the window closes right after it: so long a closed window may still have said something. */
const GRACE_MS = 1_000;

/** `message` can be shown as it is. SEP-43's codes: -1 something broke, -2 the network did, -3 the Orak won't sign such a request, -4 the person said no. */
export class OrakWalletError extends Error {
  constructor(readonly code: -1 | -2 | -3 | -4, message: string) {
    super(message);
    this.name = "OrakWalletError";
  }
}

/** What the module asks Orak's page, and what that answers. */
export type Asked = { t: "address" } | { t: "entry"; entry: string; address: string };
export type Said = { t: "ready" } | { t: "address"; address: string } | { t: "entry"; signed: string; address: string } | { t: "no"; code: -1 | -3 | -4; message: string };
/** Both carry it, so that nobody takes another script's message for one of these. */
export const TAG = "orak-wallet/v1";

export interface OrakModuleOptions {
  /** where Orak's page is */
  base?: string;
  /** how long a person may take. An approval itself is good for some ten minutes */
  waitMs?: number;
  /** the IDs of the Orak extension to look for; false: always Orak's page */
  extension?: readonly string[] | false;
}
type Opts = { networkPassphrase?: string; address?: string; path?: string };

/** An app that works something out before it asks has used up its click, and the browser opens no window. One more tap opens it. */
function tapped(open: () => Window | null): Promise<Window | null> {
  const d = document.createElement("dialog"), b = document.createElement("button");
  b.textContent = "Open your Orak";
  Object.assign(d.style, { margin: "auto", padding: "28px", border: "0", borderRadius: "20px", background: "#f4f1ea" });
  Object.assign(b.style, { padding: "0 28px", height: "56px", border: "0", borderRadius: "28px", background: "#14231c", color: "#f4f1ea", font: "600 18px system-ui, sans-serif", cursor: "pointer" });
  d.append(b);
  document.body.append(d);
  return new Promise((done) => {
    const end = (w: Window | null) => (d.remove(), done(w));
    b.onclick = () => end(open());
    d.oncancel = () => end(null);
    d.showModal();
  });
}

/** Implements the kit's ModuleInterface (its types aren't needed for that). */
export class OrakModule {
  moduleType = "HOT_WALLET" as never;
  productId = ORAK_ID;
  productName = "Orak";
  productUrl: string;
  productIcon: string;
  private readonly waitMs: number;
  private readonly ids: readonly string[];
  /** the extension, once it was found */
  private there: string | null = null;
  private open?: { stop(e: OrakWalletError): void };

  constructor(o: OrakModuleOptions = {}) {
    this.productUrl = new URL(o.base ?? "https://orak-stellar.vercel.app").origin;
    this.productIcon = `${this.productUrl}/favicon.svg`;
    this.waitMs = o.waitMs ?? 10 * 60_000;
    this.ids = o.extension === false ? [] : (o.extension ?? EXTENSION_IDS);
  }
  /** Is the Orak extension in this browser? What isn't there now may be there the next time. */
  private async extension() {
    return (this.there ??= this.ids.length ? await findExtension(this.ids) : null);
  }

  async isAvailable() {
    if (canAsk()) void this.extension(); // so that it is known by the time somebody clicks
    return typeof window !== "undefined";
  }
  async getNetwork() {
    return { network: "TESTNET", networkPassphrase: TESTNET };
  }

  /** The contract account (C…) of the Orak that is used on its page. Asks each time, so another one can be chosen. */
  async getAddress(o?: { path?: string; skipRequestAccess?: boolean }) {
    const kept = localStorage.getItem(KEPT), ext = canAsk() && (await this.extension());
    if (ext) {
      const x = await this.through(ext, { t: "address", quiet: !!o?.skipRequestAccess });
      if (x.t !== "address" || !CONTRACT.test(x.address)) throw new OrakWalletError(-1, "Orak gave no address.");
      localStorage.setItem(KEPT, x.address);
      return { address: x.address };
    }
    if (o?.skipRequestAccess && kept && CONTRACT.test(kept)) return { address: kept };
    if (o?.skipRequestAccess) throw new OrakWalletError(-3, "Connect an Orak first.");
    const x = await this.ask({ t: "address" });
    if (x.t !== "address" || !CONTRACT.test(x.address)) throw new OrakWalletError(-1, "Orak's page gave no address.");
    localStorage.setItem(KEPT, x.address);
    return { address: x.address };
  }

  /**
   * `authEntry`: a HashIdPreimage for one authorization entry, base64 XDR, as SEP-43 has it. Back comes the ScVal that belongs into that
   * entry's `credentials.signature`, base64 XDR: both signatures, ed25519 and ML-DSA-65, in the account contract's own form. The SDK's
   * `authorizeEntry` puts only plain ed25519 signatures in place; `authorizeContract` (./authorize.ts) does it for this one.
   */
  async signAuthEntry(authEntry: string, o: Opts = {}) {
    if (o.networkPassphrase && o.networkPassphrase !== TESTNET) throw new OrakWalletError(-3, "Orak won't sign: it works on Stellar's testnet only.");
    const address = o.address ?? localStorage.getItem(KEPT) ?? "";
    if (!CONTRACT.test(address)) throw new OrakWalletError(-3, address ? `${address} isn't an Orak account.` : "Connect an Orak first.");
    const ext = canAsk() && (await this.extension());
    if (ext) {
      const x = await this.through(ext, { t: "entry", entry: authEntry, address, network: o.networkPassphrase });
      if (x.t !== "entry" || !x.signed) throw new OrakWalletError(-1, "Orak gave no signature.");
      return { signedAuthEntry: x.signed, signerAddress: x.address };
    }
    const x = await this.ask({ t: "entry", entry: authEntry, address });
    if (x.t !== "entry" || !x.signed) throw new OrakWalletError(-1, "Orak's page gave no signature.");
    return { signedAuthEntry: x.signed, signerAddress: x.address };
  }

  /**
   * A contract can't be the source of a transaction, so on Orak's page there is nothing here that it could sign. The extension takes a transaction
   * that another account sends and in which this account approves one payment or swap: back comes the same transaction with that approval in it and
   * the fee worked out anew. Whoever sends it signs it after that.
   */
  async signTransaction(xdr: string, o: Opts = {}): Promise<{ signedTxXdr: string; signerAddress?: string }> {
    if (o.networkPassphrase && o.networkPassphrase !== TESTNET) throw new OrakWalletError(-3, "Orak won't sign: it works on Stellar's testnet only.");
    const ext = canAsk() && (await this.extension());
    if (ext) {
      const kept = localStorage.getItem(KEPT) ?? "", address = o.address && CONTRACT.test(o.address) ? o.address : kept;
      if (!CONTRACT.test(address)) throw new OrakWalletError(-3, "Connect an Orak first.");
      const x = await this.through(ext, { t: "transaction", xdr, address, network: o.networkPassphrase });
      if (x.t !== "transaction" || !x.signed) throw new OrakWalletError(-1, "Orak gave no signature.");
      return { signedTxXdr: x.signed, signerAddress: x.address };
    }
    throw new OrakWalletError(-3, "Orak won't sign: its account is a contract, and a contract can't send a transaction. Ask with signAuthEntry, and let another account send it.");
  }
  async signMessage(_message: string, _o?: Opts): Promise<{ signedMessage: string; signerAddress?: string }> {
    throw new OrakWalletError(-3, "Orak won't sign: it can't read messages, only payments and swaps.");
  }
  async disconnect() {
    localStorage.removeItem(KEPT);
    this.open?.stop(new OrakWalletError(-4, "The app closed the request."));
    const ext = canAsk() && (await this.extension());
    if (ext) await askExtension(ext, { t: "leave" }, 1_000).said.catch(() => {});
  }

  /** One question to the extension. Unlike a window, it answers one at a time and never lets a new question take an open one's place. */
  private async through(id: string, q: SiteAsks): Promise<SiteHears> {
    const { said, stop } = askExtension(id, q, this.waitMs);
    const me = { stop: (e: OrakWalletError) => ((why = e), stop()) };
    let why: OrakWalletError | undefined;
    this.open = me;
    try {
      const x = await said;
      if (x.t === "no") throw new OrakWalletError(x.code, x.message);
      return x;
    } catch (e) {
      if (e instanceof OrakWalletError) throw e;
      const m = (e as Error).message;
      if (m === "gone") this.there = null; // switched off or removed meanwhile: look again the next time
      throw why ?? new OrakWalletError(-1, m === "late" ? "Nobody answered on the Orak in time." : "The Orak extension stopped. Nothing was signed.");
    } finally {
      if (this.open === me) this.open = undefined;
    }
  }

  /** One window, one question. Only that window, on that address, is listened to; and the question goes to that address and nowhere else. */
  private async ask(q: Asked): Promise<Said> {
    this.open?.stop(new OrakWalletError(-4, "Another request took its place."));
    const base = this.productUrl, open = () => window.open(`${base}/sign`, "orak", "popup,width=480,height=780");
    const w = open() ?? (await tapped(open));
    if (!w) throw new OrakWalletError(-1, "The browser blocked Orak's window. Allow it and try again.");
    return new Promise((done, no) => {
      let shut = 0, came = false;
      const end = (f: () => void) => {
        removeEventListener("message", hear);
        clearInterval(look);
        clearTimeout(late);
        if (this.open === me) this.open = undefined;
        w.close();
        f();
      };
      const hear = (e: MessageEvent) => {
        const x = e.data as (Said & { tag?: string }) | null;
        if (e.source !== w || e.origin !== base || x?.tag !== TAG) return;
        if (x.t === "ready") return (came = true), w.postMessage({ tag: TAG, ...q }, base);
        end(() => (x.t === "no" ? no(new OrakWalletError(x.code, x.message)) : done(x)));
      };
      const me = { stop: (e: OrakWalletError) => end(() => no(e)) }, late = setTimeout(() => me.stop(new OrakWalletError(-1, "Nobody answered on the Orak in time.")), this.waitMs);
      const look = setInterval(() => {
        if (!w.closed) return void (shut = 0);
        shut ||= Date.now();
        // a site can cut itself off from the windows it opens; to it they look closed from the first moment
        if (Date.now() - shut >= GRACE_MS) me.stop(came ? new OrakWalletError(-4, "Orak's window was closed.") : new OrakWalletError(-1, "Orak's window was closed before it answered. If this site sends Cross-Origin-Opener-Policy: same-origin, it has to be same-origin-allow-popups."));
      }, 250);
      this.open = me;
      addEventListener("message", hear);
    });
  }
}

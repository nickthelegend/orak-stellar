// The module when the Orak extension is in the browser: a chrome.runtime that a test holds plays Chrome. That the real one behaves like this is
// checked in a real browser: apps/extension/e2e. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { StrKey } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EXTENSION_IDS, LINE, askExtension, findExtension, type SiteAsks, type SiteHears } from "../src/extension.js";
import { OrakModule } from "../src/index.js";

const ACCOUNT = StrKey.encodeContract(new Uint8Array(32).fill(7)), PUBLIC = "Public Global Stellar Network ; September 2015";

describe("the module with the extension", () => {
  let there: string[], asked: SiteAsks[], shut: number, answer: (q: SiteAsks) => SiteHears | "gone" | null, windows: string[], leave: (() => void)[];
  const store = new Map<string, string>();
  beforeEach(() => {
    there = [EXTENSION_IDS[0]], asked = [], shut = 0, windows = [], leave = [], answer = () => null, store.clear();
    vi.stubGlobal("window", { open: (u: string) => (windows.push(u), null) });
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
    vi.stubGlobal("chrome", { runtime: { connect(id: string, o: { name: string }) {
      expect(o.name).toBe(LINE);
      const hear: ((x: SiteHears) => void)[] = [], gone: (() => void)[] = [];
      leave.push(() => gone.forEach((f) => f()));
      if (!there.includes(id)) queueMicrotask(() => gone.forEach((f) => f()));
      return {
        onMessage: { addListener: (f: (x: SiteHears) => void) => void hear.push(f) }, onDisconnect: { addListener: (f: () => void) => void gone.push(f) },
        disconnect: () => void shut++,
        postMessage(q: SiteAsks) {
          if (!there.includes(id)) return;
          if (q.t !== "here") asked.push(q);
          const x = q.t === "here" ? { t: "here" as const, version: "1.0.0" } : answer(q);
          queueMicrotask(() => (x === "gone" ? gone.forEach((f) => f()) : x && hear.forEach((f) => f(x))));
        },
      };
    } } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("is found by its ID, and isn't when it isn't there", async () => {
    expect(await findExtension()).toBe(EXTENSION_IDS[0]);
    there = [];
    expect(await findExtension()).toBeNull();
    vi.stubGlobal("chrome", undefined);
    expect(await findExtension()).toBeNull();
  });
  it("is asked instead of the page, and no window opens", async () => {
    answer = (q) => (q.t === "address" ? { t: "address", address: ACCOUNT } : { t: "entry", signed: "SIG", address: ACCOUNT });
    const m = new OrakModule();
    expect(await m.getAddress()).toEqual({ address: ACCOUNT });
    expect(await m.signAuthEntry("AAAA")).toEqual({ signedAuthEntry: "SIG", signerAddress: ACCOUNT });
    expect(asked).toEqual([{ t: "address", quiet: false }, { t: "entry", entry: "AAAA", address: ACCOUNT, network: undefined }]);
    expect(windows).toEqual([]);
  });
  it("signs the approval in a whole transaction; without the extension there is nothing to sign", async () => {
    store.set("orak:wallet-kit:address", ACCOUNT);
    answer = () => ({ t: "transaction", signed: "TX", address: ACCOUNT });
    expect(await new OrakModule().signTransaction("AAAA", { address: `G${"A".repeat(55)}` })).toEqual({ signedTxXdr: "TX", signerAddress: ACCOUNT });
    expect(asked[0]).toMatchObject({ t: "transaction", xdr: "AAAA", address: ACCOUNT });
    await expect(new OrakModule({ extension: false }).signTransaction("AAAA")).rejects.toMatchObject({ code: -3 });
  });
  it("refuses mainnet before anybody is asked", async () => {
    store.set("orak:wallet-kit:address", ACCOUNT);
    const m = new OrakModule();
    await expect(m.signTransaction("AAAA", { networkPassphrase: PUBLIC })).rejects.toMatchObject({ code: -3 });
    await expect(m.signAuthEntry("AAAA", { networkPassphrase: PUBLIC })).rejects.toMatchObject({ code: -3 });
    expect(asked).toEqual([]);
  });
  it("hands on a no as it is", async () => {
    answer = () => ({ t: "no", code: -4, message: "Rejected on the Orak." });
    await expect(new OrakModule().getAddress()).rejects.toMatchObject({ code: -4, message: "Rejected on the Orak." });
  });
  it("an answer of another kind is no answer", async () => {
    store.set("orak:wallet-kit:address", ACCOUNT);
    answer = () => ({ t: "address", address: "GABC" });
    await expect(new OrakModule().getAddress()).rejects.toMatchObject({ code: -1 });
    await expect(new OrakModule().signAuthEntry("AAAA")).rejects.toMatchObject({ code: -1 });
  });
  it("switched off in the middle: nothing was signed, and the next ask looks again", async () => {
    store.set("orak:wallet-kit:address", ACCOUNT);
    answer = () => "gone";
    const m = new OrakModule();
    await expect(m.signAuthEntry("AAAA")).rejects.toMatchObject({ code: -1, message: "The Orak extension stopped. Nothing was signed." });
    there = [];
    await expect(m.signAuthEntry("AAAA")).rejects.toBeInstanceOf(Error);
    expect(windows).toHaveLength(1); // Orak's page again
  });
  it("taking a question back shuts its line", async () => {
    const { said, stop } = askExtension(EXTENSION_IDS[0], { t: "address" });
    stop();
    await expect(said).rejects.toThrow("stopped");
    expect(shut).toBe(1);
  });
});

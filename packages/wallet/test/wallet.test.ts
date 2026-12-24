// The module against a window that plays the browser's part: whom it listens to, whom it tells, and what it refuses. Then what a contract
// account answers, put into an entry by the SDK itself. The whole way, page and firmware included, is `pnpm test:browser:wallet`.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Address, Keypair, StrKey, authorizeEntry, buildAuthorizationEntryPreimage, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { TESTNET, proofOrak } from "orak-stellar-sdk/browser";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authorizeContract } from "../src/authorize.js";
import { OrakModule, OrakWalletError, TAG, type Asked } from "../src/index.js";

const BASE = "https://orak.example", ACCOUNT = StrKey.encodeContract(new Uint8Array(32).fill(7)), OTHER = StrKey.encodeContract(new Uint8Array(32).fill(8));

describe("the module", () => {
  let heard: ((e: unknown) => void)[], popup: { closed: boolean; told: [Asked & { tag: string }, string][]; close(): void; postMessage(x: never, to: string): void } | null, at: string;
  const say = (data: unknown, origin = BASE, source: unknown = popup) => [...heard].forEach((f) => f({ data, origin, source }));
  const store = new Map<string, string>();
  beforeEach(() => {
    heard = [], store.clear();
    popup = { closed: false, told: [], close() { this.closed = true; }, postMessage(x, to) { this.told.push([x, to]); } };
    vi.stubGlobal("window", { open: (u: string) => ((at = u), popup) });
    vi.stubGlobal("addEventListener", (_: string, f: (e: unknown) => void) => void heard.push(f));
    vi.stubGlobal("removeEventListener", (_: string, f: (e: unknown) => void) => void (heard = heard.filter((x) => x !== f)));
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());
  const kit = () => new OrakModule({ base: BASE + "/some/page" });

  it("asks once its own window is there, tells nobody else, and closes it", async () => {
    const got = kit().getAddress();
    expect(at).toBe(BASE + "/sign");
    expect(popup!.told).toEqual([]);
    say({ tag: TAG, t: "ready" });
    expect(popup!.told).toEqual([[{ tag: TAG, t: "address" }, BASE]]);
    say({ tag: TAG, t: "address", address: ACCOUNT });
    expect(await got).toEqual({ address: ACCOUNT });
    expect([popup!.closed, heard.length]).toEqual([true, 0]);
  });

  it("listens to no other window, no other address and no other message", async () => {
    const got = kit().getAddress(), lie = { tag: TAG, t: "address", address: OTHER };
    say(lie, BASE, { another: "window" });
    say(lie, "https://orak.example.evil");
    say({ ...lie, tag: "something else" });
    say(null);
    say({ tag: TAG, t: "address", address: ACCOUNT });
    expect(await got).toEqual({ address: ACCOUNT });
  });

  it("hands on what the person said, and says why there is nothing", async () => {
    const m = kit(), no = m.signAuthEntry("AAAA", { address: ACCOUNT });
    say({ tag: TAG, t: "no", code: -4, message: "Rejected on the Orak: Hang up" });
    await expect(no).rejects.toMatchObject({ code: -4, message: "Rejected on the Orak: Hang up" });
    popup!.closed = false;
    const shut = m.getAddress();
    say({ tag: TAG, t: "ready" });
    popup!.closed = true;
    await expect(shut).rejects.toMatchObject({ code: -4 });
  });

  it("tells a site that cut itself off from its windows what to change", async () => {
    popup!.closed = true; // what the browser makes of any window such a site opens
    await expect(kit().getAddress()).rejects.toMatchObject({ code: -1, message: expect.stringContaining("same-origin-allow-popups") });
  });

  it("asks for one more tap when the browser won't open a window", async () => {
    const real = popup, put: { onclick?: () => void; oncancel?: () => void; textContent?: string; gone?: boolean; [k: string]: unknown }[] = [];
    const made = () => (put.push({ style: {}, append() {}, showModal() {}, remove() { this.gone = true; } }), put.at(-1));
    vi.stubGlobal("document", { createElement: made, body: { append() {} } });
    popup = null;
    const got = kit().getAddress();
    expect(put[1].textContent).toBe("Open your Orak");
    popup = real;
    put[1].onclick!();
    await Promise.resolve(), await Promise.resolve(), await Promise.resolve();
    say({ tag: TAG, t: "address", address: ACCOUNT });
    expect(await got).toEqual({ address: ACCOUNT });
    expect(put[0].gone).toBe(true);
    popup = null;
    const no = kit().getAddress();
    put[2].oncancel!();
    await expect(no).rejects.toMatchObject({ code: -1, message: expect.stringContaining("blocked") });
  });

  it("gives the app the Orak's own reason, word for word", async () => {
    const no = kit().signAuthEntry("AAAA", { address: ACCOUNT });
    say({ tag: TAG, t: "no", code: -3, message: "Orak won't sign: it calls deposit" });
    const e = await no.catch((x: Error) => x);
    expect(e).toBeInstanceOf(Error); // an app that only shows e.message shows this
    expect(e).toMatchObject({ code: -3, message: "Orak won't sign: it calls deposit" });
  });

  it("refuses what a contract account can't do, without opening anything", async () => {
    const m = kit();
    at = "";
    for (const f of [() => m.signTransaction("AAAA"), () => m.signMessage("hello"), () => m.signAuthEntry("AAAA"), () => m.signAuthEntry("AAAA", { address: Keypair.random().publicKey() }), () => m.signAuthEntry("AAAA", { address: ACCOUNT, networkPassphrase: "Public Global Stellar Network ; September 2015" }), () => m.getAddress({ skipRequestAccess: true })]) {
      await expect(f()).rejects.toBeInstanceOf(OrakWalletError);
      await expect(f()).rejects.toMatchObject({ code: -3 });
    }
    expect(at).toBe("");
  });

  it("a second question takes the first one's place", async () => {
    const m = kit(), one = m.getAddress(), first = expect(one).rejects.toMatchObject({ code: -4 });
    popup!.closed = false;
    const two = m.getAddress();
    await first;
    say({ tag: TAG, t: "address", address: ACCOUNT });
    expect(await two).toEqual({ address: ACCOUNT });
  });
});

describe("what a contract account answers", () => {
  const entry = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(new xdr.SorobanAddressCredentials({ address: new Address(ACCOUNT).toScAddress(), nonce: 5n as never, signatureExpirationLedger: 0, signature: xdr.ScVal.scvVoid() })),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({ contractAddress: new Address(TESTNET.usdcSac).toScAddress(), functionName: "transfer", args: [new Address(ACCOUNT).toScVal(), new Address(OTHER).toScVal(), nativeToScVal(100_000n, { type: "i128" })] })),
      subInvocations: [],
    }),
  });
  const proof = proofOrak([{ device: 0, ed: new Uint8Array(64).fill(1), pq: new Uint8Array(3309).fill(2) }]);

  it("goes into its entry as it is, over the bytes that the Orak was shown", async () => {
    let shown = "";
    const done = await authorizeContract(entry, async (preimage) => ((shown = preimage.toXdr("base64")), proof.toXdr()) as never, 1234, TESTNET.passphrase);
    const c = (done.credentials as unknown as { address: { signature: xdr.ScVal; signatureExpirationLedger: number } }).address;
    expect(c.signature.toXdr("base64")).toBe(proof.toXdr("base64"));
    expect(c.signatureExpirationLedger).toBe(1234);
    expect(shown).toBe(buildAuthorizationEntryPreimage(entry, 1234, TESTNET.passphrase).toXdr("base64"));
  });

  it("is why the SDK's own way isn't enough", async () => {
    await expect(authorizeEntry(entry, async () => proof.toXdr() as never, 1234, TESTNET.passphrase)).rejects.toThrow(/contract/);
    await expect(authorizeContract(entry, Keypair.random(), 1234, TESTNET.passphrase)).rejects.toThrow("through its wallet");
  });
});

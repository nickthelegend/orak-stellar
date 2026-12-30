// The desk against lines that a test holds: who may ask, what each side hears, and every way in which an ask ends without a yes.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Site } from "../src/db";
import { Desk, SAYS, question, siteOf, type OpenAsk, type SiteLine, type WindowHears, type WindowLine } from "../src/desk";

const ACCOUNT = `C${"A".repeat(55)}`, OTHER = `C${"B".repeat(55)}`, SHOP = "https://shop.example", HOME = "https://orak.example", ENTRY = { t: "entry", entry: "AAAA", address: ACCOUNT };
const settle = () => new Promise((r) => setTimeout(r, 0));

function line<T extends SiteLine | WindowLine>(name: string, sender?: object) {
  const said: any[] = [], hear: ((x: any) => void)[] = [], left: (() => void)[] = [];
  const l = {
    name, sender, said, open: true,
    postMessage(x: unknown) { if (!l.open) throw new Error("closed"); said.push(x); },
    disconnect() { l.open = false; },
    onMessage: { addListener: (f: (x: any) => void) => void hear.push(f) },
    onDisconnect: { addListener: (f: () => void) => void left.push(f) },
    async says(x: unknown) { for (const f of hear) f(x); await settle(); },
    async leaves() { l.open = false; for (const f of left) f(); await settle(); },
  };
  return l as unknown as T & { said: any[]; open: boolean; says(x: unknown): Promise<void>; leaves(): Promise<void> };
}
const from = (origin: string, more: object = {}) => ({ origin, url: `${origin}/pay`, frameId: 0, documentLifecycle: "active", tab: { id: 1, windowId: 9 }, ...more });

let desk: Desk, sites: Site[], account: string | undefined, opened: OpenAsk[], closed: string[], counts: number[], offered: string[][], opens: () => Promise<void>;
beforeEach(() => {
  sites = [{ origin: SHOP, account: ACCOUNT, at: 1 }], account = ACCOUNT, opened = [], closed = [], counts = [], offered = [], opens = async () => {};
  desk = new Desk({
    version: "1.0.0", home: HOME,
    account: async () => account,
    sites: async () => sites,
    allow: async (origin, a) => void (sites = [{ origin, account: a, at: 2 }, ...sites.filter((s) => s.origin !== origin)]),
    remove: async (origin) => void (sites = sites.filter((s) => s.origin !== origin)),
    offered: async (a) => void offered.push(a),
    open: async (ask) => { opened.push(ask); await opens(); return () => void closed.push(ask.id); },
    count: (n) => void counts.push(n),
  });
});
async function asks(q: unknown, origin = SHOP) {
  const l = line<SiteLine>("orak-wallet/v1", from(origin));
  desk.site(l);
  await l.says(q);
  return l;
}
function windowFor(ask: OpenAsk) {
  const w = line<WindowLine>(ask.id);
  desk.window(w);
  return w as typeof w & { said: WindowHears[] };
}

describe("who is heard", () => {
  it.each<[string, object | undefined]>([
    ["nobody", undefined],
    ["another extension", { ...from(SHOP), id: "abcdefgh" }],
    ["a page without a tab", { ...from(SHOP), tab: undefined }],
    ["http", from("http://shop.example")],
    ["a file", from("file://")],
    ["an origin of null, as a sandboxed page has", { ...from(SHOP), origin: "null" }],
    ["an origin that isn't the page's", { ...from(SHOP), url: "https://evil.example/" }],
  ])("not %s", (_, s) => expect(siteOf(s as SiteLine["sender"])).toEqual({ no: SAYS.who }));
  it("not a page inside another page, nor one that isn't on the screen yet", () => {
    expect(siteOf(from(SHOP, { frameId: 3 }) as never)).toEqual({ no: SAYS.frame });
    expect(siteOf(from(SHOP, { documentLifecycle: "prerender" }) as never)).toEqual({ no: SAYS.frame });
  });
  it("https, and this computer's own pages", () => {
    for (const o of [SHOP, "http://localhost:5173", "http://127.0.0.1:8080", "http://orak.localhost:4000"]) expect(siteOf(from(o) as never)).toEqual({ origin: o });
  });
  it("a page inside another page is told no, and its line is shut", () => {
    const l = line<SiteLine>("orak-wallet/v1", from(SHOP, { frameId: 2 }));
    desk.site(l);
    expect([l.said, l.open]).toEqual([[SAYS.frame], false]);
  });
});

describe("the question is written out anew", () => {
  it("takes known kinds and known fields only", () => {
    expect(question({ ...ENTRY, network: "n", extra: 1 })).toEqual({ ...ENTRY, network: "n" });
    expect(question({ t: "address", quiet: "yes" })).toEqual({ t: "address", quiet: false });
    for (const x of [null, 7, "entry", {}, { t: "yes" }, { t: "entry", entry: 7, address: ACCOUNT }, { ...ENTRY, entry: "<b>" }, { ...ENTRY, entry: "A".repeat(70_000) }, { ...ENTRY, network: {} }, { t: "mine", accounts: ["GABC"] }]) expect(question(x)).toBeNull();
  });
});

describe("connecting", () => {
  it("a new site gets the account after a yes in the window, and is kept", async () => {
    const l = await asks({ t: "address" }, "https://new.example"), w = windowFor(opened[0]);
    expect([l.said, w.said]).toEqual([[], [{ t: "ask", ask: opened[0] }]]);
    expect(opened[0]).toMatchObject({ origin: "https://new.example", q: { t: "address" } });
    await w.says({ t: "yes" });
    expect(l.said).toEqual([{ t: "address", address: ACCOUNT }]);
    expect(sites[0]).toMatchObject({ origin: "https://new.example", account: ACCOUNT });
    expect(w.said[1]).toEqual({ t: "given" });
  });
  it("an allowed one gets it at once, with no window", async () => {
    expect((await asks({ t: "address" })).said).toEqual([{ t: "address", address: ACCOUNT }]);
    expect(opened).toEqual([]);
  });
  it("a quiet question opens nothing", async () => {
    expect((await asks({ t: "address", quiet: true }, "https://new.example")).said).toEqual([SAYS.stranger]);
    expect(opened).toEqual([]);
  });
  it("a site that was allowed for another account has to ask again", async () => {
    account = OTHER;
    expect((await asks({ t: "address", quiet: true })).said).toEqual([SAYS.stranger]);
    expect((await asks({ ...ENTRY, address: OTHER })).said).toEqual([SAYS.stranger]);
  });
  it("with no Orak yet, a yes without an account gives nothing", async () => {
    account = undefined;
    const l = await asks({ t: "address" }), w = windowFor(opened[0]);
    await w.says({ t: "yes" });
    expect([l.said, sites.length]).toEqual([[SAYS.stranger], 1]);
  });
  it("leaving takes a site off the list", async () => {
    expect((await asks({ t: "leave" })).said).toEqual([{ t: "done" }]);
    expect(sites).toEqual([]);
  });
  it("only Orak's own site can hand accounts over", async () => {
    expect((await asks({ t: "mine", accounts: [OTHER] })).said).toEqual([SAYS.shape]);
    expect((await asks({ t: "mine", accounts: [OTHER] }, HOME)).said).toEqual([{ t: "done" }]);
    expect(offered).toEqual([[OTHER]]);
  });
});

describe("signing", () => {
  it("needs a site that was allowed, and the account in use", async () => {
    expect((await asks(ENTRY, "https://new.example")).said).toEqual([SAYS.stranger]);
    expect((await asks({ ...ENTRY, address: OTHER })).said).toEqual([SAYS.other]);
    expect(opened).toEqual([]);
  });
  it("hands over what the window says, once", async () => {
    const l = await asks(ENTRY), w = windowFor(opened[0]);
    await w.says({ t: "yes", answer: { signed: "SIG" } });
    await w.says({ t: "yes", answer: { signed: "SIG2" } });
    expect(l.said).toEqual([{ t: "entry", signed: "SIG", address: ACCOUNT }]);
    expect(counts).toEqual([1, 0]);
  });
  it("a yes with nothing signed is no yes", async () => {
    const l = await asks(ENTRY), w = windowFor(opened[0]);
    await w.says({ t: "yes" });
    expect(l.said).toEqual([SAYS.window]);
  });
  it("hands on why not", async () => {
    const l = await asks(ENTRY), w = windowFor(opened[0]);
    await w.says({ t: "no", code: -4, message: "Rejected on the Orak." });
    expect(l.said).toEqual([{ t: "no", code: -4, message: "Rejected on the Orak." }]);
  });
});

describe("never a yes for a site", () => {
  it("the window is closed", async () => {
    const l = await asks(ENTRY), w = windowFor(opened[0]);
    await w.leaves();
    expect(l.said).toEqual([SAYS.shut]);
  });
  it("a second ask while one is open, from any site: the open one stays", async () => {
    const l = await asks(ENTRY), w = windowFor(opened[0]), second = await asks(ENTRY), third = await asks({ t: "address" }, "https://new.example");
    expect([second.said, third.said, opened.length]).toEqual([[SAYS.busy], [SAYS.busy], 1]);
    await w.says({ t: "yes", answer: { signed: "SIG" } });
    expect(l.said).toEqual([{ t: "entry", signed: "SIG", address: ACCOUNT }]);
  });
  it("the site changes its ask after it was shown", async () => {
    const l = await asks(ENTRY), w = windowFor(opened[0]);
    await l.says({ ...ENTRY, entry: "BBBB" });
    await w.says({ t: "yes", answer: { signed: "SIG" } });
    expect(l.said).toEqual([SAYS.changed]);
    expect(w.said[1]).toEqual({ t: "gone", why: "changed" });
  });
  it("the site changes the object it sent: the window has its own copy", async () => {
    const q = { ...ENTRY };
    await asks(q);
    q.entry = "BBBB";
    expect(opened[0].q).toMatchObject({ entry: "AAAA" });
  });
  it("the page is left: nobody gets the signature", async () => {
    const l = await asks(ENTRY), w = windowFor(opened[0]);
    await l.leaves();
    expect(w.said[1]).toEqual({ t: "gone", why: "left" });
    await w.says({ t: "yes", answer: { signed: "SIG" } });
    expect(l.said).toEqual([]);
  });
  it("the page is left while the window opens: the window is closed", async () => {
    let go = () => {};
    opens = () => new Promise((r) => (go = r));
    const l = await asks(ENTRY);
    await l.leaves();
    go();
    await settle();
    expect(closed).toEqual([opened[0].id]);
  });
  it("another page of the extension, or a second window, can't answer", async () => {
    const l = await asks(ENTRY), stranger = line<WindowLine>("made-up");
    desk.window(stranger);
    expect([stranger.said, stranger.open]).toEqual([[{ t: "over" }], false]);
    windowFor(opened[0]);
    const again = windowFor(opened[0]);
    await again.says({ t: "yes", answer: { signed: "SIG" } });
    expect([again.said, l.said]).toEqual([[{ t: "over" }], []]);
  });
  it("the window can't be opened", async () => {
    opens = () => Promise.reject(new Error("no window"));
    expect((await asks(ENTRY)).said).toEqual([SAYS.window]);
    expect(counts).toEqual([1, 0]);
  });
  it("the window never says a word", async () => {
    vi.useFakeTimers();
    try {
      const l = line<SiteLine>("orak-wallet/v1", from(SHOP));
      desk.site(l);
      void l.says(ENTRY);
      await vi.advanceTimersByTimeAsync(20_001);
      expect(l.said).toEqual([SAYS.window]);
    } finally {
      vi.useRealTimers();
    }
  });
});

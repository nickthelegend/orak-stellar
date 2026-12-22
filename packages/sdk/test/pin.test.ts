// The PIN, on the firmware's own logic in both builds that run here (see hands.ts): what it locks, what wrong ones cost, and
// that the flash holds nothing readable behind it. Every flash write with its power cut is firmware/test/test_vault.c's part.
// No network. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { mnemonicToEntropy } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { describe, expect, it } from "vitest";
import { readKeys } from "../src/index.js";
import { SEP5_24, independentKeys, presses, typeAll } from "./backup-words.js";
import { blank, deviceOf, type Hands } from "./hands.js";

const ENT = mnemonicToEntropy(SEP5_24, wordlist), KEYS = independentKeys(SEP5_24), PIN = "271828", OTHER = "314159";
const WORDS = SEP5_24.split(" ");
const type = (h: Hands, digits: string) => { for (const k of digits) h.key(k); };
/** Types a PIN and waits for what the Orak makes of it. */
async function answer(h: Hands, digits: string, ...what: string[]) {
  const said = h.link.wait((m) => what.includes(m.t), 20_000, what.join(" or "));
  type(h, digits);
  h.idle?.(100);
  return said;
}
/** Wrong ones are answered on its screen only. */
async function wrong(h: Hands, digits = "000000") {
  type(h, digits);
  h.idle?.(100);
  return h.link.screen();
}
/** The three words it asks for, from the copy. `spoil` types another one for the first of them. */
async function copy(h: Hands, spoil = false) {
  for (let i = 0; i < 3; i++) {
    const asked = h.link.wait((m) => m.t === "asked", 5000, "the word it asks for");
    (h.link as unknown as { transport: { write(l: string): void } }).transport.write("!asked");
    type(h, presses(spoil && !i ? "zoo" : WORDS[(await asked).word - 1]));
  }
}
async function withPin(build: string, pin = PIN): Promise<Hands> {
  const h = await deviceOf(build, SEP5_24);
  h.menu();
  h.key("#");
  if (build === "host") await copy(h); // these came over the link, so nobody has shown yet that they have a copy
  type(h, pin);
  expect(await answer(h, pin, "pin")).toMatchObject({ pin: true });
  return h;
}
const holds = (flash: Uint8Array, secret: Uint8Array) => Buffer.from(flash).includes(Buffer.from(secret));
const refused = (h: Hands, ask: object) => {
  const e = h.link.wait((m) => m.t === "error", 5000, "a refusal");
  h.link.send(ask as Record<string, unknown>);
  return e.then((m) => m.error);
};

describe.each(["host", "wasm"])("the PIN, on the %s build", (build) => {
  it("takes the keys out of the flash, and only the PIN brings them back", async () => {
    let h: Hands = await deviceOf(build, SEP5_24);
    expect(holds(h.flash(), ENT)).toBe(true); // without a PIN they are there to read: this test can find them
    h = await withPin(build);
    for (const secret of [ENT, KEYS.edSecret, KEYS.xi]) expect(holds(h.flash(), secret)).toBe(false);
    if (build === "wasm") expect(readKeys(h.flash())).toBeNull();

    const a = await h.again();
    expect(await a.link.getHello()).toMatchObject({ has_keys: true, pin: true, locked: true, address: "", pq_fp: "" });
    for (const t of ["keys", "new_keys", "restore"]) expect(await refused(a, { t })).toBe("locked: type the PIN on the Orak");
    await expect(a.link.request(new Uint8Array(8))).rejects.toThrow("locked: type the PIN on the Orak");
    expect(await wrong(a)).toBe("pin");
    expect(await answer(a, PIN, "unlocked")).toMatchObject({ address: KEYS.address });
    const got = await a.link.keys();
    expect(Buffer.compare(got.pq, KEYS.pq.publicKey)).toBe(0);
    expect(await a.link.getHello()).toMatchObject({ pin: true, locked: false, address: KEYS.address });
  });

  it("ten wrong ones in a row erase the keys, however often it is unplugged; the words bring them back", async () => {
    let h = await (await withPin(build)).again();
    for (let i = 1; i < 10; i++) {
      expect(await wrong(h, `00000${i % 10}`)).toBe("pin");
      if (i % 2) h = await h.again();
    }
    await answer(h, "000000", "wiped");
    expect(await h.link.screen()).toBe("wiped");
    expect(Buffer.from(h.flash()).includes("OVK1")).toBe(false);
    expect(await h.link.getHello()).toMatchObject({ has_keys: false, pin: false, locked: false });
    h = await h.again();
    expect(await h.link.screen()).toBe("no_keys");
    h.enter();
    type(h, typeAll(SEP5_24));
    const back = h.link.wait((m) => m.t === "restored", 20_000, "restore");
    h.approve();
    expect(await back).toMatchObject({ address: KEYS.address });
  });

  it("the tries start again after the right one, and not before", async () => {
    let h = await (await withPin(build)).again();
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 9; i++) expect(await wrong(h)).toBe("pin");
      await answer(h, PIN, "unlocked");
      h.link.send({ t: "lock" });
      expect(await h.link.screen()).toBe("pin");
    }
    h = await h.again();
    for (let i = 0; i < 9; i++) await wrong(h);
    await answer(h, "000000", "wiped");
  });

  it("changing it takes the old one, and the old one is dead afterwards", async () => {
    let h = await withPin(build);
    h.key("2");
    expect(await wrong(h)).toBe("pin"); // the old one, mistyped: still asking for it
    type(h, PIN);
    h.idle?.(100);
    type(h, OTHER);
    await answer(h, OTHER, "pin");
    h = await h.again();
    expect(await wrong(h, PIN)).toBe("pin");
    expect(await answer(h, OTHER, "unlocked")).toMatchObject({ address: KEYS.address });
  });

  it("removing it takes the PIN too, and ten wrong ones there erase the keys as well", async () => {
    let h = await withPin(build);
    h.key("3");
    expect(await answer(h, PIN, "pin")).toMatchObject({ pin: false });
    h = await h.again();
    h.idle?.(100);
    expect(await h.link.getHello()).toMatchObject({ pin: false, locked: false, address: KEYS.address });
    h = await withPin(build);
    h.key("3");
    for (let i = 0; i < 9; i++) await wrong(h);
    await answer(h, "000000", "wiped");
    expect(await refused(h, { t: "keys" })).toMatch(/^no keys/);
  });

  it("two that don't match set nothing, and backing out sets nothing", async () => {
    const h = await deviceOf(build, SEP5_24);
    h.menu();
    h.key("#");
    if (build === "host") await copy(h);
    type(h, PIN + OTHER);
    expect(await h.link.screen()).toBe("pin");
    expect(await h.link.getHello()).toMatchObject({ pin: false });
    type(h, "12***"); // two digits back, then out
    expect(await h.link.screen()).toBe("pin_menu");
    h.key("*");
    expect(await h.link.screen()).toBe("home");
    expect(await h.link.getHello()).toMatchObject({ pin: false, locked: false });
  });

  it("other keys on it have no PIN", async () => {
    let h = await withPin(build);
    h.key("*");
    const made = h.link.wait((m) => m.t === "new_keys", 20_000, "new keys");
    h.link.send({ t: "new_keys" });
    h.approve();
    const { address } = await made;
    expect(address).not.toBe(KEYS.address);
    h = await h.again();
    h.idle?.(100);
    expect(await h.link.getHello()).toMatchObject({ pin: false, locked: false, address });
  });

  it("keys saved before there was a vault move in, and stay the same", async () => {
    let h = await blank(build, Uint8Array.from(ENT));
    h.idle?.(100);
    expect(await h.link.getHello()).toMatchObject({ address: KEYS.address, pin: false });
    expect(Buffer.from(h.flash()).includes("OVK1")).toBe(true);
    h = await h.again();
    h.idle?.(100);
    expect(await h.link.getHello()).toMatchObject({ address: KEYS.address });
  });
});

describe("before the first PIN", () => {
  it("three words from the written copy are asked for, once", async () => {
    let h: Hands = await deviceOf("host", SEP5_24);
    h.menu();
    h.key("#");
    expect(await h.link.screen()).toBe("entry");
    await copy(h, true);
    expect(await h.link.screen()).toBe("pin_menu"); // one was wrong: no PIN is offered
    h.key("#");
    await copy(h);
    expect(await h.link.screen()).toBe("pin");
    type(h, "*"); // changed their mind
    h = await h.again();
    h.menu();
    h.key("#");
    expect(await h.link.screen()).toBe("pin"); // it remembers that they have the words
  });
  it("words typed on the Orak count as the copy", async () => {
    const h = await deviceOf("wasm", SEP5_24);
    h.menu();
    h.key("#");
    expect(await h.link.screen()).toBe("pin");
  });
});

it("with a PIN it locks itself after ten minutes with nobody there; without one it doesn't", async () => {
  const h = await withPin("wasm");
  h.key("*");
  h.idle!(9 * 60_000);
  expect(await h.link.screen()).toBe("home");
  h.idle!(61_000);
  expect(await h.link.screen()).toBe("pin");
  expect(await refused(h, { t: "keys" })).toMatch(/^locked/);
  const open = await deviceOf("wasm", SEP5_24);
  open.idle!(11 * 60_000);
  expect(await open.link.screen()).toBe("home");
});

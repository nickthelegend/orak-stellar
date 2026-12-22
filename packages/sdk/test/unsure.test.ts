// "I can't read it" is not "there is none". An Orak that can't be sure says so, opens nothing, changes nothing and offers no new
// keys. On the firmware's own logic in both builds that run here (see hands.ts). Which bits of the flash make it unsure is the part
// of firmware/test/test_vault.c and test_settings.c. No network. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { describe, expect, it } from "vitest";
import { SEP5_24, independentKeys, typeAll } from "./backup-words.js";
import { blank, deviceOf, withFlash, type Hands } from "./hands.js";

const KEYS = independentKeys(SEP5_24), PIN = "271828";
const refused = (h: Hands, ask: Record<string, unknown>) => {
  const e = h.link.wait((m) => m.t === "error", 5000, "a refusal");
  h.link.send(ask);
  return e.then((m) => m.error);
};
const UNSURE = "there may be keys on this Orak that it can't read, so it makes no new ones";

it("settings that can't be read, on an Orak without a vault: no new keys, no words, and not a byte changed", async () => {
  let h = await (await blank("host")).hidden!();
  for (let i = 0; i < 2; i++) {
    expect(await h.link.screen()).toBe("no_keys");
    for (const t of ["new_keys", "restore"]) expect(await refused(h, { t })).toBe(UNSURE);
    h.enter();
    expect(await h.link.screen()).toBe("no_keys");
    h = await h.hidden!();
  }
  const ready = await deviceOf("host", SEP5_24); // and one whose keys are in the vault doesn't need them
  expect((await (await ready.hidden!()).link.keys()).address).toBe(KEYS.address);
});

/** A PIN set on the browser build: both builds have the same two sectors. */
async function locked() {
  const h = await deviceOf("wasm", SEP5_24), set = h.link.wait((m) => m.t === "pin", 20_000, "pin");
  h.menu();
  for (const k of "#" + PIN + PIN) h.key(k);
  h.idle!(500);
  await set;
  return Uint8Array.from(h.sectors());
}

it("keys that don't come up: it says that they are there, makes no new ones, and has them at the next start", async () => {
  const h = await deviceOf("host", SEP5_24), was = Uint8Array.from(h.sectors()), full = await h.full!();
  expect(await full.link.screen()).toBe("no_keys");
  for (const t of ["new_keys", "restore"]) expect(await refused(full, { t })).toBe(UNSURE);
  expect(Buffer.compare(full.sectors(), was)).toBe(0);
  expect((await (await full.again()).link.keys()).address).toBe(KEYS.address);
});

it("the right PIN on such an Orak, twelve times: that isn't ten wrong ones", async () => {
  let h = await (await withFlash("host", await locked())).full!();
  for (let i = 0; i < 12; i++) {
    for (const k of PIN) h.key(k);
    h.hold(); // only counts with three tries left
    expect(await h.link.screen(), `after ${i + 1}`).toBe("pin");
  }
  h = await h.again();
  const up = h.link.wait((m) => m.t === "unlocked", 20_000, "unlocked");
  for (const k of PIN) h.key(k);
  expect(await up).toMatchObject({ address: KEYS.address });
});

describe.each(["host", "wasm"])("a damaged record, on the %s build", (build) => {
  for (const pin of [false, true]) it(`${pin ? "with" : "without"} a PIN: nothing is cleared, and only typed words take its place`, async () => {
    const flash = pin ? await locked() : Uint8Array.from((await deviceOf(build, SEP5_24)).sectors()), at = [0, 4096].find((a) => Buffer.from(flash).toString("latin1", a, a + 4) === "OVK1")!;
    flash[at + 60] ^= 4; // one bit, in the middle of the keys
    let h = await withFlash(build, flash);
    expect((await h.link.getHello()).has_keys).toBe(false);
    expect(await h.link.screen()).toBe("no_keys");
    expect(await refused(h, { t: "new_keys" })).toBe(UNSURE);
    expect(await h.link.screen()).toBe("no_keys");
    expect(Buffer.compare(h.sectors(), flash)).toBe(0);
    const back = h.link.wait((m) => m.t === "restored", 20_000, "restore");
    h.enter();
    for (const k of typeAll(SEP5_24)) h.key(k);
    h.idle?.(300);
    h.approve();
    expect(await back).toMatchObject({ address: KEYS.address });
    h = await h.again();
    expect((await h.link.keys()).address).toBe(KEYS.address);
  });
});

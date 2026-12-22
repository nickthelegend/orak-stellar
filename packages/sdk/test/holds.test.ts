// A hold belongs to one button on one screen. When that button goes, by a key, a request or the clock, the hold goes with it:
// what comes next takes a hold of its own, and a finger that was there before the question isn't one. On the firmware's own
// screens (the browser build), with its virtual clock. No network. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { beforeAll, describe, expect, it } from "vitest";
import { OrakLink, PANEL, memoryFlash, packFlash, unpackFlash } from "../src/index.js";
import { SEP5_24, typeAll } from "./backup-words.js";
import { ACCOUNT, deviceOf, links, preimage, transferInvocation, wasmOrak } from "./hands.js";

const PIN = "271828", TO = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H", RING = 1200;
const ASK = JSON.stringify({ t: "sign", id: "h1", preimage: Buffer.from(preimage(transferInvocation(ACCOUNT, TO, 5n))).toString("base64") });
/** The two ways to hold: a finger on the button, and the phone's # key. */
const GRIPS = ["a finger", "#"] as const;
type Grip = (typeof GRIPS)[number];

/** One Orak, its lines, and a hand that can go down without coming up. */
async function orak(flash?: Uint8Array) {
  const kept = memoryFlash(flash?.slice()), { o, run } = await wasmOrak(kept), said: string[] = [];
  links.push(new OrakLink(o));
  o.on("line", (l: string) => said.push((JSON.parse(l) as { t: string }).t));
  const down = (g: Grip, at = PANEL.hold) => (g === "#" ? void o.key("#", true) : o.touch(at.x, at.y, true));
  const up = (g: Grip, at = PANEL.hold) => (g === "#" ? void o.key("#", false) : o.touch(at.x, at.y, false), run(100));
  const key = (k: string) => (o.key(k, true), run(32), o.key(k, false), run(32));
  return { o, run, said, down, up, key, type: (s: string) => [...s].forEach(key), flash: () => unpackFlash(kept.load()), count: (t: string) => said.filter((x) => x === t).length };
}
type Orak = Awaited<ReturnType<typeof orak>>;
/** Tries that are open, from the vault's own log. */
function open(flash: Uint8Array) {
  const b = Buffer.from(flash), at = [0, 4096].filter((a) => b.toString("latin1", a, a + 4) === "OVK1").sort((x, y) => b.readUInt32LE(y + 4) - b.readUInt32LE(x + 4))[0];
  if (at === undefined) return -1;
  let n = b.readUInt32LE(at + 12);
  for (let i = at + 0x200; i < at + 4096; i += 8) if (b.readUInt32LE(i) !== 0xffffffff) n = b.readUInt32LE(i + 4) === 0 ? 0 : n + 1;
  return n;
}
const REQUESTS = ["hello", "keys", "screen", "lock", "new_keys", "restore"].map((t) => JSON.stringify({ t })).concat(ASK);

let free: Uint8Array, seven: Uint8Array, nine: Uint8Array; // no PIN; a PIN and seven wrong tries; nine
beforeAll(async () => {
  const h = await deviceOf("wasm", SEP5_24);
  free = h.flash().slice();
  h.menu();
  for (const k of "#" + PIN + PIN) h.key(k);
  h.idle!(500);
  const a = await orak(h.flash());
  for (let i = 0; i < 7; i++) a.type("000000"), a.run(200);
  seven = packFlash(a.flash()).slice();
  for (let i = 0; i < 2; i++) a.type("000000"), a.down("#"), a.run(1400), a.up("#"), a.run(200);
  nine = packFlash(a.flash()).slice();
  expect([open(unpackFlash(seven)), open(unpackFlash(nine))]).toEqual([7, 9]);
});

describe.each(GRIPS)("held by %s", (grip) => {
  const other: Grip = grip === "#" ? "a finger" : "#";
  /** Six digits are in, and the hold on "Hold to check" is half done. */
  const half = async (flash: Uint8Array, digits = "000000") => {
    const a = await orak(flash);
    a.type(digits);
    a.down(grip);
    a.run(RING / 2);
    expect(a.o.hold()).toBeGreaterThan(0.3);
    return a;
  };
  const alive = (a: Orak) => (a.o.write(JSON.stringify({ t: "hello" })), expect(a.said.at(-1)).toBe("hello"));

  it("a PIN check: Del ends it, and the next sixth digit takes a hold of its own", async () => {
    for (const [flash, tries] of [[seven, 7], [nine, 9]] as const) {
      const a = await half(flash);
      a.key("*");
      expect(a.o.hold()).toBe(0);
      a.run(2 * RING);
      a.key("5"); // six again, and the hand never came up
      a.run(2 * RING);
      expect(open(a.flash())).toBe(tries);
      a.up(grip);
      a.run(2 * RING);
      expect(open(a.flash())).toBe(tries);
      alive(a);
      a.down(grip);
      a.run(1400);
      a.up(grip);
      a.run(200);
      expect(open(a.flash())).toBe(tries === 9 ? -1 : tries + 1); // one hold, one check: the tenth erases
      expect(a.o.screen()).toBe(tries === 9 ? "wiped" : "pin");
      alive(a);
    }
  });

  it("a PIN check: Del six times and Del all the way, and still nothing is checked", async () => {
    const a = await half(nine);
    a.type("******");
    a.run(2 * RING);
    a.type("00000");
    a.run(2 * RING);
    expect(open(a.flash())).toBe(9);
    a.up(grip);
    a.type("0");
    a.run(2 * RING);
    expect(open(a.flash())).toBe(9);
    alive(a);
  });

  it("a PIN check: a digit, the other way to hold, or a line from the laptop never makes two of one", async () => {
    for (const [what, act] of [
      ...[..."0123456789"].map((d) => [d, (a: Orak) => a.key(d)] as const),
      ["both hands", (a: Orak) => (a.down(other), a.run(100), a.up(other))] as const,
      ...REQUESTS.map((r) => [r.slice(0, 20), (a: Orak) => a.o.write(r)] as const),
    ]) {
      const a = await half(seven);
      act(a);
      a.run(3 * RING);
      expect(open(a.flash()), what).toBeLessThanOrEqual(8);
      a.up(grip);
      a.run(2 * RING);
      expect(open(a.flash()), what).toBeLessThanOrEqual(8);
      expect(a.o.screen(), what).toBe("pin");
      alive(a);
    }
  });

  it("signing: a key or a line from the laptop in the middle signs nothing that wasn't held for", async () => {
    for (const k of [..."0123456789", "*"]) {
      const a = await orak(free);
      a.o.write(ASK);
      a.run(200);
      expect(a.o.screen()).toBe("review");
      a.down(grip);
      a.run(RING / 2);
      a.key(k);
      a.run(3 * RING);
      expect(a.count("signed"), k).toBe(k === "*" ? 0 : 1); // * is Reject; a digit means nothing here
      expect(a.o.screen(), k).toBe(k === "*" ? "rejected" : "signed");
      a.o.write(ASK); // the next one comes, and the hand is still there
      a.run(3 * RING);
      expect(a.count("signed"), k).toBe(k === "*" ? 0 : 1);
      a.up(grip);
      a.run(3 * RING);
      expect(a.count("signed"), k).toBe(k === "*" ? 0 : 1);
      alive(a);
    }
    for (const r of REQUESTS) {
      const a = await orak(free);
      a.o.write(ASK);
      a.run(200);
      a.down(grip);
      a.run(RING / 2);
      a.o.write(r);
      a.run(3 * RING);
      a.up(grip);
      a.run(200);
      expect(a.count("signed"), r).toBeLessThanOrEqual(1);
      alive(a);
    }
  });

  it("signing: a hand that was there before the question came signs nothing", async () => {
    for (const y of [70, 200, 330, 420, 437, 455]) for (const x of [130, 160, 212, 290]) {
      if (grip === "#" && (x !== 212 || y !== 437)) continue;
      const a = await orak(free);
      a.down(grip, { x, y });
      a.run(50);
      a.o.write(ASK);
      a.run(4 * RING);
      expect(a.count("signed"), `${x}, ${y}`).toBe(0);
      a.up(grip, { x, y });
      a.run(200);
      expect(a.count("signed"), `${x}, ${y}`).toBe(0);
      alive(a);
    }
  });

  it("other keys: a hand from the screen before keeps nothing, and * in the middle leaves the old ones", async () => {
    const a = await orak(free), was = Buffer.from(a.flash());
    a.down(grip);
    a.run(50);
    a.o.write(JSON.stringify({ t: "new_keys" }));
    a.run(4 * RING);
    expect(a.count("new_keys")).toBe(0);
    a.up(grip);
    if (a.o.screen() !== "words") a.o.write(JSON.stringify({ t: "new_keys" })), a.run(300);
    expect(a.o.screen()).toBe("words");
    a.down(grip);
    a.run(RING / 2);
    a.key("*");
    a.run(3 * RING);
    a.up(grip);
    expect(a.count("new_keys")).toBe(0);
    expect(Buffer.compare(a.flash(), was)).toBe(0);
    alive(a);

    const b = await orak(); // and typed words, on an Orak without any
    b.type("#" + typeAll(SEP5_24));
    b.run(300);
    expect(b.o.screen()).toBe("restore");
    b.down(grip);
    b.run(RING / 2);
    b.key("*");
    b.run(3 * RING);
    b.up(grip);
    expect(b.count("restored")).toBe(0);
    expect(b.flash().every((x) => x === 0xff)).toBe(true);
    alive(b);
  });

  it.each(["new_keys", "restored"] as const)("%s: whatever comes in the middle, it is kept once after a whole hold, or not at all", async (kept) => {
    const begin = async () => {
      const a = await orak(kept === "new_keys" ? free : undefined);
      if (kept === "new_keys") a.o.write(JSON.stringify({ t: "new_keys" }));
      else a.type("#" + typeAll(SEP5_24));
      a.run(300);
      expect(a.o.screen()).toBe(kept === "new_keys" ? "words" : "restore");
      const was = Buffer.from(a.flash());
      a.down(grip);
      a.run(RING / 2);
      return { a, was };
    };
    const during: [string, (a: Orak) => void][] = [
      ...[..."0123456789*"].map((k): [string, (a: Orak) => void] => [k, (a) => a.key(k)]),
      [`and ${other}`, (a) => (a.down(other), a.run(60), a.up(other))],
      ...REQUESTS.map((r): [string, (a: Orak) => void] => [r, (a) => a.o.write(r)]),
      ["letting go", (a) => a.up(grip)],
    ];
    for (const [what, happens] of during) {
      const { a, was } = await begin();
      happens(a);
      a.run(RING / 2 - 200); // the first hold isn't whole yet
      expect(a.count(kept), what).toBe(0);
      expect(Buffer.compare(a.flash(), was), what).toBe(0);
      a.run(3 * RING);
      a.up(grip);
      a.run(200);
      expect(a.count(kept), what).toBeLessThanOrEqual(what === "*" || what === "letting go" ? 0 : 1);
      if (!a.count(kept)) expect(Buffer.compare(a.flash(), was), what).toBe(0);
      expect(a.count("signed"), what).toBe(0);
      alive(a);
    }
  });
});

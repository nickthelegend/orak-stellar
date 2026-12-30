// What a page works out about trusted friends before anything is signed. The calls themselves are read by both Oraks in device-core.test.ts,
// the rules are the contract's (contracts/orak-account/src/test/friends.rs), and pnpm test:friends:testnet does it all on testnet. No network.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { createHash } from "node:crypto";
import { StrKey } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { VOTE_LASTS, codeOf, orakCode, orakHash, readFriends, setFriends, toHex, wrongFriend, wrongFriends } from "../src/index.js";

const G = (n: number) => StrKey.encodeEd25519PublicKey(Buffer.alloc(32, n)), C = (n: number) => StrKey.encodeContract(Buffer.alloc(32, n)), MINE = C(9);
const keys = { ed: new Uint8Array(32).fill(1), pq: new Uint8Array(1952).map((_, i) => i % 251) };

describe("a list of friends", () => {
  it.each<[string, string[], number]>([["two, both", [G(1), G(2)], 2], ["five, wallets and Oraks", [G(1), C(2), G(3), C(4), G(5)], 3], ["nobody", [], 0]])("%s is fine", (_, who, need) => {
    expect(wrongFriends(MINE, who, need)).toBeUndefined();
  });
  it.each<[string, string[], number, RegExp]>([
    ["one", [G(1)], 1, /2 to 5/], ["six", [1, 2, 3, 4, 5, 6].map(G), 3, /2 to 5/], ["the same one twice", [G(1), G(1)], 2, /twice/], ["this account", [G(1), MINE], 2, /itself/],
    ["no address", [G(1), "Mia"], 2, /G or C/], ["one who is enough", [G(1), G(2)], 1, /At least 2/], ["more than there are", [G(1), G(2)], 3, /At least 2/], ["half a friend", [G(1), G(2), G(3)], 2.5, /At least 2/],
  ])("%s isn't", (_, who, need, why) => expect(wrongFriends(MINE, who, need)).toMatch(why));
  it("each one is judged as it's typed, the first one too", () => {
    expect(wrongFriend(MINE, [], G(1))).toBeUndefined();
    expect(wrongFriend(MINE, [G(1)], C(2))).toBeUndefined();
    expect(wrongFriend(MINE, [], "G" + "A".repeat(55))).toMatch(/G or C/); // the right length, the wrong checksum
    expect(wrongFriend(MINE, [], MINE)).toMatch(/itself/);
    expect(wrongFriend(MINE, [G(1)], G(1))).toMatch(/twice/);
  });
  it("nobody is sent as nobody, whatever the number said", () => {
    const [who, need] = setFriends(MINE, [], 2).args;
    expect((who as any).value).toEqual([]);
    expect((need as any).value).toBe(0);
  });
});

describe("the new Orak's code", () => {
  it("is the start of sha256(slot, ed25519, ML-DSA-65), in the letters of an address", () => {
    const h = createHash("sha256").update(Buffer.from([0, 0, 0, 3])).update(keys.ed).update(keys.pq).digest();
    expect(toHex(orakHash(3, keys))).toBe(h.toString("hex"));
    // the same letters StrKey makes of those bytes: base32, five bits each
    const bits = [...h.subarray(0, 8)].map((b) => b.toString(2).padStart(8, "0")).join("");
    const by5 = Array.from({ length: 12 }, (_, i) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"[parseInt(bits.slice(i * 5, i * 5 + 5), 2)]).join("");
    expect(orakCode(3, keys).replaceAll("-", "")).toBe(by5);
  });
  it("is another one for another slot, or one other bit in either key", () => {
    const flip = (k: Uint8Array, at: number) => k.map((x, i) => (i === at ? x ^ 1 : x));
    const all = [orakCode(0, keys), orakCode(1, keys), orakCode(0, { ...keys, ed: flip(keys.ed, 31) }), orakCode(0, { ...keys, pq: flip(keys.pq, 1951) })];
    expect(new Set(all).size).toBe(4);
  });
  it("isn't made from half a key", () => expect(() => orakHash(0, { ...keys, pq: keys.pq.slice(1) })).toThrow(/keys/));
});

it("a vote that is too old isn't shown as one", () => {
  const now = 2_000_000_000, orak = orakHash(0, keys), vote = (friend: string, at: number) => ({ friend, orak, at: BigInt(at) });
  const f = readFriends({ who: [G(1), G(2)], need: 2, round: 4, votes: [vote(G(1), now - VOTE_LASTS), vote(G(2), now - VOTE_LASTS + 1)] }, now);
  expect(f).toMatchObject({ need: 2, round: 4, votes: [{ friend: G(2), code: codeOf(orak), orak: toHex(orak) }] });
  expect(f.votes).toHaveLength(1);
});

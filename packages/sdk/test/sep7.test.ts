// Payment links (SEP-0007): the standard's own signed example, and links that must not be paid. No network.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Account, Keypair, MuxedAccount, StrKey } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { TESTNET } from "../src/network.js";
import { checkOrigin, parsePay, payTo, signedPart, signingKey } from "../src/sep7.js";

const PUBLIC = "Public Global Stellar Network ; September 2015", NET = `network_passphrase=${encodeURIComponent(TESTNET.passphrase)}`;
const G = "GCALNQQBXAPZ2WIRSDDBMSTAKCUH5SG6U76YBFLQLIXJTF7FE5AX7AOO", C = "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
const link = (rest: string) => `web+stellar:pay?destination=${G}&${NET}${rest && "&" + rest}`;
const why = (uri: string) => {
  try {
    parsePay(uri);
  } catch (e) {
    return (e as Error).message;
  }
  return "taken";
};

describe("the standard's own example", () => {
  // Not a leak: the public example key from SEP-0007, which prints it together with this signature. It holds nothing of value: it has no
  // account on the main network (looked up Dec 23 2026), and on testnet it's anybody's.
  // https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0007.md
  const key = Keypair.fromSecret("SBPOVRVKTTV7W3IOX2FJPSMPCJ5L2WU2YKTP3HCLYPXNI5MDIGREVNYC");
  const uri = `web+stellar:pay?destination=${G}&amount=120.1234567&memo=skdjfasf&memo_type=MEMO_TEXT&msg=pay%20me%20with%20lumens&origin_domain=someDomain.com`;
  const signed = `${uri}&signature=tbsLtlK%2FfouvRWk2UWFP47yHYeI1g1NEC%2FfEQvuXG6V8P%2BbeLxplYbOVtTk1g94Wp97cHZ3pVJy%2FtZNYobl3Cw%3D%3D`;
  const toml = async (url: string) => {
    expect(url).toBe("https://somedomain.com/.well-known/stellar.toml");
    return `VERSION="2.0.0"\nURI_REQUEST_SIGNING_KEY="${key.publicKey()}"\n\n[DOCUMENTATION]\nORG_NAME="x"\n`;
  };
  it("gives the same signature and is accepted", async () => {
    expect(encodeURIComponent(Buffer.from(key.sign(Buffer.from(signedPart(uri)))).toString("base64"))).toBe(signed.split("signature=")[1]);
    const r = parsePay(signed, PUBLIC);
    expect(r).toMatchObject({ destination: G, amount: "120.1234567", asset: { code: "XLM" }, memo: { type: "text", value: "skdjfasf" }, msg: "pay me with lumens" });
    expect(await checkOrigin(r, toml)).toEqual({ domain: "somedomain.com", key: key.publicKey() });
  });
  it("is refused with one thing changed, another key, or no answer from the shop", async () => {
    for (const bad of [signed.replace("120.1", "920.1"), signed.replace("lumens", "lumenz"), signed.replace(G, StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 7)))])
      await expect(checkOrigin(parsePay(bad, PUBLIC), toml)).rejects.toThrow(/didn’t make this link/);
    await expect(checkOrigin(parsePay(signed, PUBLIC), async () => `URI_REQUEST_SIGNING_KEY="${Keypair.random().publicKey()}"`)).rejects.toThrow(/didn’t make this link/);
    await expect(checkOrigin(parsePay(signed, PUBLIC), async () => "VERSION=1")).rejects.toThrow(/no key/);
    await expect(checkOrigin(parsePay(signed, PUBLIC), async () => Promise.reject(new Error("404")))).rejects.toThrow(/didn’t answer/);
  });
  it("is for the public network, so testnet doesn't take it", () => expect(why(signed)).toMatch(/another Stellar network/));
});

describe("what a link may ask", () => {
  it("another token, no amount, a contract as the shop", () => {
    expect(parsePay(link(`amount=1.5&asset_code=USDC&asset_issuer=${G}`))).toMatchObject({ amount: "1.5", asset: { code: "USDC", issuer: G } });
    expect(parsePay(link("")).amount).toBeUndefined();
    expect(parsePay(link("amount=2").replace(G, C)).destination).toBe(C);
  });
  it("a memo that is a number goes on chain, inside the address", () => {
    const { to, carries } = payTo(parsePay(link("memo=1042&memo_type=MEMO_ID")));
    expect(carries).toBe(true);
    const raw = StrKey.decodeMed25519PublicKey(to);
    expect([StrKey.encodeEd25519PublicKey(Buffer.from(raw).subarray(0, 32)), Buffer.from(raw).readBigUInt64BE(32)]).toEqual([G, 1042n]);
  });
  it("any other memo can't, and says so", () => {
    expect(payTo(parsePay(link("memo=order%201042&memo_type=MEMO_TEXT")))).toEqual({ to: G, carries: false });
    expect(payTo(parsePay(link(`memo=${encodeURIComponent(Buffer.alloc(32, 1).toString("base64"))}&memo_type=MEMO_HASH`))).carries).toBe(false);
    expect(payTo(parsePay(link("")))).toEqual({ to: G, carries: true });
  });
  it("no name without a check: an unsigned link has none", async () => {
    expect(parsePay(link("amount=1")).claims).toBeUndefined();
    expect(await checkOrigin(parsePay(link("amount=1")))).toBeNull();
  });
});

describe("refused", () => {
  it.each([
    ["https://example.com", /isn’t a Stellar payment link/],
    ["web+stellar:tx?xdr=AAAA", /whole transaction/],
    [`web+stellar:pay?destination=${G}&amount=1`, /another Stellar network/],
    [link("amount=1").replace(G, G.slice(0, -1) + "A"), /address is damaged/],
    [link("amount=1").replace(G, "pat*example.com"), /can’t look up names/],
    [link("amount=0"), /amount is damaged/],
    [link("amount=-5"), /amount is damaged/],
    [link("amount=1e3"), /amount is damaged/],
    [link("amount=1.12345678"), /amount is damaged/],
    [link("amount=999999999999"), /amount is damaged/],
    [link("amount=1&amount=1000"), /“amount” twice/],
    [link(`amount=1&destination=${G}`), /“destination” twice/],
    [link("amount=1&asset_code=USDC"), /token is damaged/],
    [link("amount=1&memo=12&memo_type=MEMO_ID").replace(G, C), /can’t take a memo/],
    [link("amount=1&memo=12&memo_type=MEMO_ID").replace(G, new MuxedAccount(new Account(G, "0"), "7").accountId()), /two memos/],
    [link("amount=1&memo=18446744073709551616&memo_type=MEMO_ID"), /memo is damaged/],
    [link(`amount=1&memo=${"x".repeat(29)}&memo_type=MEMO_TEXT`), /memo is damaged/],
    [link("amount=1&callback=url%3Ahttps%3A%2F%2Fshop.example"), /signed payment itself/],
    [link("amount=1&origin_domain=shop.example"), /doesn’t prove it/],
    [link("amount=1&origin_domain=shop&signature=AAAA"), /shop name is damaged/],
    [link("amount=1&origin_domain=sh%D0%BEp.example&signature=AAAA"), /shop name is damaged/], // a Cyrillic letter
    [link("amount=1&origin_domain=shop.example&signature=AAAA"), /signature is damaged/],
    [link(`amount=1&msg=${"x".repeat(301)}`), /message is too long/],
    [link("amount=%E0%A4%A"), /damaged/],
  ])("%s", (uri, reason) => expect(why(uri)).toMatch(reason));
  it("a signing key inside a table of the shop's file isn't its key", () => {
    const k = Keypair.random().publicKey();
    expect(signingKey(`A=1\n[[CURRENCIES]]\nURI_REQUEST_SIGNING_KEY="${k}"`)).toBeUndefined();
    expect(signingKey(`# URI_REQUEST_SIGNING_KEY="${k}"`)).toBeUndefined();
    expect(signingKey(`URI_REQUEST_SIGNING_KEY = '${k}' # links`)).toBe(k);
  });
});

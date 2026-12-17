// The device logic (firmware/orak_stellar/src/app + src/core, built for the Mac by firmware/test) against independent
// implementations: @scure/bip39 + a SLIP-0010 written here + @noble/post-quantum for the keys, stellar-sdk's XDR for
// the preimages, noble for every signature. No network. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ed25519 } from "@noble/curves/ed25519.js";
import { hmac } from "@noble/hashes/hmac.js";
import { sha256, sha512 } from "@noble/hashes/sha2.js";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { mnemonicToSeedSync } from "@scure/bip39";
import { Address, Keypair, StrKey, hash, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { OrakLink, ProcessTransport, REPO, TESTNET, verifyOrak, orak as orakScVal } from "../src/index.js";

const HOST = path.join(REPO, "firmware/test/build/orak-host");
// Public test vectors only (BIP39's all-"abandon" phrase and SEP-0005's published 24-word phrase).
const ABANDON = [...Array(23).fill("abandon"), "art"].join(" ");
const SEP5_24 =
  "bench hurt jump file august wise shallow faculty impulse spring exact slush thunder author capable act festival slice deposit sauce coconut afford frown better";
const SEP5_24_ACCOUNT0 = "GC3MMSXBWHL6CPOAVERSJITX7BH76YU252WGLUOM5CJX3E7UCYZBTPJQ";

const enc = new TextEncoder();
function slip10(seed: Uint8Array, path: number[]) {
  let I = hmac(sha512, enc.encode("ed25519 seed"), seed);
  for (const i of path) {
    const data = new Uint8Array(37);
    data.set(I.slice(0, 32), 1);
    new DataView(data.buffer).setUint32(33, (i | 0x80000000) >>> 0);
    I = hmac(sha512, I.slice(32), data);
  }
  return I.slice(0, 32);
}
function independentKeys(words: string) {
  const seed = mnemonicToSeedSync(words);
  const edSecret = slip10(seed, [44, 148, 0]);
  const xi = hmac(sha512, enc.encode("Orak ML-DSA-65 seed v1"), seed).slice(0, 32);
  const pq = ml_dsa65.keygen(xi);
  return { address: Keypair.fromRawEd25519Seed(Buffer.from(edSecret)).publicKey(), edSecret, pq };
}

let links: OrakLink[] = [];
async function device(words = ABANDON) {
  const flash = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "orak-host-")), "flash.bin");
  const t = new ProcessTransport(HOST, { ORAK_HOST_FLASH: flash });
  const link = new OrakLink(t);
  links.push(link);
  await link.getHello(5000);
  const done = link.wait((m) => m.t === "restored", 20000, "restore");
  await link.restore(words);
  t.write("!approve");
  await done;
  return { link, t, keys: await link.keys() };
}
afterEach(async () => {
  for (const l of links) await l.close();
  links = [];
});

beforeAll(() => {
  execFileSync("make", ["-C", path.join(REPO, "firmware/test")], { stdio: "inherit" });
});

const A_TO = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H";
const XLM: string = TESTNET.xlmSac;

function transferInvocation(from: string, to: string, stroops: bigint, token = XLM) {
  return new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
      new xdr.InvokeContractArgs({
        contractAddress: new Address(token).toScAddress(),
        functionName: "transfer",
        args: [new Address(from).toScVal(), new Address(to).toScVal(), nativeToScVal(stroops, { type: "i128" })],
      }),
    ),
    subInvocations: [],
  });
}
const ACCOUNT = StrKey.encodeContract(Buffer.alloc(32, 7));
function preimage(inv: xdr.SorobanAuthorizedInvocation, withAddress = true) {
  const networkId = hash(Buffer.from(TESTNET.passphrase));
  const p = withAddress
    ? xdr.HashIdPreimage.envelopeTypeSorobanAuthorizationWithAddress(
        new xdr.HashIdPreimageSorobanAuthorizationWithAddress({
          networkId,
          nonce: 42n,
          signatureExpirationLedger: 6_300_000,
          address: new Address(ACCOUNT).toScAddress(),
          invocation: inv,
        }),
      )
    : xdr.HashIdPreimage.envelopeTypeSorobanAuthorization(
        new xdr.HashIdPreimageSorobanAuthorization({ networkId, nonce: 42n, signatureExpirationLedger: 6_300_000, invocation: inv }),
      );
  return p.toXdr() as Uint8Array;
}

describe("keys from the backup words", () => {
  it("match SEP-0005's published account 0 (the same G address any Stellar wallet derives)", async () => {
    expect(independentKeys(SEP5_24).address).toBe(SEP5_24_ACCOUNT0);
    const { keys } = await device(SEP5_24);
    expect(keys.address).toBe(SEP5_24_ACCOUNT0);
  });

  it("give the same ed25519 and ML-DSA-65 keys as independent BIP39 / SLIP-0010 / FIPS 204 code", async () => {
    const ind = independentKeys(ABANDON);
    const { keys } = await device(ABANDON);
    expect(keys.address).toBe(ind.address);
    expect(Buffer.from(keys.pq).equals(Buffer.from(ind.pq.publicKey))).toBe(true);
    const fp = sha256(keys.pq).slice(0, 4);
    expect(keys.pqFingerprint).toBe("#" + Buffer.from(fp).toString("hex"));
  });

  it("restore twice from the same words gives the same keys (a fresh device = the lost one)", async () => {
    const a = await device(ABANDON);
    const b = await device(ABANDON);
    expect(Buffer.from(a.keys.pq).equals(Buffer.from(b.keys.pq))).toBe(true);
    expect(a.keys.address).toBe(b.keys.address);
  });

  it("refuses words with a bad checksum", async () => {
    const flash = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "orak-host-")), "f.bin");
    const link = new OrakLink(new ProcessTransport(HOST, { ORAK_HOST_FLASH: flash }));
    links.push(link);
    await link.getHello(5000);
    const p = link.wait((m) => m.t === "error", 5000, "error");
    await link.restore([...Array(24).fill("abandon")].join(" "));
    expect((await p).error).toMatch(/checksum/);
  });

  it("new words never leave the device", async () => {
    const flash = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "orak-host-")), "f.bin");
    const t = new ProcessTransport(HOST, { ORAK_HOST_FLASH: flash });
    const link = new OrakLink(t);
    links.push(link);
    await link.getHello(5000);
    const done = link.wait((m) => m.t === "new_keys", 20000, "new keys");
    link.send({ t: "new_keys" });
    await new Promise((r) => setTimeout(r, 300));
    t.write("!approve");
    const m = await done;
    expect(Object.keys(m).sort()).toEqual(["address", "pq_fp", "t"]);
    expect(link.log.filter((l) => l.dir === "in").map((l) => l.line).join("\n")).not.toMatch(/"words"/);
  });
});

describe("signing a Soroban authorization", () => {
  for (const withAddress of [true, false]) {
    it(`decodes a transfer and signs it with both keys (preimage type ${withAddress ? 10 : 9})`, async () => {
      const { link, t, keys } = await device();
      const pre = preimage(transferInvocation(ACCOUNT, A_TO, 125_000_000n), withAddress);
      const { id, review } = await link.request(pre);
      expect(review.title).toBe("Send 12.5 XLM");
      expect(review.to).toBe(A_TO);
      expect(review.amount).toBe("12.5");
      expect(review.asset).toBe("XLM");
      expect(review.network).toBe("Testnet");
      expect(review.mismatch).toBe(false);
      expect(review.payload).toBe(Buffer.from(sha256(pre)).toString("hex"));
      t.write("!approve");
      const s = await link.outcome(id, 30000);
      expect(s.signer).toBe("host-test");
      expect(s.pq.length).toBe(3309);
      verifyOrak(keys, sha256(pre), s);
    });
  }

  it("signs ML-DSA-65 byte for byte like noble's deterministic FIPS 204 (rnd = 0)", async () => {
    const { link, t } = await device();
    t.write("!det");
    const pre = preimage(transferInvocation(ACCOUNT, A_TO, 1n));
    const { id } = await link.request(pre);
    t.write("!approve");
    const s = await link.outcome(id, 30000);
    const ind = independentKeys(ABANDON);
    const expected = ml_dsa65.sign(sha256(pre), ind.pq.secretKey, {
      context: enc.encode("orak-stellar/v1"),
      extraEntropy: false,
    });
    expect(Buffer.from(s.pq).equals(Buffer.from(expected))).toBe(true);
    const edExpected = ed25519.sign(new Uint8Array([...enc.encode("orak-stellar/v1"), ...sha256(pre)]), ind.edSecret);
    expect(Buffer.from(s.ed).equals(Buffer.from(edExpected))).toBe(true);
  });

  it("catches a swapped destination: WON'T SIGN, a hold does nothing, Reject answers", async () => {
    const { link, t } = await device();
    const attacker = "GAJCCCRIRXAYEU2ATNQAFYH4E2HKLN2LCKM2VPXCTJKIBVTRSOLEGCJZ";
    const pre = preimage(transferInvocation(ACCOUNT, attacker, 500_000_000n));
    const { id, review } = await link.request(pre, { to: A_TO, amount: "50", label: "Alice" });
    expect(review.mismatch).toBe(true);
    expect(review.to).toBe(attacker);
    t.write("!approve"); // the hold button isn't there; nothing happens
    t.write("!reject");
    await expect(link.outcome(id, 5000)).rejects.toThrow(/laptop showed something else/);
  });

  it("an amount the laptop understated is a mismatch too", async () => {
    const { link } = await device();
    const pre = preimage(transferInvocation(ACCOUNT, A_TO, 9_000_000_000n));
    const { review } = await link.request(pre, { to: A_TO, amount: "9" });
    expect(review.mismatch).toBe(true);
  });

  it("names unknown tokens instead of guessing", async () => {
    const { link } = await device();
    const other = StrKey.encodeContract(Buffer.alloc(32, 9));
    const { review } = await link.request(preimage(transferInvocation(ACCOUNT, A_TO, 10n, other)));
    expect(review.title).toBe("Send 0.000001 tokens");
    expect(review.asset).toMatch(/^CAEQ…/);
  });

  it("reads the account's own settings: a key rotation shows the new key's fingerprint", async () => {
    const { link } = await device();
    const ind = independentKeys(SEP5_24);
    const inv = new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        new xdr.InvokeContractArgs({
          contractAddress: new Address(ACCOUNT).toScAddress(),
          functionName: "propose_rotation",
          args: [
            xdr.ScVal.scvU32(0),
            orakScVal({ ed: Keypair.fromRawEd25519Seed(Buffer.from(ind.edSecret)).rawPublicKey(), pq: ind.pq.publicKey }),
          ],
        }),
      ),
      subInvocations: [],
    });
    const { review } = await link.request(preimage(inv));
    expect(review.title).toBe("Replace Orak key 0");
  });

  it("refuses bytes it can't read in full", async () => {
    const { link } = await device();
    const good = preimage(transferInvocation(ACCOUNT, A_TO, 1n));
    await expect(link.request(good.slice(0, good.length - 3))).rejects.toThrow(/won't sign: can't read the bytes/);
    await expect(link.request(new Uint8Array([...good, 0, 0, 0, 0]))).rejects.toThrow(/trailing bytes/);
    const notAuth = new Uint8Array(good);
    notAuth[3] = 6;
    await expect(link.request(notAuth)).rejects.toThrow(/not a Soroban authorization/);
  });
});

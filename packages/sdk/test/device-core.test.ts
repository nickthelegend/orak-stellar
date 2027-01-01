// The device logic (firmware/orak_stellar/src/app + src/core) in both of its builds that run here, against independent
// implementations: "host" is firmware/test's native build under ASan/UBSan, "wasm" is the software Orak the site serves
// (firmware/web), driven by a finger on its real screens. They are checked with backup-words.ts for the keys, stellar-sdk's
// XDR for the preimages, noble for every signature. No network. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import path from "node:path";
import { ed25519 } from "@noble/curves/ed25519.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { falcon512padded } from "@noble/post-quantum/falcon.js";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { Address, Keypair, StrKey, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";
import { OrakLink, PANEL, REPO, TESTNET, addr, bringBack, ed25519FromEntropy, friendLock, orakCode, readKeys, setFriends, u32, unlock, vec, verifyOrak, agentPolicy, orak as orakScVal, type Call } from "../src/index.js";
import { USDC, swapCall, tokenId } from "../src/swap.js";
import { payTo, parsePay } from "../src/sep7.js";
import { ABANDON, ACCOUNT, WASM, XLM, blank, deviceOf, enc, links, preimage, transferInvocation, wasmOrak, type Hands } from "./hands.js";
import { SEP5_24, SEP5_24_ACCOUNT0, independentKeys, matches, presses, typeAll } from "./backup-words.js";

const A_TO = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H";

describe.each(["host", "wasm"])("%s build", (build) => {
const device = (words?: string) => deviceOf(build, words);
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

  const said = (link: OrakLink) => link.log.map((l) => l.line).join("\n");
  const confirm = async (h: Hands) => {
    const done = h.link.wait((m) => m.t === "restored", 20000, "restored");
    expect(await h.link.screen()).toBe("restore");
    h.approve();
    expect(Object.keys(await done).sort()).toEqual(["address", "pq_fp", "t"]);
    return h.link.keys();
  };

  it("takes its 24 words on its own twelve keys, and none of them reaches the laptop", async () => {
    const h = await blank(build), ind = independentKeys(SEP5_24);
    h.enter();
    for (const k of typeAll(SEP5_24)) h.key(k);
    const keys = await confirm(h);
    expect(keys.address).toBe(ind.address);
    expect(Buffer.from(keys.pq).equals(Buffer.from(ind.pq.publicKey))).toBe(true);
    for (const w of SEP5_24.split(" ")) expect(said(h.link)).not.toMatch(new RegExp(`\\b${w}\\b`));
  });

  it("finds a wrong word by its number, and restores once it is right", async () => {
    const h = await blank(build), words = SEP5_24.split(" ");
    h.enter();
    for (const k of typeAll(words.map((w, i) => (i === 6 ? "zoo" : w)).join(" "))) h.key(k);
    expect(await h.link.screen()).toBe("entry"); // the 24 don't add up, so nothing is offered
    for (const k of "07" + presses(words[6])) h.key(k);
    expect((await confirm(h)).address).toBe(independentKeys(SEP5_24).address);
  });

  it("lets the laptop ask for the words, and nothing else while they are typed", async () => {
    const h = await blank(build);
    await h.link.restore();
    expect(await h.link.screen()).toBe("entry");
    for (const k of "2273#") h.key(k);
    for (const t of ["restore", "new_keys"]) {
      const busy = h.link.wait((m) => m.t === "error", 5000, "busy");
      h.link.send({ t });
      expect((await busy).error).toMatch(/^busy/);
    }
    await expect(h.link.request(preimage(transferInvocation(ACCOUNT, A_TO, 1n), true))).rejects.toThrow(/^busy/);
    const left = h.link.wait((m) => m.t === "error", 5000, "cancelled");
    for (const k of "**") h.key(k); // back to the first word, then out
    expect((await left).error).toBe("cancelled on the device");
    expect(await h.link.screen()).toBe("no_keys");
  });

  if (build === "wasm") {
    it("takes no words from the laptop", async () => {
      const { link } = await blank(build);
      const no = link.wait((m) => m.t === "error", 5000, "error");
      await link.restore(SEP5_24);
      expect((await no).error).toMatch(/type the words on the Orak/);
      expect(await link.screen()).toBe("no_keys");
    });

    it("takes them from a finger too, on the keys and the words on its screen", async () => {
      const h = await blank(build);
      h.tap!({ x: 160, y: 437 }); // "I have my 24 words"
      for (const word of SEP5_24.split(" ")) {
        const typed = presses(word).replace(/[0#]/g, ""), at = matches(typed).indexOf(word);
        for (const d of typed) h.tap!({ x: 62 + ((+d - 1) % 3) * 98, y: 275 + Math.floor((+d - 1) / 3) * 56 });
        h.tap!({ x: 86 + (at % 2) * 147, y: 142 + Math.floor(at / 2) * 46 });
      }
      expect((await confirm(h)).address).toBe(independentKeys(SEP5_24).address);
    });
  } else {
    it("the test builds still take test words over the link, if they add up", async () => {
      const { link } = await blank(build);
      const p = link.wait((m) => m.t === "error", 5000, "error");
      await link.restore([...Array(24).fill("abandon")].join(" "));
      expect((await p).error).toMatch(/checksum/);
    });
  }

  it("new words never leave the device", async () => {
    const { link, approve } = await blank(build);
    const done = link.wait((m) => m.t === "new_keys", 20000, "new keys");
    link.send({ t: "new_keys" });
    await new Promise((r) => setTimeout(r, 300));
    approve();
    const m = await done;
    expect(Object.keys(m).sort()).toEqual(["address", "pq_fp", "t"]);
    const heard = link.log.filter((l) => l.dir === "in").map((l) => l.line).join("\n");
    expect(heard).not.toMatch(/"words":/);
    expect(heard).not.toMatch(/(\b[a-z]{3,8}\b[ ,"]+){6}/); // nor a run of plain words anywhere. Its screen is called "words"
  });
});

describe("signing a Soroban authorization", () => {
  for (const withAddress of [true, false]) {
    it(`decodes a transfer and signs it with both keys (preimage type ${withAddress ? 10 : 9})`, async () => {
      const { link, approve, keys } = await device();
      const pre = preimage(transferInvocation(ACCOUNT, A_TO, 125_000_000n), withAddress);
      const { id, review } = await link.request(pre);
      expect(review.title).toBe("Send 12.5 XLM");
      expect(review.to).toBe(A_TO);
      expect(review.amount).toBe("12.5");
      expect(review.asset).toBe("XLM");
      expect(review.network).toBe("Testnet");
      expect(review.mismatch).toBe(false);
      expect(review.payload).toBe(Buffer.from(sha256(pre)).toString("hex"));
      const out = link.outcome(id, 30000);
      approve();
      const s = await out;
      expect(s.signer).toBe(build === "wasm" ? "software" : "host-test");
      expect(s.pq.length).toBe(3309);
      verifyOrak(keys, sha256(pre), s);
    });
  }

  it("signs ML-DSA-65 byte for byte like noble's deterministic FIPS 204 (rnd = 0)", async () => {
    const { link, approve, det } = await device();
    det();
    const pre = preimage(transferInvocation(ACCOUNT, A_TO, 1n));
    const { id } = await link.request(pre);
    const out = link.outcome(id, 30000);
    approve();
    const s = await out;
    const ind = independentKeys(ABANDON);
    const expected = ml_dsa65.sign(sha256(pre), ind.pq.secretKey, {
      context: enc.encode("orak-stellar/v1"),
      extraEntropy: false,
    });
    expect(Buffer.from(s.pq).equals(Buffer.from(expected))).toBe(true);
    const edExpected = ed25519.sign(new Uint8Array([...enc.encode("orak-stellar/v1"), ...sha256(pre)]), ind.edSecret);
    expect(Buffer.from(s.ed).equals(Buffer.from(edExpected))).toBe(true);
  });

  describe("with Falcon-512, when it is asked to", () => {
    const pre = preimage(transferInvocation(ACCOUNT, A_TO, 250_000_000n), true), payload = sha256(pre);
    const message = new Uint8Array([...enc.encode("orak-stellar/falcon-512/v1"), ...payload]);

    /** the software Orak works it out in a frame, and here the frames come from the test */
    const falconKey = (h: Pick<Hands, "link" | "idle">) => {
      const key = h.link.falconKey();
      h.idle?.(200);
      return key;
    };

    it("says that it can, and gives the same key for the same words", async () => {
      const a = await device(ABANDON), b = await device(ABANDON), other = await device(SEP5_24);
      expect((await a.link.getHello()).falcon).toBe(true);
      const key = await falconKey(a);
      expect([key.length, key[0]]).toEqual([897, 9]);
      expect(await falconKey(b)).toEqual(key);
      expect(await falconKey(a)).toEqual(key); // kept after the first time
      expect(await falconKey(other)).not.toEqual(key);
    });

    it("one Orak signs the same payment both ways, and noble's Falcon and ML-DSA each check theirs", async () => {
      const h = await device(), { link, keys, approve } = h;
      const all = { ...keys, falcon: await falconKey(h) };
      const sign = async (pq?: "falcon-512") => {
        const { id, review } = await link.request(pre, { to: A_TO, amount: "25", label: "Alice" }, pq);
        expect([review.title, review.payload, review.mismatch]).toEqual(["Send 25 XLM", Buffer.from(payload).toString("hex"), false]);
        const out = link.outcome(id, 20000);
        approve();
        return out;
      };
      const ml = await sign(), fa = await sign("falcon-512");
      expect([ml.pq.length, fa.pq.length]).toEqual([3309, 666]);
      expect(fa.ed).toEqual(ml.ed); // the classical half is the same
      expect(ml_dsa65.verify(ml.pq, payload, keys.pq, { context: enc.encode("orak-stellar/v1") })).toBe(true);
      expect(falcon512padded.verify(fa.pq, message, all.falcon)).toBe(true);
      verifyOrak(all, payload, ml);
      verifyOrak(all, payload, fa);
      expect(() => verifyOrak(keys, payload, fa)).toThrow(/no Falcon key/);
      for (const at of [0, 1, 41, 300]) {
        const bad = Uint8Array.from(fa.pq);
        bad[at] ^= 1;
        expect(() => verifyOrak(all, payload, { ed: fa.ed, pq: bad })).toThrow(/Falcon-512 signature does not verify/);
      }
      expect(() => verifyOrak(all, sha256(payload), { ed: fa.ed, pq: fa.pq })).toThrow();
    });

    it("the screen shows the same review, and a swapped destination still can't be signed", async () => {
      const { link, approve } = await device();
      const { id, review } = await link.request(pre, { to: ACCOUNT, amount: "25", label: "Alice" }, "falcon-512");
      expect(review.mismatch).toBe(true);
      const no = link.outcome(id, 1500);
      approve();
      await expect(no).rejects.toThrow(/did not answer|owner rejected/); // the only button there is Reject
    });

    it("refuses a signature it doesn't know by name", async () => {
      const { link } = await device();
      await expect(link.request(pre, undefined, "falcon-1024" as never)).rejects.toThrow(/asks for a signature this Orak can't make/);
      await expect(link.request(pre)).resolves.toBeTruthy(); // and the next one is asked as always
    });

    it("has no Falcon key to give before it has its words", async () => {
      await expect((await blank(build)).link.falconKey()).rejects.toThrow(/no keys/);
    });

    it("reads a new Orak with a Falcon key; its code covers all three keys, and half a key is refused", async () => {
      const h = await device(), { keys } = h, next = { ...keys, falcon: await falconKey(h) };
      const ask = async (c: Call) => (await device()).link.request(preimage(new xdr.SorobanAuthorizedInvocation({
        function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({ contractAddress: new Address(c.contract).toScAddress(), functionName: c.fn, args: c.args })),
        subInvocations: [],
      })));
      const THEIRS = StrKey.encodeContract(Buffer.alloc(32, 9));
      expect((await ask({ contract: ACCOUNT, fn: "propose_rotation", args: [u32(0), orakScVal(next)] })).review.title).toBe("Replace Orak key 0");
      const code = (await ask(bringBack(THEIRS, ACCOUNT, 4, 0, next))).review.code;
      expect(code).toBe(orakCode(0, next));
      expect(code).not.toBe(orakCode(0, keys));
      const good = Buffer.from(orakScVal(next).toXDR()), at = good.indexOf(Buffer.from(next.falcon)), cut = Buffer.concat([good.subarray(0, at - 4), Buffer.from([0, 0, 3, 128]), good.subarray(at, at + 896), good.subarray(at + 900)]);
      const short = xdr.ScVal.fromXDR(cut.toString("base64"), "base64"); // 896 bytes instead of 897 (and its three bytes of padding)
      await expect(ask({ contract: ACCOUNT, fn: "propose_rotation", args: [u32(0), short] })).rejects.toThrow(/a new key it can't read/);
      expect(() => orakScVal({ ...next, falcon: next.falcon.slice(1) })).toThrow(/897/);
    });
  });

  it("catches a swapped destination: WON'T SIGN, a hold does nothing, Reject answers", async () => {
    const { link, approve, reject } = await device();
    const attacker = "GAJCCCRIRXAYEU2ATNQAFYH4E2HKLN2LCKM2VPXCTJKIBVTRSOLEGCJZ";
    const pre = preimage(transferInvocation(ACCOUNT, attacker, 500_000_000n));
    const { id, review } = await link.request(pre, { to: A_TO, amount: "50", label: "Alice" });
    expect(review.mismatch).toBe(true);
    expect(review.to).toBe(attacker);
    const out = link.outcome(id, 4000);
    const refused = expect(out).rejects.toThrow(/laptop showed something else/);
    if (build === "host") approve(); // the hold button isn't there; nothing happens
    reject(true);
    await refused;
  });

  it("a caller that only gives its name: the name is shown as what it calls itself, and nothing else on the screen changes", async () => {
    const pre = preimage(transferInvocation(ACCOUNT, A_TO, 50_000_000_000n)), quiet = await device(), named = await device();
    expect((await quiet.link.request(pre)).review.mismatch).toBe(false);
    const { id, review } = await named.link.request(pre, { label: "Quantum computer, demo" });
    expect(review).toMatchObject({ mismatch: false, to: A_TO, amount: "5000" });
    if (build === "wasm") {
      const a = quiet.seen!(), b = named.seen!(), rows = new Set<number>();
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) rows.add(Math.floor(i / 1280));
      expect(Math.min(...rows)).toBeGreaterThan(330); // under the last fact, which ends there
      expect(Math.max(...rows)).toBeLessThan(356);
    }
    const signed = named.link.outcome(id, 8000);
    named.approve();
    verifyOrak(named.keys, sha256(pre), await signed); // a name is no reason to refuse: the person decides
  });

  it("an amount the laptop understated is a mismatch too", async () => {
    const { link } = await device();
    const pre = preimage(transferInvocation(ACCOUNT, A_TO, 9_000_000_000n));
    const { review } = await link.request(pre, { to: A_TO, amount: "9" });
    expect(review.mismatch).toBe(true);
  });

  describe("what it can't show in full, it doesn't sign", () => {
    const TOKEN = StrKey.encodeContract(Buffer.alloc(32, 9)), pay = () => transferInvocation(ACCOUNT, A_TO, 1n);
    const call = (on: string, functionName: string, args: xdr.ScVal[] = [], subInvocations: xdr.SorobanAuthorizedInvocation[] = []) =>
      new xdr.SorobanAuthorizedInvocation({
        function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({ contractAddress: new Address(on).toScAddress(), functionName, args })),
        subInvocations,
      });
    const who = (a: string) => new Address(a).toScVal(), i128 = (n: bigint) => nativeToScVal(n, { type: "i128" }), none = xdr.ScVal.scvVoid();
    const hiding = new xdr.SorobanAuthorizedInvocation({ function: pay().function, subInvocations: [pay()] });
    const wasm = new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeCreateContractHostFn(new xdr.CreateContractArgs({
        contractIdPreimage: xdr.ContractIdPreimage.contractIdPreimageFromAddress(new xdr.ContractIdPreimageFromAddress({ address: new Address(ACCOUNT).toScAddress(), salt: Buffer.alloc(32, 1) })),
        executable: xdr.ContractExecutable.contractExecutableWasm(Buffer.alloc(32, 2)),
      })),
      subInvocations: [],
    });
    it.each<[string, xdr.SorobanAuthorizedInvocation, string, string]>([
      ["a token's approve, which lets somebody take the money later", call(XLM, "approve", [who(ACCOUNT), who(A_TO), i128(10n ** 15n), xdr.ScVal.scvU32(9e6)]), "it calls approve", XLM],
      ["a call it doesn't know, without arguments", call(TOKEN, "claim"), "it calls claim", TOKEN],
      ["a name with other letters in it", call(TOKEN, 'a"\nb'), "it calls a??b", TOKEN],
      ["a payment in a token it doesn't know", transferInvocation(ACCOUNT, A_TO, 10n, TOKEN), "a payment in a token it doesn't know", TOKEN],
      ["a second payment inside a payment", hiding, "a payment with something else in it", XLM],
      ["a transfer with an argument too many", call(XLM, "transfer", [who(ACCOUNT), who(A_TO), i128(1n), i128(2n)]), "it calls transfer", XLM],
      ["a new contract", wasm, "it makes a new contract", ""],
      ["a payment inside an account change", call(ACCOUNT, "cancel_rotation", [], [pay()]), "an account change with something else in it", ACCOUNT],
      ["a payment inside turning the agent off", call(ACCOUNT, "set_agent", [none], [pay()]), "an account change with something else in it", ACCOUNT],
      ["a change on another account", call(TOKEN, "set_daily_limit", [i128(1n)]), "a change on another account", TOKEN],
      ["a new key it can't read", call(ACCOUNT, "propose_rotation", [xdr.ScVal.scvU32(0), xdr.ScVal.scvMap([])]), "a new key it can't read", ACCOUNT],
      ["a passkey of the wrong length", call(ACCOUNT, "set_passkey", [xdr.ScVal.scvBytes(Buffer.alloc(64))]), "it calls set_passkey", ACCOUNT],
    ])("%s", async (_, inv, why, contract) => {
      for (const claim of [undefined, { to: A_TO, amount: "0.0000001" }]) {
        const { link } = await device(), said = link.wait((m) => m.t === "refused", 5000, "the refusal");
        await expect(link.request(preimage(inv), claim)).rejects.toThrow(`Orak won't sign: ${why}`);
        expect(await said).toMatchObject({ reason: why, contract });
        expect(await link.screen()).toBe("refused");
      }
    });
    it("a passkey it can: with its fingerprint", async () => {
      const { link } = await device(), key = Buffer.alloc(65, 4);
      expect((await link.request(preimage(call(ACCOUNT, "set_passkey", [xdr.ScVal.scvBytes(key)])))).review.title).toBe("Set a new passkey");
    });
    it.each<[string, xdr.ScVal[], string]>([
      ["cancel_rotation", [], "Cancel the key rotation"], ["set_agent", [none], "Turn the agent off"],
      ["set_passkey", [none], "Remove the passkey"], ["set_daily_limit", [i128(5n)], "Change the daily limit"],
    ])("the account's own %s still can be signed", async (fn, args, title) => {
      const { link } = await device();
      expect((await link.request(preimage(call(ACCOUNT, fn, args)))).review.title).toBe(title);
    });
  });

  it("shows a shop's memo apart from its address, and holds the laptop to the token it named", async () => {
    const { link, reject } = await device();
    const uri = `web+stellar:pay?destination=${A_TO}&amount=1.5&asset_code=USDC&asset_issuer=${USDC.issuer}&memo=1042&memo_type=MEMO_ID&network_passphrase=${encodeURIComponent(TESTNET.passphrase)}`;
    const { to } = payTo(parsePay(uri)), pre = preimage(transferInvocation(ACCOUNT, to, 15_000_000n, tokenId(USDC)));
    const a = await link.request(pre, { to, amount: "1.5", asset: "USDC" });
    expect(a.review).toMatchObject({ title: "Send 1.5 USDC", memo: "1042", to, mismatch: false });
    const out = expect(link.outcome(a.id, 4000)).rejects.toThrow();
    reject();
    await out;
    expect((await link.request(pre, { to, amount: "1.5", asset: "XLM" })).review.mismatch).toBe(true);
  });

  describe("a swap on Soroswap", () => {
    const [xlm, usdc] = [XLM, tokenId(USDC)], PAIR = StrKey.encodeContract(Buffer.alloc(32, 5));
    const fn = (c: string, name: string, args: xdr.ScVal[], sub: xdr.SorobanAuthorizedInvocation[] = []) =>
      new xdr.SorobanAuthorizedInvocation({
        function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({ contractAddress: new Address(c).toScAddress(), functionName: name, args })),
        subInvocations: sub,
      });
    const swap = (o: { account?: string; router?: string; name?: string; pays?: bigint; path?: string[]; from?: string; token?: string; more?: boolean } = {}) => {
      const [a, b] = o.path ?? [xlm, usdc], call = swapCall(o.account ?? ACCOUNT, a, b, 26_000_000n, 15_000_000n);
      const pay = transferInvocation(o.from ?? ACCOUNT, PAIR, o.pays ?? 26_000_000n, o.token ?? a);
      return preimage(fn(o.router ?? call.contract, o.name ?? call.fn, call.args, o.more ? [pay, transferInvocation(ACCOUNT, A_TO, 1n)] : [pay]));
    };
    it("is read in full: what goes, and the least that comes back", async () => {
      const { link } = await device();
      expect((await link.request(swap())).review).toMatchObject({ title: "Swap 2.6 XLM", amount: "2.6", asset: "XLM", to: "", mismatch: false });
    });
    it.each([
      ["another router", { router: StrKey.encodeContract(Buffer.alloc(32, 6)) }],
      ["another function", { name: "swap_tokens_for_exact_tokens" }],
      ["more leaving than it says", { pays: 26_000_001n }],
      ["another token leaving", { token: usdc }],
      ["a second payment inside", { more: true }],
      ["the money going to another account", { account: PAIR }],
      ["a token it doesn't know", { path: [xlm, PAIR] }],
    ])("with %s it isn't one, and isn't signed", async (_, o) => {
      const { link } = await device();
      await expect(link.request(swap(o))).rejects.toThrow(/won't sign: it calls swap_/);
    });
    it("a laptop that calls it a payment gets WON'T SIGN", async () => {
      const { link } = await device();
      expect((await link.request(swap(), { to: A_TO, amount: "2.6" })).review.mismatch).toBe(true);
    });
  });

  describe("an allowance for an agent", () => {
    const KEY = new Uint8Array(32).fill(9), FP = "#" + Buffer.from(sha256(KEY)).toString("hex").slice(0, 8);
    const allow = (o: { on?: string; token?: string; to?: string[]; pay?: bigint; day?: bigint; more?: boolean } = {}) =>
      preimage(new xdr.SorobanAuthorizedInvocation({
        function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({
          contractAddress: new Address(o.on ?? ACCOUNT).toScAddress(), functionName: "set_agent",
          args: [agentPolicy({ key: KEY, token: o.token ?? XLM, recipients: o.to ?? [A_TO], perPayment: o.pay ?? 50_000_000n, perDay: o.day ?? 120_000_000n })],
        })),
        subInvocations: o.more ? [transferInvocation(ACCOUNT, A_TO, 1n)] : [],
      }));
    const claim = { to: A_TO, amount: "5", asset: "XLM", day: "12" };
    it("shows the most for a payment and for a day, the whole address it may pay, and whose key it is", async () => {
      const { link } = await device();
      expect((await link.request(allow(), claim)).review).toMatchObject({ title: "Set the agent allowance", to: A_TO, amount: "5", asset: "XLM", day: "12", agent: FP, mismatch: false });
    });
    it("in USDC too", async () => {
      const { link } = await device();
      expect((await link.request(allow({ token: tokenId(USDC) }))).review).toMatchObject({ asset: "USDC", amount: "5" });
    });
    const other = StrKey.encodeContract(Buffer.alloc(32, 6));
    it.each([
      ["another address", { to: [other] }],
      ["a bigger payment", { pay: 60_000_000n }],
      ["more in a day", { day: 1_200_000_000n }],
      ["another token", { token: tokenId(USDC) }],
    ])("WON'T SIGN when the laptop showed %s", async (_, o) => {
      const { link } = await device();
      expect((await link.request(allow(o), claim)).review.mismatch).toBe(true);
    });
    it("nor when it was called a payment, or a payment was called an allowance", async () => {
      const a = await device(), b = await device();
      expect((await a.link.request(allow(), { to: A_TO, amount: "5" })).review.mismatch).toBe(true);
      expect((await b.link.request(preimage(transferInvocation(ACCOUNT, A_TO, 50_000_000n)), claim)).review.mismatch).toBe(true);
    });
    it.each([
      ["two addresses", { to: [A_TO, other] }, /pays 2 addresses/],
      ["nobody", { to: [] }, /pays 0 addresses/],
      ["a token it doesn't know", { token: other }, /token it doesn't know/],
      ["another account", { on: other }, /another account/],
      ["a payment hidden in it", { more: true }, /something else in it/],
    ])("refuses what it can't show in full: %s", async (_, o, why) => {
      const { link } = await device();
      await expect(link.request(allow(o))).rejects.toThrow(why);
    });
  });

  describe("trusted friends", () => {
    const C1 = StrKey.encodeContract(Buffer.alloc(32, 21)), five = [A_TO, C1, ...[1, 2, 3].map((i) => StrKey.encodeEd25519PublicKey(Buffer.alloc(32, i)))];
    const call = (c: Call, more = false) => preimage(new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({ contractAddress: new Address(c.contract).toScAddress(), functionName: c.fn, args: c.args })),
      subInvocations: more ? [transferInvocation(ACCOUNT, A_TO, 1n)] : [],
    }));
    const list = (who: string[], need: number): Call => ({ contract: ACCOUNT, fn: "set_friends", args: [vec(who.map(addr)), u32(need)] });
    it.each<[string[], number, string]>([[five.slice(0, 2), 2, "All 2 friends"], [five.slice(0, 3), 2, "Any 2 of 3 friends"], [five, 3, "Any 3 of 5 friends"]])
    ("a new list shows how many must agree, and every address of it whole: %#", async (who, need, title) => {
      const { link } = await device();
      expect((await link.request(call(setFriends(ACCOUNT, who, need)))).review).toMatchObject({ title, friends: who, to: "", amount: "", mismatch: false });
    });
    it("no more friends, and unlocking, are said as what they are", async () => {
      const a = await device(), b = await device(), none = (await a.link.request(call(setFriends(ACCOUNT, [], 0)))).review;
      expect(none.title).toBe("Remove all friends");
      expect(none.friends).toBeUndefined();
      expect((await b.link.request(call(unlock(ACCOUNT)))).review.title).toBe("Unlock the account");
    });
    const six = [...five, StrKey.encodeEd25519PublicKey(Buffer.alloc(32, 7))];
    it.each<[string, Call, RegExp, boolean?]>([
      ["six friends", list(six, 3), /a list of 6 friends, the screen shows 5/],
      ["one friend who is enough", list(five.slice(0, 1), 1), /a list of friends it can't read/],
      ["one of two is enough", list(five.slice(0, 2), 1), /a list of friends it can't read/],
      ["more must agree than there are", list(five.slice(0, 2), 3), /a list of friends it can't read/],
      ["an empty list with a number", list([], 2), /a list of friends it can't read/],
      ["a friend that is no address", { contract: ACCOUNT, fn: "set_friends", args: [vec([addr(A_TO), u32(1)]), u32(2)] }, /a list of friends it can't read/],
      ["friends of another account", setFriends(C1, five, 3), /a change on another account/],
      ["unlocking another account", unlock(C1), /a change on another account/],
      ["a payment hidden in the list", setFriends(ACCOUNT, five, 3), /something else in it/, true],
      ["a payment hidden in the unlocking", unlock(ACCOUNT), /something else in it/, true],
    ])("doesn't sign %s", async (_, c, why, more) => {
      const { link } = await device();
      await expect(link.request(call(c, more))).rejects.toThrow(why);
    });

    describe("somebody else's account, with this Orak as the friend", () => {
      const THEIRS = C1, k = independentKeys(SEP5_24), next = { ed: Uint8Array.from(StrKey.decodeEd25519PublicKey(k.address)), pq: k.pq.publicKey };
      it("locking names it as that, and is never called a payment", async () => {
        const a = await device(), b = await device(), c = call(friendLock(THEIRS, ACCOUNT));
        expect((await a.link.request(c)).review).toMatchObject({ title: "Lock a friend's account", mismatch: false });
        expect((await b.link.request(c, { to: THEIRS, amount: "1" })).review.mismatch).toBe(true);
      });
      it("bringing it back shows the new Orak's code, the one the pages work out", async () => {
        for (const slot of [0, 2]) {
          const { link } = await device();
          expect((await link.request(call(bringBack(THEIRS, ACCOUNT, 4, slot, next)))).review).toMatchObject({ title: "Bring a friend's account back", code: orakCode(slot, next) });
        }
        expect(orakCode(0, next)).toMatch(/^[A-Z2-7]{4}-[A-Z2-7]{4}-[A-Z2-7]{4}$/);
        expect(orakCode(0, next)).not.toBe(orakCode(2, next));
      });
      it.each<[string, Call, RegExp, boolean?]>([
        ["in another friend's name", friendLock(THEIRS, A_TO), /help in somebody else's name/],
        ["on its own account", friendLock(ACCOUNT, ACCOUNT), /help for no other account/],
        ["with a payment hidden in it", bringBack(THEIRS, ACCOUNT, 4, 0, next), /something else in it/, true],
        ["with half a key", { ...bringBack(THEIRS, ACCOUNT, 4, 0, next), args: [addr(ACCOUNT), u32(4), u32(0), xdr.ScVal.scvMap([])] }, /a new key it can't read/],
        ["with an argument too many", { ...friendLock(THEIRS, ACCOUNT), args: [addr(ACCOUNT), u32(1)] }, /it calls friend_lock/],
      ])("doesn't sign help %s", async (_, c, why, more) => {
        const { link } = await device();
        await expect(link.request(call(c, more))).rejects.toThrow(why);
      });
    });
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
});

describe("the software Orak's hands", () => {
  const fresh = async () => {
    const entropy = Uint8Array.from({ length: 32 }, (_, i) => i);
    const saved: Uint8Array[] = [];
    const w = await wasmOrak({ load: () => entropy, save: (e) => void saved.push(e) });
    const link = new OrakLink(w.o);
    links.push(link);
    await link.getHello(5000);
    return { ...w, link, entropy, saved };
  };

  it("boots with the keys in its flash, and they are the keys the words give", async () => {
    const { link, entropy, saved } = await fresh();
    const k = await link.keys();
    expect(Keypair.fromRawEd25519Seed(Buffer.from(ed25519FromEntropy(entropy))).publicKey()).toBe(k.address);
    expect(link.hello!.signer).toBe("software");
    expect(link.hello!.board).toMatch(/not the device/);
    // these came from before the vault: it took them in, and the next start finds nothing left to do
    expect(readKeys(saved.at(-1)!)).toEqual(entropy);
    const again: Uint8Array[] = [];
    await wasmOrak({ load: () => saved.at(-1)!, save: (e) => void again.push(e) });
    expect(again.length).toBe(0);
  });

  it("a short hold, or a finger that slides off, signs nothing", async () => {
    const { o, press, run, link } = await fresh();
    await link.request(preimage(transferInvocation(ACCOUNT, A_TO, 1n)));
    press(PANEL.hold, 900);
    expect(o.screen()).toBe("review");
    o.touch(PANEL.hold.x, PANEL.hold.y, true);
    run(600);
    expect(o.hold()).toBeGreaterThan(0.3);
    o.touch(20, 200, true);
    run(900);
    o.touch(20, 200, false);
    run(200);
    expect(o.hold()).toBe(0);
    expect(o.screen()).toBe("review");
    expect(link.log.some((l) => l.line.includes('"signed"'))).toBe(false);
  });

  it("a finger that slides off and comes back must lift before it can hold again", async () => {
    const { o, press, run, link } = await fresh();
    await link.request(preimage(transferInvocation(ACCOUNT, A_TO, 1n)));
    run(200);
    for (const [x, y, ms] of [[PANEL.hold.x, PANEL.hold.y, 600], [PANEL.hold.x, 300, 100], [PANEL.hold.x, PANEL.hold.y, 1600]]) {
      o.touch(x, y, true);
      run(ms);
    }
    expect(o.hold()).toBe(0);
    expect(o.screen()).toBe("review");
    o.touch(PANEL.hold.x, PANEL.hold.y, false);
    press(PANEL.hold, PANEL.holdMs);
    expect(o.screen()).toBe("signed");
  });

  it("# on the keypad holds the button: 1.2 s signs, letting go early doesn't", async () => {
    const { o, run, link } = await fresh();
    await link.request(preimage(transferInvocation(ACCOUNT, A_TO, 1n)));
    run(200);
    expect(o.key("#", true)).toBe(true);
    run(900);
    expect(o.hold()).toBeGreaterThan(0.6);
    expect(o.key("#", false)).toBe(true);
    run(900);
    expect(o.hold()).toBe(0);
    expect(o.screen()).toBe("review");
    o.key("#", true);
    run(PANEL.holdMs + 400);
    expect(o.screen()).toBe("signed");
    o.key("#", false);
    run(100);
    expect(o.screen()).toBe("signed"); // the hold that signed doesn't also press Done
    expect(o.key("#", true)).toBe(true);
    o.key("#", false);
    expect(o.screen()).toBe("home");
  });

  it("a # that was already down when the request arrived signs nothing", async () => {
    const { o, run, link } = await fresh();
    expect(o.key("#", true)).toBe(false); // nothing to hold on the home screen
    await link.request(preimage(transferInvocation(ACCOUNT, A_TO, 1n)));
    run(3000);
    expect(o.hold()).toBe(0);
    expect(o.screen()).toBe("review");
  });

  it("* rejects, the digits mean nothing to it, and # can't get past WON'T SIGN", async () => {
    const { o, run, link } = await fresh();
    await link.request(preimage(transferInvocation(ACCOUNT, A_TO, 1n)));
    run(200);
    for (const d of "0123456789") expect(o.key(d, true) || o.key(d, false)).toBe(false);
    expect(o.key("*", true)).toBe(true);
    expect(o.screen()).toBe("rejected");
    run(200);
    expect(o.key("*", true)).toBe(true);
    expect(o.screen()).toBe("home");
    await link.request(preimage(transferInvocation(ACCOUNT, A_TO, 1n)), { to: ACCOUNT, amount: "0.0000001", label: "Alice" });
    run(200);
    expect(o.key("#", true)).toBe(false);
    run(3000);
    expect(o.screen()).toBe("review");
  });

  it("a second request can't replace the one on the screen", async () => {
    const { link } = await fresh();
    await link.request(preimage(transferInvocation(ACCOUNT, A_TO, 1n)));
    await expect(link.request(preimage(transferInvocation(ACCOUNT, A_TO, 2n)))).rejects.toThrow(/busy/);
  });

  it("is the build its manifest names, drawn with an untouched Orak shell", () => {
    const sha = (f: string) => Buffer.from(sha256(fs.readFileSync(f))).toString("hex");
    if (!process.env.ORAK_WASM) expect(JSON.parse(fs.readFileSync(WASM + ".json", "utf8")).sha256).toBe(sha(WASM));
    const ui = path.join(REPO, "firmware/orak_stellar/src/ui");
    const pinned = [...fs.readFileSync(path.join(ui, "SHELL.txt"), "utf8").matchAll(/^([0-9a-f]{64})  (\S+)$/gm)];
    expect(pinned.length).toBe(2);
    for (const [, want, file] of pinned) expect(sha(path.join(ui, file))).toBe(want);
  });
});

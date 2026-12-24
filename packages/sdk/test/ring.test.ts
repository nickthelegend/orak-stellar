// The sealed way between a laptop and the phone in your hand, over the real relay: what each side can read, what a relay that
// lies can do, and a whole payment signed by the firmware on the other side. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { ed25519 } from "@noble/curves/ed25519.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LIMITS, serve } from "../../relay/src/relay.js";
import { OrakLink, PANEL, RingLink, answer, fromB64, isCode, letIn, memoryFlash, newCode, newPass, readLine, Ring, Sealed, signLine, toB64, type RingPass, type RingState } from "../src/browser.js";
import { ACCOUNT, preimage, transferInvocation, wasmOrak } from "./hands.js";

const pair = async (code = newCode()) => {
  const passes = [await newPass(code), await newPass(code)] as const;
  return { code, passes, laptop: await Sealed.start("laptop", passes[0]), phone: await Sealed.start("phone", passes[1]) };
};
/** What a browser gives back from IndexedDB: a structured clone. */
const kept = (p: RingPass): RingPass => structuredClone(p);
const shake = async (laptop: Sealed, phone: Sealed) => {
  const a = await laptop.open(await phone.greet());
  return { a, b: await phone.open(a.answer!) };
};

describe("the sealed channel", () => {
  it("a code is 32 random bytes, and only a code is one", () => {
    expect(isCode(newCode())).toBe(true);
    expect(newCode()).not.toBe(newCode());
    for (const s of ["", "abc", newCode() + "A", newCode().slice(1) + "/"]) expect(isCode(s)).toBe(false);
  });

  it("both sides agree, and hear each other in both directions", async () => {
    const { laptop, phone } = await pair();
    expect(laptop.room).toBe(phone.room);
    const { a, b } = await shake(laptop, phone);
    expect([a.fresh, b.fresh, laptop.ready, phone.ready]).toEqual([true, true, true, true]);
    for (const x of ["one", "two", "grüße"]) {
      expect((await phone.open(await laptop.seal(x))).said).toBe(x);
      expect((await laptop.open(await phone.seal(x))).said).toBe(x);
    }
  });

  it("no side can speak before the other is there", async () => {
    const { laptop } = await pair();
    await expect(laptop.seal("x")).rejects.toThrow("nobody is there");
  });

  it("the room's number and the messages don't contain the code or the text", async () => {
    const { code, laptop, phone } = await pair(), hello = await phone.greet();
    const { answer } = await laptop.open(hello);
    await phone.open(answer!);
    const latin = (b: Uint8Array) => Buffer.from(b).toString("latin1"), seen = [laptop.room, ...[hello, answer!, await laptop.seal("send 10 XLM to Alice")].map(latin)].join(" ");
    for (const no of [code, latin(Buffer.from(code, "base64url")), "XLM", "Alice", latin(laptop.pass.pub), latin(laptop.pass.pub.slice(1, 33))]) expect(seen).not.toContain(no);
  });

  it("messages come in four sizes only", async () => {
    const { laptop, phone } = await pair();
    await shake(laptop, phone);
    const sizes = [];
    for (const n of [1, 200, 254, 255, 1000, 4000, 8192]) sizes.push((await laptop.seal("x".repeat(n))).length - 25);
    expect(sizes).toEqual([256, 256, 256, 1024, 1024, 4096, 8448]);
    await expect(laptop.seal("x".repeat(9000))).rejects.toThrow("too long");
  });

  it("a changed, repeated, turned round or older message says nothing", async () => {
    const { laptop, phone } = await pair();
    await shake(laptop, phone);
    const one = await laptop.seal("one");
    for (const at of [0, 4, 8, 9, 60, one.length - 1]) {
      const bad = one.slice();
      bad[at] ^= 1;
      expect((await phone.open(bad)).said).toBeUndefined();
    }
    expect((await laptop.open(one)).said).toBeUndefined(); // sent back to who said it
    expect((await phone.open(one)).said).toBe("one");
    expect(await phone.open(one)).toEqual({}); // twice
    expect(phone.ready).toBe(true);
  });

  it("a relay that swallows a message can't hide it: the session begins again", async () => {
    const { laptop, phone } = await pair();
    await shake(laptop, phone);
    await laptop.seal("swallowed");
    const x = await phone.open(await laptop.seal("the next"));
    expect(x.said).toBeUndefined();
    const { answer, fresh } = await laptop.open(x.answer!);
    expect(fresh).toBe(true);
    await phone.open(answer!);
    expect((await phone.open(await laptop.seal("again"))).said).toBe("again");
  });

  it("somebody without the code gets no answer", async () => {
    const { laptop } = await pair(), stranger = await pair();
    expect(await laptop.open(await stranger.phone.greet())).toEqual({});
    expect(laptop.ready).toBe(false);
  });

  it("the first phone stays: another one with the same code isn't let in, not even later", async () => {
    const { code, laptop, phone } = await pair();
    await shake(laptop, phone);
    const second = await Sealed.start("phone", await newPass(code));
    expect(await laptop.open(await second.greet())).toEqual({});
    expect((await phone.open(await laptop.seal("still you"))).said).toBe("still you");
  });

  it("who has the code but not the keys can't read what was said", async () => {
    const { code, laptop, phone } = await pair(), hello = await phone.greet(), { answer } = await laptop.open(hello);
    await phone.open(answer!);
    const said = await laptop.seal("10 XLM"), thief = await Sealed.start("phone", await newPass(code));
    await thief.greet();
    expect(await thief.open(answer!)).toEqual({}); // it answers another hello
    expect(await thief.open(said)).toEqual({});
    const late = await Sealed.start("laptop", await newPass(code));
    await late.open(hello); // replays the phone's own word to itself
    expect(await late.open(await phone.seal("signed"))).toEqual({});
  });

  it("an old answer, played again, doesn't move the phone to other keys", async () => {
    const { laptop, phone } = await pair(), { answer } = await laptop.open(await phone.greet());
    await phone.open(answer!);
    expect(await phone.open(answer!)).toEqual({});
    expect((await laptop.open(await phone.seal("fine"))).said).toBe("fine");
    await phone.greet();
    expect(await phone.open(answer!)).toEqual({}); // nor after a reload
  });

  it("a hello that comes twice gets the same answer, and the session stays as it is", async () => {
    const { laptop, phone } = await pair(), hello = await phone.greet(), one = await laptop.open(hello), two = await laptop.open(hello);
    expect([one.fresh, two.fresh, two.answer]).toEqual([true, undefined, one.answer]);
    await phone.open(one.answer!), await phone.open(two.answer!);
    expect((await laptop.open(await phone.seal("still one"))).said).toBe("still one");
  });

  it("what a side keeps are keys that no script can read, and nothing of a session", async () => {
    const { passes, laptop, phone } = await pair();
    await shake(laptop, phone);
    await laptop.seal("counted");
    for (const p of passes) {
      expect(Object.keys(p).sort()).toEqual(["code", "key", "other", "pub", "room", "seat"]);
      expect([p.code.extractable, p.key.extractable]).toEqual([false, false]);
      for (const how of ["raw", "jwk", "pkcs8"] as const) for (const k of [p.code, p.key]) await expect(crypto.subtle.exportKey(how as "raw", k)).rejects.toThrow();
    }
  });

  it("a reload of either side, in the middle, gives new keys: no number is ever used twice with one key", async () => {
    const { passes, laptop, phone } = await pair(), seen: string[] = [];
    /** the first three of a session in both directions, the same words each time. One key counting from zero twice would seal them the same */
    const talk = async (l: Sealed, p: Sealed) => {
      const both: Uint8Array[][] = [[], []];
      for (let i = 0; i < 3; i++) for (const [n, from, to] of [[0, l, p], [1, p, l]] as const) {
        const m = await from.seal("the same words");
        expect((await to.open(m)).said).toBe("the same words");
        seen.push(Buffer.from(m).toString("hex"));
        both[n].push(m);
      }
      return both;
    };
    await shake(laptop, phone);
    const one = await talk(laptop, phone);

    const phone2 = await Sealed.start("phone", kept(passes[1])); // an iPhone throws a page away, and starts it anew
    expect(phone2.ready).toBe(false);
    await expect(phone2.seal("x")).rejects.toThrow("nobody is there");
    await shake(laptop, phone2);
    const two = await talk(laptop, phone2);

    const laptop2 = await Sealed.start("laptop", kept(passes[0]));
    const { answer } = await phone2.open(await laptop2.greet()); // the laptop asks, the phone introduces itself again
    const x = await laptop2.open(answer!);
    expect((await phone2.open(x.answer!)).fresh).toBe(true);
    const three = await talk(laptop2, phone2);

    expect(new Set(seen).size).toBe(18);
    for (const n of [0, 1]) for (const i of [0, 1, 2]) {
      const [a, b, c] = [one, two, three].map((s) => s[n][i]);
      expect(a.slice(0, 9)).toEqual(b.slice(0, 9)); // the same number each time
      expect(new Set([a, b, c].map((m) => Buffer.from(m.slice(9, 25)).toString("hex"))).size).toBe(3); // under other keys
    }
    // and what was said before a reload is worth nothing after it: played back to either side, in order or as the next one
    for (const m of [...one[0], ...two[0]]) expect(await phone2.open(m)).toEqual({});
    for (const m of [...one[1], ...two[1]]) expect(await laptop2.open(m)).toEqual({});
    expect((await laptop2.open(await phone2.seal("still here"))).said).toBe("still here");
  });

  it("a hello from before a reload, played back, leads to nothing: its keys are new, and the phone doesn't take them", async () => {
    const { passes, laptop, phone } = await pair(), hello = await phone.greet(), { answer } = await laptop.open(hello);
    await phone.open(answer!);
    const old = await phone.seal("signed"), laptop2 = await Sealed.start("laptop", kept(passes[0]));
    const x = await laptop2.open(hello); // the relay plays the first hello back to the laptop that has just started
    expect((await laptop2.open(old)).said).toBeUndefined(); // the old session doesn't come back with it
    expect(await phone.open(x.answer!)).toEqual({});
    await shake(laptop2, phone); // and the real phone still gets in
    expect((await phone.open(await laptop2.seal("fine"))).said).toBe("fine");
  });
});

describe("the door on the phone", () => {
  it("lets six requests in and writes them out anew", () => {
    for (const t of ["hello", "keys", "screen", "again", "new_keys"]) expect(readLine(letIn(JSON.stringify({ t, words: "w1 w2", x: 1 }))!)).toEqual({ t });
    const ask = { t: "sign", id: "r1", preimage: "AAAA", claim_to: "GA", claim_amount: "1", claim_label: "Alice", claim_asset: "XLM", claim_day: "2" };
    expect(readLine(letIn(signLine(JSON.stringify({ ...ask, extra: "no" })))!)).toEqual(ask);
  });
  it("lets nothing else in, whatever it is dressed as", () => {
    for (const l of ["", "x", "[]", "null", '{"t":1}', '{"t":"touch","x":212,"y":437,"ms":1500}', '{"t":"restore","words":"w1"}', '{"t":"restore"}', '{"t":"lock"}', '{"t":"toString"}', '{"t":"__proto__"}', '{"t":"sign","id":5,"preimage":"AA"}']) expect(letIn(l)).toBeNull();
    // two answers to "what is it": the firmware would read the first, JavaScript the second. What goes in is only the second
    expect(letIn('{"t":"touch","t":"hello"}')).toBe(signLine('{"t":"hello"}'));
  });
});

describe("over the relay", () => {
  let server: Server, url: string;
  beforeAll(async () => {
    server = serve();
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/relay`;
  });
  afterAll(() => (server.closeAllConnections(), void server.close()));
  const until = async (what: () => unknown, ms = 10_000) => {
    for (const t0 = Date.now(); !what(); await new Promise((r) => setTimeout(r, 10))) if (Date.now() - t0 > ms) throw new Error("it never happened: " + what);
  };

  /** A phone as the page makes it: the real firmware behind the door. */
  async function phoneOn(pass: RingPass, flash = memoryFlash(crypto.getRandomValues(new Uint8Array(32))), net: typeof fetch = fetch, waitMs = 500) {
    const { o, run, press } = await wasmOrak(flash), ring = await Ring.start("phone", pass, { url, waitMs, fetch: net }), heard: string[] = [];
    ring.on("line", (l: string) => heard.push((JSON.parse(l) as { t: string }).t));
    answer(ring, o, () => (flash.load()?.length ?? 0) > 4);
    const ticks = setInterval(() => run(64), 8);
    return { o, run, press, ring, heard, stop: () => (clearInterval(ticks), ring.close()) };
  }
  const TO = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H";

  it("a payment asked on the laptop is read, held and signed on the phone, with both signatures", async () => {
    const code = newCode(), laptop = await Ring.start("laptop", await newPass(code), { url, waitMs: 500 }), link = new OrakLink(laptop);
    expect(laptop.state).toBe("none");
    const phone = await phoneOn(await newPass(code));
    await until(() => laptop.sealed.ready && laptop.state === "here");
    expect((await link.getHello()).signer).toBe("software");
    const keys = await link.keys(), pre = preimage(transferInvocation(ACCOUNT, TO, 100_000_000n));
    const { id, review } = await link.request(pre, { to: TO, amount: "10" });
    expect([review.to, review.amount, review.mismatch]).toEqual([TO, "10", false]);
    const signed = link.outcome(id);
    phone.press(PANEL.hold, PANEL.holdMs);
    const s = await signed, ctx = new TextEncoder().encode("orak-stellar/v1");
    expect(ed25519.verify(s.ed, Uint8Array.from([...ctx, ...s.payload]), keys.ed)).toBe(true);
    expect(ml_dsa65.verify(s.pq, s.payload, keys.pq, { context: ctx })).toBe(true);
    await phone.stop();
    await until(() => laptop.state === "away");
    await laptop.close();
  });

  it("the laptop can't press, type or lock for the person", async () => {
    const code = newCode(), laptop = await Ring.start("laptop", await newPass(code), { url, waitMs: 500 }), link = new OrakLink(laptop), phone = await phoneOn(await newPass(code));
    await until(() => laptop.sealed.ready);
    await link.getHello();
    const { id } = await link.request(preimage(transferInvocation(ACCOUNT, TO, 5n)));
    let signed = false;
    void link.outcome(id, 4000).then(() => (signed = true), () => {});
    link.send({ t: "touch", x: PANEL.hold.x, y: PANEL.hold.y, ms: 1600 });
    link.send({ t: "restore", words: "abandon" });
    link.send({ t: "lock" });
    await until(() => phone.heard.includes("lock"));
    phone.run(5000);
    expect([signed, phone.o.screen()]).toEqual([false, "review"]);
    await phone.stop(), await laptop.close();
  });

  it("a phone that goes dark is missed at once, and the request it didn't hear waits for it", async () => {
    const code = newCode(), laptop = await Ring.start("laptop", await newPass(code), { url, waitMs: 500 }), link = new OrakLink(laptop), phone = await phoneOn(await newPass(code)), states: RingState[] = [];
    laptop.on("state", (x: RingState) => states.push(x));
    await until(() => laptop.sealed.ready && laptop.state === "here");
    await link.getHello();
    phone.ring.leave();
    const t0 = Date.now();
    await until(() => laptop.state === "away");
    expect(Date.now() - t0).toBeLessThan(1500);
    const asked = link.request(preimage(transferInvocation(ACCOUNT, TO, 5n)));
    await new Promise((r) => setTimeout(r, 1200));
    expect(phone.o.screen()).toBe("home");
    phone.ring.back();
    expect((await asked).review.to).toBe(TO);
    expect(states.at(-1)).toBe("here");
    await phone.stop(), await laptop.close();
  });

  it("a phone that starts its page anew in the middle of a payment is asked again, and signs it", async () => {
    const code = newCode(), pass = await newPass(code), flash = memoryFlash(crypto.getRandomValues(new Uint8Array(32)));
    const laptop = await Ring.start("laptop", await newPass(code), { url, waitMs: 500 }), link = new RingLink(laptop), first = await phoneOn(pass, flash);
    laptop.on("fresh", () => void link.meet().catch(() => {}));
    await until(() => laptop.sealed.ready);
    const keys = await link.keys(), { id } = await link.request(preimage(transferInvocation(ACCOUNT, TO, 100_000_000n)), { to: TO, amount: "10" }), signed = link.outcome(id);
    expect(first.o.screen()).toBe("review");
    await first.stop();
    await until(() => laptop.state === "away");
    const again = await phoneOn(kept(pass), flash);
    await until(() => again.o.screen() === "review");
    again.press(PANEL.hold, PANEL.holdMs);
    const s = await signed;
    expect(ml_dsa65.verify(s.pq, s.payload, keys.pq, { context: new TextEncoder().encode("orak-stellar/v1") })).toBe(true);
    laptop.emit("fresh"); // once more, when nothing is open: nothing is asked
    await until(() => again.heard.at(-1) === "hello");
    expect(again.o.screen()).not.toBe("review");
    await again.stop(), await laptop.close();
  });

  it("a laptop that starts its page anew in the middle of a payment asks for a new one, and an old signature is nobody's", async () => {
    const code = newCode(), pass = await newPass(code), first = await Ring.start("laptop", pass, { url, waitMs: 500 }), phone = await phoneOn(await newPass(code)), old = new RingLink(first);
    await until(() => first.sealed.ready);
    const keys = await old.keys(), pre = (n: bigint) => preimage(transferInvocation(ACCOUNT, TO, n)), one = await old.request(pre(100_000_000n));
    first.stop(); // the page is gone, and said nothing
    const laptop = await Ring.start("laptop", kept(pass), { url, waitMs: 500 }), link = new RingLink(laptop);
    await until(() => laptop.sealed.ready);
    expect((await link.meet()).address).toBe(keys.address);
    phone.press(PANEL.hold, PANEL.holdMs); // the person signs what was still on the phone
    await until(() => phone.o.screen() === "signed", 30_000);
    const two = await link.request(pre(50_000_000n)), signed = link.outcome(two.id);
    expect(two.id).not.toBe(one.id);
    expect(two.review.amount).toBe("5");
    phone.press(PANEL.hold, PANEL.holdMs);
    const s = await signed;
    expect(ml_dsa65.verify(s.pq, s.payload, keys.pq, { context: new TextEncoder().encode("orak-stellar/v1") })).toBe(true);
    expect(Buffer.from(s.payload).equals(Buffer.from(sha256(pre(50_000_000n))))).toBe(true);
    await phone.stop(), await laptop.close();
  });

  // RING_MINUTES=10: what one visitor costs, in real time and with the page's own settings. Every request here is one that Vercel passes on.
  it.runIf(process.env.RING_MINUTES)("what a visitor asks of the relay", async () => {
    const ms = Number(process.env.RING_MINUTES) * 60_000, t0 = Date.now(), cost = { laptop: 0, phone: 0, up: 0, down: 0 }, code = newCode();
    const counted = (who: "laptop" | "phone") => (async (u: string, o: RequestInit) => {
      cost[who]++, (cost.up += String(o.body ?? "").length);
      const r = await fetch(u, o), text = await r.text();
      cost.down += text.length;
      return new Response(text, { status: r.status });
    }) as typeof fetch;
    const laptop = await Ring.start("laptop", await newPass(code), { url, fetch: counted("laptop") }), link = new RingLink(laptop);
    await new Promise((r) => setTimeout(r, 15_000)); // the phone is taken out of a pocket
    const phone = await phoneOn(await newPass(code), undefined, counted("phone"), 20_000);
    laptop.on("fresh", () => void link.meet().catch(() => {}));
    await until(() => laptop.sealed.ready);
    await link.getHello();
    let paid = 0;
    const pay = async () => {
      const { id } = await link.request(preimage(transferInvocation(ACCOUNT, TO, 10n))), signed = link.outcome(id);
      await new Promise((r) => setTimeout(r, 4_000)); // it is read
      phone.press(PANEL.hold, PANEL.holdMs);
      await signed, paid++;
    };
    for (let i = 1; Date.now() - t0 < ms - 60_000; i++) { // a payment a minute, and the phone in a pocket for a while now and then
      await pay();
      if (i % 3 === 0) phone.ring.leave(), await new Promise((r) => setTimeout(r, 10_000)), phone.ring.back(), await until(() => laptop.state === "here");
      await new Promise((r) => setTimeout(r, Math.max(0, t0 + i * 60_000 - Date.now())));
    }
    await new Promise((r) => setTimeout(r, Math.max(0, t0 + ms - Date.now())));
    console.log(JSON.stringify({ minutes: ms / 60_000, paid, ...cost, requests: cost.laptop + cost.phone }));
    await phone.stop(), await laptop.close();
  }, 3_600_000);

  it("another tab goes on with it, and the one before is quiet", async () => {
    const code = newCode(), pass = await newPass(code), laptop = await Ring.start("laptop", await newPass(code), { url, waitMs: 500 }), one = await phoneOn(pass), link = new RingLink(laptop);
    laptop.on("fresh", () => void link.meet().catch(() => {}));
    await until(() => laptop.sealed.ready);
    one.ring.stop();
    const asked = one.ring.requests, two = await phoneOn(kept(pass));
    await until(() => two.ring.sealed.ready);
    await link.keys();
    await until(() => two.heard.includes("keys"));
    expect([one.ring.requests, one.heard.includes("keys"), laptop.state]).toEqual([asked, false, "here"]);
    await two.stop(), await one.stop(), await laptop.close();
  });

  it("a relay that is full or not there is said within seconds", async () => {
    const full = serve({ ...LIMITS, rooms: 0 });
    await new Promise<void>((r) => full.listen(0, "127.0.0.1", r));
    const at = `http://127.0.0.1:${(full.address() as { port: number }).port}/relay`;
    for (const _ of ["full", "gone"]) {
      const t0 = Date.now();
      await expect(Ring.start("laptop", await newPass(newCode()), { url: at })).rejects.toThrow("Can’t reach the relay");
      expect(Date.now() - t0).toBeLessThan(3_000);
      full.close(), full.closeAllConnections();
    }
  });

  it("an answer that got lost with its session isn't asked for a second hold", async () => {
    const code = newCode(), laptop = await Ring.start("laptop", await newPass(code), { url, waitMs: 500 }), link = new RingLink(laptop), phone = await phoneOn(await newPass(code));
    await until(() => laptop.sealed.ready);
    const { id } = await link.request(preimage(transferInvocation(ACCOUNT, TO, 5n))), signed = link.outcome(id);
    const real = laptop.emit.bind(laptop);
    laptop.emit = (e, ...a) => (e === "line" && String(a[0]).includes('"signed"') ? false : real(e, ...a)); // swallowed
    phone.press(PANEL.hold, PANEL.holdMs);
    await until(() => ["signed", "home"].includes(phone.o.screen()));
    await new Promise((r) => setTimeout(r, 300));
    laptop.emit = real;
    await link.meet();
    expect((await signed).id).toBe(id);
    expect(phone.heard.filter((t) => t === "sign").length).toBe(1);
    await phone.stop(), await laptop.close();
  });

  it("what it signed for one laptop, another one doesn't get: not by asking again, not from what is left on its screen", async () => {
    const one = newCode(), first = await Ring.start("laptop", await newPass(one), { url, waitMs: 500 }), asker = new RingLink(first), flash = memoryFlash(crypto.getRandomValues(new Uint8Array(32)));
    const { o, run, press } = await wasmOrak(flash), ticks = setInterval(() => run(64), 8), has = () => (flash.load()?.length ?? 0) > 4;
    const ring1 = await Ring.start("phone", await newPass(one), { url, waitMs: 500 }), end1 = answer(ring1, o, has);
    await until(() => first.sealed.ready);
    const pay = async (link: RingLink, n: bigint) => link.request(preimage(transferInvocation(ACCOUNT, TO, n)));
    const { id } = await pay(asker, 10n), signed = asker.outcome(id);
    press(PANEL.hold, PANEL.holdMs);
    await signed;
    await until(() => (press(PANEL.hold, 60), o.screen() === "home"));
    const left = await pay(asker, 20n); // and one more, that nobody has answered when the phone goes to another laptop
    end1(), await ring1.close(), await first.close();

    const two = newCode(), second = await Ring.start("laptop", await newPass(two), { url, waitMs: 500 }), link = new RingLink(second), heard: { t: string; id?: string }[] = [], got: string[] = [], write = o.write.bind(o);
    o.write = (l: string) => (got.push(readLine(l).t), write(l));
    link.on("message", (m: { t: string; id?: string }) => heard.push(m));
    const ring2 = await Ring.start("phone", await newPass(two), { url, waitMs: 500 }), end2 = answer(ring2, o, has);
    await until(() => second.sealed.ready);
    link.send({ t: "again" });
    await link.getHello(); // it hears, and it answers
    press(PANEL.hold, PANEL.holdMs); // the person holds for what is still on the screen
    await until(() => o.screen() === "signed");
    link.send({ t: "again" });
    expect(await link.screen()).toBe("signed");
    expect(got).toEqual(["hello", "screen"]); // the Orak never heard that it was asked again
    await new Promise((r) => setTimeout(r, 300));
    expect(heard.filter((m) => !["hello", "screen", "at", "hold"].includes(m.t))).toEqual([]);
    expect(JSON.stringify(heard)).not.toContain(left.id);

    // its own it does get, and once more when it asks
    await until(() => (press(PANEL.hold, 60), o.screen() === "home"));
    const mine = await pay(link, 30n), done = link.outcome(mine.id);
    press(PANEL.hold, PANEL.holdMs);
    await done;
    const more = link.wait((m) => m.t === "signed" && m.id === mine.id, 5000, "it once more");
    link.send({ t: "again" });
    await more;
    clearInterval(ticks), end2(), await ring2.close(), await second.close();
  });

  it("an Orak with keys makes no new ones for a laptop, one without them does", async () => {
    const code = newCode(), laptop = await Ring.start("laptop", await newPass(code), { url, waitMs: 500 }), link = new RingLink(laptop), phone = await phoneOn(await newPass(code));
    await until(() => laptop.sealed.ready);
    await link.getHello();
    const no = link.wait((m) => m.t === "error", 5000, "a no");
    link.send({ t: "new_keys" });
    expect((await no).error).toBe("this Orak has keys already");
    expect(phone.o.screen()).toBe("home");
    await phone.stop(), await laptop.close();
    const next = newCode(), other = await Ring.start("laptop", await newPass(next), { url, waitMs: 500 }), ask = new RingLink(other), empty = await phoneOn(await newPass(next), memoryFlash());
    await until(() => other.sealed.ready);
    expect((await ask.getHello()).has_keys).toBe(false);
    const made = ask.wait((m) => m.t === "new_keys", 9000, "keys");
    ask.send({ t: "new_keys" });
    await until(() => empty.o.screen() === "words");
    await until(() => (empty.press(PANEL.hold, PANEL.holdMs), empty.o.screen() !== "words"));
    await made;
    expect((await ask.keys()).address).toMatch(/^G/);
    await empty.stop(), await other.close();
  });

  it("a phone that vanishes without a goodbye is missed within seconds once it is asked something", async () => {
    const code = newCode(), laptop = await Ring.start("laptop", await newPass(code), { url }), link = new RingLink(laptop);
    let dead = false;
    const cut = ((...a: Parameters<typeof fetch>) => (dead ? new Promise(() => {}) : fetch(...a))) as typeof fetch; // no network, and no word about it
    const phone = await phoneOn(await newPass(code), undefined, cut, 20_000);
    await until(() => laptop.sealed.ready);
    await link.getHello();
    dead = true;
    const t0 = Date.now(), asked = link.request(preimage(transferInvocation(ACCOUNT, TO, 5n)));
    asked.catch(() => {});
    await until(() => laptop.state === "away"); // the request was handed to it, and it never came back for the next one
    expect(Date.now() - t0).toBeLessThan(7_000);
    await phone.stop(), await laptop.close();
  });

  it("a second phone with the same code is told that it is taken, a phone with an old code that it is over", async () => {
    const code = newCode(), laptop = await Ring.start("laptop", await newPass(code), { url, waitMs: 500 }), phone = await phoneOn(await newPass(code));
    await until(() => laptop.sealed.ready);
    const second = await Ring.start("phone", await newPass(code), { url, waitMs: 500 });
    await until(() => second.state === "taken");
    const lost = await Ring.start("phone", await newPass(newCode()), { url, waitMs: 500 });
    await until(() => lost.state === "over");
    expect(laptop.state).toBe("here");
    await phone.stop(), await laptop.close();
  });

  it("without the relay it says offline, and goes on when the relay is back", async () => {
    let down = false;
    const flaky = ((...a: Parameters<typeof fetch>) => (down ? Promise.reject(new TypeError("Failed to fetch")) : fetch(...a))) as typeof fetch;
    const code = newCode(), laptop = await Ring.start("laptop", await newPass(code), { url, waitMs: 500, fetch: flaky }), link = new OrakLink(laptop), phone = await phoneOn(await newPass(code));
    await until(() => laptop.sealed.ready);
    down = true;
    await until(() => laptop.state === "offline");
    down = false;
    await until(() => laptop.state === "here");
    expect((await link.getHello()).fw).toBeTruthy();
    await phone.stop(), await laptop.close();
  });

  it("answers that got lost on the way are asked for again, and come once", async () => {
    let n = 0;
    const lossy = (async (...a: Parameters<typeof fetch>) => {
      const res = await fetch(...a);
      if (++n % 3 === 0) throw new TypeError("Failed to fetch"); // the relay heard it, its answer never arrived
      return res;
    }) as typeof fetch;
    const code = newCode(), laptop = await Ring.start("laptop", await newPass(code), { url, waitMs: 200, fetch: lossy }), phone = await Ring.start("phone", await newPass(code), { url, waitMs: 200, fetch: lossy });
    const heard: string[] = [];
    laptop.on("line", (l: string) => heard.push(l));
    await until(() => phone.sealed.ready && laptop.sealed.ready);
    for (let i = 0; i < 12; i++) phone.write(String(i));
    await until(() => heard.length >= 12);
    await new Promise((r) => setTimeout(r, 400));
    expect(heard).toEqual(Array.from({ length: 12 }, (_, i) => String(i)));
    await phone.close(), await laptop.close();
  });
});

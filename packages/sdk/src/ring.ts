// An Orak in somebody's hand, asked from another screen: the laptop shows a code, a phone scans it, and from then on the line
// protocol of protocol.ts runs between the two browsers, sealed. The relay in the middle (packages/relay) sees a room number
// that means nothing, and bytes.
//
// The code holds 32 random bytes and travels by camera. Both sides derive the room's number and the keys for their first word
// from it. Each also makes a P-256 pair of its own; the keys that carry requests and signatures come from the shared secret of
// those two, the code, and fresh random bytes from both sides. So the relay can't read or change anything, whoever finds the
// code later can't read what was said, and a quantum computer that breaks P-256 still lacks the code.
//
// AES-GCM breaks if one key counts from zero twice. So a session's keys and its counters live in this page's memory and nowhere
// else: every start of a page, on either side, begins with a new handshake and ends with new keys. What a side may keep to be
// known again (RingPass) is its P-256 pair and the code, as keys that no script can read out, for the hour that the room lives.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { fromB64, toB64, toB64Url } from "./bytes.js";
import { Emitter, OrakLink, readLine, signLine, type Hello, type Transport } from "./protocol.js";

const text = new TextEncoder(), subtle = () => globalThis.crypto.subtle;
const random = (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n));
const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) out.set(p, at), (at += p.length);
  return out;
};
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
const fromCode = (s: string) => fromB64(s.replace(/-/g, "+").replace(/_/g, "/") + "=");
type Bytes = Uint8Array<ArrayBuffer>;

const V = "orak-ring/v1 ";
/** HKDF-SHA256, the browser's own. */
const hkdf = (secret: Uint8Array) => subtle().importKey("raw", secret as Bytes, "HKDF", false, ["deriveBits"]);
const derive = async (key: CryptoKey, salt: Uint8Array, info: Uint8Array, n: number): Promise<Bytes> =>
  new Uint8Array(await subtle().deriveBits({ name: "HKDF", hash: "SHA-256", salt: salt as Bytes, info: info as Bytes }, key, n * 8));
const aes = (k: Bytes) => subtle().importKey("raw", k, "AES-GCM", false, ["encrypt", "decrypt"]);
const P256 = { name: "ECDH", namedCurve: "P-256" } as const, NONE = new Uint8Array(0);

export type Side = "laptop" | "phone";
/** What the code on the laptop says after its #. Nothing else can open the room. */
export const newCode = () => toB64Url(random(32));
export const isCode = (s: string) => /^[A-Za-z0-9_-]{43}$/.test(s);

/** Who this side is, for as long as the room lives. A browser can keep it in IndexedDB as it is: `code` and `key` are keys that
 *  can be used but not read. No key and no counter of a session is in here. */
export interface RingPass {
  /** the room's number */
  room: string;
  /** the 32 bytes of the code */
  code: CryptoKey;
  /** this side's place in the room */
  seat: string;
  /** its P-256 pair */
  key: CryptoKey;
  pub: Uint8Array;
  /** the other side's public key, once it is known: nobody else is let in with the same code */
  other?: string;
}
export async function newPass(code: string): Promise<RingPass> {
  if (!isCode(code)) throw new Error("That isn’t an Orak code.");
  const pair = await subtle().generateKey(P256, false, ["deriveBits"]), secret = await hkdf(fromCode(code));
  return { room: toB64Url(await derive(secret, NONE, text.encode(V + "room"), 16)), code: secret, seat: toB64Url(random(16)), key: pair.privateKey, pub: new Uint8Array(await subtle().exportKey("raw", pair.publicKey)) };
}

// ------------------------------------------------------------------ the sealed channel
const HELLO = 1, SAID = 2, ASK = 3;
/** Sizes a message is filled up to, so that its length doesn't say what it is. */
const SIZES = [256, 1024, 4096, 8448];
const pad = (b: Uint8Array) => {
  const size = SIZES.find((n) => n >= b.length + 2);
  if (!size) throw new Error("too long for one message");
  const out = new Uint8Array(size);
  new DataView(out.buffer).setUint16(0, b.length);
  out.set(b, 2);
  return out;
};
const unpad = (b: Uint8Array) => {
  const n = new DataView(b.buffer, b.byteOffset, b.byteLength).getUint16(0);
  if (n + 2 > b.length) throw new Error("damaged");
  return b.slice(2, 2 + n);
};
const nonceOf = (n: number) => {
  const out = new Uint8Array(12);
  new DataView(out.buffer).setUint32(4, Math.floor(n / 2 ** 32));
  new DataView(out.buffer).setUint32(8, n >>> 0);
  return out;
};

/**
 * One side of the sealed channel. It holds the keys and the counters and knows nothing of networks: `open` takes what came in and
 * returns what to answer and what was said.
 *
 * The phone speaks first: hello(its public key, 16 fresh bytes). The laptop answers: hello(its public key, 16 fresh bytes, the
 * phone's 16). Both under keys from the code, so only somebody who has it can take part. Then
 *
 *     mix  = HKDF(code,                 salt: the phone's 16 | the laptop's 16, "orak-ring/v1 mix")
 *     key  = HKDF(mix | shared secret,  salt: the same,  "orak-ring/v1 session" | room | phone's public key | laptop's | direction)
 *
 * is the session's key for one direction. Each counts its messages from zero. After a reload of either side the same two words are
 * said again, with fresh bytes, and lead to other keys.
 */
export class Sealed {
  private hello!: Record<Side, CryptoKey>;
  private salt?: Uint8Array;
  private out?: CryptoKey;
  private in?: CryptoKey;
  private sent = 0;
  private got = 0;
  /** the laptop's answer to the last hello, in case that comes twice */
  private last?: { to: Uint8Array; answer: Uint8Array };

  private constructor(readonly side: Side, readonly pass: RingPass) {}

  static async start(side: Side, pass: RingPass): Promise<Sealed> {
    const c = new Sealed(side, pass), hello = async (of: Side) => aes(await derive(pass.code, NONE, text.encode(V + "hello " + of), 32));
    c.hello = { laptop: await hello("laptop"), phone: await hello("phone") };
    return c;
  }
  get room() {
    return this.pass.room;
  }
  get other(): Side {
    return this.side === "laptop" ? "phone" : "laptop";
  }
  /** Both sides have the session's keys. */
  get ready() {
    return !!this.out;
  }

  private async first(kind: number, plain: Uint8Array) {
    const nonce = random(12), head = Uint8Array.of(kind);
    return join(head, nonce, new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv: nonce, additionalData: head }, this.hello[this.side], plain as Bytes)));
  }
  /** The first word: the phone introduces itself, a laptop that was reloaded asks it to do so again. */
  async greet(): Promise<Uint8Array> {
    this.out = this.in = undefined;
    if (this.side === "laptop") return this.first(ASK, random(16));
    this.salt = random(16);
    return this.first(HELLO, join(this.pass.pub, this.salt));
  }

  private async agree(pub: Uint8Array, theirs: Uint8Array) {
    const { code, key, pub: mine } = this.pass, phone = this.side === "phone", salt = phone ? join(this.salt!, theirs) : join(theirs, this.salt!);
    const shared = new Uint8Array(await subtle().deriveBits({ name: "ECDH", public: await subtle().importKey("raw", pub as Bytes, P256, false, []) }, key, 256));
    const both = await hkdf(join(await derive(code, salt, text.encode(V + "mix"), 32), shared)), who = phone ? join(mine, pub) : join(pub, mine);
    const way = async (to: Side) => aes(await derive(both, salt, join(text.encode(`${V}session ${this.room}`), who, text.encode(" to " + to)), 32));
    const keys = { laptop: await way("laptop"), phone: await way("phone") };
    this.out = keys[this.other];
    this.in = keys[this.side];
    this.sent = this.got = 0; // never without new keys: this is the only place where it starts anew
    this.pass.other = toB64(pub);
  }

  /** Seals one message. */
  async seal(what: string): Promise<Uint8Array> {
    if (!this.out) throw new Error("nobody is there yet");
    const n = this.sent++, nonce = nonceOf(n), head = join(Uint8Array.of(SAID), nonce.slice(4));
    return join(head, new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv: nonce, additionalData: head }, this.out, pad(text.encode(what)) as Bytes)));
  }

  /** Opens what came in. `answer`: to be sent back. `fresh`: a new session has begun. `said`: a message. Nothing at all: it wasn't
   *  from the other side of this code, or it came twice. One that is missing can't be asked for: the session begins again. */
  async open(b: Uint8Array): Promise<{ answer?: Uint8Array; fresh?: boolean; said?: string }> {
    if (b[0] === HELLO || b[0] === ASK) {
      let p: Uint8Array;
      try {
        p = new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv: b.slice(1, 13) as Bytes, additionalData: b.slice(0, 1) as Bytes }, this.hello[this.other], b.slice(13) as Bytes));
      } catch {
        return {};
      }
      if (b[0] === ASK) return this.side === "phone" ? { answer: await this.greet() } : {};
      const pub = p.slice(0, 65), theirs = p.slice(65, 81), re = p.slice(81, 97);
      if (this.pass.other && this.pass.other !== toB64(pub)) return {}; // somebody else with the same code: the first one stays
      if (this.side === "laptop") {
        if (this.last && same(this.last.to, theirs)) return { answer: this.last.answer };
        this.salt = random(16);
        const answer = await this.first(HELLO, join(this.pass.pub, this.salt, theirs));
        await this.agree(pub, theirs);
        this.last = { to: theirs, answer };
        return { answer, fresh: true };
      }
      if (!this.salt || !same(re, this.salt)) return {}; // an answer to an older hello
      await this.agree(pub, theirs);
      this.salt = undefined; // each hello is answered once
      return { fresh: true };
    }
    if (b[0] !== SAID || !this.in) return {};
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), n = v.getUint32(1) * 2 ** 32 + v.getUint32(5);
    if (n < this.got) return {};
    try {
      const plain = new Uint8Array(await subtle().decrypt({ name: "AES-GCM", iv: nonceOf(n), additionalData: b.slice(0, 9) as Bytes }, this.in, b.slice(9) as Bytes));
      if (n > this.got) return { answer: await this.greet() };
      this.got++;
      return { said: new TextDecoder().decode(unpad(plain)) };
    } catch {
      return {};
    }
  }
}

// ------------------------------------------------------------------ over the relay
const NOT_YET = "the room isn't there yet";
/** none: nobody has scanned yet. here / away: the other side, by the relay. offline: this side can't reach the relay. */
export type RingState = "none" | "here" | "away" | "offline" | "over" | "taken";
export interface RingOptions {
  /** where the relay is asked; the page's own address, which passes it on */
  url?: string;
  fetch?: typeof fetch;
  waitMs?: number;
}

/** Two browsers, one code. Emits "line" (what the other side's Orak protocol says), "fresh" (a session began, or began again),
 *  "state" (RingState) and "close" (it is over). */
export class Ring extends Emitter implements Transport {
  readonly label = "your phone";
  state: RingState = "none";
  /** when the relay ends the room, by this side's clock */
  until = 0;
  /** how often this side has asked the relay */
  requests = 0;
  private early = 6;
  private a = 0;
  private queue: string[] = [];
  private pushing = false;
  private work: Promise<unknown> = Promise.resolve();
  private stopped = false;
  /** this side is dark: it doesn't listen, and says so */
  private dark?: Promise<void>;
  private wakeUp?: () => void;
  private hearing?: AbortController;

  private constructor(readonly sealed: Sealed, private o: Required<RingOptions>) {
    super();
  }

  static async start(side: Side, pass: RingPass, o: RingOptions = {}): Promise<Ring> {
    const r = new Ring(await Sealed.start(side, pass), { url: "/relay", fetch: (...a) => globalThis.fetch(...a), waitMs: 20_000, ...o });
    if (side === "laptop" && !pass.other) await r.opens(); // before anybody can scan the code
    if (side === "phone" || pass.other) r.push(await r.sealed.greet());
    void r.hear();
    return r;
  }

  private async opens() {
    for (let i = 0; ; i++) {
      try {
        return void (await this.post({}, AbortSignal.timeout(4_000)));
      } catch {
        if (i === 2) throw new Error("Can’t reach the relay. Try again.");
        await new Promise((r) => setTimeout(r, 400 * 2 ** i));
      }
    }
  }
  private turn(state: RingState) {
    if (this.state === state || this.state === "over" || this.state === "taken") return;
    this.state = state;
    this.emit("state", state);
    if (state === "over" || state === "taken") this.end();
  }
  private end() {
    if (this.stopped) return;
    this.stop();
    this.emit("close");
  }
  /** Says and hears nothing more, and tells nobody: another tab goes on with it. */
  stop() {
    this.stopped = true;
    this.hearing?.abort();
  }

  private async post(q: object, signal?: AbortSignal, keepalive = false) {
    this.requests++;
    const res = await this.o.fetch(this.o.url, {
      method: "POST", headers: { "content-type": "application/json" }, signal, keepalive,
      body: JSON.stringify({ r: this.sealed.room, s: this.sealed.pass.seat, a: this.a, open: this.sealed.side === "laptop" && !this.sealed.pass.other, ...q }),
    });
    if (res.status === 404 && this.sealed.side === "phone" && !this.sealed.pass.other && this.early-- > 0) throw new Error(NOT_YET); // a relay that was full may just have made room: the laptop opens it again
    if (res.status === 404) return void this.turn("over");
    if (res.status === 409) {
      const { error } = (await res.json()) as { error?: string };
      if (error === "taken") return void this.turn("taken");
    }
    if (!res.ok) throw new Error(`the relay said ${res.status}`);
    const x = (await res.json()) as { m: [number, string][]; p: "none" | "here" | "gone"; t: number };
    this.until = Date.now() + x.t * 1000;
    this.work = this.work.then(() => this.take(x.m)).catch(() => {});
    await this.work;
    this.turn(x.p === "gone" ? "away" : x.p);
    return x;
  }

  private async take(m: [number, string][]) {
    for (const [n, b] of m) {
      if (n <= this.a) continue; // the relay repeats what wasn't confirmed yet
      this.a = n;
      const x = await this.sealed.open(fromB64(b));
      if (x.answer) this.push(x.answer);
      if (x.fresh) this.emit("fresh");
      if (x.said !== undefined) this.emit("line", x.said);
    }
  }

  /** Listens for as long as the room lives. */
  private async hear() {
    for (let slow = 0; !this.stopped; ) {
      await this.dark;
      this.hearing = new AbortController();
      const timer = setTimeout(() => this.hearing?.abort(), this.o.waitMs + 6_000);
      try {
        await this.post({ w: this.o.waitMs }, this.hearing.signal);
        slow = 0;
      } catch (e) {
        if (this.stopped) return;
        if (this.dark) continue;
        if (++slow > 1 && (e as Error).message !== NOT_YET) this.turn("offline");
        await new Promise((r) => setTimeout(r, Math.min(3_000, 300 * 2 ** Math.min(slow, 4))));
      } finally {
        clearTimeout(timer);
      }
    }
  }

  private push(b: Uint8Array) {
    this.queue.push(toB64(b));
    void this.flush();
  }
  private async flush() {
    if (this.pushing) return;
    this.pushing = true;
    for (let tries = 0; this.queue.length && !this.stopped; ) {
      const m = this.queue.slice(0, 4);
      try {
        if (!(await this.post({ m }))) break;
        this.queue.splice(0, m.length);
        tries = 0;
      } catch {
        await new Promise((r) => setTimeout(r, Math.min(3_000, 250 * 2 ** Math.min(tries++, 4)))); // said twice does no harm: it is counted
      }
    }
    this.pushing = false;
  }

  write(line: string) {
    if (this.stopped) throw new Error("Your phone is no longer connected.");
    if (!this.sealed.ready) return; // nobody to hear it: the link asks again
    this.sending = this.sending.then(async () => this.push(await this.sealed.seal(line))).catch(() => {});
  }
  private sending: Promise<unknown> = Promise.resolve();

  /** This side goes dark, or comes back: the other one hears it at once. */
  leave() {
    if (this.stopped) return;
    this.dark ??= new Promise((done) => (this.wakeUp = done));
    this.hearing?.abort();
    void this.post({ bye: true }, undefined, true).catch(() => {});
  }
  back() {
    const up = this.wakeUp;
    this.dark = this.wakeUp = undefined;
    up?.();
    this.hearing?.abort(); // whatever it was waiting for before the dark: ask anew
  }
  async close() {
    if (this.stopped) return;
    this.leave();
    this.end();
    this.back();
  }
}

// ------------------------------------------------------------------ on the laptop
/** The Orak on the phone, as the laptop asks it. A phone may be put away, or start its page anew, while something is asked of it:
 *  whatever has no answer yet is asked once more when it is back, and nothing is ever answered twice. */
export class RingLink extends OrakLink {
  private open?: Record<string, unknown>;

  constructor(readonly ring: Ring) {
    super(ring);
    this.on("message", (m: { t: string; id?: string }) => {
      const o = this.open;
      if (!o) return;
      if (o.t === "sign" ? m.id === o.id && m.t !== "review" : ["new_keys", "restored", "error"].includes(m.t)) this.open = undefined;
    });
  }
  override send(o: Record<string, unknown>) {
    if (o.t === "sign" || o.t === "new_keys") this.open = o;
    super.send(o);
  }
  /** What was asked last is no longer wanted. */
  drop() {
    this.open = undefined;
  }
  /** A session began: is it the same Orak, and does it still know what it was asked? */
  async meet(ms?: number): Promise<Hello> {
    const id = this.open?.id;
    if (id) { // its answer may have been the message that got lost: it keeps its last one
      const said = this.wait((m) => m.id === id && m.t !== "review", 1500, "its last answer").catch(() => {});
      this.send({ t: "again" });
      await said;
    }
    const hello = await this.getHello(ms), o = this.open;
    if (!o || hello.locked) return hello;
    if (o.t === "new_keys" && hello.has_keys) return this.ring.emit("line", signLine(JSON.stringify({ t: "new_keys", address: hello.address }))), hello; // it made them: only the word for it got lost
    const now = await this.screen();
    if (o === this.open && (o.t === "sign" ? !["review", "signing"].includes(now) : !hello.has_keys && now !== "words")) super.send(o);
    return hello;
  }
}

// ------------------------------------------------------------------ on the phone
/** Lets a laptop talk to the Orak on this phone, through the door below. An Orak that has keys makes no new ones for a laptop. What it signed or
 *  refused goes to the laptop that asked and to no other: the Orak itself says its last answer again to anybody, and signs what an earlier laptop
 *  left on its screen. Returns how to end it. */
export function answer(ring: Ring, orak: Transport & { off(event: "line", cb: (l: string) => void): unknown }, hasKeys: () => boolean): () => void {
  const its = new Set<string>(); // what this laptop asked for: the ids of its requests, or that it wanted keys
  const asked = (l: string) => {
    const ok = letIn(l);
    if (!ok) return;
    const { t, id } = readLine(ok);
    if (t === "again" && !its.size) return;
    if (t === "new_keys" && hasKeys()) return ring.write(signLine('{"t":"error","error":"this Orak has keys already"}'));
    if (t === "sign" || t === "new_keys") its.add(id ?? t);
    orak.write(ok);
  };
  const says = (l: string) => {
    const id = readLine(l)?.id;
    if (!id || its.has(id)) ring.write(l);
  };
  ring.on("line", asked);
  orak.on("line", says);
  return () => (ring.off("line", asked), void orak.off("line", says));
}
const FIELDS: Record<string, string[]> = { hello: [], keys: [], screen: [], again: [], new_keys: [], sign: ["id", "preimage", "claim_to", "claim_amount", "claim_label", "claim_asset", "claim_day"] };
/**
 * What a laptop may ask of an Orak on a phone, written out anew: six requests and their known fields, nothing else. No finger, no
 * words, no PIN, no lock. The firmware takes none of these over the wire either; this door is before it. null: not let in.
 */
export function letIn(line: string): string | null {
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(line);
  } catch {
    return null;
  }
  const t = m && typeof m === "object" ? m.t : undefined;
  if (typeof t !== "string" || !Object.hasOwn(FIELDS, t)) return null;
  const out: Record<string, string> = { t };
  for (const f of FIELDS[t]) if (m[f] !== undefined) {
    if (typeof m[f] !== "string") return null;
    out[f] = m[f] as string;
  }
  return signLine(JSON.stringify(out));
}

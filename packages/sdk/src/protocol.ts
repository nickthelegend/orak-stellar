// Talking to an Orak: the line protocol of firmware/orak_stellar/src/app/oa.h over any transport. No Node imports, so the
// same code drives the USB Orak from the bridge and the software Orak in a browser tab.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { fromB64, fromHex, toB64 } from "./bytes.js";
import { FALCON512_PK } from "./network.js";

/** Who made a signature. Only "device" is the physical Orak; "software" is the firmware as WebAssembly in a page. */
export type SignerKind = "device" | "qemu" | "software" | "host-test";

const CRC = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n >>> 0;
});
/** CRC-32 of a line, as the firmware counts it (oa_tail in oa.c). */
export const crc32 = (s: string) => {
  let c = 0xffffffff;
  for (const b of new TextEncoder().encode(s)) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return ((~c >>> 0).toString(16) as string).padStart(8, "0");
};
/** Ends a JSON line with the checksum of what stands before it, so a damaged one is noticed on the other side. */
export const signLine = (json: string) => `${json.slice(0, -1)},"crc":"${crc32(json.slice(0, -1))}"}`;
/** What a line says, or null when it isn't a whole one. */
export function readLine(line: string): any {
  const end = /,"crc":"([^"]*)"\}$/.exec(line);
  if (end && crc32(line.slice(0, end.index)) !== end[1]) return null;
  try {
    const { crc: _, ...m } = JSON.parse(line);
    return m;
  } catch {
    return null;
  }
}

type Listener = (...a: any[]) => void;
/** The few EventEmitter methods the link needs, for browsers. */
export class Emitter {
  private subs = new Map<string, Listener[]>();
  on(event: string, cb: Listener) {
    this.subs.set(event, [...(this.subs.get(event) ?? []), cb]);
    return this;
  }
  off(event: string, cb: Listener) {
    this.subs.set(event, (this.subs.get(event) ?? []).filter((x) => x !== cb));
    return this;
  }
  emit(event: string, ...a: unknown[]) {
    for (const cb of this.subs.get(event) ?? []) cb(...a);
    return this.subs.has(event);
  }
}

/** Bytes from a wire, as lines. */
export class LineSplitter {
  private buf = "";
  private text = new TextDecoder();
  constructor(private onLine: (l: string) => void) {}
  push(chunk: Uint8Array) {
    this.buf += this.text.decode(chunk, { stream: true });
    let i: number;
    while ((i = this.buf.indexOf("\n")) >= 0) {
      const line = this.buf.slice(0, i).replace(/\r$/, "");
      this.buf = this.buf.slice(i + 1);
      if (line) this.onLine(line);
    }
  }
}

/** The USB-serial bridges seen on ESP32 boards: CH340/CH9102 (WCH), CP210x (Silicon Labs), FTDI, Espressif USB-JTAG. */
export const USB_VENDORS = [0x1a86, 0x10c4, 0x0403, 0x303a];
export const BAUD = 115200;

export interface Transport {
  on(event: "line" | "close", cb: Listener): unknown;
  write(line: string): void;
  close(): Promise<void>;
  readonly label: string;
}

export interface Hello {
  fw: string;
  signer: SignerKind;
  board: string;
  has_keys: boolean;
  /** it has a PIN; and it waits for that PIN now, so it can't show or use its keys */
  pin?: boolean;
  locked?: boolean;
  address: string;
  pq_fp: string;
  context: string;
  /** it can sign with Falcon-512 too */
  falcon?: boolean;
}
/** The quantum-safe half of an approval. ML-DSA-65 unless Falcon-512 is asked for. */
export type PqScheme = "ml-dsa-65" | "falcon-512";
export interface Keys {
  address: string;
  ed: Uint8Array;
  pq: Uint8Array;
  pqFingerprint: string;
  /** the Falcon-512 key, once falconKey() has asked for it */
  falcon?: Uint8Array;
}
export interface Review {
  id: string;
  title: string;
  to: string;
  amount: string;
  asset: string;
  /** the number an M address carries: the shop's memo. "" without one */
  memo?: string;
  /** an allowance: `amount` is the most for one payment, this the most for a day, `agent` the fingerprint of the key that may */
  day?: string;
  agent?: string;
  /** an account's new friends, all of their addresses; the title says how many must agree */
  friends?: string[];
  /** bringing a friend's account back: the new Orak's code (see friends.ts) */
  code?: string;
  network: string;
  mismatch: boolean;
  payload: string;
}
export interface Signed {
  id: string;
  signer: SignerKind;
  payload: Uint8Array;
  ed: Uint8Array;
  pq: Uint8Array;
  signMs: number;
  /** how often ML-DSA-65 had to start over; a Falcon-512 signature doesn't say */
  attempts?: number;
}
export interface Claim {
  /** the Orak compares it with the bytes. Without it there is only a name, and the Orak says that the caller calls itself so */
  to?: string;
  amount?: string;
  label?: string;
  /** the token's code: XLM, USDC */
  asset?: string;
  /** set: this isn't a payment but an allowance, with this much a day */
  day?: string;
}

export class OrakError extends Error {
  constructor(message: string, readonly kind: "rejected" | "refused" | "error" | "timeout") {
    super(message);
  }
}

/**
 * One Orak on one transport. Every method sends a request and waits for its answer line. The physical device needs a
 * person to hold Sign; QEMU needs `touch()` (a finger injected over serial, labelled as such on the wire).
 */
export class OrakLink extends Emitter {
  private waiters: { match: (m: any) => boolean; resolve: (m: any) => void; reject: (e: Error) => void }[] = [];
  readonly log: { dir: "out" | "in"; at: number; line: string }[] = [];
  private seq = 0;
  hello?: Hello;

  private last = ""; // the line it sent last
  private heard = ""; // the last whole answer
  private repairs = 0;

  constructor(readonly transport: Transport) {
    super();
    // nobody waits for an Orak that is no longer there
    transport.on("close", () => {
      for (const w of this.waiters.splice(0)) w.reject(new OrakError("The Orak is unplugged.", "error"));
      this.emit("close");
    });
    transport.on("line", (line: string) => {
      this.log.push({ dir: "in", at: Date.now(), line: line.length > 400 ? line.slice(0, 400) + "…" : line });
      const m = readLine(line);
      if (!m) {
        // half an answer: a cable can lose a byte. The Orak keeps its last one
        if (/"\w+":/.test(line) && this.repairs++ < 6) this.send({ t: "again" });
        return;
      }
      if (m.t === "damaged") {
        if (this.repairs++ < 6) this.transport.write(this.last);
        return;
      }
      if (m.t !== "at" && m.t !== "hold") {
        if (this.repairs && line === this.heard) return void (this.repairs = 0); // it was asked for once more, and is known
        this.repairs = 0;
        this.heard = line;
      }
      this.emit("message", m);
      const i = this.waiters.findIndex((w) => w.match(m));
      if (i >= 0) this.waiters.splice(i, 1)[0].resolve(m);
    });
  }

  send(obj: Record<string, unknown>) {
    const line = (this.last = signLine(JSON.stringify(obj)));
    this.log.push({ dir: "out", at: Date.now(), line: line.length > 400 ? line.slice(0, 400) + "…" : line });
    this.transport.write(line);
  }

  wait<T = any>(match: (m: any) => boolean, ms: number, what: string): Promise<T> {
    return new Promise((resolve, reject) => {
      const w = { match, resolve: (m: any) => (clearTimeout(timer), resolve(m)), reject: (e: Error) => (clearTimeout(timer), reject(e)) };
      this.waiters.push(w);
      const timer = setTimeout(() => {
        const i = this.waiters.indexOf(w);
        if (i >= 0) {
          this.waiters.splice(i, 1);
          const crash = this.log.map((l) => l.line).filter((l) => /Guru Meditation|abort\(\) was called/.test(l)).at(-1); // the chip's own words
          reject(new OrakError(`Orak did not answer ${what} within ${ms} ms${crash ? `. It had restarted: ${crash.trim()}` : ""}`, "timeout"));
        }
      }, ms);
    });
  }

  async getHello(ms = 20000): Promise<Hello> {
    const t0 = Date.now();
    // QEMU and a fresh USB connection may still be booting: ask again until it answers.
    for (;;) {
      const p = this.wait<Hello>((m) => m.t === "hello", 2000, "hello").catch(() => undefined);
      try {
        this.send({ t: "hello" });
      } catch (e) {
        throw new OrakError((e as Error).message, "error");
      }
      const h = await p;
      if (h) return (this.hello = h);
      if (Date.now() - t0 > ms) throw new OrakError("No Orak answered on " + this.transport.label, "timeout");
    }
  }

  async keys(): Promise<Keys> {
    let m: any;
    for (const t0 = Date.now(); ; await new Promise((r) => setTimeout(r, 50))) {
      const p = this.wait((x) => x.t === "keys" || x.t === "error", 30000, "keys");
      this.send({ t: "keys" });
      m = await p;
      if (m.error !== "keys still loading" || Date.now() - t0 > 30000) break; // it has just started
    }
    if (m.t === "error") throw new OrakError(m.error, "error");
    return {
      address: m.address,
      ed: fromHex(m.ed),
      pq: fromB64(m.pq),
      pqFingerprint: m.pq_fp,
    };
  }

  /** Its Falcon-512 public key, from the same backup words. The Orak works it out when it is asked for the first time. */
  async falconKey(): Promise<Uint8Array> {
    if (this.hello && !this.hello.falcon) throw new OrakError("This Orak doesn't know Falcon-512. Update it first.", "error");
    let m: any;
    for (const t0 = Date.now(); ; await new Promise((r) => setTimeout(r, 50))) {
      const p = this.wait((x) => x.t === "falcon" || x.t === "error", 30000, "its Falcon key");
      this.send({ t: "falcon" });
      m = await p;
      if (!/^(busy|keys still loading)/.test(m.error ?? "") || Date.now() - t0 > 30000) break;
    }
    if (m.t === "error") throw new OrakError(m.error, "error");
    const pk = fromB64(m.pq);
    if (pk.length !== FALCON512_PK) throw new OrakError(`its Falcon key has ${pk.length} bytes`, "error");
    return pk;
  }

  /** Sends a Soroban authorization preimage; resolves with the review the device drew from the bytes. */
  async request(preimage: Uint8Array, claim?: Claim, pq: PqScheme = "ml-dsa-65"): Promise<{ id: string; review: Review }> {
    const id = `r${++this.seq}-${Date.now() % 100000}`;
    const p = this.wait((m) => m.id === id && ["review", "refused", "error"].includes(m.t), 30000, "the review");
    const msg: Record<string, unknown> = { t: "sign", id, preimage: toB64(preimage) };
    if (claim) {
      if (claim.to) msg.claim_to = claim.to;
      if (claim.amount) msg.claim_amount = claim.amount;
      if (claim.label) msg.claim_label = claim.label;
      if (claim.asset) msg.claim_asset = claim.asset;
      if (claim.day) msg.claim_day = claim.day;
    }
    if (pq !== "ml-dsa-65") msg.pq = pq;
    this.send(msg);
    // the Orak answers in well under a second. A line that lost its end is still waiting there: finish it, and say it again
    const line = this.last, again = setInterval(() => (this.transport.write(""), this.transport.write(line)), 6000);
    const m = await p.finally(() => clearInterval(again));
    if (m.t === "refused") throw new OrakError(`Orak won't sign: ${m.reason}`, "refused");
    if (m.t === "error") throw new OrakError(m.error, "error");
    return { id, review: m as Review };
  }

  /** Waits for the person (or, in QEMU, an injected touch) to approve or reject request `id`. */
  async outcome(id: string, ms = 180000): Promise<Signed> {
    const m = await this.wait((x) => x.id === id && ["signed", "rejected", "refused"].includes(x.t), ms, "a signature");
    if (m.t === "rejected") throw new OrakError(`Rejected on the Orak: ${m.reason}`, "rejected");
    if (m.t === "refused") throw new OrakError(`Orak won't sign: ${m.reason}`, "refused");
    return {
      id,
      signer: m.signer,
      payload: fromHex(m.payload),
      ed: fromHex(m.ed_sig),
      pq: fromB64(m.pq_sig),
      signMs: m.sign_ms,
      attempts: m.attempts,
    };
  }

  /** QEMU only: a finger on the virtual panel at (x, y) for `ms`. The firmware echoes it as "injected over serial". */
  async touch(x: number, y: number, ms: number) {
    if (this.hello?.signer !== "qemu") throw new Error("touch() is for Espressif QEMU only; a real Orak needs a finger");
    const p = this.wait((m) => m.t === "touched", 5000, "the touch");
    this.send({ t: "touch", x, y, ms });
    await p;
  }

  async screen(ms = 5000): Promise<string> {
    const p = this.wait((m) => m.t === "screen", ms, "screen");
    this.send({ t: "screen" });
    return (await p).screen;
  }

  /** Asks for the 24 backup words, typed on the Orak itself. It answers "restored" once the person has held to confirm. Only the
   *  QEMU and test builds take words from here, for their test keys; a real Orak refuses them. */
  async restore(words?: string): Promise<void> {
    this.send(words === undefined ? { t: "restore" } : { t: "restore", words });
  }

  close() {
    return this.transport.close();
  }
}

/** Where the Orak shell draws the two review buttons (firmware/orak_stellar/src/app/ui.c). */
export const PANEL = {
  hold: { x: 212, y: 437 }, // "Hold to sign" / "Hold to restore" (120..304 x 412..462)
  reject: { x: 64, y: 437 }, // "Reject" / "Cancel" (16..112)
  rejectWide: { x: 160, y: 437 }, // the full-width Reject on a "WON'T SIGN" review
  done: { x: 160, y: 437 },
  holdMs: 1600, // the ring needs 1,200 ms
};

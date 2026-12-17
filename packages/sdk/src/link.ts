// Talking to an Orak: the line protocol of firmware/orak_stellar/src/app/oa.h over a byte stream (USB serial for the
// device, a TCP socket for Espressif QEMU, a child process for the host-test harness).
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { EventEmitter } from "node:events";
import net from "node:net";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";

/** Who made a signature. Only "device" is the physical Orak. */
export type SignerKind = "device" | "qemu" | "host-test";

export interface Transport extends EventEmitter {
  write(line: string): void;
  close(): Promise<void>;
  readonly label: string;
}

class LineSplitter {
  private buf = "";
  constructor(private onLine: (l: string) => void) {}
  push(chunk: Buffer | string) {
    this.buf += chunk.toString();
    let i: number;
    while ((i = this.buf.indexOf("\n")) >= 0) {
      const line = this.buf.slice(0, i).replace(/\r$/, "");
      this.buf = this.buf.slice(i + 1);
      if (line) this.onLine(line);
    }
  }
}

/** Espressif QEMU's UART0 on a TCP port (qemu -serial tcp:127.0.0.1:PORT,server=on). */
export class TcpTransport extends EventEmitter implements Transport {
  private sock?: net.Socket;
  readonly label: string;
  constructor(private host: string, private port: number) {
    super();
    this.label = `QEMU serial ${host}:${port}`;
  }
  async open(timeoutMs = 15000) {
    const t0 = Date.now();
    for (;;) {
      try {
        this.sock = await new Promise<net.Socket>((res, rej) => {
          const s = net.createConnection({ host: this.host, port: this.port }, () => res(s));
          s.once("error", rej);
        });
        break;
      } catch (e) {
        if (Date.now() - t0 > timeoutMs) throw new Error(`Can't reach QEMU on ${this.host}:${this.port}: ${e}`);
        await new Promise((r) => setTimeout(r, 300));
      }
    }
    const split = new LineSplitter((l) => this.emit("line", l));
    this.sock.on("data", (d) => split.push(d));
    this.sock.on("close", () => this.emit("close"));
    return this;
  }
  write(line: string) {
    if (!this.sock) throw new Error("QEMU serial not open");
    this.sock.write(line + "\n");
  }
  async close() {
    this.sock?.destroy();
  }
}

/** The physical Orak on USB serial (115200 8N1). serialport is loaded lazily: QEMU-only setups don't need it. */
export class SerialTransport extends EventEmitter implements Transport {
  private port?: import("serialport").SerialPort;
  readonly label: string;
  constructor(private path: string) {
    super();
    this.label = `USB serial ${path}`;
  }
  async open() {
    const { SerialPort } = await import("serialport");
    this.port = await new Promise((res, rej) => {
      const p = new SerialPort({ path: this.path, baudRate: 115200 }, (err) => (err ? rej(err) : res(p)));
    });
    const split = new LineSplitter((l) => this.emit("line", l));
    this.port!.on("data", (d: Buffer) => split.push(d));
    this.port!.on("close", () => this.emit("close"));
    return this;
  }
  write(line: string) {
    if (!this.port) throw new Error("serial port not open");
    this.port.write(line + "\n");
  }
  async close() {
    await new Promise<void>((r) => (this.port?.isOpen ? this.port.close(() => r()) : r()));
  }
}

/** The host-test harness (firmware/test/build/orak-host). For tests only: its signatures are never submitted. */
export class ProcessTransport extends EventEmitter implements Transport {
  private child: ChildProcessWithoutNullStreams;
  readonly label = "host-test harness (not a device)";
  constructor(bin: string, env: Record<string, string>) {
    super();
    this.child = spawn(bin, [], { env: { ...process.env, ...env } });
    const split = new LineSplitter((l) => this.emit("line", l));
    this.child.stdout.on("data", (d) => split.push(d));
    this.child.on("exit", () => this.emit("close"));
  }
  write(line: string) {
    this.child.stdin.write(line + "\n");
  }
  async close() {
    this.child.stdin.end();
    await new Promise((r) => this.child.once("exit", r));
  }
}

export interface Hello {
  fw: string;
  signer: SignerKind;
  board: string;
  has_keys: boolean;
  address: string;
  pq_fp: string;
  context: string;
}
export interface Keys {
  address: string;
  ed: Uint8Array;
  pq: Uint8Array;
  pqFingerprint: string;
}
export interface Review {
  id: string;
  title: string;
  to: string;
  amount: string;
  asset: string;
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
  attempts: number;
}
export interface Claim {
  to: string;
  amount?: string;
  label?: string;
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
export class OrakLink extends EventEmitter {
  private waiters: { match: (m: any) => boolean; resolve: (m: any) => void }[] = [];
  readonly log: { dir: "out" | "in"; at: number; line: string }[] = [];
  private seq = 0;
  hello?: Hello;

  constructor(readonly transport: Transport) {
    super();
    transport.on("line", (line: string) => {
      this.log.push({ dir: "in", at: Date.now(), line: line.length > 400 ? line.slice(0, 400) + "…" : line });
      if (!line.startsWith("{")) return;
      let m: any;
      try {
        m = JSON.parse(line);
      } catch {
        return;
      }
      this.emit("message", m);
      const i = this.waiters.findIndex((w) => w.match(m));
      if (i >= 0) this.waiters.splice(i, 1)[0].resolve(m);
    });
  }

  send(obj: Record<string, unknown>) {
    const line = JSON.stringify(obj);
    this.log.push({ dir: "out", at: Date.now(), line: line.length > 400 ? line.slice(0, 400) + "…" : line });
    this.transport.write(line);
  }

  wait<T = any>(match: (m: any) => boolean, ms: number, what: string): Promise<T> {
    return new Promise((resolve, reject) => {
      const w = { match, resolve };
      this.waiters.push(w);
      setTimeout(() => {
        const i = this.waiters.indexOf(w);
        if (i >= 0) {
          this.waiters.splice(i, 1);
          reject(new OrakError(`Orak did not answer ${what} within ${ms} ms`, "timeout"));
        }
      }, ms);
    });
  }

  async getHello(ms = 20000): Promise<Hello> {
    const t0 = Date.now();
    // QEMU and a fresh USB connection may still be booting: ask again until it answers.
    for (;;) {
      const p = this.wait<Hello>((m) => m.t === "hello", 2000, "hello").catch(() => undefined);
      this.send({ t: "hello" });
      const h = await p;
      if (h) return (this.hello = h);
      if (Date.now() - t0 > ms) throw new OrakError("No Orak answered on " + this.transport.label, "timeout");
    }
  }

  async keys(): Promise<Keys> {
    const p = this.wait((m) => m.t === "keys" || m.t === "error", 30000, "keys");
    this.send({ t: "keys" });
    const m = await p;
    if (m.t === "error") throw new OrakError(m.error, "error");
    return {
      address: m.address,
      ed: Buffer.from(m.ed, "hex"),
      pq: Buffer.from(m.pq, "base64"),
      pqFingerprint: m.pq_fp,
    };
  }

  /** Sends a Soroban authorization preimage; resolves with the review the device drew from the bytes. */
  async request(preimage: Uint8Array, claim?: Claim): Promise<{ id: string; review: Review }> {
    const id = `r${++this.seq}-${Date.now() % 100000}`;
    const p = this.wait((m) => m.id === id && ["review", "refused", "error"].includes(m.t), 30000, "the review");
    const msg: Record<string, unknown> = { t: "sign", id, preimage: Buffer.from(preimage).toString("base64") };
    if (claim) {
      msg.claim_to = claim.to;
      if (claim.amount) msg.claim_amount = claim.amount;
      if (claim.label) msg.claim_label = claim.label;
    }
    this.send(msg);
    const m = await p;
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
      payload: Buffer.from(m.payload, "hex"),
      ed: Buffer.from(m.ed_sig, "hex"),
      pq: Buffer.from(m.pq_sig, "base64"),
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

  async screen(): Promise<string> {
    const p = this.wait((m) => m.t === "screen", 5000, "screen");
    this.send({ t: "screen" });
    return (await p).screen;
  }

  async restore(words: string): Promise<void> {
    this.send({ t: "restore", words });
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

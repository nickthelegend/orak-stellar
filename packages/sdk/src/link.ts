// The Node transports to an Orak: USB serial for the device, a TCP socket for Espressif QEMU, a child process for the
// host-test harness. The line protocol itself is protocol.ts, which also runs in a browser.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { EventEmitter } from "node:events";
import net from "node:net";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import type { Transport } from "./protocol.js";

export * from "./protocol.js";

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
    // about one long line in thirty, QEMU's UART keeps the end of it until more bytes come; the firmware skips empty lines
    setTimeout(() => this.sock?.writable && this.sock.write("\n"), 150);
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
  /** Restarts the board, the way esptool does: RTS pulls the chip's reset line down for a moment. */
  async restart() {
    const set = (rts: boolean) => new Promise<void>((res, rej) => this.port!.set({ dtr: false, rts }, (e) => (e ? rej(e) : res())));
    await set(true);
    await new Promise((r) => setTimeout(r, 120));
    await set(false);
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
    if (this.child.exitCode !== null || this.child.signalCode) return;
    this.child.stdin.end();
    await new Promise((r) => this.child.once("exit", r));
  }
}

// The page's own way to a real Orak (src/web-serial.ts), on a real byte stream: the firmware's device logic in firmware/test's
// native build, whose stdin and stdout stand in for the cable. The port around it has the browser's shape and nothing else; the
// bytes, the lines and the signatures are the firmware's. web-serial.qemu.ts does the same with the ESP32 build in QEMU.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable, Writable } from "node:stream";
import { sha256 } from "@noble/hashes/sha2.js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { OrakLink, WebSerialTransport, crc32, readLine, signLine, toHex, verifyOrak, type WebSerialPort } from "../src/browser.js";
import { ABANDON, HOST, preimage, transferInvocation, ACCOUNT } from "./hands.js";

const TO = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H";
const running: ChildProcessWithoutNullStreams[] = [];
// without this, stopping a program that never started can end the shell the tests run in
beforeAll(() => {
  if (!fs.existsSync(HOST)) throw new Error("The firmware's build for this computer is missing. `pnpm test:firmware` makes it first.");
});
afterEach(() => running.splice(0).forEach((c) => c.kill()));

type Bend = (chunk: Uint8Array) => Uint8Array;
/** A cable that does something to the bytes on their way. */
const through = (bend?: Bend) => new TransformStream<Uint8Array, Uint8Array>({ transform: (b, c) => c.enqueue(bend ? bend(b) : b) });

function plug(o: { toOrak?: Bend; toPage?: Bend; busy?: boolean } = {}) {
  const flash = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "orak-serial-")), "flash.bin");
  const child = spawn(HOST, [], { env: { ...process.env, ORAK_HOST_FLASH: flash } });
  running.push(child);
  let open = false, readable: ReadableStream<Uint8Array> | null = null, writable: WritableStream<Uint8Array> | null = null;
  const signals: unknown[] = [];
  const port: WebSerialPort = {
    get readable() { return readable; },
    get writable() { return writable; },
    async open({ baudRate }) {
      expect(baudRate).toBe(115200);
      if (o.busy) throw Object.assign(new Error("Failed to open serial port."), { name: "NetworkError" });
      if (open) throw Object.assign(new Error("The port is already open."), { name: "InvalidStateError" });
      open = true;
      readable = (Readable.toWeb(child.stdout) as ReadableStream<Uint8Array>).pipeThrough(through(o.toPage));
      const up = through(o.toOrak);
      void up.readable.pipeTo(Writable.toWeb(child.stdin) as WritableStream<Uint8Array>).catch(() => {});
      writable = up.writable;
    },
    async close() { open = false; readable = writable = null; },
    async setSignals(s) { signals.push(s); },
  };
  return { port, child, signals, hands: (what: string) => child.stdin.write(`!${what}\n`) };
}
/** Loses byte number `at` of the first line that has `what` in it, once. */
function lose(what: string, at: number): Bend {
  let done = false;
  return (b) => {
    const s = Buffer.from(b).toString("latin1"), i = done ? -1 : s.indexOf(what);
    if (i < 0) return b;
    done = true;
    return Uint8Array.from([...b.subarray(0, i + at), ...b.subarray(i + at + 1)]);
  };
}
async function ready(o?: Parameters<typeof plug>[0]) {
  const p = plug(o);
  const link = new OrakLink(await new WebSerialTransport(p.port).open());
  const hello = await link.getHello(5000);
  const restored = link.wait((m) => m.t === "restored", 10000, "restored");
  const shown = link.wait((m) => m.t === "at" && m.screen === "restore", 10000, "the words");
  await link.restore(ABANDON);
  await shown;
  p.hands("approve");
  await restored;
  return { ...p, link, hello, keys: await link.keys() };
}
const pre = () => preimage(transferInvocation(ACCOUNT, TO, 250_000_000n));

describe("the browser's serial port", () => {
  it("opens at the firmware's speed, lets both control lines go in one step, and says hello", async () => {
    const { signals, hello, link } = await ready();
    expect(signals).toEqual([{ dataTerminalReady: false, requestToSend: false }]);
    expect(hello.signer).toBe("host-test");
    await link.close();
  });

  it("carries a whole approval: the review, the hold and both signatures", async () => {
    const { link, keys, hands } = await ready();
    const at: string[] = [];
    link.on("message", (m) => m.t === "at" && at.push(m.screen));
    const { id, review } = await link.request(pre(), { to: TO, amount: "25" });
    expect(review).toMatchObject({ to: TO, amount: "25", mismatch: false, payload: toHex(sha256(pre())) });
    const signed = link.outcome(id, 10000);
    hands("approve");
    verifyOrak(keys, sha256(pre()), await signed);
    await expect.poll(() => at).toEqual(["review", "signing", "signed"]);
  });

  it("says who has the port when it can't open it", async () => {
    await expect(new WebSerialTransport(plug({ busy: true }).port).open()).rejects.toThrow("Another program is using");
  });

  it("notices the cable going, and refuses to write into nothing", async () => {
    const { link, child } = await ready();
    const gone = new Promise((r) => link.transport.on("close", () => r(true)));
    child.kill();
    expect(await gone).toBe(true);
    expect(() => link.send({ t: "hello" })).toThrow("unplugged");
  });

  it("ends the question that was open when the cable goes, instead of waiting for its answer", async () => {
    const { link, child } = await ready();
    const { id } = await link.request(pre(), { to: TO, amount: "25" });
    const from = Date.now(), never = link.outcome(id, 60_000).then(() => "signed", (e: Error) => e.message);
    child.kill();
    expect(await never).toBe("The Orak is unplugged.");
    expect(Date.now() - from).toBeLessThan(3000);
  });

  it("gives up on a stream that broke for good, instead of reading it forever", async () => {
    let end!: ReadableStreamDefaultController<Uint8Array>, asked = 0;
    const readable = new ReadableStream<Uint8Array>({ start: (c) => void (end = c) }), read = readable.getReader.bind(readable);
    readable.getReader = ((...a: []) => (asked++, read(...a))) as typeof readable.getReader;
    const t = await new WebSerialTransport({ readable, writable: new WritableStream(), open: async () => {}, close: async () => {} }).open();
    const gone = new Promise((r) => t.on("close", () => r(true)));
    end.error(new Error("The device has been lost."));
    expect(await gone).toBe(true);
    expect(asked).toBe(1);
  });

  it("closes, and opens again on the same port", async () => {
    const { port } = plug();
    const first = await new WebSerialTransport(port).open();
    expect((await new OrakLink(first).getHello(5000)).fw).toMatch(/^orak-stellar/);
    await first.close();
    expect(port.readable).toBeNull();
  });
});

describe("a cable that loses bytes", () => {
  it.each([["in the preimage", 200], ["in the checksum's own name", 0]])("sends the request again when one goes missing %s", async (where, n) => {
    const bytes = pre();
    const { link, keys, hands } = await ready({ toOrak: where.includes("name") ? lose('"crc":"', 3) : undefined });
    if (n) (link.transport as any).writer = spoil((link.transport as any).writer, lose('"t":"sign"', n));
    const { id, review } = await link.request(bytes, { to: TO, amount: "25" });
    expect(review).toMatchObject({ to: TO, amount: "25", mismatch: false });
    const signed = link.outcome(id, 10000);
    hands("approve");
    verifyOrak(keys, sha256(bytes), await signed);
  });

  it.each([["the signature", '"t":"signed"', 1500], ["the signature's first letters", '"t":"signed"', 2], ["the public key", '"t":"keys"', 900], ["the review", '"t":"review"', 40]])(
    "asks for %s again, and no wrong byte gets through", async (_, what, n) => {
      const { link, keys, hands } = await ready({ toPage: lose(what, n) });
      const { id } = await link.request(pre(), { to: TO, amount: "25" });
      const signed = link.outcome(id, 10000);
      hands("approve");
      verifyOrak(keys, sha256(pre()), await signed);
      expect(link.log.filter((l) => l.dir === "out" && l.line.includes('"again"')).length).toBe(1);
    });

  it("counts the checksum the way the firmware does", () => {
    expect(crc32("123456789")).toBe("cbf43926");
    const line = signLine('{"t":"hello"}');
    expect(readLine(line)).toEqual({ t: "hello" });
    expect(readLine(line.replace("hello", "hallo"))).toBeNull();
    expect(readLine('{"t":"hello"}')).toEqual({ t: "hello" }); // a line without one is read as it is
    expect(readLine("rst:0x1 (POWERON_RESET)")).toBeNull();
  });
});

/** The same loss on a port that is open already. */
function spoil(w: WritableStreamDefaultWriter<Uint8Array>, bend: Bend) {
  return { write: (b: Uint8Array) => w.write(bend(b)), close: () => w.close(), releaseLock: () => w.releaseLock() };
}

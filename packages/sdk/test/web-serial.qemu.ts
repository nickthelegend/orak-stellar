// The page's own way to a real Orak (src/web-serial.ts) against the ESP32 firmware in Espressif QEMU (NOT the phone): the chip's
// serial port, byte for byte, behind an object with the browser's SerialPort shape. A cable that loses bytes, one that is pulled in
// the middle of a question, and the same port opened again.
//   pnpm test:serial:qemu     after firmware/tools/get-qemu.sh and firmware/tools/build.sh qemu
// The words are BIP39's public test vector. No network. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import net from "node:net";
import { Readable, Writable } from "node:stream";
import { sha256 } from "@noble/hashes/sha2.js";
import { PANEL, startQemuOrak, toHex, verifyOrak } from "../src/index.js";
import { OrakLink, WebSerialTransport, orakApprove, type AuthRequest, type OrakSignature, type WebSerialPort } from "../src/browser.js";
import { ABANDON, ACCOUNT, preimage, transferInvocation } from "./asks.js";

const PORT = 7479, SLOW = 60_000; // GitHub's two cores need 5 s and more where a Mac needs one
const TO = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H", OTHER = "GDLN3IN7G3JCA7QG2LKB3CUJYKLKJ3NHVDKH73FQMEBYATEKVUPEKNCZ";
const check = (ok: boolean, what: string) => {
  if (!ok) throw new Error(`FAIL: ${what}`);
  console.log(`ok   ${what}`);
};

/** The chip's UART as the browser's SerialPort. `lose`: drops the byte `at` places after the first of these letters, once. */
type Lose = { what: string; at: number } | undefined;
let toOrak: Lose, toPage: Lose, socket: net.Socket | undefined;
const cable = (which: () => Lose, done: () => void) => {
  let tail = "", pos = 0, drop = -1; // places counted from the start of the connection
  return new TransformStream<Uint8Array, Uint8Array>({
    transform(b, c) {
      const lose = which(), s = tail + Buffer.from(b).toString("latin1"), i = lose && drop < 0 ? s.indexOf(lose.what) : -1;
      if (i >= 0) drop = pos - tail.length + i + lose!.at;
      const at = drop - pos;
      if (at >= 0 && at < b.length) {
        c.enqueue(b.subarray(0, at));
        c.enqueue(b.subarray(at + 1));
        drop = -1;
        done();
      } else c.enqueue(b);
      pos += b.length;
      tail = s.slice(-24);
    },
  });
};
const signals: unknown[] = [];
let readable: ReadableStream<Uint8Array> | null = null, writable: WritableStream<Uint8Array> | null = null;
const port: WebSerialPort = {
  get readable() { return readable; },
  get writable() { return writable; },
  async open({ baudRate }) {
    check(baudRate === 115200, "it opens at the firmware's speed");
    const s = (socket = net.createConnection(PORT, "127.0.0.1"));
    await new Promise((r, j) => (s.once("connect", r), s.once("error", j)));
    readable = (Readable.toWeb(s) as ReadableStream<Uint8Array>).pipeThrough(cable(() => toPage, () => (toPage = undefined)));
    const up = cable(() => toOrak, () => (toOrak = undefined));
    void up.readable.pipeTo(Writable.toWeb(s) as WritableStream<Uint8Array>).catch(() => {});
    writable = up.writable;
  },
  async close() { socket?.destroy(); readable = writable = null; },
  async setSignals(s) { signals.push(s); },
};

const q = await startQemuOrak("web-serial", PORT, { fresh: true });
await q.link.close(); // only one can hold a serial port: from here on it is the page's
try {
  let link = new OrakLink(await new WebSerialTransport(port).open());
  const hello = await link.getHello(SLOW);
  check(JSON.stringify(signals) === '[{"dataTerminalReady":false,"requestToSend":false}]', "both control lines go in one step, so the chip is not restarted");
  check(hello.signer === "qemu" && !hello.has_keys, `an ESP32 answers, with no keys yet (${hello.fw})`);

  const restored = link.wait((m) => m.t === "restored", 2 * SLOW, "the hold"), asks = link.wait((m) => m.t === "at" && m.screen === "restore", SLOW, "its question");
  await link.restore(ABANDON);
  await asks;
  await link.touch(PANEL.hold.x, PANEL.hold.y, PANEL.holdMs);
  await restored;
  const keys = await link.keys();
  check(keys.pq.length === 1952, `both public keys come over it (${keys.address.slice(0, 6)}…, ${keys.pqFingerprint})`);

  const bytes = preimage(transferInvocation(ACCOUNT, TO, 250_000_000n)), payload = sha256(bytes), seen: string[] = [];
  link.on("message", (m) => m.t === "at" && seen.push(m.screen));
  const ask = (to = TO) => orakApprove({ slot: 0, link, keys, claim: { to, amount: "25", label: "Alice" }, waitMs: 2 * SLOW, onReview: (r) => void (review = r) }, { preimage: bytes, payload, validUntil: 0 } as AuthRequest);
  const verified = (s: OrakSignature) => verifyOrak(keys, payload, { ed: s.ed, pq: s.pq! });
  let review: any;
  const sig = await ask();
  verified(sig);
  check(review.to === TO && review.amount === "25" && !review.mismatch && review.payload === toHex(payload), "it reads the payment, a finger holds, and both signatures verify");
  for (let i = 0; i < 50 && !seen.includes("signed"); i++) await new Promise((r) => setTimeout(r, 100)); // the signature comes first, then its last screen
  check(seen.join() === "review,signing,signed", `the page hears each screen as it comes (${seen.join(", ")})`);

  const said = await ask(OTHER).then(() => "signed", (e) => e.kind);
  check(review.mismatch && said === "rejected", "an address the laptop changed: it won't sign, and says so");

  const again = () => link.log.filter((l) => l.dir === "out" && l.line.includes('"again"')).length;
  toOrak = { what: '"t":"sign"', at: 300 };
  verified(await ask());
  check(!toOrak && link.log.some((l) => l.dir === "in" && l.line.includes('"damaged"')), "a byte lost on the way there: the chip notices, and gets the line again");
  toPage = { what: '"t":"signed"', at: 1500 };
  verified(await ask());
  check(!toPage && again() === 1, "a byte lost in the signature: the page notices, and gets the line again");

  const { id } = await link.request(bytes, { to: TO, amount: "25" }), never = link.outcome(id, SLOW).then(() => "signed", (e: Error) => e.message);
  socket!.destroy();
  check((await never) === "The Orak is unplugged.", "the cable goes with a question on the screen: the page knows at once");
  await port.close();
  link = new OrakLink(await new WebSerialTransport(port).open());
  await link.getHello(SLOW);
  check((await link.keys()).address === keys.address, "plugged in again, it is the same Orak");
  await link.close();
  console.log("PASS");
} finally {
  await q.stop();
}

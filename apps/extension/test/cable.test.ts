// The extension's line to an Orak on a cable, with the real firmware on the other end. What is replaced is the browser's own serial port and its
// store (IndexedDB). The ESP32 itself, and a browser: e2e/cable.mjs. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Keypair } from "@stellar/stellar-sdk";
import { memoryFlash, toB64, type WebSerialPort } from "orak-stellar-sdk/browser";
import { PANEL } from "orak-stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ACCOUNT, preimage, transferInvocation, wasmOrak } from "../../../packages/sdk/test/hands.js";

vi.mock("../src/db", () => ({ put: async () => {}, drop: async () => {}, note: async () => {}, get: async () => undefined }));
const { Cable, plugged } = await import("../src/cable"), { asOrak } = await import("../src/line"), { answer, No } = await import("../src/answer"), { readEntry } = await import("../src/read");

const ends: (() => void)[] = [];
let known: WebSerialPort[] = [];
vi.stubGlobal("navigator", { serial: { getPorts: async () => known } });
afterEach(() => (ends.splice(0).forEach((f) => f()), (known = [])));

/** An Orak on a port that one page can have at a time, as the computer's own is. `page()`: the port as another page sees it. */
async function onCable(flash = memoryFlash(), deaf = false) {
  const { o, run, press } = await wasmOrak(flash), ticks = setInterval(() => run(64), 8);
  let has: ReadableStreamDefaultController<Uint8Array> | undefined;
  o.on("line", (l: string) => has?.enqueue(new TextEncoder().encode(l + "\n")));
  const page = () => {
    let mine: typeof has, rest = "", readable: WebSerialPort["readable"] = null, writable: WebSerialPort["writable"] = null;
    const go = () => void (mine && has === mine && (has = undefined));
    return {
      get readable() { return readable; },
      get writable() { return writable; },
      async open(_: { baudRate: number }) {
        if (has) throw Object.assign(new Error("Failed to open serial port."), { name: "NetworkError" });
        readable = new ReadableStream({ start: (c) => void (has = mine = c), cancel: go });
        writable = new WritableStream({
          write(b) {
            const all = (rest + new TextDecoder().decode(b)).split("\n");
            rest = all.pop()!;
            if (!deaf) for (const l of all) o.write(l);
          },
        });
      },
      async close() { go(), (readable = writable = null); },
    } satisfies WebSerialPort;
  };
  ends.push(() => clearInterval(ticks));
  return { page, flash, pull: () => (has?.error(new Error("The device has been lost.")), (has = undefined)), hold: () => press(PANEL.hold, PANEL.holdMs), reject: () => press(PANEL.reject, 120) };
}
const start = async (port: WebSerialPort) => {
  const c = await Cable.start(port);
  ends.push(() => c.stop());
  return c;
};
const withKeys = async () => {
  const it = await onCable(), line = await start(it.page()), made = line.makeKeys();
  await line.until(() => line.screen === "words");
  it.hold();
  return { ...it, line, orak: asOrak(await made, line.kind, ACCOUNT) };
};
const TO = Keypair.random().publicKey();
const asks = (stroops: bigint) => {
  const entry = toB64(preimage(transferInvocation(ACCOUNT, TO, stroops)));
  return [{ id: "1", at: 0, origin: "https://shop.example", q: { t: "entry" as const, entry, address: ACCOUNT } }, { entry, reading: readEntry(entry, ACCOUNT), from: 1 }] as const;
};
const why = (p: Promise<unknown>) => p.then(() => "signed", (e) => (e instanceof No ? [e.code, e.line] : e));

describe("an Orak on a cable", () => {
  it("makes its keys, and approves with both signatures", async () => {
    const { line, orak, hold } = await withKeys(), [ask, r] = asks(20_000_000n), signed = answer(ask, r, orak, line);
    expect(line.at).toBe("on");
    await line.until(() => line.asked);
    hold();
    expect((await signed).length).toBeGreaterThan(4400);
    expect(line.done).toBe(true);
  });
  it("what isn't the phone is never called one", async () => {
    expect((await withKeys()).orak.kind).toBe("emulator");
  });
  it("Reject on it is a no", async () => {
    const { line, orak, reject } = await withKeys(), [ask, r] = asks(20_000_000n), said = why(answer(ask, r, orak, line));
    await line.until(() => line.asked);
    reject();
    expect(await said).toEqual([-4, "Rejected."]);
  });
  it("when it reads something else, nothing is handed on", async () => {
    const { line, orak, hold } = await withKeys(), [ask, r] = asks(20_000_000n), lies = { ...r, reading: { ...r.reading, amount: "0.2" } };
    expect(await why(answer(ask, lies, orak, line))).toEqual([-1, "Your Orak read something else."]);
    hold();
  });
  it("another Orak isn't asked", async () => {
    const mine = await withKeys(), other = await withKeys(), [ask, r] = asks(1n);
    expect(await why(answer(ask, r, mine.orak, other.line))).toEqual([-1, "That’s another Orak."]);
  });
  it("pulled out while it asks: nothing is signed, and the window says why", async () => {
    const { line, orak, pull } = await withKeys(), [ask, r] = asks(20_000_000n), said = why(answer(ask, r, orak, line));
    await line.until(() => line.asked);
    pull();
    expect(await said).toEqual([-1, "Your Orak was unplugged."]);
    expect(line.at).toBe("unplugged");
  });
  it("the next page takes the port from the one before, and finds the same Orak without a question", async () => {
    const { line, orak, page, hold } = await withKeys();
    known = [page()];
    const next = (await plugged(orak))!, [ask, r] = asks(30_000_000n);
    ends.push(() => next.stop());
    expect(line.at).toBe("moved");
    expect(next.keys?.address).toBe(orak.address);
    const signed = answer(ask, r, orak, next);
    await next.until(() => next.asked);
    hold();
    expect((await signed).length).toBeGreaterThan(4400);
  });
  it("an ask that was given up stays on the Orak: the next one waits, and the old yes goes to nobody", async () => {
    const { line, orak, page, hold } = await withKeys(), [ask, r] = asks(10_000_000n), gone = why(answer(ask, r, orak, line));
    await line.until(() => line.asked);
    line.stop();
    void gone;
    const next = await start(page()), [ask2, r2] = asks(50_000_000n);
    expect(next.waits).toBe(true);
    let over = false;
    const second = answer(ask2, r2, orak, next).finally(() => (over = true));
    hold();
    await next.until(() => next.asked);
    expect(over).toBe(false);
    hold();
    expect((await second).length).toBeGreaterThan(4400);
  });
  it("another Orak on a port that Chrome knows is not taken for this one, and its port is let go", async () => {
    const mine = await withKeys(), other = await withKeys();
    mine.line.stop(), other.line.stop();
    known = [other.page()];
    expect(await plugged(mine.orak)).toBeNull();
    await start(other.page());
  });
  it("nothing plugged in is no Orak", async () => {
    expect(await plugged((await withKeys()).orak)).toBeNull();
  });
  it("a port that another program has says so, and one that is no Orak too", async () => {
    const { page } = await onCable();
    await page().open({ baudRate: 115200 });
    await expect(Cable.start(page())).rejects.toThrow("Another program is using the Orak’s port");
    await expect(Cable.start((await onCable(undefined, true)).page())).rejects.toThrow("No Orak answered. Use a data cable.");
  }, 30_000);
});

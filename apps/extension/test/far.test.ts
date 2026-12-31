// The extension's line to an Orak, over the real relay on this computer, with the real firmware on the other side. What is replaced is the
// browser's own store (IndexedDB), and the relay's address. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import type { AddressInfo } from "node:net";
import { Keypair } from "@stellar/stellar-sdk";
import { Ring, answer as listens, memoryFlash, newPass, toB64, type RingPass } from "orak-stellar-sdk/browser";
import { PANEL } from "orak-stellar-sdk";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { serve } from "../../../packages/relay/src/relay.js";
import { ACCOUNT, preimage, transferInvocation, wasmOrak } from "../../../packages/sdk/test/hands.js";

const at = vi.hoisted(() => ({ url: "" }));
const kept = new Map<string, unknown>();
vi.mock("../src/config", () => ({ SITE: "https://orak.example", get RELAY() { return at.url; } }));
vi.mock("../src/db", () => ({
  put: async (k: string, v: unknown) => void kept.set(k, structuredClone(v)), drop: async (...ks: string[]) => ks.forEach((k) => kept.delete(k)), note: async (a: unknown) => void kept.set("note", a),
  get: async (k: string) => kept.get(k),
}));
const { Far } = await import("../src/far"), { asOrak } = await import("../src/line"), { answer, No } = await import("../src/answer"), { readEntry } = await import("../src/read");

const relay = serve(), ends: (() => void)[] = [];
beforeAll(async () => {
  await new Promise<void>((r) => relay.listen(0, "127.0.0.1", r));
  at.url = `http://127.0.0.1:${(relay.address() as AddressInfo).port}/relay`;
});
afterEach(() => ends.splice(0).forEach((f) => f()));
afterAll(() => (relay.close(), relay.closeAllConnections()));

/** A phone that scanned the code: Orak's own page does the same (apps/web/src/orak/hand.ts). */
async function phone(code: string | RingPass, flash = memoryFlash(), deaf = (_: string) => false) {
  const pass = typeof code === "string" ? await newPass(code.split("#")[1]) : code, ring = await Ring.start("phone", pass, { url: at.url, waitMs: 500 });
  const { o, run, press } = await wasmOrak(flash), ticks = setInterval(() => run(64), 8);
  const write = ring.write.bind(ring);
  ring.write = (l) => void (deaf(l) || write(l));
  const end = listens(ring, o, () => (flash.load()?.length ?? 0) > 4), stop = () => (clearInterval(ticks), end(), ring.leave(), ring.stop());
  ends.push(stop);
  return { pass, flash, stop, hold: () => press(PANEL.hold, PANEL.holdMs), reject: () => press(PANEL.reject, 120) };
}
const paired = async () => {
  const far = await Far.start(), p = await phone(far.code!);
  ends.push(() => far.stop());
  await far.until(() => far.at === "on");
  const made = far.makeKeys();
  await far.until(() => far.screen === "words");
  p.hold();
  return { far, p, orak: asOrak(await made, "phone", ACCOUNT) };
};
const TO = Keypair.random().publicKey();
const asks = (stroops: bigint) => {
  const entry = toB64(preimage(transferInvocation(ACCOUNT, TO, stroops)));
  return [{ id: "1", at: 0, origin: "https://shop.example", q: { t: "entry" as const, entry, address: ACCOUNT } }, { entry, reading: readEntry(entry, ACCOUNT), from: 1 }] as const;
};
const why = (p: Promise<unknown>) => p.then(() => "signed", (e) => (e instanceof No ? [e.code, e.line] : e));

describe("the line to an Orak", () => {
  it("a code, a phone, its keys, and an approval with both signatures", async () => {
    const { far, p, orak } = await paired();
    expect(far.code).toBeUndefined();
    expect(kept.get("pass")).toBeTruthy();
    const [ask, r] = asks(20_000_000n), signed = answer(ask, r, orak, far);
    await far.until(() => far.asked);
    expect(far.screen === "review" || far.screen === "home" || far.screen === undefined).toBe(true);
    p.hold();
    expect((await signed).length).toBeGreaterThan(4400); // 64 + 3309 bytes and their frame, in base64
    expect(far.done).toBe(true);
  });
  it("Reject on the Orak is a no", async () => {
    const { far, p, orak } = await paired(), [ask, r] = asks(20_000_000n), said = why(answer(ask, r, orak, far));
    await far.until(() => far.asked);
    p.reject();
    expect(await said).toEqual([-4, "Rejected."]);
  });
  it("when the Orak reads something else, nothing is handed on, whatever is held after that", async () => {
    const { far, p, orak } = await paired(), [ask, r] = asks(20_000_000n), lies = { ...r, reading: { ...r.reading, amount: "0.2" } };
    expect(await why(answer(ask, lies, orak, far))).toEqual([-1, "Your Orak read something else."]);
    p.hold();
  });
  it("another Orak on the line isn't asked", async () => {
    const { far } = await paired(), other = await paired(), [ask, r] = asks(1n);
    expect(await why(answer(ask, r, other.orak, far))).toEqual([-1, "That’s another Orak."]);
  });
  it("the next page finds the same Orak with what was kept, and a phone that was away comes back", async () => {
    const { far, p, orak } = await paired(), pass = (kept.get("pass") as { pass: RingPass }).pass;
    far.stop();
    const next = await Far.start(pass);
    ends.push(() => next.stop());
    await next.until(() => next.at === "on");
    expect(next.keys?.address).toBe(orak.address);
    const [ask, r] = asks(30_000_000n), signed = answer(ask, r, orak, next);
    await next.until(() => next.asked);
    p.stop();
    await next.until(() => next.at === "away");
    const back = await phone(p.pass, p.flash);
    await next.until(() => next.at === "on" && next.screen === "review");
    back.hold();
    expect((await signed).length).toBeGreaterThan(4400);
  }, 60_000);
  it("a phone that comes back busy with something else ends the ask", async () => {
    const { far, p, orak } = await paired(), [ask, r] = asks(30_000_000n), said = why(answer(ask, r, orak, far));
    await far.until(() => far.asked);
    p.stop();
    await far.until(() => far.at === "away");
    expect(far.screen).toBeUndefined();
    const back = await phone(p.pass, p.flash);
    back.hold(); // on its home screen that opens the menu for the PIN
    expect(await said).toEqual([-1, "Your Orak was busy. Ask again."]);
  }, 60_000);
  it("an ask that was given up stays on the Orak: the next one waits, and the old yes goes to nobody", async () => {
    const { far, p, orak } = await paired(), pass = (kept.get("pass") as { pass: RingPass }).pass, [ask, r] = asks(10_000_000n);
    const gone = why(answer(ask, r, orak, far));
    await far.until(() => far.asked);
    far.stop();
    void gone;
    const next = await Far.start(pass), [ask2, r2] = asks(50_000_000n);
    ends.push(() => next.stop());
    await next.until(() => next.at === "on" && next.waits);
    let over = false;
    const second = answer(ask2, r2, orak, next).finally(() => (over = true));
    p.hold();
    await next.until(() => next.asked);
    expect(over).toBe(false);
    p.hold();
    expect((await second).length).toBeGreaterThan(4400);
  }, 60_000);
  it("an answer that gets lost in the greeting is asked for again", async () => {
    let lost = 0;
    const far = await Far.start();
    ends.push(() => far.stop());
    await phone(far.code!, memoryFlash(), (l) => l.includes('"t":"screen"') && lost++ < 1);
    await far.until(() => far.at === "on");
    expect(lost).toBe(2);
  }, 20_000);
  it("without a relay there is no code", async () => {
    const was = at.url;
    at.url = "http://127.0.0.1:9/relay";
    await expect(Far.start()).rejects.toThrow("Can’t reach the relay");
    at.url = was;
  });
});

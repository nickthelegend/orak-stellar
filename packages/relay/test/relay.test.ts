// The relay by itself: who gets a seat, what waits, what is refused, and what it forgets. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { LIMITS, relay, serve } from "../src/relay.ts";

const id = () => randomBytes(16).toString("base64url"), here = new Promise<void>(() => {});
const setup = (l: Partial<typeof LIMITS> = {}) => {
  let t = 1_000_000;
  const r = relay({ ...LIMITS, ...l }, () => t), room = id(), a = id(), b = id();
  const ask = (s: string, q: object = {}, ip = "1") => r.pass({ r: room, s, a: 0, ...q }, ip, here);
  return { r, room, a, b, ask, later: (ms: number) => void (t += ms) };
};
const no = (status: number) => (e: unknown) => (e as { status: number }).status === status;

test("two seats: the laptop opens the room, one phone joins, a third is told that it is taken", async () => {
  const { a, b, ask } = setup();
  await assert.rejects(ask(b), no(404)); // no code was shown for this room
  assert.equal((await ask(a, { open: true })).p, "none");
  assert.equal((await ask(b)).p, "here");
  await assert.rejects(ask(id()), no(409));
  await assert.rejects(ask(id(), { open: true }), no(409));
  assert.equal((await ask(b)).p, "here"); // the same phone comes back to its own seat
});

test("a message waits until it is confirmed, in order, and then it is gone", async () => {
  const { r, a, b, ask } = setup();
  await ask(a, { open: true });
  await assert.rejects(ask(a, { m: ["QUFB"] }), no(409)); // nobody to say it to
  await ask(b);
  await ask(a, { m: ["QUFB", "QkJC"] });
  await ask(a, { m: ["Q0ND"] });
  assert.deepEqual((await ask(b)).m, [[1, "QUFB"], [2, "QkJC"], [3, "Q0ND"]]);
  assert.deepEqual((await ask(b, { a: 2 })).m, [[3, "Q0ND"]]);
  assert.deepEqual((await ask(b, { a: 3 })).m, []);
  assert.equal(r.size().waiting, 0);
  assert.deepEqual((await ask(a)).m, []); // it never comes back to who said it
});

test("a phone that says goodbye is gone at once, one that falls silent after five seconds", async () => {
  const { a, b, ask, later } = setup();
  await ask(a, { open: true });
  await ask(b);
  await ask(b, { bye: true });
  assert.equal((await ask(a)).p, "gone");
  await ask(b);
  assert.equal((await ask(a)).p, "here");
  later(4_000);
  assert.equal((await ask(a)).p, "here");
  later(1_100);
  assert.equal((await ask(a)).p, "gone");
  await ask(a, { m: ["QUFB"] }); // it waits for it
  assert.equal((await ask(b)).m.length, 1);
});

test("a side whose request waits is there, however long that takes", async () => {
  const r = relay({ ...LIMITS, silentMs: 100 }), room = id(), a = id(), b = id(), ask = (s: string, q: object = {}, gone = here) => r.pass({ r: room, s, a: 0, ...q }, "1", gone);
  await ask(a, { open: true });
  const cut = new AbortController(), waits = ask(b, { w: 5_000 }, new Promise((done) => cut.signal.addEventListener("abort", () => done())));
  await new Promise((done) => setTimeout(done, 400));
  assert.equal((await ask(a)).p, "here");
  cut.abort(); // its line is cut
  await waits;
  await new Promise((done) => setTimeout(done, 150));
  assert.equal((await ask(a)).p, "gone");
});

test("a flood of codes can't throw out two that found each other, nor lock out a laptop whose code is up", async () => {
  const { r, a, b, ask } = setup({ rooms: 20 }), code = { r: id(), s: id(), a: 0 };
  await ask(a, { open: true });
  await ask(b);
  await r.pass({ ...code, open: true }, "2", here);
  for (let i = 0; i < 500; i++) await r.pass({ r: id(), s: id(), a: 0, open: true }, `other ${i}`, here); // a new address each time
  assert.equal(r.size().rooms, 20);
  assert.equal((await ask(a)).p, "here");
  await r.pass({ ...code, open: true }, "2", here); // its next request opens the same room again
  assert.equal((await r.pass({ ...code, s: id() }, "3", here)).p, "here");
});

test("a room lives an hour, one that nobody joins ten minutes, and one that both sides left ten minutes too", async () => {
  const one = setup();
  await one.ask(one.a, { open: true });
  one.later(LIMITS.lonelyMs + 1);
  await assert.rejects(one.ask(one.b), no(404));
  const two = setup();
  await two.ask(two.a, { open: true });
  await two.ask(two.b);
  await two.ask(two.a, { m: ["QUFB"] });
  for (let m = 0; m < 59; m++) two.later(60_000), await two.ask(two.a);
  two.later(59_000);
  assert.equal((await two.ask(two.b)).t, 1);
  two.later(1001);
  two.r.sweep();
  assert.deepEqual(two.r.size(), { rooms: 0, ips: 1, waiting: 0 });
  await assert.rejects(two.ask(two.b), no(404));
  const left = setup();
  await left.ask(left.a, { open: true });
  await left.ask(left.b);
  left.later(LIMITS.lonelyMs + 1);
  await assert.rejects(left.ask(left.b), no(404));
});

test("its limits hold: sizes, how much waits, how fast, how many rooms", async () => {
  const { r, a, b, ask, later } = setup({ rooms: 3, roomsPerIp: 2 });
  await ask(a, { open: true });
  await ask(b);
  const big = "A".repeat(LIMITS.message);
  await assert.rejects(ask(a, { m: [big + "A"] }), no(400));
  for (let i = 0; i < 4; i++) await ask(a, { m: [big] });
  await assert.rejects(ask(a, { m: ["QUFB"] }), no(429)); // 48 KB wait already
  await ask(b, { a: 4 });
  for (let i = 0; i < 75; i++) await ask(a, { m: ["QUFB"] });
  await assert.rejects(ask(a, { m: ["QUFB"] }), no(429)); // 80 in ten seconds
  later(10_001);
  await ask(a, { m: ["QUFB"] });
  const open = (ip: string) => r.pass({ r: id(), s: id(), a: 0, open: true }, ip, here);
  await open("2"), await open("2");
  await assert.rejects(open("2"), no(429)); // its third
  await open("3"); // the fourth room of three: the oldest code that nobody scanned makes room for it
  assert.equal(r.size().rooms, 3);
  await ask(b, { a: 4 }); // two that found each other stay
  const full = setup({ rooms: 1 });
  await full.ask(full.a, { open: true }), await full.ask(full.b);
  await assert.rejects(full.r.pass({ r: id(), s: id(), a: 0, open: true }, "4", here), no(503));
});

test("one address may ask 300 times in ten seconds, and a full list of addresses forgets the oldest", async () => {
  const { r, a, ask, later } = setup({ perIp: 5, ips: 3 });
  for (let i = 0; i < 5; i++) await ask(a, { open: true });
  await assert.rejects(ask(a), no(429));
  await ask(a, {}, "2"); // another address isn't held back
  later(10_001);
  await ask(a);
  for (const ip of ["3", "4", "5"]) await ask(a, {}, ip);
  assert.equal(r.size().ips, 3);
});

test("what isn't a request is refused", async () => {
  const r = relay(), ok = { r: id(), s: id(), a: 0, open: true };
  for (const q of [null, 1, "x", [], {}, { ...ok, r: "../../etc" }, { ...ok, s: 5 }, { ...ok, a: -1 }, { ...ok, a: 1.5 }, { ...ok, m: "QUFB" }, { ...ok, m: ["<script>"] }, { ...ok, m: Array(9).fill("QUFB") }])
    await assert.rejects(r.pass(q, "1", here), no(400));
});

test("over HTTP: news wakes a waiting request, silence ends it, and nothing else is served", async (t) => {
  const server = serve({ ...LIMITS, waitMs: 600 });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  t.after(() => (server.closeAllConnections(), server.close()));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/relay`, room = id(), a = id(), b = id();
  const post = async (q: object, at = url) => {
    const res = await fetch(at, { method: "POST", body: JSON.stringify({ r: room, a: 0, ...q }) });
    return { status: res.status, ...((await res.json()) as { m: [number, string][]; p: string; error?: string }) };
  };
  await post({ s: a, open: true });
  let t0 = Date.now();
  const joined = post({ s: a, w: 600 });
  await post({ s: b });
  assert.equal((await joined).p, "here"); // the laptop hears it when the phone joins
  assert.ok(Date.now() - t0 < 300);
  const news = post({ s: b, w: 600 });
  await new Promise((r) => setTimeout(r, 80));
  t0 = Date.now();
  await post({ s: a, m: ["QUFB"] });
  assert.deepEqual((await news).m, [[1, "QUFB"]]);
  assert.ok(Date.now() - t0 < 300);
  t0 = Date.now();
  assert.deepEqual((await post({ s: a, w: 99_999 })).m, []);
  assert.ok(Date.now() - t0 >= 550 && Date.now() - t0 < 1500); // never longer than the relay's own limit
  assert.equal((await post({ s: a, m: ["A".repeat(60_000)] })).status, 413);
  assert.equal((await fetch(url)).status, 404);
  assert.equal((await fetch(url.replace("/relay", "/health"))).status, 200);
  assert.equal((await fetch(url, { method: "POST", body: "{" })).status, 400);
});

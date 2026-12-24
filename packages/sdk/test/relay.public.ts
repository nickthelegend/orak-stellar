// The relay as it stands on its server, asked from outside with the page's own channel: it is healthy, two find each other through it and hear
// one another, a third with the same code is turned away, and then ROOMS pairs at once. Nothing secret in it: every code is made here and
// thrown away. Run by hand: pnpm test:relay:public   Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Agent, request } from "node:https";
import { Ring, newCode, newPass } from "../src/browser.js";

const BASE = process.env.RELAY ?? "https://orak-relay.201-18-198-162.sslip.io", url = `${BASE}/relay`, ROOMS = Number(process.env.ROOMS ?? 50), KEEP_S = Number(process.env.KEEP_S ?? 20);
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "ok   " : "FAIL "} ${what}`);
  if (!ok) process.exit(1);
};
const until = async (what: () => unknown, ms = 20_000) => {
  for (const t0 = Date.now(); !what(); await new Promise((r) => setTimeout(r, 10))) if (Date.now() - t0 > ms) return false;
  return true;
};
// Node 26's own fetch speaks HTTP/2 and holds a second POST back while the first is still open; browsers don't. So: a connection for each.
const agent = new Agent({ keepAlive: true, maxSockets: 400 });
const net = ((u: string, o: RequestInit = {}) => new Promise<Response>((done, no) => {
  const q = request(u, { method: o.method, headers: o.headers as Record<string, string>, agent, signal: o.signal ?? undefined }, (r) => {
    let text = "";
    r.setEncoding("utf8").on("data", (x: string) => (text += x)).on("end", () => done(new Response(text, { status: r.statusCode })));
  });
  q.on("error", no).end(o.body);
})) as typeof fetch;
const start = async (side: "laptop" | "phone", code: string) => Ring.start(side, await newPass(code), { url, fetch: net });
const hears = (r: Ring) => new Promise<string>((done) => r.on("line", done));

const health = await fetch(`${BASE}/health`);
check(health.status === 200, `${BASE} is healthy: ${(await health.text()).slice(0, 100)}`);
check((await fetch(url)).status >= 400 && (await fetch(url, { method: "POST", body: "x" })).status >= 400, "it answers nothing but a proper request");

async function pair() {
  const code = newCode(), laptop = await start("laptop", code), phone = await start("phone", code);
  if (!(await until(() => laptop.sealed.ready && phone.sealed.ready))) throw new Error("they never found each other");
  return { code, laptop, phone };
}
const say = async (from: Ring, to: Ring, text: string) => {
  const t0 = performance.now(), got = hears(to);
  from.write(text);
  if ((await got) !== text) throw new Error("it heard something else");
  return performance.now() - t0;
};
const { code, laptop, phone } = await pair();
const there = await say(laptop, phone, "a laptop asks"), back = await say(phone, laptop, "the phone answers");
check(true, `two find each other and hear one another: ${Math.round(there)} ms there, ${Math.round(back)} ms back`);
const third = await start("phone", code);
check(await until(() => third.state === "taken"), "a third with the same code is told that it is taken");
await say(laptop, phone, "still the first one");
check(true, "and the first two go on");
await third.close(), await phone.close();
check(await until(() => laptop.state === "away"), "when the phone leaves, the laptop hears it");
await laptop.close();

const all = [];
for (let i = 0; i < ROOMS; i++) all.push(await pair());
const took = await Promise.all(all.map((x, i) => say(x.laptop, x.phone, `room ${i}`)));
check(true, `${ROOMS} rooms at once, each with a message through it: ${Math.round(took.reduce((a, b) => a + b) / ROOMS)} ms on average, ${Math.round(Math.max(...took))} at most. Open for ${KEEP_S} s more`);
await new Promise((r) => setTimeout(r, KEEP_S * 1000));
await Promise.all(all.map((x, i) => say(x.phone, x.laptop, `back ${i}`)));
check(all.every((x) => x.laptop.state === "here" && x.phone.state === "here"), "all of them still there");
await Promise.all(all.flatMap((x) => [x.phone.close(), x.laptop.close()]));
console.log("\nPASS");
process.exit(0);

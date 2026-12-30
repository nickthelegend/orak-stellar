// The relay between a laptop and the phone in your hand: it passes sealed messages from one browser to the other and can't open
// them. It knows a room by a number that means nothing, two seats in it, and bytes. Everything is in memory: nothing is written
// down, nothing is logged, and a restart forgets it all. One POST does both jobs: it brings what one side says, or waits up to
// twenty seconds for what the other side says. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { createHash, randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

export const LIMITS = {
  /** rooms at once, and how long one lives: an hour, or ten minutes if nobody joins, or if both sides have been silent for so long */
  rooms: 300, roomMs: 60 * 60_000, lonelyMs: 10 * 60_000,
  /** one sealed message, and all that may wait for one side, in base64 characters */
  message: 12 * 1024, waiting: 48 * 1024,
  /** how long a request waits for news. A side whose request waits is there; without one, after how long the other hears that it is gone */
  waitMs: 20_000, silentMs: 5_000,
  /** from one address: rooms it may open in ten minutes, and requests in ten seconds. Only a brake: an office shares one address, and who
   *  calls this server directly can write any address into the header. What holds without it: `rooms`, and who goes first (see `pass`) */
  roomsPerIp: 120, perIp: 1_200, perIpMs: 10_000,
  /** one side: messages in ten seconds */
  perSeat: 80,
  /** addresses it counts at once */
  ips: 5_000,
};
export type Limits = typeof LIMITS;
export type Peer = "none" | "here" | "gone";

interface Seat {
  /** the hash of the secret that this side made for itself: whoever comes back with it gets the same seat */
  key: string;
  seen: number;
  /** its requests that wait right now */
  open: number;
  /** it said goodbye: the screen went dark, or the page is closing */
  left: boolean;
  /** what the other side said and this one hasn't confirmed */
  waiting: { n: number; m: string }[];
  size: number;
  /** the number of the last message that came in for it */
  last: number;
  said: number;
  saidAt: number;
  /** a request of this side that waits for news */
  wake?: () => void;
}
interface Room { born: number; seats: Seat[] }

const sha = (s: string) => createHash("sha256").update(s).digest("base64url");
const ID = /^[A-Za-z0-9_-]{22}$/, B64 = /^[A-Za-z0-9+/]+={0,2}$/;

class No extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function relay(limits: Limits = LIMITS, now: () => number = Date.now) {
  const rooms = new Map<string, Room>(), ips = new Map<string, { at: number; asked: number; openedAt: number; opened: number }>();
  const salt = randomBytes(16).toString("hex"); // addresses are counted, never kept: only this process can match them, until it ends

  const drop = (id: string) => {
    const room = rooms.get(id);
    rooms.delete(id);
    for (const s of room?.seats ?? []) s.wake?.();
  };
  const over = (r: Room, t = now()) => t - r.born > (r.seats.length < 2 ? limits.lonelyMs : limits.roomMs) || r.seats.every((s) => t - s.seen > limits.lonelyMs);
  const sweep = () => {
    const t = now();
    for (const [id, r] of rooms) if (over(r, t)) drop(id);
    for (const [k, c] of ips) if (t - c.openedAt > 10 * 60_000 && t - c.at > limits.perIpMs) ips.delete(k);
  };
  const count = (ip: string) => {
    const t = now(), k = sha(salt + ip);
    let c = ips.get(k);
    if (!c) {
      if (ips.size >= limits.ips) ips.delete(ips.keys().next().value!); // the oldest one is forgotten, nobody is turned away for it
      ips.set(k, (c = { at: t, asked: 0, openedAt: t, opened: 0 }));
    }
    if (t - c.at > limits.perIpMs) (c.at = t), (c.asked = 0);
    if (t - c.openedAt > 10 * 60_000) (c.openedAt = t), (c.opened = 0);
    if (++c.asked > limits.perIp) throw new No(429, "too many requests");
    return c;
  };
  const alive = (s: Seat) => !s.left && (s.open > 0 || now() - s.seen < limits.silentMs);
  const peer = (r: Room, me: Seat): Peer => {
    const other = r.seats.find((s) => s !== me);
    return !other ? "none" : alive(other) ? "here" : "gone";
  };

  /** r: room, s: this side's secret, a: the last message it has, m: what it says, bye: it is leaving, w: how long it can wait */
  interface Ask { r: string; s: string; a: number; m?: string[]; bye?: boolean; w?: number; open?: boolean }
  const read = (body: unknown): Ask => {
    const q = body as Ask;
    const ok = q && typeof q === "object" && typeof q.r === "string" && ID.test(q.r) && typeof q.s === "string" && ID.test(q.s) && Number.isSafeInteger(q.a) && q.a >= 0
      && (q.m === undefined || (Array.isArray(q.m) && q.m.length <= 8 && q.m.every((x) => typeof x === "string" && x.length <= limits.message && B64.test(x))));
    if (!ok) throw new No(400, "not a request this relay knows");
    return q;
  };

  async function pass(body: unknown, ip: string, gone: Promise<void>) {
    const c = count(ip), q = read(body), t = now();
    let room = rooms.get(q.r);
    if (room && over(room, t)) drop(q.r), (room = undefined);
    if (!room) {
      if (!q.open) throw new No(404, "this code is over");
      if (c.opened >= limits.roomsPerIp) throw new No(429, "too many codes");
      if (rooms.size >= limits.rooms) sweep();
      if (rooms.size >= limits.rooms) {
        const lonely = [...rooms].find(([, r]) => r.seats.length < 2); // the oldest code that nobody has scanned makes room. Two that found each other are never thrown out for a newcomer
        if (!lonely) throw new No(503, "busy");
        drop(lonely[0]);
      }
      c.opened++;
      rooms.set(q.r, (room = { born: t, seats: [] }));
    }
    const key = sha(q.s);
    let me = room.seats.find((s) => s.key === key);
    if (!me) {
      if (room.seats.length === 2) throw new No(409, "taken");
      room.seats.push((me = { key, seen: t, open: 0, left: false, waiting: [], size: 0, last: 0, said: 0, saidAt: t }));
      room.seats.find((s) => s !== me)?.wake?.();
    }
    const was = alive(me), other = room.seats.find((s) => s !== me);
    me.seen = t;
    me.left = !!q.bye;
    if (was === me.left) other?.wake?.(); // it is back, or it just left
    while (me.waiting.length && me.waiting[0].n <= q.a) me.size -= me.waiting.shift()!.m.length;
    if (q.m?.length) {
      if (!other) throw new No(409, "nobody is there");
      if (t - me.saidAt > 10_000) (me.saidAt = t), (me.said = 0);
      if ((me.said += q.m.length) > limits.perSeat) throw new No(429, "too many messages");
      if (other.size + q.m.reduce((n, m) => n + m.length, 0) > limits.waiting) throw new No(429, "too much is waiting");
      for (const m of q.m) other.waiting.push({ n: ++other.last, m }), (other.size += m.length);
      other.wake?.();
    }
    const before = peer(room, me), wait = q.m || q.bye ? 0 : Math.min(limits.waitMs, Math.max(0, Number(q.w) || 0));
    if (wait && !me.waiting.length) {
      const until = t + wait;
      me.wake?.(); // one request at a time: an older one ends
      me.open++;
      while (now() < until && rooms.get(q.r) === room && !me.waiting.length && peer(room, me) === before) {
        let timer: NodeJS.Timeout | undefined, called = false;
        const mine = me, woke = new Promise<void>((done) => {
          mine.wake = () => ((called = true), done());
          timer = setTimeout(done, Math.min(until - now(), 1_000)); // now and then: is the other side still there?
        });
        const left = await Promise.race([woke, gone.then(() => "gone" as const)]);
        clearTimeout(timer);
        if (left === "gone") break;
        if (called) break;
      }
      me.open--;
      me.seen = now();
    }
    return { m: me.waiting.map(({ n, m }) => [n, m]), p: rooms.get(q.r) === room ? peer(room, me) : "none", t: Math.max(0, Math.round((room.born + limits.roomMs - now()) / 1000)) };
  }

  return { pass, sweep, size: () => ({ rooms: rooms.size, ips: ips.size, waiting: [...rooms.values()].reduce((n, r) => n + r.seats.reduce((k, s) => k + s.size, 0), 0) }) };
}

const body = (req: IncomingMessage, max: number) =>
  new Promise<unknown>((resolve, reject) => {
    const parts: Buffer[] = [];
    let n = 0;
    req.on("data", (b: Buffer) => {
      if ((n += b.length) > max) return reject(new No(413, "too long")), void req.resume();
      parts.push(b);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(parts).toString("utf8")));
      } catch {
        reject(new No(400, "not a request this relay knows"));
      }
    });
    req.on("error", reject);
  });

/** Who asks: Vercel and Traefik both write the visitor's address down. It is only counted (see `count`). */
const from = (req: IncomingMessage) => {
  const h = (k: string) => String(req.headers[k] ?? "").split(",")[0].trim();
  const ip = h("x-vercel-forwarded-for") || h("x-real-ip") || h("x-forwarded-for") || req.socket.remoteAddress || "?";
  return ip.includes(":") && !ip.includes(".") ? ip.split(":").slice(0, 4).join(":") : ip; // an IPv6 visitor has a whole /64
};

export function serve(limits: Limits = LIMITS): Server {
  const r = relay(limits), timer = setInterval(r.sweep, 15_000);
  timer.unref();
  const answer = (res: ServerResponse, status: number, x: unknown) =>
    void (res.writableEnded || res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff" }).end(JSON.stringify(x)));
  const server = createServer((req, res) => {
    const path = (req.url ?? "").split("?")[0];
    if (req.method === "GET" && path === "/health") return answer(res, 200, { ok: true, ...r.size(), mb: Math.round(process.memoryUsage().rss / 1048576) });
    if (req.method !== "POST" || !/^\/(relay)?$/.test(path)) return answer(res, 404, { error: "nothing here" });
    const gone = new Promise<void>((done) => res.on("close", done));
    body(req, limits.waiting + 2_048)
      .then((q) => r.pass(q, from(req), gone))
      .then((x) => answer(res, 200, x), (e) => answer(res, e instanceof No ? e.status : 500, { error: e instanceof No ? e.message : "the relay broke" }));
  });
  server.headersTimeout = 8_000;
  server.requestTimeout = 12_000; // to arrive; an answer may take waitMs
  server.keepAliveTimeout = 15_000;
  server.maxConnections = 2_000;
  return server.on("close", () => clearInterval(timer));
}

// The Orak bridge: a small HTTP server on 127.0.0.1 between the web app and the Orak.
//   pnpm bridge            talks to a physical Orak over USB serial. Without one, every signing call answers
//                          409 "Plug in your Orak" and nothing is signed by anything else.
//   pnpm bridge --qemu     drives the virtual Orak "R" (the Orak Stellar firmware in Espressif QEMU, not the device)
//                          so the web app can be tried without the board. Every answer says which signer it used.
// It also serves the built web app (apps/web/dist) and the recorded testnet runs (demos/results).
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { sha256 } from "@noble/hashes/sha2.js";
import { Address, Keypair, StrKey, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import {
  OrakError,
  PANEL,
  REPO,
  TESTNET,
  addr,
  contractUrl,
  findOrak,
  i128,
  invokeAuthorized,
  orakSigner,
  server as rpcServer,
  txUrl,
  view,
  type Keys,
  type OrakLink,
  type Review,
} from "orak-stellar-sdk";
import { loadState, orak as qemuOrak, stopAll, type DemoState } from "../../../demos/src/lib.js";

const PORT = Number(process.env.ORAK_BRIDGE_PORT ?? 7457);
const QEMU = process.argv.includes("--qemu");
const WEB = path.join(REPO, "apps/web/dist");
const RESULTS = path.join(REPO, "demos/results");
const s = rpcServer();
const st: DemoState = loadState();

// ------------------------------------------------------------------ the signer
interface Signer {
  kind: "device" | "qemu";
  label: string;
  link: OrakLink;
  keys: Keys;
  screenshot?: (file: string) => Promise<string>;
}
let signer: Signer | null = null;
let probing: Promise<void> | null = null;
let lastProbe = 0;

async function probe() {
  if (signer || Date.now() - lastProbe < 3000) return;
  lastProbe = Date.now();
  if (QEMU) {
    const { q, keys } = await qemuOrak(st, "R", "card");
    signer = { kind: "qemu", label: "Espressif QEMU (not the device)", link: q.link, keys, screenshot: (f) => q.screenshot(f) };
    return;
  }
  const found = await findOrak().catch(() => null);
  if (!found) return;
  const keys = await found.link.keys();
  signer = { kind: "device", label: `Orak on ${found.port.path}`, link: found.link, keys };
  found.link.transport.on("close", () => (signer = null));
}
async function getSigner() {
  probing ??= probe().finally(() => (probing = null));
  await probing;
  return signer;
}

// ------------------------------------------------------------------ what is in progress
interface Pending {
  id: string;
  stage: "asking" | "review" | "submitting" | "done" | "rejected" | "error";
  review?: Omit<Review, "payload"> & { payload: string };
  tx?: unknown;
  error?: string;
  signer?: string;
  at: number;
}
let pending: Pending | null = null;

function payer(): Keypair {
  const secret = process.env.ORAK_PAYER_SECRET ?? st.payer;
  if (!secret) throw httpError(503, "Setup required: no fee payer. Run pnpm --filter orak-stellar-demos setup, or set ORAK_PAYER_SECRET");
  return Keypair.fromSecret(secret);
}
const vaultId = () => process.env.ORAK_ACCOUNT ?? st.vault?.contractId;

function httpError(status: number, message: string) {
  return Object.assign(new Error(message), { status });
}

// ------------------------------------------------------------------ chain reads
const XLM = 10_000_000;
const big = (v: unknown) => (typeof v === "bigint" ? v.toString() : v);
const jsonSafe = (o: unknown) => JSON.parse(JSON.stringify(o, (_k, v) => (typeof v === "bigint" ? v.toString() : v instanceof Uint8Array ? Buffer.from(v).toString("hex") : v)));

async function account(id: string) {
  const p = payer();
  const [cfg, spent, agent, rotation, balance] = await Promise.all([
    view(s, p, id, "config"),
    view(s, p, id, "spent_today"),
    view(s, p, id, "agent"),
    view(s, p, id, "rotation"),
    view(s, p, TESTNET.xlmSac, "balance", [addr(id)]),
  ]);
  const c = cfg as any;
  const fp = (pq: Uint8Array) => "#" + Buffer.from(sha256(pq)).subarray(0, 4).toString("hex");
  return jsonSafe({
    id,
    explorer: contractUrl(id),
    balanceXlm: Number(balance) / XLM,
    threshold: c.threshold,
    oraks: c.oraks.map((o: any, slot: number) => ({ slot, address: StrKey.encodeEd25519PublicKey(Buffer.from(o.ed)), pqFingerprint: fp(o.pq) })),
    passkey: c.passkey ? Buffer.from(c.passkey).toString("hex").slice(0, 16) + "…" : null,
    dailyLimitXlm: Number(c.daily_limit) / XLM,
    timelockSecs: Number(c.timelock),
    spentToday: { day: Number((spent as any).day), passkeyXlm: Number((spent as any).passkey) / XLM, agentXlm: Number((spent as any).agent) / XLM },
    agent: agent && {
      key: Buffer.from((agent as any).key).toString("hex"),
      recipients: (agent as any).recipients,
      perPaymentXlm: Number((agent as any).per_payment) / XLM,
      perDayXlm: Number((agent as any).per_day) / XLM,
    },
    rotation: rotation && { slot: (rotation as any).slot, eta: Number((rotation as any).eta) },
    readAt: new Date().toISOString(),
  });
}

/** XLM transfers in and out of the account, from the RPC's event index. The RPC scans a limited ledger range per
 * request and hands back a cursor, so this walks the last ~3 days page by page. */
async function activity(id: string) {
  const latest = await s.getLatestLedger();
  const target = new Address(id).toScVal().toXDR("base64");
  const sym = xdr.ScVal.scvSymbol("transfer").toXDR("base64");
  const filters: rpc.Api.EventFilter[] = [
    { type: "contract", contractIds: [TESTNET.xlmSac], topics: [[sym, target, "*", "*"]] },
    { type: "contract", contractIds: [TESTNET.xlmSac], topics: [[sym, "*", target, "*"]] },
  ];
  const events: rpc.Api.EventResponse[] = [];
  let page = await s.getEvents({ startLedger: Math.max(latest.sequence - 17_280 * 3, 1), filters, limit: 200 });
  for (let i = 0; i < 12; i++) {
    events.push(...page.events);
    const at = page.cursor ? Number(BigInt(page.cursor.split("-")[0]) >> 32n) : latest.sequence; // the cursor is "<TOID>-<index>"; TOID ledger = high 32 bits
    if (!page.cursor || at >= latest.sequence || events.length >= 200) break;
    page = await s.getEvents({ cursor: page.cursor, filters, limit: 200 });
  }
  const r = { events };
  return r.events
    .map((e: rpc.Api.EventResponse) => {
      const topics = e.topic.map((t) => scValToNative(t));
      const amount = scValToNative(e.value);
      return {
        tx: e.txHash,
        explorer: txUrl(e.txHash),
        ledger: e.ledger,
        at: e.ledgerClosedAt,
        from: topics[1],
        to: topics[2],
        direction: topics[1] === id ? "out" : "in",
        amountXlm: Number(typeof amount === "bigint" ? amount : (amount as any)?.amount ?? 0) / XLM,
      };
    })
    .reverse();
}

// ------------------------------------------------------------------ signing a send
async function send(body: { to?: string; amount?: string; label?: string }) {
  const id = vaultId();
  if (!id) throw httpError(503, "Setup required: no Orak account. Run the demo setup or set ORAK_ACCOUNT");
  const to = String(body.to ?? "");
  if (!/^[GC][A-Z2-7]{55}$/.test(to)) throw httpError(400, "destination must be a G… or C… address");
  const amt = String(body.amount ?? "");
  if (!/^\d+(\.\d{1,7})?$/.test(amt) || Number(amt) <= 0) throw httpError(400, "amount must be a positive XLM amount");
  const [w, f = ""] = amt.split(".");
  const stroops = BigInt(w) * 10_000_000n + BigInt((f + "0000000").slice(0, 7));
  if (pending && !["done", "rejected", "error"].includes(pending.stage)) throw httpError(409, "the Orak is busy with another approval");
  const sg = await getSigner();
  if (!sg) throw httpError(409, "Plug in your Orak");
  const p: Pending = { id: `s${Date.now()}`, stage: "asking", at: Date.now(), signer: sg.label };
  pending = p;
  (async () => {
    try {
      const out = await invokeAuthorized(s, {
        payer: payer(),
        account: id,
        contract: TESTNET.xlmSac,
        fn: "transfer",
        args: [addr(id), addr(to), i128(stroops)],
        sign: orakSigner([
          {
            slot: 0,
            link: sg.link,
            keys: sg.keys,
            claim: { to, amount: amt, label: body.label },
            qemuAction: "manual", // QEMU: the person holds the web app's button, the bridge injects that finger
            onReview: async (r) => {
              p.stage = "review";
              p.review = r;
            },
          },
        ]),
      });
      p.stage = "submitting";
      if (!out.tx) throw new Error(`the account refused it: ${out.simulation.error}`);
      p.tx = jsonSafe(out.tx);
      p.stage = "done";
    } catch (e) {
      p.stage = e instanceof OrakError && e.kind === "rejected" ? "rejected" : "error";
      p.error = (e as Error).message;
    }
  })();
  return p;
}

// ------------------------------------------------------------------ http
const TYPES: Record<string, string> = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png",
  ".webp": "image/webp", ".jpg": "image/jpeg", ".json": "application/json", ".woff2": "font/woff2", ".ico": "image/x-icon",
};

async function route(req: http.IncomingMessage, url: URL): Promise<unknown> {
  const p = url.pathname;
  if (p === "/api/status") {
    const sg = await getSigner().catch((e) => {
      throw httpError(500, `could not reach the Orak: ${(e as Error).message}`);
    });
    return {
      bridge: "orak-stellar bridge 0.1.0",
      mode: QEMU ? "qemu" : "device",
      network: "testnet",
      signer: sg && { kind: sg.kind, label: sg.label, address: sg.keys.address, pqFingerprint: sg.keys.pqFingerprint },
      account: vaultId() ?? null,
      treasury: st.treasury?.contractId ?? null,
      payer: (process.env.ORAK_PAYER_SECRET ?? st.payer) ? payer().publicKey() : null,
    };
  }
  if (p === "/api/account") {
    const id = url.searchParams.get("id") ?? vaultId();
    if (!id) throw httpError(503, "Setup required: no Orak account");
    return account(id);
  }
  if (p === "/api/activity") {
    const id = url.searchParams.get("id") ?? vaultId();
    if (!id) throw httpError(503, "Setup required: no Orak account");
    return activity(id);
  }
  if (p === "/api/results") {
    if (!fs.existsSync(RESULTS)) return [];
    return fs.readdirSync(RESULTS).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(fs.readFileSync(path.join(RESULTS, f), "utf8")));
  }
  if (p === "/api/send" && req.method === "POST") return send(await readJson(req));
  if (p === "/api/pending") return pending;
  if (p === "/api/qemu/hold" && req.method === "POST") {
    const sg = await getSigner();
    if (!sg || sg.kind !== "qemu") throw httpError(409, "Hold Sign on the Orak itself");
    if (pending?.stage !== "review" || pending.review?.mismatch) throw httpError(409, "nothing to sign on the Orak's screen");
    await sg.link.touch(PANEL.hold.x, PANEL.hold.y, PANEL.holdMs);
    return { ok: true, note: "QEMU: a 1.6 s finger on Hold to sign, injected over serial" };
  }
  if (p === "/api/reject" && req.method === "POST") {
    const sg = await getSigner();
    if (!sg || sg.kind !== "qemu") throw httpError(409, "Reject on the Orak itself");
    const r = pending?.review;
    await sg.link.touch(r?.mismatch ? PANEL.rejectWide.x : PANEL.reject.x, PANEL.reject.y, 120);
    return { ok: true };
  }
  throw httpError(404, "no such endpoint");
}

function readJson(req: http.IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    let b = "";
    req.on("data", (d) => {
      b += d;
      if (b.length > 10_000) reject(httpError(413, "request too large"));
    });
    req.on("end", () => {
      try {
        resolve(b ? JSON.parse(b) : {});
      } catch {
        reject(httpError(400, "body must be JSON"));
      }
    });
  });
}

const srv = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);
  // the bridge only answers its own page and a local dev server; a website elsewhere cannot drive the Orak
  const origin = req.headers.origin;
  if (origin && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Headers", "content-type");
  } else if (origin) {
    res.writeHead(403).end();
    return;
  }
  if (req.method === "OPTIONS") return res.writeHead(204).end();
  try {
    if (url.pathname === "/api/screen.png") {
      const sg = await getSigner();
      if (!sg?.screenshot) throw httpError(404, "only the QEMU Orak has a screen the bridge can read");
      const f = path.join(REPO, ".demo/bridge-screen.png");
      await sg.screenshot(f);
      res.writeHead(200, { "content-type": "image/png", "cache-control": "no-store" });
      return res.end(fs.readFileSync(f));
    }
    if (url.pathname.startsWith("/api/")) {
      const out = await route(req, url);
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      return res.end(JSON.stringify(out, (_k, v) => big(v)));
    }
    let f = path.join(WEB, decodeURIComponent(url.pathname));
    if (!f.startsWith(WEB)) throw httpError(400, "bad path");
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(WEB, "index.html");
    if (!fs.existsSync(f)) throw httpError(503, "Setup required: build the web app (pnpm --filter orak-stellar-web build)");
    res.writeHead(200, { "content-type": TYPES[path.extname(f)] ?? "application/octet-stream" });
    res.end(fs.readFileSync(f));
  } catch (e: any) {
    res.writeHead(e.status ?? 500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: e.message }));
  }
});

srv.listen(PORT, "127.0.0.1", () => {
  console.log(`Orak bridge on http://127.0.0.1:${PORT} (${QEMU ? "Espressif QEMU Orak, not the device" : "USB Orak only"})`);
});
const stop = async () => {
  srv.close();
  await stopAll();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

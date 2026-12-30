// The Orak bridge: a small HTTP server on 127.0.0.1 between the web app and the Orak.
//   pnpm bridge            talks to a physical Orak over USB serial. Without one, every signing call answers
//                          409 "Plug in your Orak" and nothing is signed by anything else.
//   pnpm bridge --qemu     drives the virtual Orak "R" (the Orak Stellar firmware in Espressif QEMU, not the device)
//                          so the web app can be tried without the board. Every answer says which signer it used.
//   pnpm start             the same server as `pnpm bridge`, but it opens no USB port until you press "Look for it on USB"
//                          on the Plug in your Orak page. The browser's own software Orak needs none of this.
// It also serves the built web app (apps/web/dist) and the recorded testnet runs (demos/results).
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import {
  OrakError,
  PANEL,
  REPO,
  TESTNET,
  accountActivity,
  accountInfo,
  allowanceSteps,
  findOrak,
  invokeAuthorized,
  noAllowanceStep,
  orakSigner,
  server as rpcServer,
  stepsFor,
  units,
  wrongAllowance,
  type AllowanceAsk,
  type AllowanceStep,
  type Keys,
  type OrakLink,
  type Review,
  type Step,
} from "orak-stellar-sdk";
import { agentPage, agentStatus, agentThink } from "./agent.js";
import { DEMO_DIR, loadState, orak as qemuOrak, stopAll, type DemoState } from "../../../demos/src/lib.js";

const PORT = Number(process.env.ORAK_BRIDGE_PORT ?? 7457);
const HOST = process.env.ORAK_BRIDGE_HOST ?? "127.0.0.1"; // the Docker image listens on 0.0.0.0 inside its own container
const QEMU = process.argv.includes("--qemu");
let usb = !process.argv.includes("--web"); // may this process open serial ports?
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
/** The Orak on USB. Its port stays open while it waits for a person: opening it again would restart the phone. */
let plugged: Awaited<ReturnType<typeof findOrak>> = null;
let waits: "pin" | "keys" | undefined;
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
  if (!usb) return;
  if (!plugged) {
    const found = (plugged = await findOrak().catch(() => null));
    found?.link.transport.on("close", () => (signer = plugged = null));
    found?.link.on("message", (m: { t: string }) => ["wiped", "restored", "new_keys"].includes(m.t) && (signer = null)); // other keys now
  }
  if (!plugged) return;
  const { locked, has_keys } = await plugged.link.getHello(4000);
  waits = locked ? "pin" : has_keys ? undefined : "keys";
  if (waits) return;
  signer = { kind: "device", label: `Orak on ${plugged.port.path}`, link: plugged.link, keys: await plugged.link.keys() };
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
  /** network fee in XLM, simulated once the Orak has signed; the laptop's fee payer pays it */
  cost?: number;
  /** a swap comes first: which approval this is, of how many */
  of?: [number, number];
  at: number;
}
let pending: Pending | null = null;

function payer(): Keypair {
  const secret = process.env.ORAK_PAYER_SECRET ?? phone()?.payer ?? st.payer;
  if (!secret) throw httpError(503, "Setup required: no fee payer. Run pnpm demo:setup, or set ORAK_PAYER_SECRET");
  return Keypair.fromSecret(secret);
}
/** The account `pnpm phone pay` opened for the Orak that is plugged in, and the test key that pays its fees. */
const PHONE = path.join(DEMO_DIR, "phone.json");
const phone = (): { account: string; payer: string } | undefined => {
  if (signer?.kind !== "device" || !fs.existsSync(PHONE)) return;
  const p = JSON.parse(fs.readFileSync(PHONE, "utf8"));
  return p.address === signer.keys.address ? p : undefined;
};
const vaultId = () => process.env.ORAK_ACCOUNT ?? phone()?.account ?? st.vault?.contractId;

function httpError(status: number, message: string) {
  return Object.assign(new Error(message), { status });
}

const big = (v: unknown) => (typeof v === "bigint" ? v.toString() : v);
const jsonSafe = (o: unknown) => JSON.parse(JSON.stringify(o, (_k, v) => (typeof v === "bigint" ? v.toString() : v instanceof Uint8Array ? Buffer.from(v).toString("hex") : v)));

// ------------------------------------------------------------------ signing a send
/** What every request to the Orak needs first: an account, and the Orak itself. */
async function ready() {
  const id = vaultId();
  if (!id) throw httpError(503, "Setup required: no Orak account. Run the demo setup or set ORAK_ACCOUNT");
  const sg = await getSigner();
  if (!sg) throw httpError(409, "Plug in your Orak");
  return { id, sg };
}
/** A payment, and a swap before it when a shop wants USDC and the account has none: one approval each, held on the Orak. */
async function send(body: { to?: string; amount?: string; label?: string; asset?: string }) {
  const to = String(body.to ?? ""), amount = String(body.amount ?? ""), asset = body.asset ?? "XLM";
  if (!StrKey.isValidEd25519PublicKey(to) && !StrKey.isValidMed25519PublicKey(to) && !StrKey.isValidContract(to)) throw httpError(400, "destination must be a G…, M… or C… address");
  if (!/^\d{1,12}(\.\d{1,7})?$/.test(amount) || units(amount) <= 0n) throw httpError(400, "the amount must be a positive number");
  if (asset !== "XLM" && asset !== "USDC") throw httpError(400, "the Orak knows XLM and USDC");
  const { id, sg } = await ready();
  return approve(sg, id, () => stepsFor(s, id, to, amount, asset, body.label));
}
/** An agent's allowance: set, or taken away. The Orak shows who it may pay and how much. */
async function allowance(body: Partial<AllowanceAsk> & { off?: boolean }) {
  const a: AllowanceAsk = { to: String(body.to ?? ""), each: String(body.each ?? ""), day: String(body.day ?? ""), key: String(body.key ?? ""), asset: body.asset === "USDC" ? "USDC" : "XLM", label: body.label };
  const wrong = body.off ? undefined : wrongAllowance(a);
  if (wrong) throw httpError(400, wrong);
  const { id, sg } = await ready();
  return approve(sg, id, async () => (body.off ? [noAllowanceStep(id)] : allowanceSteps(s, id, a)));
}

/** Puts each step on the Orak's screen, one after another, and sends what the person held for. */
function approve(sg: Signer, id: string, plan: () => Promise<(Step | AllowanceStep)[]>) {
  if (pending && !["done", "rejected", "error"].includes(pending.stage)) throw httpError(409, "the Orak is busy with another approval");
  const p: Pending = { id: `s${Date.now()}`, stage: "asking", at: Date.now(), signer: sg.label };
  pending = p;
  (async () => {
    try {
      const steps = await plan();
      for (const [i, step] of steps.entries()) {
        Object.assign(p, { stage: "asking", review: undefined, cost: undefined, of: steps.length > 1 ? [i + 1, steps.length] : undefined });
        const out = await invokeAuthorized(s, {
          payer: payer(),
          account: id,
          contract: step.contract,
          fn: step.fn,
          args: step.args,
          sign: orakSigner([
            {
              slot: 0,
              link: sg.link,
              keys: sg.keys,
              claim: step.claim,
              qemuAction: "manual", // QEMU: the person holds the web app's button, the bridge injects that finger
              onReview: async (r) => {
                p.stage = "review";
                p.review = r;
              },
            },
          ]),
          fee: {
            show: (xlm) => {
              p.stage = "submitting";
              p.cost = xlm;
            },
          },
        });
        p.stage = "submitting";
        if (!out.tx) throw new Error(`the account refused it: ${out.simulation.error}`);
        p.tx = jsonSafe(out.tx);
      }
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
  ".wasm": "application/wasm",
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
      usb: QEMU || usb,
      waits: sg || !plugged ? undefined : waits,
      signer: sg && { kind: sg.kind, label: sg.label, address: sg.keys.address, pqFingerprint: sg.keys.pqFingerprint },
      account: vaultId() ?? null,
      treasury: st.treasury?.contractId ?? null,
      payer: (process.env.ORAK_PAYER_SECRET ?? phone()?.payer ?? st.payer) ? payer().publicKey() : null,
    };
  }
  if (p === "/api/usb" && req.method === "POST") {
    usb = true;
    lastProbe = 0;
    return { ok: true, signer: !!(await getSigner()) };
  }
  if (p === "/api/account") {
    const id = url.searchParams.get("id") ?? vaultId();
    if (!id) throw httpError(503, "Setup required: no Orak account");
    return accountInfo(s, id);
  }
  if (p === "/api/activity") {
    const id = url.searchParams.get("id") ?? vaultId();
    if (!id) throw httpError(503, "Setup required: no Orak account");
    return accountActivity(s, id, Math.min(6, Number(url.searchParams.get("days")) || 1));
  }
  if (p === "/api/results") {
    if (!fs.existsSync(RESULTS)) return [];
    return fs.readdirSync(RESULTS).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(fs.readFileSync(path.join(RESULTS, f), "utf8")));
  }
  if (p === "/api/send" && req.method === "POST") return send(await readJson(req));
  if (p === "/api/allowance" && req.method === "POST") return allowance(await readJson(req));
  if (p === "/api/agent") return agentStatus();
  if (p === "/api/agent/think" && req.method === "POST") return agentThink(await readJson(req, 50_000));
  if (p === "/api/agent/page" && req.method === "POST") return agentPage(await readJson(req, 20_000));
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

function readJson(req: http.IncomingMessage, most = 10_000): Promise<any> {
  return new Promise((resolve, reject) => {
    let b = "";
    req.on("data", (d) => {
      b += d;
      if (b.length > most) reject(httpError(413, "request too large"));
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

const HOSTED = JSON.parse(fs.readFileSync(path.join(REPO, "vercel.json"), "utf8"));
// the page may run only its own code and talk only to this bridge and to Stellar testnet (vercel.json sends the same)
const CSP = (HOSTED.headers as any[]).flatMap((h) => h.headers).find((h) => h.key === "Content-Security-Policy").value;
/** "Use your phone": sealed messages for the relay between this page and a phone, passed on as vercel.json passes them on for the hosted page. */
const RELAY: string = process.env.ORAK_RELAY ?? (HOSTED.routes as any[]).find((r) => r.src === "^/relay$").dest;
function toRelay(req: http.IncomingMessage, res: http.ServerResponse) {
  const len = req.headers["content-length"];
  // a connection of its own for each request: one waits for news up to 20 s, and the next must not wait behind it
  const up = (RELAY.startsWith("https:") ? https : http).request(RELAY, { method: "POST", agent: false, headers: { "content-type": "application/json", ...(len && { "content-length": len }) } }, (got) => {
    res.writeHead(got.statusCode ?? 502, { "content-type": "application/json", "cache-control": "no-store" });
    got.pipe(res);
  });
  up.on("error", () => (res.headersSent ? res.destroy() : res.writeHead(502, { "content-type": "application/json" }).end(JSON.stringify({ error: "the relay can't be reached" }))));
  res.on("close", () => up.destroy());
  req.pipe(up);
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
    if (url.pathname === "/relay" && req.method === "POST") return toRelay(req, res);
    let f = path.join(WEB, decodeURIComponent(url.pathname));
    if (!f.startsWith(WEB)) throw httpError(400, "bad path");
    if (url.pathname.startsWith("/assets/") && !fs.existsSync(f)) throw httpError(404, "no such file");
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(WEB, "index.html");
    if (!fs.existsSync(f)) throw httpError(503, "Setup required: build the web app (pnpm --filter orak-stellar-web build)");
    const asset = url.pathname.startsWith("/assets/");
    res.writeHead(200, { "content-type": TYPES[path.extname(f)] ?? "application/octet-stream", "cache-control": asset ? "public, max-age=31536000, immutable" : "no-cache", "content-security-policy": CSP, "x-content-type-options": "nosniff" });
    res.end(fs.readFileSync(f));
  } catch (e: any) {
    res.writeHead(e.status ?? 500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: e.message }));
  }
});

srv.on("error", (e: NodeJS.ErrnoException) => {
  console.error(e.code === "EADDRINUSE" ? `Port ${PORT} is already in use. Stop whatever has it, or pick another: ORAK_BRIDGE_PORT=7458 pnpm start` : e.message);
  process.exit(1);
});
srv.listen(PORT, HOST, () => {
  // localhost, not 127.0.0.1: browsers allow passkeys only on a host name
  console.log(`Orak on http://localhost:${PORT} (${QEMU ? "Espressif QEMU Orak, not the device" : usb ? "looking for an Orak on USB" : "software Orak in the browser; USB when you ask for it"})`);
});
const stop = async () => {
  srv.close();
  srv.closeAllConnections();
  await stopAll();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

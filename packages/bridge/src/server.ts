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
import path from "node:path";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import {
  OrakError,
  PANEL,
  REPO,
  TESTNET,
  accountActivity,
  accountInfo,
  allowanceStep,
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
  return approve(sg, id, async () => [body.off ? noAllowanceStep(id) : await allowanceStep(s, id, a)]);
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


// The testnet demos. `pnpm demo 1 2 3` runs those; no argument runs 1-7 (8, the cost table, is `pnpm table`).
// Every Orak signature here comes from the Orak Stellar firmware running in Espressif QEMU, not the device, and each
// step says so. Every transaction is checked on Horizon; refused ones are put on chain on purpose and land FAILED.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import crypto from "node:crypto";
import { ed25519 } from "@noble/curves/ed25519.js";
import { hmac } from "@noble/hashes/hmac.js";
import { sha512 } from "@noble/hashes/sha2.js";
import { mnemonicToSeedSync } from "@scure/bip39";
import { Keypair, xdr } from "@stellar/stellar-sdk";
import {
  OrakError,
  TESTNET,
  addr,
  agentSigner,
  deployContract,
  ed25519OnlySigner,
  i128,
  invokeAuthorized,
  none,
  orak as orakVal,
  orakSigner,
  proofOrak,
  softwarePasskeyPublic,
  softwarePasskeySigner,
  submitRefused,
  submitSimple,
  u32,
  u64,
  bytes,
  vec,
  view,
  type AuthSigner,
  type InvokeOptions,
  type OrakEvent,
  type OrakSignerOptions,
  type Review,
} from "orak-stellar-sdk";
import { Operation } from "@stellar/stellar-sdk";
import {
  QEMU_SIGNER,
  account,
  backupCard,
  check,
  loadState,
  orak,
  saveState,
  server,
  shot,
  stopAll,
  stopOrak,
  writeResult,
  type DemoState,
  type Step,
} from "./lib.js";

const XLM = 10_000_000n;
const s = server();
const st: DemoState = loadState();
const enc = new TextEncoder();

function need<T>(v: T | undefined, what: string): T {
  if (!v) throw new Error(`Setup required: ${what} (run pnpm --filter orak-stellar-demos setup)`);
  return v;
}
const vault = () => need(st.vault, "the vault").contractId;
const treasury = () => need(st.treasury, "the treasury").contractId;
const transfer = (from: string, to: string, stroops: bigint) => ({
  contract: TESTNET.xlmSac,
  fn: "transfer",
  args: [addr(from), addr(to), i128(stroops)],
});
const pub = (k: "alice" | "merchant" | "attacker") => Keypair.fromSecret(need(st[k], k)).publicKey();

/** the Orak's ed25519 secret, from its backup card: stands in for a key a quantum computer recovered */
function stolenEd25519(card: string) {
  const seed = mnemonicToSeedSync(backupCard(card));
  let I = hmac(sha512, enc.encode("ed25519 seed"), seed);
  for (const i of [44, 148, 0]) {
    const data = new Uint8Array(37);
    data.set(I.slice(0, 32), 1);
    new DataView(data.buffer).setUint32(33, (i | 0x80000000) >>> 0);
    I = hmac(sha512, I.slice(32), data);
  }
  return I.slice(0, 32);
}

const deviceNote = (e: OrakEvent[]) =>
  e.map((x) => ({
    slot: x.device,
    signer: x.signer,
    review: x.review && { title: x.review.title, to: x.review.to, amount: x.review.amount, asset: x.review.asset, mismatch: x.review.mismatch },
    qemuSignMs: x.signed?.signMs,
    attempts: x.signed?.attempts,
  }));

/** One Orak approval with screenshots of the review and the result, both from the firmware's own frame buffer. */
async function orakOpts(name: string, slot: number, tag: string, extra: Partial<OrakSignerOptions> = {}) {
  const { q, keys } = await orak(st, name, st.oraks[name]?.provisioned ?? "card");
  const events: OrakEvent[] = [];
  const shots: string[] = [];
  const o: OrakSignerOptions = {
    slot,
    link: q.link,
    keys,
    events,
    onReview: async () => {
      await new Promise((r) => setTimeout(r, 400));
      shots.push(await shot(q, `${tag}-review`));
    },
    onSigned: async () => {
      await new Promise((r) => setTimeout(r, 400));
      shots.push(await shot(q, `${tag}-signed`));
    },
    ...extra,
  };
  return { o, events, shots, q };
}

async function accepted(what: string, signer: string, inv: InvokeOptions, extra: Partial<Step> = {}): Promise<Step> {
  const out = await invokeAuthorized(s, inv);
  const step: Step = { what, signer, expected: "accepted", tx: out.tx, simulation: out.simulation, ...extra };
  if (!out.tx) step.note = `the account refused it: ${out.simulation.error}`;
  return step;
}
async function refused(what: string, signer: string, inv: InvokeOptions, extra: Partial<Step> = {}): Promise<Step> {
  const out = await submitRefused(s, inv);
  return { what, signer, expected: "refused", tx: out.tx, simulation: { ok: false, error: contractError(out.simulation.error) }, ...extra };
}
function contractError(e?: string) {
  if (!e) return e;
  const m = e.match(/Error\(Contract, #(\d+)\)/);
  const names: Record<string, string> = {
    "1": "PqSignatureMissing", "2": "BelowThreshold", "3": "UnknownDevice", "4": "NeedsOrak", "5": "OverDailyLimit",
    "6": "NotAllowlisted", "7": "OverAgentCap", "8": "NoPasskey", "9": "NoAgent", "10": "BadWebAuthn", "11": "BadTransfer",
    "12": "BadConfig", "13": "NoRotation", "14": "TimelockActive", "15": "RotationPending",
  };
  if (m) return `Error(Contract, #${m[1]}) ${names[m[1]] ?? ""} | ${e.split("\n")[0].replace(/^Error\(Contract, #\d+\) \| /, "").slice(0, 160)}`;
  if (/Error\(Auth, InvalidAction\)/.test(e)) return `${e.split("\n")[0].slice(0, 120)} (no account error code: a signature check in the host failed)`;
  if (/ml_dsa|MlDsa|Crypto/i.test(e)) return `host crypto check failed (ML-DSA-65 or ed25519 verify trapped): ${e.split("\n")[0].slice(0, 160)}`;
  return e.split("\n")[0].slice(0, 200);
}

function finish(id: string, title: string, steps: Step[], account?: string) {
  const passed = steps.map(check).every(Boolean);
  writeResult({ id, title, ranAt: new Date().toISOString(), network: "testnet", account, steps, passed });
  return passed;
}

// ---------------------------------------------------------------- 1. hacked laptop
async function demo1() {
  console.log("\n1. Hacked laptop: the classical key alone moves nothing");
  const attacker = await account(st, "attacker");
  const stolen = stolenEd25519("R");
  const t = transfer(vault(), pub("attacker"), 500n * XLM);
  const steps: Step[] = [];
  steps.push(
    await refused("attacker signs 500 XLM to itself with the Orak's real ed25519 key, no ML-DSA signature", "attacker script (software ed25519)", {
      payer: attacker, account: vault(), ...t, sign: ed25519OnlySigner(0, stolen),
    }, { note: "the ed25519 secret is derived from the demo's backup card, standing in for a key a quantum computer recovered from the public key" }),
  );
  const forged: AuthSigner = async (req) =>
    proofOrak([{
      device: 0,
      ed: ed25519.sign(new Uint8Array([...enc.encode("orak-stellar/v1"), ...req.payload]), stolen),
      pq: crypto.randomBytes(3309),
    }]);
  steps.push(await refused("attacker adds a made-up ML-DSA-65 signature", "attacker script (software)", { payer: attacker, account: vault(), ...t, sign: forged }));
  const payer = await account(st, "payer");
  const { o, events, shots } = await orakOpts("R", 0, "1-honest");
  steps.push(
    await accepted("the owner sends 25 XLM to Alice, approved on the Orak", QEMU_SIGNER, {
      payer, account: vault(), ...transfer(vault(), pub("alice"), 25n * XLM), sign: orakSigner([{ ...o, claim: { to: pub("alice"), amount: "25", label: "Alice" } }]),
    }),
  );
  steps[2].device = deviceNote(events);
  steps[2].screenshots = shots;
  return finish("1-hacked-laptop", "Hacked laptop: the classical key alone moves nothing", steps, vault());
}

// ---------------------------------------------------------------- 2. address swap
async function demo2() {
  console.log("\n2. Address swap: malware changes the destination, the Orak reads the bytes");
  const payer = await account(st, "payer");
  const steps: Step[] = [];
  const swap = await orakOpts("R", 0, "2-swapped", { qemuAction: "reject", onSigned: undefined });
  let review: Review | undefined;
  const swapOpts: OrakSignerOptions = {
    ...swap.o,
    claim: { to: pub("alice"), amount: "20", label: "Alice" },
    onReview: async (r) => {
      review = r;
      await swap.o.onReview!(r);
    },
  };
  try {
    await invokeAuthorized(s, { payer, account: vault(), ...transfer(vault(), pub("attacker"), 20n * XLM), sign: orakSigner([swapOpts]) });
    throw new Error("the Orak signed a swapped destination");
  } catch (e) {
    if (!(e instanceof OrakError) || e.kind !== "rejected") throw e;
    await new Promise((r) => setTimeout(r, 400));
    swap.shots.push(await shot(swap.q, "2-swapped-rejected"));
    steps.push({
      what: "laptop shows 20 XLM to Alice; malware swapped the destination to the attacker. The Orak shows the attacker's address and WON'T SIGN; Reject",
      signer: QEMU_SIGNER, expected: "refused", screenshots: swap.shots,
      device: review && { title: review.title, to: review.to, amount: review.amount, mismatch: review.mismatch },
      note: `no transaction: the Orak answered "${e.message}"`,
    });
  }
  const ok = await orakOpts("R", 0, "2-honest");
  steps.push(
    await accepted("the same payment with the real destination: the screen matches, hold to sign", QEMU_SIGNER, {
      payer, account: vault(), ...transfer(vault(), pub("alice"), 20n * XLM),
      sign: orakSigner([{ ...ok.o, claim: { to: pub("alice"), amount: "20", label: "Alice" } }]),
    }, { screenshots: ok.shots }),
  );
  steps[1].device = deviceNote(ok.events);
  return finish("2-address-swap", "Address swap caught on the Orak's screen", steps, vault());
}

// ---------------------------------------------------------------- 3. daily limit
async function demo3() {
  console.log("\n3. Daily limit: a passkey alone for small payments, the Orak above the limit");
  const payer = await account(st, "payer");
  const passkey = softwarePasskeySigner(Buffer.from(need(st.passkeySecret, "passkey"), "hex"));
  const cfg: any = await view(s, payer, vault(), "config");
  const spent: any = await view(s, payer, vault(), "spent_today");
  const limit = BigInt(cfg.daily_limit);
  const today = BigInt(Math.floor(Date.now() / 1000 / 86400));
  const used = BigInt(spent.day) === today ? BigInt(spent.passkey) : 0n;
  const left = limit - used;
  const steps: Step[] = [];
  const PK = "software P-256 passkey in WebAuthn format (the web app uses the browser's passkey)";
  if (left > 0n) {
    const small = left < 20n * XLM ? left : 20n * XLM;
    steps.push(await accepted(`passkey alone: ${Number(small) / 1e7} XLM to the merchant (daily limit ${Number(limit) / 1e7}, ${Number(used) / 1e7} used today)`, PK, {
      payer, account: vault(), ...transfer(vault(), pub("merchant"), small), sign: passkey,
    }));
  }
  const over = 40n * XLM;
  steps.push(await refused(`passkey alone: ${Number(over) / 1e7} XLM, over what is left of today's limit`, PK, {
    payer, account: vault(), ...transfer(vault(), pub("merchant"), over), sign: passkey,
  }));
  const { o, events, shots } = await orakOpts("R", 0, "3-over-limit");
  steps.push(await accepted("the same 40 XLM, approved on the Orak (no limit for the hybrid key)", QEMU_SIGNER, {
    payer, account: vault(), ...transfer(vault(), pub("merchant"), over),
    sign: orakSigner([{ ...o, claim: { to: pub("merchant"), amount: "40", label: "Merchant" } }]),
  }, { screenshots: shots }));
  steps[steps.length - 1].device = deviceNote(events);
  return finish("3-daily-limit", "Daily limit: passkey for small, Orak for large", steps, vault());
}

// ---------------------------------------------------------------- 4. agent allowance
async function demo4() {
  console.log("\n4. Agent allowance: an AI agent pays the allowlisted merchant within its caps");
  const payer = await account(st, "payer");
  const agent = agentSigner(Buffer.from(need(st.agentSecret, "agent key"), "hex"));
  const policy: any = await view(s, payer, vault(), "agent");
  if (!policy) throw new Error("Setup required: the vault has no agent allowance");
  const spent: any = await view(s, payer, vault(), "spent_today");
  const today = BigInt(Math.floor(Date.now() / 1000 / 86400));
  const used = BigInt(spent.day) === today ? BigInt(spent.agent) : 0n;
  const perDay = BigInt(policy.per_day);
  const per = BigInt(policy.per_payment);
  const AG = "agent's allowance key (software ed25519, by design)";
  const steps: Step[] = [];
  let left = perDay - used;
  const first = left >= 4n * XLM ? 4n * XLM : left;
  if (first > 0n) {
    steps.push(await accepted(`agent pays the merchant ${Number(first) / 1e7} XLM (caps: ${Number(per) / 1e7} a payment, ${Number(perDay) / 1e7} a day; ${Number(used) / 1e7} used today)`, AG, {
      payer, account: vault(), ...transfer(vault(), pub("merchant"), first), sign: agent,
    }));
    left -= first;
  }
  steps.push(await refused(`agent tries ${Number(per + XLM) / 1e7} XLM to the merchant, over its per-payment cap`, AG, {
    payer, account: vault(), ...transfer(vault(), pub("merchant"), per + XLM), sign: agent,
  }));
  steps.push(await refused("agent tries 1 XLM to Alice, who is not on its allowlist", AG, {
    payer, account: vault(), ...transfer(vault(), pub("alice"), XLM), sign: agent,
  }));
  while (left > 0n) {
    const pay = left < per ? left : per;
    steps.push(await accepted(`agent pays the merchant ${Number(pay) / 1e7} XLM (${Number(left) / 1e7} left of today's cap)`, AG, {
      payer, account: vault(), ...transfer(vault(), pub("merchant"), pay), sign: agent,
    }));
    if (steps[steps.length - 1].tx?.status !== "SUCCESS") break;
    left -= pay;
  }
  steps.push(await refused("agent tries 1 more XLM: today's cap is used up", AG, {
    payer, account: vault(), ...transfer(vault(), pub("merchant"), XLM), sign: agent,
  }));
  const { o, events, shots } = await orakOpts("R", 0, "4-agent-escalation");
  steps.push(await accepted(`the agent asks its human: ${Number(per + XLM) / 1e7} XLM to the merchant, approved on the Orak`, QEMU_SIGNER, {
    payer, account: vault(), ...transfer(vault(), pub("merchant"), per + XLM),
    sign: orakSigner([{ ...o, claim: { to: pub("merchant"), amount: String(Number(per + XLM) / 1e7), label: "Merchant" } }]),
  }, { screenshots: shots }));
  steps[steps.length - 1].device = deviceNote(events);
  return finish("4-agent-allowance", "Agent allowance: allowlist and caps on chain", steps, vault());
}

// ---------------------------------------------------------------- 5. restore + rotation
async function demo5() {
  console.log("\n5. Lost Orak: restore from the words on a fresh device, then replace a key under a timelock");
  const payer = await account(st, "payer");
  const steps: Step[] = [];
  await stopOrak("R");
  // a brand-new virtual Orak (fresh flash), restored from R's backup card
  delete st.oraks.R2;
  const fresh = await orak(st, "R2", "card", { fresh: true, cardOf: "R" });
  const same = fresh.keys.address === st.oraks.R.address && st.oraks.R2.pq === st.oraks.R.pq;
  if (!same) throw new Error("the restored Orak has different keys");
  console.log(`  fresh Orak R2 restored: ${fresh.keys.address} ML-DSA ${fresh.keys.pqFingerprint} (same as R)`);
  const r2 = await orakOpts("R2", 0, "5-restored");
  steps.push(await accepted("a fresh Orak restored from the 24 words signs 10 XLM to Alice (same keys, no change on chain)", QEMU_SIGNER, {
    payer, account: vault(), ...transfer(vault(), pub("alice"), 10n * XLM),
    sign: orakSigner([{ ...r2.o, claim: { to: pub("alice"), amount: "10", label: "Alice" } }]),
  }, { screenshots: [await shot(fresh.q, "5-restored-home"), ...r2.shots] }));
  steps[0].device = deviceNote(r2.events);
  await stopOrak("R2");

  // Rotation runs on its own small account (so the vault keeps R): 1 Orak (R) + passkey, timelock 120 s.
  const wasm = Buffer.from(need(st.vault, "vault").wasmHash, "hex");
  const pk = Buffer.from(need(st.passkeySecret, "passkey"), "hex");
  const key = (n: string) => ({ ed: Buffer.from(st.oraks[n].ed, "hex"), pq: Buffer.from(st.oraks[n].pq, "base64") });
  const d = await deployContract(s, payer, wasm,
    [vec([orakVal(key("R"))]), u32(1), bytes(softwarePasskeyPublic(pk)), addr(TESTNET.xlmSac), i128(50n * XLM), u64(120n)],
    crypto.randomBytes(32));
  const acct = d.contractId;
  steps.push({ what: "deploy a rotation test account (Orak R + passkey, 120 s timelock)", signer: "fee payer (G account)", expected: "accepted", tx: d.tx });
  steps.push({ what: "fund it with 50 XLM", signer: "fee payer (G account)", expected: "accepted",
    tx: await submitSimple(s, payer, Operation.invokeContractFunction({ contract: TESTNET.xlmSac, function: "transfer", args: [addr(payer.publicKey()), addr(acct), i128(50n * XLM)] })) });

  // a thief with the passkey proposes their own Orak; the owner's Orak cancels it inside the timelock
  const thiefKeys = await orak(st, "N", "device-words", { fresh: true });
  const thief = { ed: thiefKeys.keys.ed, pq: thiefKeys.keys.pq };
  await stopOrak("N");
  delete st.oraks.N;
  saveState(st);
  const passkey = softwarePasskeySigner(pk);
  steps.push(await accepted("a stolen passkey proposes swapping in the thief's Orak (allowed: it only starts the timelock)", "software P-256 passkey", {
    payer, account: acct, contract: acct, fn: "propose_rotation", args: [u32(0), orakVal(thief)], sign: passkey,
  }));
  const c1 = await orakOpts("R", 0, "5-cancel");
  steps.push(await accepted("the owner's Orak cancels the rotation", QEMU_SIGNER, {
    payer, account: acct, contract: acct, fn: "cancel_rotation", args: [], sign: orakSigner([c1.o]),
  }, { screenshots: c1.shots }));
  steps[steps.length - 1].device = deviceNote(c1.events);
  await stopOrak("R");

  // the owner replaces the lost Orak with a new device (new words, new keys)
  const nw = await orak(st, "N", "device-words", { fresh: true });
  steps.push(await accepted(`the owner's passkey proposes the new Orak (ML-DSA ${nw.keys.pqFingerprint})`, "software P-256 passkey", {
    payer, account: acct, contract: acct, fn: "propose_rotation", args: [u32(0), orakVal({ ed: nw.keys.ed, pq: nw.keys.pq })], sign: passkey,
  }));
  const early = await finishRotation(acct, payer);
  steps.push({ what: "finish_rotation right away", signer: "anyone (fee payer)", expected: "refused",
    simulation: { ok: false, error: contractError(early) }, note: "simulation refused it (TimelockActive); not submitted" });
  const rot: any = await view(s, payer, acct, "rotation");
  const wait = Number(BigInt(rot.eta)) * 1000 - Date.now() + 8000;
  console.log(`  waiting ${Math.ceil(wait / 1000)} s for the timelock`);
  await new Promise((r) => setTimeout(r, Math.max(wait, 0)));
  let done: Step | undefined;
  for (let i = 0; i < 6 && !done; i++) {
    const err = await finishRotation(acct, payer, true).catch((e) => String(e));
    if (typeof err === "object") done = { what: "finish_rotation after the timelock", signer: "anyone (fee payer)", expected: "accepted", tx: err };
    else await new Promise((r) => setTimeout(r, 6000));
  }
  steps.push(need(done, "finish_rotation never became possible"));
  const n = await orakOpts("N", 0, "5-new-orak");
  steps.push(await accepted("the new Orak signs 5 XLM to Alice", QEMU_SIGNER, {
    payer, account: acct, ...transfer(acct, pub("alice"), 5n * XLM),
    sign: orakSigner([{ ...n.o, claim: { to: pub("alice"), amount: "5", label: "Alice" } }]),
  }, { screenshots: n.shots }));
  steps[steps.length - 1].device = deviceNote(n.events);
  await stopOrak("N");
  const old = await orakOpts("R", 0, "5-old-orak");
  steps.push(await refused("the replaced Orak's signature is refused", QEMU_SIGNER, {
    payer, account: acct, ...transfer(acct, pub("alice"), 5n * XLM), sign: orakSigner([old.o]),
  }));
  return finish("5-restore-rotate", "Lost Orak: restore from words, replace under a timelock", steps, acct);
}

async function finishRotation(acct: string, payer: Keypair, submit = false): Promise<any> {
  if (!submit) {
    try {
      await view(s, payer, acct, "finish_rotation");
      return undefined;
    } catch (e) {
      return String((e as Error).message);
    }
  }
  return submitSimple(s, payer, Operation.invokeContractFunction({ contract: acct, function: "finish_rotation", args: [] }));
}

// ---------------------------------------------------------------- 6. 2-of-3 treasury
async function demo6() {
  console.log("\n6. Treasury: two of three Oraks");
  const payer = await account(st, "payer");
  const steps: Step[] = [];
  const t = transfer(treasury(), pub("alice"), 100n * XLM);
  const claim = { to: pub("alice"), amount: "100", label: "Alice" };
  const one = await orakOpts("T1", 0, "6-one-of-three");
  steps.push(await refused("one Orak (T1) approves 100 XLM to Alice", QEMU_SIGNER, {
    payer, account: treasury(), ...t, sign: orakSigner([{ ...one.o, claim }]),
  }, { screenshots: one.shots }));
  const a = await orakOpts("T1", 0, "6-t1");
  const b = await orakOpts("T3", 2, "6-t3");
  steps.push(await accepted("T1 and T3 approve the same payment (two virtual Oraks, two QEMU processes)", QEMU_SIGNER, {
    payer, account: treasury(), ...t, sign: orakSigner([{ ...a.o, claim }, { ...b.o, claim }]),
  }, { screenshots: [...a.shots, ...b.shots] }));
  steps[1].device = [...deviceNote(a.events), ...deviceNote(b.events)];
  return finish("6-two-of-three", "Treasury: 2-of-3 Oraks", steps, treasury());
}

// ---------------------------------------------------------------- 7. SEP-7 merchant
export function parseSep7Pay(uri: string) {
  const u = new URL(uri);
  if (u.protocol !== "web+stellar:" || u.pathname !== "pay") throw new Error("not a SEP-7 pay request");
  const p = u.searchParams;
  const destination = p.get("destination") ?? "";
  if (!/^G[A-Z2-7]{55}$/.test(destination)) throw new Error("SEP-7: bad destination");
  const amount = p.get("amount") ?? "";
  if (!/^\d+(\.\d{1,7})?$/.test(amount)) throw new Error("SEP-7: bad amount");
  if (p.get("asset_code") && p.get("asset_code") !== "native") throw new Error("SEP-7: this demo pays XLM only");
  if (p.get("network_passphrase") && p.get("network_passphrase") !== TESTNET.passphrase) throw new Error("SEP-7: wrong network");
  const [w, f = ""] = amount.split(".");
  return { destination, amount, stroops: BigInt(w) * XLM + BigInt((f + "0000000").slice(0, 7)), msg: p.get("msg") ?? "", signed: p.has("signature") };
}

async function demo7() {
  console.log("\n7. SEP-7 merchant request, paid from the vault with the Orak");
  const payer = await account(st, "payer");
  const uri = `web+stellar:pay?destination=${pub("merchant")}&amount=7.5&msg=${encodeURIComponent("Order 1042: two coffees")}&network_passphrase=${encodeURIComponent(TESTNET.passphrase)}`;
  const req = parseSep7Pay(uri);
  const before = BigInt((await view(s, payer, TESTNET.xlmSac, "balance", [addr(req.destination)])) ?? 0);
  const { o, events, shots } = await orakOpts("R", 0, "7-sep7");
  const step = await accepted(`pay the merchant's SEP-7 request: ${req.amount} XLM, "${req.msg}"`, QEMU_SIGNER, {
    payer, account: vault(), ...transfer(vault(), req.destination, req.stroops),
    sign: orakSigner([{ ...o, claim: { to: req.destination, amount: req.amount, label: "Merchant" } }]),
  }, { screenshots: shots });
  const after = BigInt((await view(s, payer, TESTNET.xlmSac, "balance", [addr(req.destination)])) ?? 0);
  step.device = deviceNote(events);
  step.note = `SEP-7 URI: ${uri} | merchant balance ${Number(before) / 1e7} -> ${Number(after) / 1e7} XLM | the URI is unsigned (no origin_domain), so the web app labels it "unverified merchant"`;
  if (after - before !== req.stroops) step.tx = step.tx && { ...step.tx, status: "FAILED", error: "merchant balance did not move by the amount" };
  return finish("7-sep7-merchant", "SEP-7 merchant request paid with the Orak", [step], vault());
}

const DEMOS: Record<string, () => Promise<boolean>> = { "1": demo1, "2": demo2, "3": demo3, "4": demo4, "5": demo5, "6": demo6, "7": demo7 };

async function main() {
  const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(DEMOS);
  const results: Record<string, boolean> = {};
  for (const id of ids) {
    if (!DEMOS[id]) throw new Error(`no demo ${id}`);
    results[id] = await DEMOS[id]();
  }
  await stopAll();
  console.log("\n" + Object.entries(results).map(([k, v]) => `demo ${k}: ${v ? "PASS" : "FAIL"}`).join("\n"));
  void none;
  void xdr;
  if (Object.values(results).some((v) => !v)) process.exit(1);
}

if (process.argv[1]?.endsWith("run.ts"))
  main().catch(async (e) => {
    console.error(e);
    await stopAll();
    process.exit(1);
  });

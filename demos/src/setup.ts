// One-time testnet setup for the demos: fee payer and people (friendbot), the virtual Oraks (Espressif QEMU, not the
// device), the account contract uploaded once and deployed twice (a personal vault and a 2-of-3 treasury), both funded
// with testnet XLM, and the vault's agent allowance set with an Orak approval. Safe to rerun: it skips what exists.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { p256 } from "@noble/curves/nist.js";
import { ed25519 } from "@noble/curves/ed25519.js";
import { Operation } from "@stellar/stellar-sdk";
import {
  REPO,
  TESTNET,
  addr,
  agentPolicy,
  bytes,
  none,
  deployContract,
  i128,
  invokeAuthorized,
  orak as orakVal,
  orakSigner,
  softwarePasskeyPublic,
  submitSimple,
  u32,
  u64,
  uploadWasm,
  vec,
  view,
} from "orak-stellar-sdk";
import { QEMU_SIGNER, account, loadState, orak, saveState, server, stopAll, stopOrak, writeResult, type Step } from "./lib.js";

const WASM = path.join(REPO, "target/wasm32v1-none/release/orak_account.wasm");
const XLM = 10_000_000n;
export const VAULT = { dailyLimit: 50n * XLM, timelock: 120n, agentPerPayment: 5n * XLM, agentPerDay: 12n * XLM };

async function main() {
  const s = server();
  const st = loadState();
  const steps: Step[] = [];
  const payer = await account(st, "payer");
  await account(st, "alice");
  const merchant = await account(st, "merchant");
  await account(st, "attacker");
  if (!st.agentSecret) st.agentSecret = Buffer.from(ed25519.utils.randomSecretKey()).toString("hex");
  if (!st.passkeySecret) st.passkeySecret = Buffer.from(p256.utils.randomSecretKey()).toString("hex");
  saveState(st);
  console.log(`payer ${payer.publicKey()}`);

  // Oraks: each virtual Orak has a backup card (QEMU forgets NVS across restarts; see lib.ts backupCard).
  for (const [name, how] of [["R", "card"], ["T1", "card"], ["T2", "card"], ["T3", "card"]] as const) {
    if (st.oraks[name]) continue;
    const { keys } = await orak(st, name, how);
    console.log(`  Orak ${name}: ${keys.address} ML-DSA ${keys.pqFingerprint}`);
    await stopOrak(name);
  }
  const key = (n: string) => ({ ed: Buffer.from(st.oraks[n].ed, "hex"), pq: Buffer.from(st.oraks[n].pq, "base64") });

  if (!fs.existsSync(WASM)) throw new Error("Setup required: build the contract first (pnpm build:contract)");
  const up = await uploadWasm(s, payer, fs.readFileSync(WASM));
  const wasmHash = Buffer.from(up.wasmHash).toString("hex");
  if (up.tx) steps.push({ what: "upload the account contract", signer: "fee payer (G account)", expected: "accepted", tx: up.tx });
  console.log(`wasm ${wasmHash}`);

  if (!st.vault || st.vault.wasmHash !== wasmHash) {
    const passkey = softwarePasskeyPublic(Buffer.from(st.passkeySecret!, "hex"));
    const d = await deployContract(
      s,
      payer,
      up.wasmHash,
      [vec([orakVal(key("R"))]), u32(1), bytes(passkey), addr(TESTNET.xlmSac), i128(VAULT.dailyLimit), u64(VAULT.timelock)],
      crypto.randomBytes(32),
    );
    st.vault = { contractId: d.contractId, deployTx: d.tx.hash, wasmHash };
    st.treasury = undefined;
    saveState(st);
    steps.push({ what: "deploy the personal vault (1 Orak + passkey)", signer: "fee payer (G account)", expected: "accepted", tx: d.tx });
  }
  if (!st.treasury) {
    const d = await deployContract(
      s,
      payer,
      up.wasmHash,
      [vec(["T1", "T2", "T3"].map((n) => orakVal(key(n)))), u32(2), none(), addr(TESTNET.xlmSac), i128(0n), u64(VAULT.timelock)],
      crypto.randomBytes(32),
    );
    st.treasury = { contractId: d.contractId, deployTx: d.tx.hash };
    saveState(st);
    steps.push({ what: "deploy the treasury (2-of-3 Oraks)", signer: "fee payer (G account)", expected: "accepted", tx: d.tx });
  }
  console.log(`vault ${st.vault.contractId}\ntreasury ${st.treasury.contractId}`);

  // Fund both with testnet XLM through the native asset's contract (the payer authorizes its own transfer).
  for (const [label, c, amount] of [["vault", st.vault.contractId, 2000n], ["treasury", st.treasury.contractId, 1000n]] as const) {
    const bal = BigInt((await view(s, payer, TESTNET.xlmSac, "balance", [addr(c)])) ?? 0);
    if (bal >= (amount * XLM) / 2n) continue;
    const tx = await submitSimple(
      s,
      payer,
      Operation.invokeContractFunction({
        contract: TESTNET.xlmSac,
        function: "transfer",
        args: [addr(payer.publicKey()), addr(c), i128(amount * XLM)],
      }),
    );
    steps.push({ what: `fund the ${label} with ${amount} testnet XLM`, signer: "fee payer (G account)", expected: "accepted", tx });
  }

  // The vault's agent allowance: an Orak approval (set_agent needs the account's own auth).
  const agent = await view(s, payer, st.vault.contractId, "agent");
  if (!agent) {
    const { q, keys } = await orak(st, "R", "card");
    const agentPub = ed25519.getPublicKey(Buffer.from(st.agentSecret!, "hex"));
    const out = await invokeAuthorized(s, {
      payer,
      account: st.vault.contractId,
      contract: st.vault.contractId,
      fn: "set_agent",
      args: [
        agentPolicy({
          key: agentPub,
          token: TESTNET.xlmSac,
          recipients: [merchant.publicKey()],
          perPayment: VAULT.agentPerPayment,
          perDay: VAULT.agentPerDay,
        }),
      ],
      sign: orakSigner([{ slot: 0, link: q.link, keys }]),
    });
    if (!out.tx) throw new Error(`set_agent refused: ${out.simulation.error}`);
    steps.push({ what: "set the agent allowance (5 XLM a payment, 12 a day, merchant only)", signer: QEMU_SIGNER, expected: "accepted", tx: out.tx });
  }
  await stopAll();
  if (!steps.length) return console.log("setup: everything already exists");
  // keep the earlier setup transactions: a rerun only adds what it did
  const prev = path.join(REPO, "demos/results/0-setup.json");
  if (fs.existsSync(prev)) {
    const old: Step[] = JSON.parse(fs.readFileSync(prev, "utf8")).steps;
    steps.unshift(...old.filter((o) => !steps.some((n) => n.tx?.hash === o.tx?.hash)));
  }
  writeResult({
    id: "0-setup",
    title: "Setup: deploy and fund the vault and the treasury",
    ranAt: new Date().toISOString(),
    network: "testnet",
    account: st.vault.contractId,
    steps,
    passed: steps.every((x) => x.tx?.status === "SUCCESS"),
  });
}

main().catch(async (e) => {
  console.error(e);
  await stopAll();
  process.exit(1);
});

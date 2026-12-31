// The account on testnet: opening one for an Orak that has none, checking one that somebody names, and what it holds. The fee of an opening is
// paid by a key made for that minute from faucet money; it is never written down, and it can't touch the account.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Keypair } from "@stellar/stellar-sdk";
import { TESTNET, accountInfo, addr, balanceOf, contractIdFor, deployContract, friendbot, i128, isBusy, none, orak as orakVal, pqFingerprint, server, u32, u64, uploadWasm, vec, fromB64 } from "orak-stellar-sdk/browser";
import type { Orak } from "./db";

export const chain = server();
export const readable = (e: unknown) => {
  const m = (e as Error)?.message ?? String(e);
  return /Failed to fetch|NetworkError|Load failed|^friendbot:/i.test(m) ? "Testnet doesn’t answer. Try again." : isBusy(m) ? "Testnet is busy. Try again." : m;
};

const DAILY_LIMIT = 50n;
export const isAccount = (s: string) => /^C[A-Z2-7]{55}$/.test(s);

/** Does this account answer to this Orak alone? Both its keys are compared with what testnet has. Null: yes. */
export async function notIts(id: string, o: Orak): Promise<string | null> {
  const a = await accountInfo(chain, id).catch((e) => {
    if (/Failed to fetch|NetworkError/i.test((e as Error).message) || isBusy(e)) throw e;
    return null;
  });
  if (!a) return "That isn’t an Orak account.";
  if (a.threshold !== 1) return "That account needs more than one Orak.";
  return a.oraks[0]?.address === o.address && a.oraks[0].pqFingerprint === pqFingerprint(fromB64(o.pq)) ? null : "Another Orak signs for that account.";
}

/** Money for the fee, the account, money in it. */
export type Step = 0 | 1 | 2;
/** `wait`: seconds a new Orak waits before it is in, and the old one can cancel. */
export async function openAccount(o: Orak, wait: number, on: (step: Step) => void): Promise<string> {
  on(0);
  const wasm = new Uint8Array(await (await fetch("account-contract.wasm")).arrayBuffer()), payer = Keypair.random();
  await friendbot(payer.publicKey());
  on(1);
  const salt = crypto.getRandomValues(new Uint8Array(32)), id = contractIdFor(payer.publicKey(), salt);
  const money = friendbot(id); // a contract's address can hold XLM before its code is there
  money.catch(() => {});
  const { wasmHash } = await uploadWasm(chain, payer, wasm);
  const rules = [vec([orakVal({ ed: fromB64(o.ed), pq: fromB64(o.pq) })]), u32(1), none(), addr(TESTNET.xlmSac), i128(DAILY_LIMIT * 10_000_000n), u64(wait)];
  const d = await deployContract(chain, payer, wasmHash, rules, salt, { show: () => {}, ask: async () => true }); // faucet money, whatever it costs
  if (d.contractId !== id) throw new Error(`The account landed at ${d.contractId}, not ${id}.`);
  on(2);
  await money.catch(() => friendbot(id));
  return id;
}

export interface Holds { xlm: number; usdc: number }
export async function holds(id: string): Promise<Holds> {
  const [xlm, usdc] = await Promise.all([TESTNET.xlmSac, TESTNET.usdcSac].map((t) => balanceOf(chain, t, id)));
  return { xlm: Number(xlm) / 1e7, usdc: Number(usdc) / 1e7 };
}

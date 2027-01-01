// Reading an Orak account straight from the testnet RPC: config, today's spending, agent, pending key swap, balance and
// recent transfers. No key and no bridge needed, so the web app and the bridge share it.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { sha256 } from "@noble/hashes/sha2.js";
import { Address, StrKey, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { toB64, toHex } from "./bytes.js";
import { viewAs } from "./chain.js";
import { NO_FRIENDS, orakHash, readFriends, type FriendsInfo, type LockInfo } from "./friends.js";
import { TESTNET, contractUrl, txUrl } from "./network.js";
import { addr } from "./scval.js";

const XLM = 10_000_000;

export interface AccountInfo {
  id: string;
  explorer: string;
  balanceXlm: number;
  threshold: number;
  oraks: { slot: number; address: string; pqFingerprint: string; /** only on an account that takes Falcon-512 too */ falconFingerprint?: string }[];
  /** its Oraks may sign with Falcon-512 instead of ML-DSA-65 */
  falcon: boolean;
  passkey: string | null;
  dailyLimitXlm: number;
  timelockSecs: number;
  spentToday: { day: number; passkeyXlm: number; /** in the allowance's own token */ agent: number };
  agent: null | { key: string; recipients: string[]; asset: string; perPayment: number; perDay: number };
  rotation: null | { slot: number; eta: number; address: string; pqFingerprint: string; /** the new Orak's hash, as in friends.ts */ orak: string; byFriends: boolean };
  /** null: this account is from before friends, and its contract doesn't change */
  friends: null | FriendsInfo;
  locked: null | LockInfo;
  readAt: string;
}

export const pqFingerprint = (pq: Uint8Array) => "#" + toHex(sha256(pq).subarray(0, 4));
const gAddress = (ed: Uint8Array) => StrKey.encodeEd25519PublicKey(Uint8Array.from(ed) as any);

export async function balanceXlm(s: rpc.Server, id: string): Promise<number> {
  return Number(await viewAs(s, TESTNET.xlmSac, "balance", [addr(id)])) / XLM;
}

/** Accounts that said once that they have no such function. */
const old = new Set<string>();
/** Its friends and its lock, or null from an account that was opened before there were any. */
async function trusted(s: rpc.Server, id: string): Promise<null | { friends: FriendsInfo; locked: null | LockInfo }> {
  if (old.has(id)) return null;
  try {
    const [f, l] = await Promise.all([viewAs(s, id, "friends"), viewAs(s, id, "locked")]);
    return { friends: readFriends(f), locked: l ? { by: l.by, at: Number(l.at) } : null };
  } catch (e) {
    if (!NO_FRIENDS.test((e as Error).message)) throw e;
    old.add(id);
    return null;
  }
}

export async function accountInfo(s: rpc.Server, id: string): Promise<AccountInfo> {
  const [cfg, spent, agent, rotation, balance, more] = (await Promise.all([
    viewAs(s, id, "config"),
    viewAs(s, id, "spent_today"),
    viewAs(s, id, "agent"),
    viewAs(s, id, "rotation"),
    balanceXlm(s, id),
    trusted(s, id),
  ])) as [any, any, any, any, number, Awaited<ReturnType<typeof trusted>>];
  return {
    id,
    explorer: contractUrl(id),
    balanceXlm: balance,
    threshold: cfg.threshold,
    oraks: cfg.oraks.map((o: any, slot: number) => ({ slot, address: gAddress(o.ed), pqFingerprint: pqFingerprint(o.pq), ...(o.falcon && { falconFingerprint: pqFingerprint(o.falcon) }) })),
    falcon: !!cfg.oraks[0]?.falcon,
    passkey: cfg.passkey ? toHex(cfg.passkey).slice(0, 16) + "…" : null,
    dailyLimitXlm: Number(cfg.daily_limit) / XLM,
    timelockSecs: Number(cfg.timelock),
    spentToday: { day: Number(spent.day), passkeyXlm: Number(spent.passkey) / XLM, agent: Number(spent.agent) / XLM },
    agent: agent
      ? { key: toHex(agent.key), recipients: agent.recipients, asset: agent.token === TESTNET.xlmSac ? "XLM" : agent.token === TESTNET.usdcSac ? "USDC" : "tokens", perPayment: Number(agent.per_payment) / XLM, perDay: Number(agent.per_day) / XLM }
      : null,
    rotation: rotation ? { slot: rotation.slot, eta: Number(rotation.eta), address: gAddress(rotation.new.ed), pqFingerprint: pqFingerprint(rotation.new.pq), orak: toHex(orakHash(rotation.slot, rotation.new)), byFriends: !!rotation.by_friends } : null,
    friends: more?.friends ?? null,
    locked: more?.locked ?? null,
    readAt: new Date().toISOString(),
  };
}

export interface ActivityRow {
  tx: string;
  explorer: string;
  ledger: number;
  at: string;
  from: string;
  to: string;
  direction: "in" | "out";
  amountXlm: number;
}

/** XLM transfers in and out of the account, from the RPC's event index, newest first: `days` days, starting `skipDays`
 * days ago (the RPC keeps about seven). The public RPC gives up on wide scans of a busy asset, so this reads slices of
 * under three hours, four at a time, and halves a slice the RPC still finds too big. */
export async function accountActivity(s: rpc.Server, id: string, days = 1, skipDays = 0): Promise<ActivityRow[]> {
  const { latestLedger, oldestLedger } = await s.getHealth();
  const target = toB64(new Address(id).toScVal().toXdr());
  const sym = toB64(xdr.ScVal.scvSymbol("transfer").toXdr());
  const filters: rpc.Api.EventFilter[] = [
    { type: "contract", contractIds: [TESTNET.xlmSac], topics: [[sym, target, "*", "*"]] },
    { type: "contract", contractIds: [TESTNET.xlmSac], topics: [[sym, "*", target, "*"]] },
  ];
  const read = async (startLedger: number, endLedger: number): Promise<rpc.Api.EventResponse[]> => {
    try {
      return (await s.getEvents({ startLedger, endLedger, filters, limit: 200 })).events;
    } catch (e) {
      if (!/processing limit/.test(String((e as Error).message)) || endLedger - startLedger < 200) throw e;
      const mid = Math.floor((startLedger + endLedger) / 2);
      return [...(await read(startLedger, mid)), ...(await read(mid, endLedger))];
    }
  };
  const DAY = 17_280, SLICE = 2_000; // ledgers
  const floor = Math.max(latestLedger - DAY * (skipDays + days), oldestLedger + 100);
  const slices: [number, number][] = [];
  for (let end = latestLedger - DAY * skipDays + 1; end > floor; end -= SLICE) slices.push([Math.max(end - SLICE, floor), end]);
  const events: rpc.Api.EventResponse[] = [];
  for (let i = 0; i < slices.length; i += 4) events.push(...(await Promise.all(slices.slice(i, i + 4).map((x) => read(...x)))).flat());
  return events
    .map((e) => {
      const topics = e.topic.map((t) => scValToNative(t));
      const amount = scValToNative(e.value);
      return {
        tx: e.txHash,
        explorer: txUrl(e.txHash),
        ledger: e.ledger,
        at: e.ledgerClosedAt,
        from: topics[1],
        to: topics[2],
        direction: topics[1] === id ? ("out" as const) : ("in" as const),
        amountXlm: Number(typeof amount === "bigint" ? amount : ((amount as any)?.amount ?? 0)) / XLM,
      };
    })
    .sort((x, y) => y.ledger - x.ledger);
}

// The top-up on Stellar testnet, for real, with replies lost on the way. Run by hand: pnpm test:topup:testnet
// Throwaway faucet money only. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Keypair } from "@stellar/stellar-sdk";
import { EACH, MOST, OutOfReachError, friendbot, horizonCheck, server, spendable, topUp, topUpsUsed } from "../src/index.js";

const s = server(), xlm = (n: bigint) => Number(n) / 1e7;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "ok   " : "FAIL "} ${what}`);
  if (!ok) process.exitCode = 1;
};
// ---- the broken line: the reply to each merge, and two status checks after it, are lost after the network answered
const send = s.sendTransaction.bind(s), get = s.getTransaction.bind(s);
let cut = 0, sent = 0;
s.sendTransaction = async (t) => {
  await send(t);
  sent++;
  cut = 2;
  throw new TypeError("fetch failed");
};
s.getTransaction = (async (h: string) => {
  const r = await get(h);
  if (cut-- > 0) throw new TypeError("fetch failed");
  return r;
}) as typeof s.getTransaction;

const wallet = Keypair.random().publicKey();
await friendbot(wallet);
const before = await spendable(s, wallet);
console.log(`A new wallet, ${wallet}, can spend ${xlm(before)} XLM.\n\nIt needs 15,000 more:`);
const got = await topUp(s, wallet, 150_000_000_000n, { onEach: (i, of) => console.log(`      getting more test XLM, ${i} of ${of}`) });
for (const t of got) console.log(`      ${t.from}\n        funded ${t.funded}\n        merged ${t.merged}`);
const after = await spendable(s, wallet);
check(got.length === 2, "two top-ups, no more than it needs");
check((await Promise.all(got.map((t) => horizonCheck(t.merged)))).every((h) => h.successful), "Horizon has both merges as landed");
check(after - before >= EACH * 2n, `the wallet is ${xlm(after - before)} XLM richer`);
check(sent >= 2, `every reply to a merge was lost (${sent} sent), and each one still landed once`);
await new Promise((r) => setTimeout(r, 6000)); // let Horizon catch up: this is the count a reloaded page would read
check((await topUpsUsed(wallet)) === 2, "the ledger says it has had two");
const no = await topUp(s, wallet, EACH * BigInt(MOST - 1)).then(() => null, (e) => e);
check(no instanceof OutOfReachError && (await spendable(s, wallet)) === after, `three more is over the limit of ${MOST}: "${no?.message}" Nothing was asked of Friendbot`);
process.exit();

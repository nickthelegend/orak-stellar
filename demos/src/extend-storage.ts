// Pays ahead for the storage of everything Orak Stellar has on testnet, for as long as the network allows (180 days), without
// touching a contract: anybody may pay for any entry. An account pays for itself again when it is used with under 60 days left.
//
//   pnpm extend:storage           what there is, until when, and what it costs today. Sends nothing
//   pnpm extend:storage --send    pays it for what has under 150 days left, from a throwaway account that Friendbot fills
//
// The idea is from Agon's scripts/extend-storage.ts, by the same author. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import path from "node:path";
import { Account, Address, Asset, Keypair, Operation, SorobanDataBuilder, TransactionBuilder, rpc, xdr } from "@stellar/stellar-sdk";
import { TESTNET, feeMargin, friendbot, payWith, sendOnce, server, spendable } from "orak-stellar-sdk";
import { RESULTS } from "./lib.js";

const DAY = 17_280, XLM = 1e7; // ledgers of 5 s; stroops
const s = server(), send = process.argv.includes("--send");
const recorded = (file: string) => JSON.parse(fs.readFileSync(path.join(RESULTS, `${file}.json`), "utf8")).account as string;
const accounts: [string, string][] = [
  ["Demo vault", recorded("1-hacked-laptop")],
  ["2-of-3 treasury", recorded("6-two-of-three")],
  ["Orak replaced by its owner", recorded("5-restore-rotate")],
  ["The browser Orak's account", recorded("9-browser-orak")],
  ["The account friends brought back", recorded("10-friends")],
];
const data = (contract: string, key: xdr.ScVal) => xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract: new Address(contract).toScAddress(), key, durability: xdr.ContractDataDurability.persistent }));
const instance = (id: string) => data(id, xdr.ScVal.scvLedgerKeyContractInstance());
const balance = (token: string, id: string) => data(token, xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Balance"), new Address(id).toScVal()]));
const usdc = new Asset("USDC", TESTNET.usdcIssuer).contractId(TESTNET.passphrase);

/** What one of the accounts has: itself (its Oraks, passkey, limits, allowance and pending swap are all in there), its money, its code. */
const wanted = new Map<string, { name: string; key: xdr.LedgerKey }>();
const want = (name: string, key: xdr.LedgerKey) => wanted.set(String(key.toXdr("base64")), { name, key });
for (const [name, id] of accounts) {
  const found = (await s.getLedgerEntries(instance(id))).entries[0]?.val as any;
  if (!found) throw new Error(`${name}: ${id} isn't on testnet any more`);
  const code = found.value.val.value.executable;
  want(`The contract's code, ${name === "The account friends brought back" ? "with friends" : "before friends"}`, xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: code.value ?? code.wasmHash })));
  want(name, instance(id));
  want(`${name}, its XLM`, balance(TESTNET.xlmSac, id));
  want(`${name}, its USDC`, balance(usdc, id));
}
const read = async () => {
  const { entries, latestLedger } = await s.getLedgerEntries(...[...wanted.values()].map((w) => w.key));
  return { latestLedger, rows: entries.map((e) => ({ name: wanted.get(String(e.key.toXdr("base64")))!.name, key: e.key, until: e.liveUntilLedgerSeq! })) };
};
const show = ({ rows, latestLedger }: Awaited<ReturnType<typeof read>>) =>
  rows.forEach((r) => console.log(`  ${r.name.padEnd(38)} ${((r.until - latestLedger) / DAY).toFixed(1).padStart(6)} days, to ledger ${r.until}, about ${new Date(Date.now() + (r.until - latestLedger) * 5000).toISOString().slice(0, 10)}`));

const before = await read();
show(before);
const short = before.rows.filter((r) => r.until - before.latestLedger < 150 * DAY);
if (!short.length) console.log("All of it has 150 days or more: nothing to pay."), process.exit(0);
const limits = (await s.getLedgerEntries(xdr.LedgerKey.configSetting(new xdr.LedgerKeyConfigSetting({ configSettingId: xdr.ConfigSettingId.configSettingStateArchival })))).entries[0].val as any;
const longest = Number(limits.value.value.maxEntryTtl) - 1;

const from = Keypair.random(); // throwaway; its key is never kept or shown
if (send) await friendbot(from.publicKey());
const tx = new TransactionBuilder(send ? await s.getAccount(from.publicKey()) : new Account(from.publicKey(), "0"), { fee: "10000", networkPassphrase: TESTNET.passphrase })
  .addOperation(Operation.extendFootprintTtl({ extendTo: longest }))
  .setSorobanData(new SorobanDataBuilder().setReadOnly(short.map((r) => r.key)).build())
  .setTimeout(120)
  .build();
const sim = await s.simulateTransaction(tx);
if (!rpc.Api.isSimulationSuccess(sim)) throw new Error("the simulation failed: " + (sim as any).error);
const cost = Number(sim.minResourceFee);
console.log(`To ${(longest / DAY).toFixed(0)} days for ${short.length} of them, ${short.map((r) => r.name).join("; ")}: ${(cost / XLM).toFixed(3)} XLM today`);
if (!send) console.log("Nothing sent. Add --send to pay it.");
else {
  const has = Number(await spendable(s, from.publicKey()));
  if (cost + feeMargin(cost) > has) throw new Error(`that is more than the ${(has / XLM).toFixed(0)} XLM Friendbot gives; nothing was sent`);
  const { hash, got } = await sendOnce(s, payWith(from, tx, sim, cost + feeMargin(cost)));
  if (got.status !== "SUCCESS") throw new Error(`${hash} ended ${got.status}`);
  console.log(`Paid by ${from.publicKey()}: ${(((has - Number(await spendable(s, from.publicKey()))) / XLM)).toFixed(3)} XLM\n${hash}`);
  show(await read());
}

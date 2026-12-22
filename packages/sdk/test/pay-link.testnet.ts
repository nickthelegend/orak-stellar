// A shop's payment link paid on Stellar testnet by an account that has only XLM: read, checked, swapped on Soroswap, paid in Circle's test
// USDC, each approval held on the firmware (as WebAssembly, not the phone). Run by hand: pnpm test:link:testnet
// Real: the account, the shop's account and its trustline, both transactions. A stand-in: the shop's web site, which would hold its key.
// Throwaway faucet money. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import { Asset, Keypair, Operation, TransactionBuilder, hash, scValToNative } from "@stellar/stellar-sdk";
import {
  OrakLink, REPO, SOROSWAP_ROUTER, SoftwareOrak, TESTNET, USDC, addr, balanceOf, checkOrigin, deployContract, friendbot, i128, invokeAuthorized, memoryFlash,
  none, orak as orakVal, orakSigner, parsePay, payTo, plain, server, signedPart, stepsFor, tokenId, u32, u64, vec, type Review, type Step,
} from "../src/index.js";

const s = server(), web = `${REPO}/apps/web/public/orak/`, usdc = tokenId(USDC);
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "ok   " : "FAIL "} ${what}`);
  if (!ok) process.exit(1);
};
const o = await SoftwareOrak.start(fs.readFileSync(web + "orak.wasm"), { flash: memoryFlash(crypto.getRandomValues(new Uint8Array(32))) });
setInterval(() => o.tick(), 15).unref();
const link = new OrakLink(o);
for (let i = 0; i < 60 && !link.hello?.has_keys; i++) await link.getHello(20_000), await new Promise((r) => setTimeout(r, 300));
const keys = await link.keys();

const payer = Keypair.random(), shop = Keypair.random(), shopSite = Keypair.random();
await Promise.all([friendbot(payer.publicKey()), friendbot(shop.publicKey())]);
const { contractId: account } = await deployContract(s, payer, hash(fs.readFileSync(web + "orak_account.wasm")), [vec([orakVal(keys)]), u32(1), none(), addr(TESTNET.xlmSac), i128(500_000_000n), u64(60)], crypto.getRandomValues(new Uint8Array(32)), { show: () => {}, ask: async () => true });
await friendbot(account);
console.log(`account ${account}\nshop    ${shop.publicKey()}`);

/** The link as the shop's site would make it: signed, with an order number. */
const make = (amount: string) => {
  const uri = `web+stellar:pay?destination=${shop.publicKey()}&amount=${amount}&asset_code=${USDC.code}&asset_issuer=${USDC.issuer}&memo=1042&memo_type=MEMO_ID&msg=Two%20coffees&network_passphrase=${encodeURIComponent(TESTNET.passphrase)}&origin_domain=shop.example`;
  return `${uri}&signature=${encodeURIComponent(Buffer.from(shopSite.sign(Buffer.from(signedPart(uri)))).toString("base64"))}`;
};
const site = async () => `URI_REQUEST_SIGNING_KEY="${shopSite.publicKey()}"`; // stands in for https://shop.example/.well-known/stellar.toml
const req = parsePay(make("1.5")), origin = await checkOrigin(req, site);
check(origin?.domain === "shop.example", "the link is the shop's own");
check(await checkOrigin(parsePay(make("1.5").replace("amount=1.5", "amount=9.5")), site).then(() => false, () => true), "with another amount in it, it isn't");
const { to, carries } = payTo(req);
check(carries && to.startsWith("M"), "the order number travels inside the address");
check(await stepsFor(s, account, to, req.amount!, "USDC").then(() => false, (e: Error) => /can’t take USDC yet/.test(e.message)), "a shop that can't take USDC yet: it stops before anything is swapped");

const trust = new TransactionBuilder(await s.getAccount(shop.publicKey()), { fee: "10000", networkPassphrase: TESTNET.passphrase }).addOperation(Operation.changeTrust({ asset: new Asset(USDC.code, USDC.issuer) })).setTimeout(60).build();
trust.sign(shop);
await s.pollTransaction((await s.sendTransaction(trust)).hash, { attempts: 30 });

/** One approval, held on the Orak. What it showed comes back with the transaction. */
async function approve(x: Step) {
  let shown!: Review;
  const sign = orakSigner([{ slot: 0, link, keys, claim: x.claim, waitMs: 60_000, onReview: async (r: Review) => { shown = r; setTimeout(() => (o.key("#", true), setTimeout(() => o.key("#", false), 1600)), 900); } }]);
  const { tx, simulation } = await invokeAuthorized(s, { payer, account, contract: x.contract, fn: x.fn, args: x.args, sign, fee: { show: () => {}, ask: async () => true } });
  if (tx?.status !== "SUCCESS" || !tx.horizonChecked?.successful) throw new Error(`${x.title}: ${tx?.hash ?? simulation?.error}`);
  console.log(`      ${tx.hash}  ${x.title}  (${(Number(tx.feeCharged) / 1e7).toFixed(4)} XLM fee)`);
  return { shown, tx };
}
const had = await balanceOf(s, TESTNET.xlmSac, account), steps = await stepsFor(s, account, to, req.amount!, "USDC", origin!.domain);
check(steps.map((x) => x.kind).join() === "swap,pay" && steps[0].contract === SOROSWAP_ROUTER, "it has no USDC, so it takes a swap on Soroswap and a payment");
const swap = await approve(steps[0]);
check(swap.shown.title === `Swap ${steps[0].amount} XLM`, `the Orak read the swap from its bytes: "${swap.shown.title}"`);
check((await balanceOf(s, usdc, account)) >= 15_000_000n && had - (await balanceOf(s, TESTNET.xlmSac, account)) === BigInt(Math.round(Number(steps[0].amount) * 1e7)), `the account paid exactly ${steps[0].amount} XLM and has at least 1.5 USDC`);
const paid = await approve(steps[1]);
check(paid.shown.title === "Send 1.5 USDC" && paid.shown.memo === "1042" && paid.shown.to === to && !paid.shown.mismatch, `the Orak read it from its bytes: "${paid.shown.title}", memo ${paid.shown.memo}, to the shop's address with that number inside`);
check((await balanceOf(s, usdc, shop.publicKey())) === 15_000_000n, "the shop has 1.5 USDC");
const { events } = await s.getEvents({ startLedger: paid.tx.ledger!, filters: [{ type: "contract", contractIds: [usdc] }], limit: 100 });
const what: any = scValToNative(events.find((e) => e.txHash === paid.tx.hash)!.value);
check(String(what.to_muxed_id) === "1042" && what.amount === 15_000_000n, "and the ledger's event says order 1042");
const left = await stepsFor(s, account, to, plain((await balanceOf(s, usdc, account)) || 1n), "USDC");
check(left.length === 1, "what is left over pays without a swap");
console.log("\nPASS on testnet, on the firmware as WebAssembly. That says nothing about the phone.");
process.exit(0);

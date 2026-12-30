// Demo 10, trusted friends, on testnet: an account picks Mia, Sam and Dad, Mia locks it, two of them bring it back with a new Orak, the old
// Orak cancels once, and the second time nobody does. `pnpm demo:friends`; --record keeps demos/results/10-friends.json and the Oraks'
// screens for `pnpm verify` and the site. Real: every account, signature and transaction. Not here: a physical Orak (both are the
// firmware as WebAssembly), and people (the friends' and the passkey's keys are this script's own, and are never kept).
// The account waits 60 seconds, so that this can be watched; a real one would wait for days. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { Keypair, Operation } from "@stellar/stellar-sdk";
import {
  OrakLink, REPO, SoftwareOrak, TESTNET, accountInfo, addr, bringBack, bytes, deployContract, friendLock, friendSends, friendbot, i128, invokeAuthorized, keySigner, memoryFlash,
  none, orak as orakVal, orakCode, orakSigner, sampleAccount, server, setFriends, softwarePasskeyPublic, softwarePasskeySigner, submitRefused, submitSimple, toHex, orakHash, u32, u64, unlock,
  uploadWasm, vec, viewAs, type AuthSigner, type Call, type Keys, type Review,
} from "orak-stellar-sdk";
import { SHOTS, check, writeResult, type Step } from "./lib.js";

const s = server(), record = process.argv.includes("--record"), WAIT = 60, web = path.join(REPO, "apps/web/public/orak");
const ORAK = "Orak Stellar firmware as WebAssembly (not the device)", PASSKEY = "software P-256 passkey, in WebAuthn's format", FRIEND = "a friend's own Stellar key (a test key of this script)", PAYER = "fee payer";
const steps: Step[] = [];
const NAMES: Record<string, string> = { "3": "UnknownDevice", "4": "NeedsOrak", "14": "TimelockActive", "15": "RotationPending", "16": "NotFriend", "17": "Locked", "18": "NotLocked", "19": "AlreadyVoted", "20": "OldRound" };
const reason = (e = "") => { const n = e.match(/Contract, #(\d+)/)?.[1]; return n ? `Error(Contract, #${n}) ${NAMES[n] ?? ""}` : e.split("\n")[0].slice(0, 200); };
const step = (x: Step) => {
  steps.push(x);
  if (!check(x)) throw new Error(`this went another way than it should: ${x.what}`);
};
const must = (ok: boolean, what: string) => { console.log(`  ${ok ? "ok " : "BAD"} ${what}`); if (!ok) throw new Error(what); };

/** 320x480 pixels as a PNG file. */
function png(rgba: Uint8ClampedArray, name: string): string {
  const file = path.join(SHOTS, `${name}.png`), w = 320, h = 480, rows = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(rows, y * (1 + w * 4) + 1);
  const chunk = (t: string, d: Buffer) => { const b = Buffer.concat([Buffer.from(t, "latin1"), d]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(d.length); c.writeUInt32BE(zlib.crc32(b)); return Buffer.concat([n, b, c]); };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0), head.writeUInt32BE(h, 4), head.set([8, 6, 0, 0, 0], 8);
  if (record) fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(rows, { level: 9 })), chunk("IEND", Buffer.alloc(0))]));
  return path.relative(REPO, file);
}

/** An Orak with keys of its own, that nobody writes down. */
async function newOrak() {
  const o = await SoftwareOrak.start(fs.readFileSync(path.join(web, "orak.wasm")), { flash: memoryFlash(crypto.getRandomValues(new Uint8Array(32))) });
  setInterval(() => o.tick(), 15).unref();
  const link = new OrakLink(o);
  for (let i = 0; i < 60 && !link.hello?.has_keys; i++) await link.getHello(20_000), await new Promise((r) => setTimeout(r, 300));
  return { o, link, keys: await link.keys() };
}
type AnOrak = { o: SoftwareOrak; link: OrakLink; keys: Keys };
/** It reads the request, somebody holds #, and its screen is kept. */
const holds = (k: AnOrak, tag: string, shots: string[], seen: { review?: Review }): AuthSigner =>
  orakSigner([{ slot: 0, link: k.link, keys: k.keys, waitMs: 60_000, onReview: async (r) => {
    seen.review = r;
    await new Promise((f) => setTimeout(f, 900));
    shots.push(png(k.o.frame().slice(), `10-${tag}`));
    k.o.key("#", true), setTimeout(() => k.o.key("#", false), 1600);
  } }]);

console.log("\n10. Trusted friends: lock, bring back, cancel, bring back");
const payer = Keypair.random();
await friendbot(payer.publicKey());
const [old, next] = [await newOrak(), await newOrak()];
const { wasmHash, tx: uploaded } = await uploadWasm(s, payer, fs.readFileSync(path.join(web, "orak_account_v2.wasm")));
if (uploaded) step({ what: `Upload the account contract with friends (sha256 ${toHex(wasmHash).slice(0, 16)}…)`, signer: PAYER, expected: "accepted", tx: uploaded });
const { contractId: account, tx: opened } = await deployContract(s, payer, wasmHash, [vec([orakVal(old.keys)]), u32(1), none(), addr(TESTNET.xlmSac), i128(500_000_000n), u64(WAIT)], crypto.getRandomValues(new Uint8Array(32)));
step({ what: `Open an account with one Orak and a wait of ${WAIT} seconds`, signer: PAYER, expected: "accepted", tx: opened, note: "a short wait, so that the whole story can be watched; a real account would wait for days" });
await friendbot(account);
console.log(`  account ${account}`);

const pass = crypto.getRandomValues(new Uint8Array(32));
pass[0] = 1; // always a valid P-256 secret
const [mia, sam, dad, shop] = await Promise.all([0, 1, 2, 3].map(() => sampleAccount(s)));
const byOrak = async (what: string, k: AnOrak, tag: string, c: Call, expected: Step["expected"] = "accepted") => {
  const shots: string[] = [], seen: { review?: Review } = {}, o = { payer, account, ...c, sign: holds(k, tag, shots, seen) };
  const out = expected === "accepted" ? await invokeAuthorized(s, o) : await submitRefused(s, o);
  step({ what, signer: ORAK, expected, tx: out.tx, simulation: { ...out.simulation, ...(out.simulation.error && { error: reason(out.simulation.error) }) }, screenshots: shots, device: [{ slot: 0, signer: "software", review: { title: seen.review?.title, friends: seen.review?.friends, to: seen.review?.to, amount: seen.review?.amount, asset: seen.review?.asset } }] });
};
const pays = (xlm: number): Call => ({ contract: TESTNET.xlmSac, fn: "transfer", args: [addr(account), addr(shop.publicKey()), i128(BigInt(xlm) * 10_000_000n)] });
const byPasskey = async (what: string, xlm: number, expected: Step["expected"]) => {
  const o = { payer, account, ...pays(xlm), sign: softwarePasskeySigner(pass) };
  const out = expected === "accepted" ? await invokeAuthorized(s, o) : await submitRefused(s, o);
  step({ what, signer: PASSKEY, expected, tx: out.tx, simulation: { ...out.simulation, ...(out.simulation.error && { error: reason(out.simulation.error) }) } });
};
const byFriend = async (what: string, who: Keypair, c: Call) => step({ what, signer: FRIEND, expected: "accepted", tx: await friendSends(s, who.publicKey(), c, keySigner(who)) });
/** A friend's own transaction is only ever sent when it would land, so what the account refuses here never costs them a fee. */
const friendCant = async (what: string, who: Keypair, c: Call, name: string) => {
  const error = await friendSends(s, who.publicKey(), c, keySigner(who)).then(() => "it went through", (e: Error) => reason(e.message));
  step({ what, signer: who === shop ? "a stranger's Stellar key (a test key of this script)" : FRIEND, expected: "refused", simulation: { ok: false, error }, note: "refused by testnet's own simulation of the call; nothing was sent" });
  must(error.endsWith(name), `the reason is ${name}`);
};
const info = () => accountInfo(s, account);
const back = async (who: Keypair, k = next) => bringBack(account, who.publicKey(), (await info()).friends!.round, 0, k.keys);

await byOrak("Set a passkey: 50 XLM a day", old, "passkey", { contract: account, fn: "set_passkey", args: [bytes(softwarePasskeyPublic(pass))] });
const list = [mia, sam, dad].map((k) => k.publicKey());
await byOrak("Set three friends, any two of them may bring it back", old, "friends", setFriends(account, list, 2));
must(JSON.stringify((await info()).friends!.who) === JSON.stringify(list) && JSON.stringify((steps.at(-1)!.device as any)[0].review.friends) === JSON.stringify(list), "the Orak showed the addresses that the account now has, whole");
await byPasskey("The passkey pays 5 XLM", 5, "accepted");

await friendCant("Somebody who isn't a friend tries to lock it", shop, friendLock(account, shop.publicKey()), "NotFriend");
await byFriend("Mia locks the account", mia, friendLock(account, mia.publicKey()));
must((await info()).locked?.by === mia.publicKey(), "locked, by Mia");
await byPasskey("The passkey tries 5 XLM while it is locked", 5, "refused");
must(/#17/.test(steps.at(-1)!.simulation!.error!), "refused as Locked, on the ledger");
await byOrak("The Orak pays 25 XLM all the same", old, "pays-locked", pays(25));

await byFriend("Mia asks to bring it back with a new Orak", mia, await back(mia));
let now = await info();
const code = orakCode(0, next.keys);
must(now.rotation === null && now.friends!.votes.length === 1 && now.friends!.votes[0].code === code && now.friends!.votes[0].orak === toHex(orakHash(0, next.keys)), `one of two, for the Orak ${code}`);
await friendCant("Mia asks twice", mia, await back(mia), "AlreadyVoted");
await byFriend("Sam agrees, and the wait begins", sam, await back(sam));
now = await info();
must(!!now.rotation?.byFriends && now.rotation.orak === toHex(orakHash(0, next.keys)) && now.friends!.votes.length === 0, `waiting until ${new Date(now.rotation!.eta * 1000).toISOString()}`);
await byOrak("The old Orak cancels it", old, "cancels", { contract: account, fn: "cancel_rotation", args: [] });
now = await info();
must(now.rotation === null && now.oraks[0].address === old.keys.address && !!now.locked, "nothing is waiting, the old Orak is still the one, and it is still locked");
await friendCant("Dad uses the round that was cancelled", dad, bringBack(account, dad.publicKey(), now.friends!.round - 1, 0, next.keys), "OldRound");

await byFriend("Dad asks again", dad, await back(dad));
await byFriend("Mia agrees again, and the wait begins", mia, await back(mia));
now = await info();
const finish = () => viewAs(s, account, "finish_rotation").then(() => "", (e: Error) => e.message);
const early = await finish();
must(/#14/.test(early), "nobody can finish it early: TimelockActive");
steps.push({ what: "Somebody tries to finish at once", signer: PAYER, expected: "refused", simulation: { ok: false, error: reason(early) }, note: "refused by testnet's own simulation of the call; nothing was sent" });
while (Date.now() / 1000 < now.rotation!.eta) await new Promise((r) => setTimeout(r, 2000));
for (let i = 0; (await finish()) && i < 20; i++) await new Promise((r) => setTimeout(r, 2500)); // the ledger's clock decides
step({ what: `After ${WAIT} seconds the new Orak is in; anybody may finish it`, signer: PAYER, expected: "accepted", tx: await submitSimple(s, payer, Operation.invokeContractFunction({ contract: account, function: "finish_rotation", args: [] })) });
now = await info();
must(now.oraks.length === 1 && now.oraks[0].address === next.keys.address && now.oraks[0].pqFingerprint === next.keys.pqFingerprint && !!now.locked, "the account answers to the new Orak, and is still locked");
await byOrak("The old Orak tries 5 XLM", old, "old", pays(5), "refused");
await byOrak("The new Orak unlocks the account", next, "unlocks", unlock(account));
await byOrak("The new Orak pays 5 XLM", next, "new-pays", pays(5));
await byPasskey("The passkey pays 5 XLM again", 5, "accepted");
now = await info();
must(now.balanceXlm === 10_000 - 5 - 25 - 5 - 5 && now.locked === null, `${now.balanceXlm} XLM left: every coin is accounted for, and the friends moved none of it`);

if (record) writeResult({ id: "10-friends", title: "Trusted friends lock an account and bring it back with a new Orak", ranAt: new Date().toISOString(), network: "testnet", account, steps, passed: true });
console.log(`\nEvery step went as it should: ${steps.filter((x) => x.tx).length} transactions, ${steps.filter((x) => !x.tx).length} refusals without one.`);
process.exit(0);

// The day the real phone is plugged in: `pnpm phone` does all of it, in order, and says what to press. docs/PHONE-DAY.md is
// the same thing on paper.
//   pnpm phone          save, time, flash, check, pay
//   pnpm phone save     copy everything on the phone to ~/orak-backup, so it can go back exactly as it was. What an earlier copy has isn't read again
//   pnpm phone time     measure signing on the phone's chip: 500 ML-DSA-65 signatures, nobody has to press anything
//   pnpm phone flash    put Orak Stellar on it
//   pnpm phone check    its screen, its touch and its signatures, with a person holding it. No network, nothing is sent.
//                       With --keypad the same on its keys, once its keypad setup is done (hold a key while it starts)
//   pnpm phone pay      open an account for it on Stellar testnet and pay 1 XLM from it, signed on the phone
//   pnpm phone back     put the saved copy back, and compare every byte
//   pnpm phone check --qemu, pnpm phone pay --qemu   the same on the firmware in Espressif QEMU (not the phone), pressing for you
// What it measures goes to demos/results/phone.json; `pnpm phone:results` puts it in the tables and on the site.
// The saved copy holds the phone's old wallet, sealed: it stays in your home folder and is never uploaded.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { execFileSync, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline/promises";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { Address, Keypair, StrKey, hash, xdr } from "@stellar/stellar-sdk";
import {
  OrakLink, PANEL, REPO, STROOPS, SerialTransport, TESTNET, TcpTransport, addr, deployContract, friendbot, i128, invokeAuthorized, none, orak as orakVal, orakSigner, payloadOf, server,
  install, startQemuOrak, u32, u64, uploadWasm, vec, verifyOrak, type FeeWatch, type QemuOrak, type TxRecord,
} from "orak-stellar-sdk";

const OUT = path.join(REPO, "demos/results/phone.json");
const BACKUPS = process.env.ORAK_BACKUPS ?? path.join(os.homedir(), "orak-backup");
const IMAGE = process.env.ORAK_IMAGE ?? path.join(REPO, "firmware/build/device/orak_stellar.ino.merged.bin"); // the variable: another build, for a test
const SIZE = 4 * 1024 * 1024; // the HW-951's whole flash
const ours = (name?: string) => !!name?.startsWith("Orak Stellar");
const args = process.argv.slice(2), qemu = args.includes("--qemu");
const say = (s = "") => console.log(s);
const step = (s: string) => say(`\n== ${s}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const stop = (why: string): never => {
  say(`\nSTOPPED: ${why}`);
  process.exit(1);
};
const save = (part: object) => fs.writeFileSync(OUT, JSON.stringify({ ...(fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : {}), ...part }, null, 2) + "\n");

/** The phone's USB port, waiting for the cable if it has to. ORAK_PORT names one when there are several. */
async function port(): Promise<string> {
  if (process.env.ORAK_PORT) return process.env.ORAK_PORT;
  for (let said = false; ; await sleep(700)) {
    const all = fs.readdirSync("/dev").filter((f) => /^(cu\.(usbserial|wchusbserial|SLAB_USBtoUART)|ttyUSB)/.test(f)).map((f) => "/dev/" + f);
    if (all.length === 1) return all[0];
    if (all.length > 1) stop(`${all.length} USB serial ports are open (${all.join(", ")}). Unplug the others, or run ORAK_PORT=<the phone's> pnpm phone.`);
    if (!said) say("Plug the phone into this computer, with a cable that carries data. Waiting...");
    said = true;
  }
}

/** The line to the phone. socket://host:port is Espressif QEMU standing in for it, which is how this script is tested. */
const open = (p: string) => (p.startsWith("socket://") ? new TcpTransport(new URL(p).hostname, Number(new URL(p).port)) : new SerialTransport(p)).open();

export function esptool(): string {
  if (process.env.ORAK_ESPTOOL) return process.env.ORAK_ESPTOOL; // another copy of it, 5.x
  let base = "";
  try {
    base = execFileSync("arduino-cli", ["config", "get", "directories.data"], { encoding: "utf8" }).trim();
  } catch {
    stop("Setup required: arduino-cli (brew install arduino-cli), then arduino-cli core install esp32:esp32@3.3.10");
  }
  const dir = path.join(base, "packages/esp32/tools/esptool_py"), v = fs.existsSync(dir) ? fs.readdirSync(dir).filter((d) => /^\d/.test(d)) : [];
  if (!v.length) stop("Setup required: arduino-cli core install esp32:esp32@3.3.10 (it brings esptool)");
  return path.join(dir, v.sort().at(-1)!, "esptool");
}

// A cable that drops a byte now and then breaks one long read or write every time: on the first phone, 4 MB in one go failed at 460800 and
// at 115200, and pieces of 128 KB at 230400, with a reset before each, all got through: 10 minutes, 6 of them done again. esptool checks each
// one against the chip's own MD5. Between two pieces the phone waits in its boot loader, so that nothing half written ever starts.
const PIECE = 128 * 1024, BAUDS = ["230400", "230400", "115200", "57600"], TRIES = 8;
/** Runs esptool, up to eight times. `last`: the phone starts again after it. `half`: what a phone is left as when even that doesn't help. */
function esp(p: string, cmd: string[], last = true, half = ""): string {
  const tool = esptool();
  for (let k = 0; k < TRIES; k++) {
    if (k) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000);
    const how = ["--chip", "esp32", "--port", p, "--baud", BAUDS[Math.min(k, BAUDS.length - 1)], "--before", "default-reset", "--after", last ? "hard-reset" : "no-reset"];
    const r = spawnSync(tool, [...how, ...cmd], { encoding: "utf8", maxBuffer: 1 << 26, timeout: 120_000 });
    if (r.status === 0 || (cmd[0] === "verify-flash" && /Verification failed\.\s*$/.test(`${r.stdout}${r.stderr}`))) return r.stdout ?? ""; // that one ran, and found a difference
    say(`   ${(r.stderr || r.stdout || "it took too long").trim().split("\n").at(-1)!.slice(0, 120)} Again${k < 2 ? "" : ", slower"}.`);
  }
  return stop(`the phone didn't answer. Hold its BOOT button, tap RST, let go of BOOT, and run the same command again. If it still doesn't, try another cable.${half}`);
}
/** Where the pieces of this many bytes begin. */
const cuts = (n: number) => Array.from({ length: Math.ceil(n / PIECE) }, (_, i) => i * PIECE);
/** A folder of its own for the pieces, gone at the end, also when the script stops: they can hold old keys. */
function pieces<T>(does: (file: (at: number) => string) => T): T {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "orak-flash-")), clean = () => fs.rmSync(dir, { recursive: true, force: true });
  process.once("exit", clean);
  try {
    return does((at) => path.join(dir, `${at.toString(16)}.bin`));
  } finally {
    clean();
    process.off("exit", clean);
  }
}
const quarter = (i: number, of: number) => of > 7 && Math.floor((4 * (i + 1)) / of) > Math.floor((4 * i) / of) && say(`   ${25 * Math.floor((4 * (i + 1)) / of)}%`);
/** What the phone's flash holds, from `at`. */
export function readFlash(p: string, at: number, n: number, last = true): Buffer {
  return pieces((file) => Buffer.concat(cuts(n).map((c, i, all) => {
    const f = file(at + c), size = Math.min(PIECE, n - c);
    esp(p, ["read-flash", String(at + c), String(size), f], last && i === all.length - 1);
    const b = fs.readFileSync(f);
    if (b.length !== size) stop(`esptool gave ${b.length} bytes at ${at + c}, not ${size}. Nothing was changed.`);
    quarter(i, all.length);
    return b;
  })));
}
/** Where the phone's flash isn't these bytes, piece by piece, by the chip's own MD5 of each. It writes nothing, and none of it comes over the cable. */
export function differs(p: string, want: Uint8Array, last = true): number[] {
  const at = cuts(want.length);
  const said = pieces((file) => {
    for (const a of at) fs.writeFileSync(file(a), want.subarray(a, a + PIECE), { mode: 0o600 });
    return esp(p, ["verify-flash", ...at.flatMap((a) => [String(a), file(a)])], last);
  });
  const each = [...said.matchAll(/^Verification (successful|failed) \(/gm)].map((m) => m[1] === "successful");
  if (each.length !== at.length) stop(`esptool compared ${each.length} of ${at.length} pieces. Nothing was changed.`);
  return at.filter((_, i) => !each[i]);
}
/** Writes these parts, and nothing between them. */
export function writeFlash(p: string, parts: { at: number; bytes: Uint8Array }[], last = true) {
  const todo = parts.flatMap((x) => cuts(x.bytes.length).map((c) => ({ at: x.at + c, bytes: x.bytes.subarray(c, c + PIECE) })));
  pieces((file) => todo.forEach((x, i) => {
    fs.writeFileSync(file(x.at), x.bytes);
    esp(p, ["write-flash", String(x.at), file(x.at)], last && i === todo.length - 1, i ? " Its firmware is half written: it starts again once the same command gets to its end." : "");
    quarter(i, todo.length);
  }));
}

/** Which firmware an image holds, by words only it has (every Arduino build carries the same name in its header). */
export function named(b: Buffer): string | undefined {
  return ([["orak-xlm", "Orak Stellar"], ["ORAK-STELLAR-GATE", "Orak Stellar's timing image"], ["Orak Solana", "Orak Solana"], ["Orak X Layer", "Orak for X Layer"], ["orak-console", "Orak for X Layer"]] as const).find(([word]) => b.includes(word))?.[1];
}
const copies = () => (fs.existsSync(BACKUPS) ? fs.readdirSync(BACKUPS).filter((f) => f.endsWith(".bin")).sort().map((f) => path.join(BACKUPS, f)) : []);
/** The newest saved copy that isn't one of ours: what the phone ran before. */
const before = () => copies().reverse().find((f) => fs.statSync(f).size === SIZE && !ours(named(fs.readFileSync(f))));

async function saveCopy() {
  step("Save what is on the phone now (about 10 minutes, or one when an earlier copy still fits)");
  const p = await port();
  if (!/Detected flash size: 4MB/i.test(esp(p, ["flash-id"], false))) esp(p, ["flash-id"]), stop("this isn't a 4 MB ESP32, so it isn't the Orak phone. Nothing was changed.");
  const older = before(), now = older ? fs.readFileSync(older) : readFlash(p, 0, SIZE, false);
  let left = differs(p, now, false);
  if (older && !left.length) {
    esp(p, ["flash-id"]); // the phone starts again
    return say(`${older} is still exactly what is on the phone, by the chip's own checksums. No new copy is needed.`);
  }
  if (older) say(`${left.length} of ${cuts(SIZE).length} pieces are not as in ${older}. Reading those.`);
  for (let k = 0; left.length && k < 3; k++) {
    for (const at of left) readFlash(p, at, PIECE, false).copy(now, at);
    left = differs(p, now, false);
  }
  esp(p, ["flash-id"]);
  if (left.length) stop("the phone never gave the same bytes twice. Try another cable. Nothing was changed.");
  const was = named(now);
  if (ours(was)) return say(older ? `The phone already runs ${was}. Keeping the older copy, ${older}.` : `The phone already runs ${was}, and there is no copy of what it ran before.`); // it may hold keys of ours, and those aren't left lying around in a file
  fs.mkdirSync(BACKUPS, { recursive: true, mode: 0o700 });
  const file = path.join(BACKUPS, `orak-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.bin`);
  fs.writeFileSync(file, now, { mode: 0o600, flag: "wx" });
  say(`Saved, and compared with the chip's own checksums: ${file}\nIt holds ${was ?? "a firmware this script doesn't know"} and everything that phone had stored, its old wallet too. Keep it private.`);
}

/** Only a person says yes, or `--yes` for them. */
async function yes(question: string) {
  if (args.includes("--yes")) return true;
  if (!process.stdin.isTTY) return false;
  const ask = readline.createInterface({ input: process.stdin, output: process.stdout });
  const got = await ask.question(`${question} Type yes: `);
  ask.close();
  return got.trim().toLowerCase() === "yes";
}

const needCopy = () => before() ?? stop("there is no saved copy yet, so this would lose what is on the phone. Run `pnpm phone save` first.");

/** Writes a firmware, and leaves what the phone has stored where it is (packages/sdk/src/flash.ts says when it can't). */
async function put(p: string, image: string) {
  const file = needCopy(), leave = (why: string): never => (esp(p, ["flash-id"]), stop(why)); // the phone starts again, as it was
  let plan: ReturnType<typeof install>;
  try {
    plan = install((at, n) => readFlash(p, at, n, false), fs.readFileSync(image), fs.readFileSync(file));
  } catch (e) {
    return leave(`${(e as Error).message}.${/copy/.test((e as Error).message) ? " Run `pnpm phone save` first." : ""}`);
  }
  if (plan.over) {
    say(`\nThis phone keeps files where Orak Stellar keeps its keys: in its "${plan.over.name}" area, ${plan.over.size / 1024} KB. 8 KB of that will be cleared.\nAll of it is in ${file}, and \`pnpm phone back\` puts it back.`);
    if (!(await yes("Go on?"))) return leave("nobody said yes. Nothing was changed.");
  }
  writeFlash(p, plan.parts);
  return plan;
}

async function time() {
  step("Measure signing on the phone's own chip (about 5 minutes, hands off)");
  needCopy();
  const image = path.join(REPO, "firmware-spike/build/ml-dsa-65/mldsa_spike.ino.merged.bin"), log = path.join(REPO, "firmware-spike/reports/device-ml-dsa-65.log");
  say("Building the timing image.");
  const built = spawnSync(path.join(REPO, "firmware-spike/build.sh"), ["65"], { encoding: "utf8", env: { ...process.env, ORAK_GATE_RUNS: "500" }, maxBuffer: 1 << 26 });
  if (built.status !== 0) stop(`the build failed, and the phone wasn't touched:\n${(built.stderr + built.stdout).trim().split("\n").slice(-8).join("\n")}`);
  const p = await port();
  await put(p, image);
  const t = await open(p), lines: string[] = [];
  t.on("line", (l) => lines.push(l));
  if (t instanceof SerialTransport) await t.restart();
  let done = 0, hint = false;
  for (const t0 = Date.now(); !lines.some((l) => /^GATE (DONE|FAIL)|Guru Meditation|abort\(\)/.test(l)) && Date.now() - t0 < 15 * 60_000; await sleep(500)) {
    const n = lines.filter((l) => l.startsWith("GATE sign i=")).length;
    if (Math.floor(n / 100) > done) say(`   ${(done = Math.floor(n / 100)) * 100} of 500`);
    if (!hint && !lines.length && Date.now() - t0 > 12_000) (hint = true), say("Nothing from the phone yet: press its RST button once.");
  }
  await t.close();
  fs.mkdirSync(path.dirname(log), { recursive: true });
  const text = lines.join("\n") + "\n", got = readGate(text), hex = (n: string) => Uint8Array.from(Buffer.from(new RegExp(`^GATE ${n}_hex ([0-9a-f]+)$`, "m").exec(text)?.[1] ?? "", "hex"));
  fs.writeFileSync(log, text);
  if (!got) return stop(`the phone didn't finish its 500 signatures. What it said is in ${log}.`);
  // its last signature, against somebody else's ML-DSA-65
  if (!ml_dsa65.verify(hex("sig_ctx"), hex("msg"), hex("pk"), { context: hex("ctx") })) stop(`its signature is wrong. What it said is in ${log}.`);
  say(`\nSigning: ${got.p50} ms half the time, ${got.p99} ms or less 99 times in 100, ${got.max} ms at worst (${got.runs} signatures, and the last one checks out).`);
  if (p.startsWith("socket:")) return say("That was QEMU, not the phone, so nothing was recorded.");
  save({ sign: { ...got, at: new Date().toISOString(), chip: "HW-951 ESP32-WROOM-32, 240 MHz" } });
}
/** The timing image's summary lines. */
export function readGate(t: string) {
  const ms = /GATE sign_ms runs=(\d+) min=([\d.]+) p50=([\d.]+) p90=([\d.]+) p99=([\d.]+) max=([\d.]+)/.exec(t), st = /GATE stack size=(\d+) unused_min=\d+ used_max=(\d+)/.exec(t);
  if (!ms || !/GATE DONE ok/.test(t)) return null;
  const heap = [...t.matchAll(/GATE heap at=\S+ free=\d+ largest=\d+ min_ever=(\d+)/g)].map((m) => +m[1]);
  return { runs: +ms[1], min: +ms[2], p50: +ms[3], p90: +ms[4], p99: +ms[5], max: +ms[6], stackUsed: st ? +st[2] : undefined, heapLowest: heap.length ? Math.min(...heap) : undefined };
}

function build() {
  if (process.env.ORAK_IMAGE) return;
  const src = ["firmware/orak_stellar", "firmware/lv_conf.h"].map((f) => path.join(REPO, f));
  const newest = Number(execFileSync("find", [...src, "-type", "f", "-exec", "stat", process.platform === "darwin" ? "-f%m" : "-c%Y", "{}", "+"], { encoding: "utf8", maxBuffer: 1 << 26 }).split("\n").reduce((a, b) => Math.max(a, Number(b) || 0), 0));
  if (fs.existsSync(IMAGE) && fs.statSync(IMAGE).mtimeMs / 1000 > newest) return;
  say("Building the phone's image first (a few minutes).");
  if (spawnSync(path.join(REPO, "firmware/tools/build.sh"), ["device"], { stdio: "inherit" }).status !== 0) stop("the build failed; the lines above say why. The phone wasn't touched.");
}

async function flash() {
  step("Put Orak Stellar on the phone (about 3 minutes)");
  needCopy();
  build();
  const { was, over } = await put(await port(), IMAGE), rest = `What the phone had stored before is still on it, ${over ? "all but those 8 KB" : "untouched"}.`;
  say(was === "ours" ? "Updated. Its keys, its PIN and its setup are as they were." : `Orak Stellar is on the phone. It starts without keys.${was === "other" ? ` ${rest}` : ""}`);
}

async function back() {
  step("Put the old firmware back (about 10 minutes)");
  const file = needCopy(), copy = fs.readFileSync(file), was = named(copy), all = cuts(SIZE).length;
  say(`From ${file}${was ? `: ${was}` : ""}.`);
  const p = await port();
  let left = differs(p, copy, false);
  for (let k = 0; left.length && k < 3; k++) {
    say(`${left.length} of ${all} pieces are not as in the copy. Writing those.`);
    writeFlash(p, left.map((at) => ({ at, bytes: copy.subarray(at, at + PIECE) })), false);
    left = differs(p, copy, false);
  }
  if (left.length) stop(`${left.length} of ${all} pieces are still not as in the copy, and the phone wasn't started. Run \`pnpm phone back\` again, with another cable if you can.`);
  esp(p, ["flash-id"]);
  say(`All ${all} pieces are as in the copy, by the chip's own checksums: the phone is exactly as it was, with its old wallet, PIN and settings.`);
}

/** A payment nobody sends, from an account that doesn't exist: the bytes the network would have the Orak sign. */
function madeUp(n: number) {
  const h = (s: string) => crypto.createHash("sha256").update(`orak phone check ${s}`).digest();
  const from = StrKey.encodeContract(h("from")), to = StrKey.encodeEd25519PublicKey(h(`to ${n}`));
  const invocation = new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
      new xdr.InvokeContractArgs({ contractAddress: new Address(TESTNET.xlmSac).toScAddress(), functionName: "transfer", args: [addr(from), addr(to), i128(BigInt(n) * 10_000_000n + 5_000_000n)] }),
    ),
    subInvocations: [],
  });
  return xdr.HashIdPreimage.envelopeTypeSorobanAuthorizationWithAddress(
    new xdr.HashIdPreimageSorobanAuthorizationWithAddress({ networkId: hash(Buffer.from(TESTNET.passphrase)), nonce: BigInt(n), signatureExpirationLedger: 1, address: new Address(from).toScAddress(), invocation }),
  ).toXdr() as Uint8Array;
}

/** The Orak that is plugged in, or a fresh one in QEMU, with keys on it. `press` stands in for the person, in QEMU only. */
async function holding() {
  let q: QemuOrak | undefined, link: OrakLink;
  if (qemu) {
    q = await startQemuOrak("phone-check", 7471, { fresh: true });
    link = q.link;
  } else {
    link = new OrakLink(await open(await port()));
    say('On the phone, if it shows arrows: tap the tip of each. If it says "KEYPAD SETUP": tap "Later", its screen does everything.');
  }
  // the chip says so on this same line when it crashes, or when its watchdog restarts it
  link.transport.on("line", (l: string) => /Guru Meditation|^abort\(\)|Stack smashing/.test(l) && stop(`${qemu ? "QEMU" : "the phone"} restarted by itself: "${l.trim().slice(0, 140)}". Its keys are safe, but this must not happen: keep this line.`));
  const press = async (o: Record<string, unknown>) => {
    if (!qemu) return;
    await sleep(900);
    link.send(o);
  };
  let hello: Awaited<ReturnType<OrakLink["getHello"]>> | undefined;
  for (const t0 = Date.now(); !hello; ) {
    hello = await link.getHello(3000).catch(() => undefined);
    if (!hello && Date.now() - t0 > 15 * 60_000) stop("the phone never answered. If its screen is dark, press RST and run the same command again.");
  }
  while (hello.locked) {
    say("It is locked. Type your PIN on it.");
    await link.wait((m) => m.t === "unlocked" || m.t === "wiped", 15 * 60_000, "the PIN").then((m) => m.t === "wiped" && stop("ten wrong PINs: its keys are erased. The 24 words bring them back."));
    hello = await link.getHello();
  }
  if (hello.signer !== (qemu ? "qemu" : "device")) stop(`this says it is "${hello.signer}", not ${qemu ? "QEMU" : "the phone"}.`);
  say(`It answered: ${hello.fw}, on ${hello.board}.`);
  if (!hello.has_keys) {
    say("\n1. Make keys. The phone shows 24 words: they're for this test, no need to write them.\n   HOLD the gold button on its screen for a second.");
    // Two hours, or ORAK_WAIT_MINUTES: a person writes 24 words down here. "busy" means our own question from an earlier start is still on its screen, so listen on.
    const made = link.wait((m) => m.t === "new_keys" || (m.t === "error" && !/another request/.test(m.error)), Number(process.env.ORAK_WAIT_MINUTES ?? 120) * 60_000, "new keys");
    link.send({ t: "new_keys" });
    await press({ t: "touch", ...PANEL.hold, ms: PANEL.holdMs });
    const m = await made;
    if (m.t === "error") stop(`it said: ${m.error}`);
  }
  const keys = await link.keys();
  say(`   Its keys: ${keys.address.slice(0, 6)}…${keys.address.slice(-4)} and ${keys.pqFingerprint}.`);
  return { q, link, press, hello, keys, done: () => (q ? q.stop() : link.close()) };
}

async function check() {
  step(qemu ? "Check the firmware in Espressif QEMU (NOT the phone; it presses for you)" : "Check the phone in your hand (5 minutes). No network: nothing is sent");
  const { link, press, hello, keys, done } = await holding(), ms: number[] = [], pad = qemu || args.includes("--keypad"); // QEMU presses both ways
  const ask = async (n: number, words: string, does: Record<string, unknown>, sign: boolean) => {
    say(`\n${n}. The phone shows "Send ${n}.5 XLM". ${words}`);
    const pre = madeUp(n);
    const { id, review } = await link.request(pre);
    if (review.title !== `Send ${n}.5 XLM`) stop(`it read "${review.title}" instead.`);
    const outcome = link.outcome(id, 15 * 60_000).then((s) => s, (e: Error) => e);
    await press(does);
    const s = await outcome;
    if (!sign) {
      if (!(s instanceof Error)) stop("it signed, and it should have rejected.");
      return say("   Rejected, and nothing was signed.");
    }
    if (s instanceof Error) return stop(`it said: ${s.message}`);
    verifyOrak(keys, payloadOf(pre), s);
    ms.push(s.signMs);
    say(`   Signed in ${s.signMs} ms, and both signatures are right.`);
  };
  await ask(2, 'HOLD "Hold to sign" on its screen.', { t: "touch", ...PANEL.hold, ms: PANEL.holdMs }, true);
  await ask(3, pad ? "HOLD the # key on its keypad." : "HOLD it once more, on its screen.", { t: "key", k: "#", ms: 1600 }, true);
  await ask(4, pad ? "PRESS the * key on its keypad." : 'TAP "Reject" on its screen.', { t: "key", k: "*", ms: 120 }, false);
  await ask(5, pad ? "HOLD the # key once more." : "HOLD it one last time.", { t: "key", k: "#", ms: 1600 }, true);
  const stats = link.log.map((l) => l.line).filter((l) => l.startsWith('{"t":"stats"')).map((l) => JSON.parse(l)).at(-1);
  await done();
  if (qemu) return say("\nPASS in Espressif QEMU. That says nothing about the phone.");
  save({ check: { passed: true, fw: hello.fw, board: hello.board, touch: true, keypad: pad, rejects: true, signMs: ms, heapLowest: stats?.heap_min, at: new Date().toISOString() } });
  say(`\nPASS: its screen, its touch${pad ? ", its # and * keys" : ""} and both signatures work.`);
}

/** The account it opened for this phone, and the throwaway test key that pays its fees. The bridge reads it. */
const ACCOUNT = path.join(REPO, ".demo/phone.json");
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const ALICE = () => JSON.parse(fs.readFileSync(path.join(REPO, "demos/results/2-address-swap.json"), "utf8")).steps[1].device[0].review.to as string;

async function pay() {
  step(qemu ? "Open a testnet account for the firmware in QEMU (NOT the phone), and pay from it" : "Open an account for this phone on testnet, and pay from it (2 minutes). Test money");
  const { q, link, press, keys, done } = await holding();
  const s = server(), was = !qemu && fs.existsSync(ACCOUNT) ? JSON.parse(fs.readFileSync(ACCOUNT, "utf8")) : null;
  const payer = was ? Keypair.fromSecret(was.payer) : Keypair.random();
  const fee: FeeWatch = { show: () => {}, ask: async (xlm) => (say(`   The network asks ${xlm.toFixed(0)} test XLM for this one.`), true), topUp: (on) => on && say("   Getting more test XLM.") };
  let account: string | undefined = was?.ed === hex(keys.ed) ? was.account : undefined, opened: TxRecord | undefined;
  if (!account) {
    say("   Opening its account.");
    if (!was) await friendbot(payer.publicKey());
    const { wasmHash } = await uploadWasm(s, payer, fs.readFileSync(path.join(REPO, "apps/web/public/orak/orak_account_v2.wasm")));
    const d = await deployContract(s, payer, wasmHash, [vec([orakVal(keys)]), u32(1), none(), addr(TESTNET.xlmSac), i128(50n * STROOPS), u64(60)], crypto.randomBytes(32), fee);
    await friendbot(d.contractId);
    (account = d.contractId), (opened = d.tx);
    if (!qemu) fs.mkdirSync(path.dirname(ACCOUNT), { recursive: true, mode: 0o700 }), fs.writeFileSync(ACCOUNT, JSON.stringify({ account, payer: payer.secret(), address: keys.address, ed: hex(keys.ed) }), { mode: 0o600 });
    say(`   Opened: ${opened.explorer}`);
  }
  say('\n   The phone shows "Send 1 XLM". HOLD "Hold to sign" on its screen.');
  let signMs = 0;
  const out = await invokeAuthorized(s, {
    payer, account, fee, contract: TESTNET.xlmSac, fn: "transfer", args: [addr(account), addr(ALICE()), i128(STROOPS)],
    sign: orakSigner([{ slot: 0, link, keys, claim: { to: ALICE(), amount: "1", label: "Alice" }, qemuAction: "manual", waitMs: 9 * 60_000, onReview: () => press({ t: "key", k: "#", ms: 1600 }), onSigned: (x) => void (signMs = x.signMs) }]),
  });
  await done();
  if (out.tx?.status !== "SUCCESS" || !out.tx.horizonChecked?.successful) return stop(`the payment didn't land: ${out.tx?.explorer ?? out.simulation.error}`);
  say(`   Landed: ${out.tx.explorer}`);
  if (qemu) return say(`\nPASS in Espressif QEMU (pid ${q!.pid}). That says nothing about the phone.`);
  const tx = (t: TxRecord) => ({ hash: t.hash, explorer: t.explorer, feeCharged: t.feeCharged });
  save({ pay: { account, ...(opened && { opened: tx(opened) }), paid: tx(out.tx), signMs, at: new Date().toISOString() } });
  say("\nPASS: money moved on Stellar testnet because this phone signed.");
}

const steps: Record<string, () => Promise<void>> = { save: saveCopy, time, flash, check, pay, back };
if (process.argv[1]?.endsWith("phone.ts")) {
  const what = args.find((a) => !a.startsWith("-"));
  if (what && !steps[what]) stop(`there is no "${what}". Use save, time, flash, check, pay or back, or nothing for all of it.`);
  if (what) await steps[what]();
  else {
    await saveCopy();
    await time(); // first: it has its own image, and Orak Stellar goes on after it
    await flash();
    await check();
    await pay();
    say("\nAll done. The numbers are in demos/results/phone.json.\nTo use it from the app: `pnpm bridge`, then http://localhost:7457/start\nTo go back to the old firmware: `pnpm phone back`");
  }
  process.exit(0);
}

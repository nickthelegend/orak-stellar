// Two Oraks to test: "host" is firmware/test's native build, "wasm" is the software Orak the site serves, driven by a finger
// and its keys on a virtual clock. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Address, StrKey, hash, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { afterEach } from "vitest";
import { OrakLink, PANEL, ProcessTransport, REPO, SoftwareOrak, TESTNET, memoryFlash, packFlash, unpackFlash } from "../src/index.js";
import { typeAll } from "./backup-words.js";

export const HOST = path.join(REPO, "firmware/test/build/orak-host");
// A public test vector: BIP39's all-"abandon" phrase.
export const ABANDON = [...Array(23).fill("abandon"), "art"].join(" ");

export const enc = new TextEncoder();
export const WASM = process.env.ORAK_WASM ?? path.join(REPO, "apps/web/public/orak/orak.wasm");
export const links: OrakLink[] = [];

/** What a site asks an Orak to sign: an authorization for a call, as the bytes that are hashed. */
export const XLM: string = TESTNET.xlmSac;

export function transferInvocation(from: string, to: string, stroops: bigint, token = XLM) {
  return new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
      new xdr.InvokeContractArgs({
        contractAddress: new Address(token).toScAddress(),
        functionName: "transfer",
        args: [new Address(from).toScVal(), new Address(to).toScVal(), nativeToScVal(stroops, { type: "i128" })],
      }),
    ),
    subInvocations: [],
  });
}
export const ACCOUNT = StrKey.encodeContract(Buffer.alloc(32, 7));
export function preimage(inv: xdr.SorobanAuthorizedInvocation, withAddress = true) {
  const networkId = hash(Buffer.from(TESTNET.passphrase));
  const p = withAddress
    ? xdr.HashIdPreimage.envelopeTypeSorobanAuthorizationWithAddress(
        new xdr.HashIdPreimageSorobanAuthorizationWithAddress({
          networkId,
          nonce: 42n,
          signatureExpirationLedger: 6_300_000,
          address: new Address(ACCOUNT).toScAddress(),
          invocation: inv,
        }),
      )
    : xdr.HashIdPreimage.envelopeTypeSorobanAuthorization(
        new xdr.HashIdPreimageSorobanAuthorization({ networkId, nonce: 42n, signatureExpirationLedger: 6_300_000, invocation: inv }),
      );
  return p.toXdr() as Uint8Array;
}

/** The software Orak on a virtual clock: 16 ms a tick, so a 1.2 s hold takes no real time. */
export async function wasmOrak(flash = memoryFlash()) {
  let clock = 1000;
  const o = await SoftwareOrak.start(fs.readFileSync(WASM), { flash, now: () => clock });
  const run = (ms: number) => {
    for (let t = 0; t < ms; t += 16) {
      clock += 16;
      o.tick();
    }
  };
  const press = (at: { x: number; y: number }, ms: number) => {
    run(200);
    o.touch(at.x, at.y, true);
    run(ms);
    o.touch(at.x, at.y, false);
    run(400);
  };
  run(200);
  return { o, run, press };
}

export interface Hands {
  link: OrakLink;
  approve(): void;
  reject(wide?: boolean): void;
  det(): void;
  key(k: string): void;
  /** `#` held until the ring is full */
  hold(): void;
  /** "I have my 24 words" */
  enter(): void;
  /** the PIN's menu */
  menu(): void;
  tap?(at: { x: number; y: number }): void;
  /** time passes with nobody touching it */
  idle?(ms: number): void;
  /** every byte that is kept */
  flash(): Uint8Array;
  /** and its two sectors, as they are on the chip */
  sectors(): Uint8Array;
  /** its power goes, and it starts again with what the flash has; `dropped`: its chip says the voltage had fallen (host only) */
  again(dropped?: boolean): Promise<Hands>;
  /** the same, and it can't tell whether older firmware left keys somewhere (host only) */
  hidden?(): Promise<Hands>;
  /** the same, and it has no memory left to work out its keys (host only) */
  full?(): Promise<Hands>;
  /** the same, and the plug was pulled in the middle of its last try: nothing says what came of that one */
  cut(): Promise<Hands>;
}
/** What a power cut during the last try leaves: "tried", and nothing after it. test_vault.c gets there with real cuts. */
function unanswered(flash: Uint8Array) {
  const b = Buffer.from(flash), heads = [0, 4096].filter((a) => b.toString("latin1", a, a + 4) === "OVK1");
  const s = heads.sort((x, y) => b.readUInt32LE(y + 4) - b.readUInt32LE(x + 4))[0];
  let last = -1;
  for (let at = s + 0x200; at < s + 4096; at += 8) if (b.readUInt32LE(at) !== 0xffffffff) last = at;
  if (last < 0) throw new Error("no try in the log");
  b.writeUInt32LE(0xffffffff, last + 4);
  return Uint8Array.from(b);
}
/** An Orak with this in its flash: nothing, or 32 bytes from firmware that had no vault. */
export async function blank(build: string, had: Uint8Array | null = null): Promise<Hands> {
  if (build === "wasm") return software(memoryFlash(had));
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "orak-host-")), "flash.bin");
  if (had) fs.writeFileSync(file, had);
  return host(file);
}
async function software(flash: ReturnType<typeof memoryFlash>): Promise<Hands> {
  const { o, run, press } = await wasmOrak(flash);
  const link = new OrakLink(o);
  links.push(link);
  await link.getHello(5000);
  const key = (k: string) => (o.key(k, true), o.key(k, false), run(32));
  return {
    link,
    key,
    enter: () => key("#"),
    menu: () => press({ x: 160, y: 450 }, 60),
    idle: run,
    flash: () => flash.load() ?? new Uint8Array(0),
    sectors: () => unpackFlash(flash.load()),
    again: () => software(memoryFlash(flash.load()?.slice())),
    cut: () => software(memoryFlash(packFlash(unanswered(unpackFlash(flash.load()))))),
    hold: () => (o.key("#", true), run(1300), o.key("#", false), run(400)),
    tap: (at) => press(at, 60),
    approve: () => press(PANEL.hold, PANEL.holdMs),
    reject: (wide) => press(wide ? PANEL.rejectWide : PANEL.reject, 120),
    det: () => o.deterministic(true),
  };
}
async function host(file: string, env: Record<string, string> = {}): Promise<Hands> {
  const t = new ProcessTransport(HOST, { ORAK_HOST_FLASH: file, ...env });
  const link = new OrakLink(t);
  links.push(link);
  await link.getHello(5000);
  const say = (what: string) => () => t.write(what);
  return {
    link, key: (k) => t.write(`!k ${k}`), enter: say("!enter"), menu: say("!menu"), approve: say("!approve"), reject: say("!reject"), det: say("!det"),
    flash: () => fs.readFileSync(file),
    sectors: () => fs.readFileSync(file),
    again: async (dropped) => (await link.close(), host(file, dropped ? { ORAK_HOST_DROPPED: "1" } : {})),
    cut: async () => (await link.close(), fs.writeFileSync(file, unanswered(fs.readFileSync(file))), host(file)),
    hold: say("!approve"),
    hidden: async () => (await link.close(), host(file, { ORAK_HOST_HIDDEN: "1" })),
    full: async () => (await link.close(), host(file, { ORAK_HOST_FULL: "1" })),
  };
}
/** An Orak that starts with exactly these two sectors. */
export async function withFlash(build: string, flash: Uint8Array): Promise<Hands> {
  if (build === "wasm") return software(memoryFlash(packFlash(flash)));
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "orak-host-")), "flash.bin");
  fs.writeFileSync(file, flash);
  return host(file);
}
export async function deviceOf(build: string, words = ABANDON) {
  const h = await blank(build);
  const done = h.link.wait((m) => m.t === "restored", 20000, "restore");
  if (build === "wasm") { // it takes no words from the page, so they are typed
    h.enter();
    for (const k of typeAll(words)) h.key(k);
  } else await h.link.restore(words);
  h.approve();
  await done;
  return { ...h, keys: await h.link.keys() };
}
afterEach(async () => {
  for (const l of links.splice(0)) await l.close();
});

// Two Oraks to test: "host" is firmware/test's native build, "wasm" is the software Orak the site serves, driven by a finger
// and its keys on a virtual clock. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach } from "vitest";
import { OrakLink, PANEL, ProcessTransport, REPO, SoftwareOrak, memoryFlash } from "../src/index.js";
import { typeAll } from "./backup-words.js";

export const HOST = path.join(REPO, "firmware/test/build/orak-host");
// A public test vector: BIP39's all-"abandon" phrase.
export const ABANDON = [...Array(23).fill("abandon"), "art"].join(" ");

export const enc = new TextEncoder();
export const WASM = process.env.ORAK_WASM ?? path.join(REPO, "apps/web/public/orak/orak.wasm");
export const links: OrakLink[] = [];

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
  /** "I have my 24 words" */
  enter(): void;
  /** the PIN's menu */
  menu(): void;
  tap?(at: { x: number; y: number }): void;
  /** time passes with nobody touching it */
  idle?(ms: number): void;
  /** every byte of its flash */
  flash(): Uint8Array;
  /** its power goes, and it starts again with what the flash has */
  again(): Promise<Hands>;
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
    again: () => software(memoryFlash(flash.load()?.slice())),
    tap: (at) => press(at, 60),
    approve: () => press(PANEL.hold, PANEL.holdMs),
    reject: (wide) => press(wide ? PANEL.rejectWide : PANEL.reject, 120),
    det: () => o.deterministic(true),
  };
}
async function host(file: string): Promise<Hands> {
  const t = new ProcessTransport(HOST, { ORAK_HOST_FLASH: file });
  const link = new OrakLink(t);
  links.push(link);
  await link.getHello(5000);
  const say = (what: string) => () => t.write(what);
  return {
    link, key: (k) => t.write(`!k ${k}`), enter: say("!enter"), menu: say("!menu"), approve: say("!approve"), reject: say("!reject"), det: say("!det"),
    flash: () => fs.readFileSync(file),
    again: async () => (await link.close(), host(file)),
  };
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

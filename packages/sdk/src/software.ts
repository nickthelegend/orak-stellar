// The software Orak: firmware/web/orak_web.c, the firmware's own device logic and screens compiled to WebAssembly. It is
// a Transport like USB serial or QEMU, plus a screen to draw and a finger to press it with. For trying Orak without the
// board: its keys sit in this process's memory, so they are NOT hardware protected, and it says so on every screen.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Emitter, type Transport } from "./protocol.js";

export const PANEL_W = 320;
export const PANEL_H = 480;
export const SCREENS = ["boot", "home", "review", "signing", "signed", "rejected", "refused", "restore", "words", "no_keys", "entry", "pin", "pin_menu", "wiped", "pin_power"] as const;
export type ScreenName = (typeof SCREENS)[number];

/** Where the keys live: the page's storage stands in for the two flash sectors of firmware/orak_stellar/src/core/vault.h. */
export interface Flash {
  /** what save() was last given. 32 bytes: keys as they were kept before there was a vault, which take them in at the start */
  load(): Uint8Array | null;
  save(saved: Uint8Array): void;
}
export const memoryFlash = (saved: Uint8Array | null = null): Flash => ({
  load: () => saved,
  save: (s) => void (saved = s),
});

const SECTOR = 4096, SECTORS = 2, DAMAGED = "the saved Orak keys are damaged";
/** The sectors without their blank ends, each after its length. */
export function packFlash(flash: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let at = 0; at < flash.length; at += SECTOR) {
    let n = SECTOR;
    while (n && flash[at + n - 1] === 0xff) n--;
    out.push(n & 255, n >> 8, ...flash.subarray(at, at + n));
  }
  return Uint8Array.from(out);
}
export function unpackFlash(saved: Uint8Array | null): Uint8Array {
  const flash = new Uint8Array(SECTOR * SECTORS).fill(0xff);
  if (!saved || saved.length === 32) return flash;
  let at = 0;
  for (let s = 0; s < SECTORS; s++) {
    const n = saved[at] | (saved[at + 1] << 8);
    if (!(n <= SECTOR && at + 2 + n <= saved.length)) throw new Error(DAMAGED);
    flash.set(saved.subarray(at + 2, at + 2 + n), s * SECTOR);
    at += 2 + n;
  }
  if (at !== saved.length) throw new Error(DAMAGED);
  return flash;
}
/** What anybody who reads the storage gets: the 32 bytes the backup words stand for, or null when a PIN encrypts them. */
export function readKeys(saved: Uint8Array | null): Uint8Array | null {
  if (!saved || saved.length === 32) return saved;
  const flash = unpackFlash(saved), v = new DataView(flash.buffer);
  const at = [0, SECTOR].filter((s) => v.getUint32(s, true) === 0x314b564f).sort((a, b) => v.getUint32(b + 4, true) - v.getUint32(a + 4, true))[0];
  return at === undefined || v.getUint32(at + 8, true) & 1 ? null : flash.slice(at + 56, at + 56 + flash[at + 21]);
}

interface Exports {
  memory: WebAssembly.Memory;
  boot(): void;
  tick(): number;
  frame(): number;
  rx(): number;
  rx_cap(): number;
  line(n: number): void;
  touch(x: number, y: number, down: number): void;
  key(k: number, down: number): number;
  screen(): number;
  hold(): number;
  job_ms(): number;
  deterministic(on: number): void;
}

export interface SoftwareOptions {
  flash: Flash;
  /** milliseconds; the browser uses performance.now, the tests a virtual clock */
  now?: () => number;
}

export class SoftwareOrak extends Emitter implements Transport {
  readonly label = "software Orak (WebAssembly, not the device)";
  private constructor(private x: Exports) {
    super();
  }

  static async start(wasm: BufferSource | WebAssembly.Module, o: SoftwareOptions): Promise<SoftwareOrak> {
    let self: SoftwareOrak | undefined;
    let x!: Exports;
    const now = o.now ?? (() => performance.now());
    const mem = (p: number, n: number) => new Uint8Array(x.memory.buffer, p, n);
    const early: string[] = [];
    const old = o.flash.load(), flash = unpackFlash(old);
    const keep = () => {
      try {
        o.flash.save(packFlash(flash));
        return 1;
      } catch {
        return 0; // a page that may not store anything: the vault says so
      }
    };
    const imports = {
      orak: {
        send: (p: number, n: number) => {
          const line = new TextDecoder().decode(mem(p, n));
          if (self) self.emit("line", line);
          else early.push(line);
        },
        random: (p: number, n: number) => void globalThis.crypto.getRandomValues(mem(p, n)),
        flash_read: (at: number, p: number, n: number) => (mem(p, n).set(flash.subarray(at, at + n)), 1),
        // as on the chip: a write only clears bits, an erase sets them all
        flash_write: (at: number, p: number, n: number) => (mem(p, n).forEach((b, i) => (flash[at + i] &= b)), keep()),
        flash_erase: (at: number) => (flash.fill(0xff, at, at + SECTOR), keep()),
        flash_old: (p: number) => (old?.length === 32 ? (mem(p, 32).set(old), 1) : 0),
        now: () => now() >>> 0,
      },
    };
    const module = wasm instanceof WebAssembly.Module ? wasm : await WebAssembly.compile(wasm);
    x = (await WebAssembly.instantiate(module, imports)).exports as unknown as Exports;
    x.boot();
    self = new SoftwareOrak(x);
    for (const l of early) self.emit("line", l);
    return self;
  }

  /** One turn of the firmware's loop. True when the screen changed. */
  tick(): boolean {
    return this.x.tick() === 1;
  }
  /** The 320x480 RGBA frame buffer (a live view: copy it before the next tick). */
  frame(): Uint8ClampedArray<ArrayBuffer> {
    return new Uint8ClampedArray(this.x.memory.buffer as ArrayBuffer, this.x.frame(), PANEL_W * PANEL_H * 4);
  }
  touch(x: number, y: number, down: boolean) {
    this.x.touch(Math.round(x), Math.round(y), down ? 1 : 0);
  }
  /** One of the phone's 12 keys (0-9, `*`, `#`), down or up. False when it means nothing on this screen. */
  key(k: string, down: boolean): boolean {
    return this.x.key(k.charCodeAt(0), down ? 1 : 0) === 1;
  }
  screen(): ScreenName {
    return SCREENS[this.x.screen()];
  }
  /** How much of the 1.2 s hold is done, 0..1. */
  hold(): number {
    return this.x.hold() / 1000;
  }
  /** What the last key generation or signature took, in ms. */
  jobMs(): number {
    return this.x.job_ms();
  }
  /** Test vectors only: ML-DSA with rnd = 0. */
  deterministic(on: boolean) {
    this.x.deterministic(on ? 1 : 0);
  }
  write(line: string) {
    const b = new TextEncoder().encode(line);
    if (b.length >= this.x.rx_cap()) throw new Error("line too long for the Orak");
    new Uint8Array(this.x.memory.buffer, this.x.rx(), b.length).set(b);
    this.x.line(b.length);
  }
  async close() {
    this.emit("close");
  }
}

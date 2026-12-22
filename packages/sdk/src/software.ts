// The software Orak: firmware/web/orak_web.c, the firmware's own device logic and screens compiled to WebAssembly. It is
// a Transport like USB serial or QEMU, plus a screen to draw and a finger to press it with. For trying Orak without the
// board: its keys sit in this process's memory, so they are NOT hardware protected, and it says so on every screen.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Emitter, type Transport } from "./protocol.js";

export const PANEL_W = 320;
export const PANEL_H = 480;
export const SCREENS = ["boot", "home", "review", "signing", "signed", "rejected", "refused", "restore", "words", "no_keys", "entry"] as const;
export type ScreenName = (typeof SCREENS)[number];

/** Where the 32 bytes of entropy live: the page's storage stands in for the ESP32's flash. */
export interface Flash {
  load(): Uint8Array | null;
  save(entropy: Uint8Array): void;
}
export const memoryFlash = (entropy: Uint8Array | null = null): Flash => ({
  load: () => entropy,
  save: (e) => void (entropy = e),
});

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
    const imports = {
      orak: {
        send: (p: number, n: number) => {
          const line = new TextDecoder().decode(mem(p, n));
          if (self) self.emit("line", line);
          else early.push(line);
        },
        random: (p: number, n: number) => void globalThis.crypto.getRandomValues(mem(p, n)),
        flash_load: (p: number) => {
          const e = o.flash.load();
          if (!e) return 0;
          if (e.length !== 32) throw new Error("the saved Orak keys are damaged");
          mem(p, 32).set(e);
          return 1;
        },
        flash_save: (p: number) => o.flash.save(mem(p, 32).slice()),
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

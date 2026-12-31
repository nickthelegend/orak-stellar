#!/usr/bin/env node
// An Orak on a cable, for real on Stellar testnet: the packed extension, the ESP32 firmware in Espressif QEMU (NOT the phone), its account, and a
// shop that is paid twice. The chip's serial port stands, byte for byte, behind the browser's own SerialPort object; the list in which a person
// picks the port is Chrome's and can't be pressed from here, so it always answers with this one. The finger is injected over the wire, and the
// firmware says so. The account is a new one, its money comes from the faucet, and every payment is checked on Horizon.
//   pnpm --filter orak-stellar-extension test:cable     after firmware/tools/get-qemu.sh and firmware/tools/build.sh qemu
// SHOTS=dir saves every state. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { PANEL, signLine, startQemuOrak } from "orak-stellar-sdk";
import { ASK, SITE, asWindow, browser, button, head, opened, picture, shooter } from "./lib.mjs";

const PORT = 7487, T0 = Date.now(), done = [], paid = [], say = (m) => (done.push(m), console.log(`${((Date.now() - T0) / 1000).toFixed(1).padStart(6)}s  ok  ${m}`));
const must = (ok, what) => { if (!ok) throw new Error(what); say(what); };
const q = await startQemuOrak("extension-cable", PORT, { fresh: true });
await q.link.close(); // one program has a serial port at a time: from here on it is the extension's

/** The cable: who has the port, whether it is plugged in, and whether Chrome was told that the extension may have it. */
const wire = { plugged: true, granted: false, has: null, socket: null, pressed: 0 };
const free = (page) => wire.has === page && (wire.socket.destroy(), (wire.has = wire.socket = null));
const pull = () => {
  const page = wire.has;
  Object.assign(wire, { plugged: false, granted: false }); // the CH340 has no serial number, so Chrome forgets it
  if (page) free(page), void page.evaluate(() => globalThis.orakLost()).catch(() => {});
};
/** WIRE=file: what went over the cable and when, for looking into a run. */
const heard = (way, b) => process.env.WIRE && fs.appendFileSync(process.env.WIRE, `${((Date.now() - T0) / 1000).toFixed(2)} ${way} ${b.toString("latin1")}\n`);
const finger = async (at, ms) => {
  if (!wire.socket) throw new Error("nobody has the port");
  heard("FINGER", Buffer.from(`${at.x},${at.y} ${ms}`));
  wire.socket.write(signLine(JSON.stringify({ t: "touch", x: at.x, y: at.y, ms })) + "\n");
};
const hold = () => finger(PANEL.hold, PANEL.holdMs);
const calls = {
  async open({ page }) {
    if (!wire.plugged || wire.has) return false;
    const s = net.createConnection(PORT, "127.0.0.1");
    await new Promise((ok, no) => (s.once("connect", ok), s.once("error", no)));
    let last = Promise.resolve();
    heard("open", Buffer.from(page.url().split("/").pop().slice(0, 9)));
    s.on("data", (b) => (heard("orak", b), last = last.then(() => page.evaluate((x) => globalThis.orakHears(x), b.toString("base64"))).catch(() => {})));
    s.on("error", () => {});
    Object.assign(wire, { has: page, socket: s });
    page.once("close", () => free(page));
    return true;
  },
  write: ({ page }, b) => void (/"t":"(touch|key)"/.test(Buffer.from(b, "base64").toString("latin1")) && wire.pressed++, wire.has === page && (heard("page", Buffer.from(b, "base64")), wire.socket.write(Buffer.from(b, "base64")))),
  close: ({ page }) => void free(page),
  known: () => wire.plugged && wire.granted,
  pick: () => (wire.granted = wire.plugged),
};
/** The browser's side of it: what Chrome gives a page, no more. */
function serial() {
  let up = null, readable = null, writable = null;
  const { orakCable: ask } = globalThis;
  globalThis.orakHears = (s) => up?.enqueue(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
  globalThis.orakLost = () => (up?.error(new DOMException("The device has been lost.", "NetworkError")), (up = null));
  const port = {
    get readable() { return readable; },
    get writable() { return writable; },
    getInfo: () => ({ usbVendorId: 0x1a86, usbProductId: 0x7523 }),
    async open({ baudRate }) {
      if (baudRate !== 115200) throw new TypeError("another speed than the firmware's");
      if (!(await ask("open"))) throw new DOMException("Failed to open serial port.", "NetworkError");
      readable = new ReadableStream({ start: (c) => void (up = c), cancel: () => void (up = null) });
      writable = new WritableStream({ write: (b) => ask("write", btoa(String.fromCharCode(...b))) });
    },
    async close() { (up = readable = writable = null), await ask("close"); },
    async setSignals(s) { if (s.dataTerminalReady || s.requestToSend) throw new Error("that restarts the chip"); },
  };
  Object.defineProperty(navigator, "serial", { value: {
    addEventListener() {},
    getPorts: async () => ((await ask("known")) ? [port] : []),
    async requestPort({ filters }) {
      if (!navigator.userActivation.isActive) throw new DOMException("Must be handling a user gesture to show a permission request.", "SecurityError");
      if (!filters.some((f) => f.usbVendorId === 0x1a86)) throw new Error("this chip isn't in the list");
      if (!(await ask("pick"))) throw new DOMException("No port selected by the user.", "NotFoundError");
      return port;
    },
  } });
}

const b = await browser({ scale: Number(process.env.DSF ?? 1) }), snap = shooter("cable-");
const screen = async (name) => process.env.SHOTS && q.screenshot(path.join(process.env.SHOTS, `cable-${name}-orak.png`));
let failed;
try {
  await b.ctx.exposeBinding("orakCable", (from, what, x) => calls[what](from, x));
  await b.ctx.addInitScript(serial);
  const { home } = b;
  await home.reload();
  await head(home, /Scan it/);
  await snap("code", home);
  must(!b.manifest.permissions && b.manifest.host_permissions.length === 1, "the manifest asks for nothing new");

  pull();
  await button(home, "It’s on a cable.").click();
  await home.waitForTimeout(700);
  await head(home, /Scan it/);
  say("no port picked: it stays where it was");
  wire.plugged = true;
  await button(home, "It’s on a cable.").click();
  await head(home, /own keys/);
  await snap("keys", home);
  await button(home, "Make them on it").click();
  await head(home, /24 words/);
  await snap("words", home); // the Orak's own screen is not saved here: it shows the words
  await home.waitForTimeout(1500);
  await hold();
  await head(home, /connected/);
  await snap("open", home);
  await button(home, "Open its account").click();
  await opened(home);
  const account = await home.locator(".copy").getAttribute("title");
  say(`the ESP32 in QEMU made its keys, and its account is open: ${account}`);
  must((await home.locator(".head .chip").first().textContent()) === "Emulator", "it says that this one is an emulator");
  await home.locator(".have h1 small").waitFor({ timeout: 30_000 });
  await snap("home", home);
  must(!wire.has, "the tab has let the port go");

  const shop = await b.open(`${SITE}/shop`, 1280, 800);
  await button(shop, "Connect a wallet").click();
  let w = await b.next(() => shop.getByText("Orak", { exact: true }).last().click(), ASK);
  await asWindow(w);
  await w.locator("button.main:enabled").click();
  await button(shop, "Pay 2 XLM").waitFor();
  const ask = async (name) => {
    w = await b.next(() => button(shop, name).click(), ASK, 90_000); // the shop fills its till from the faucet before it asks
    await asWindow(w);
  };
  const landed = async (what) => {
    await head(w, "Signed.");
    await shop.locator(".shop-paid a").waitFor({ timeout: 90_000 });
    const hash = (await shop.locator(".shop-paid a").getAttribute("href")).split("/").pop();
    const [tx, ops] = await Promise.all(["", "/effects"].map((x) => fetch(`https://horizon-testnet.stellar.org/transactions/${hash}${x}`).then((r) => r.json())));
    const out = ops._embedded.records.find((e) => e.type === "contract_debited" && e.contract === account);
    must(tx.successful === true && Number(out?.amount) === 2 && !paid.includes(hash), `${what}: ${hash}`);
    paid.push(hash);
  };
  const rings = () => w.getByText("Answer on your Orak").waitFor({ timeout: 40_000 });

  await ask("Pay 2 XLM");
  await rings();
  await w.waitForTimeout(1500);
  await snap("ask", w), await screen("ask");
  await hold();
  await landed("the window finds the port by itself, a finger holds, and the shop is paid");
  await screen("signed");

  pull();
  await ask("As a transaction");
  await head(w, /Plug in/);
  await snap("plug", w);
  wire.plugged = true;
  await button(w, "Find it").click();
  await rings();
  await hold();
  await landed("pulled out and plugged in again, it is asked for once, and a whole transaction is paid");

  await ask("Pay 2 XLM");
  await rings();
  await finger(PANEL.reject, 120);
  await head(w, "Rejected.");
  say("Reject on the Orak is a no");

  await ask("Pay 2 XLM");
  await rings();
  pull();
  await head(w, /unplugged/);
  await snap("pulled", w);
  say("the cable is pulled while it asks: nothing is signed, and the window says why");
  await w.close();

  await home.bringToFront();
  await button(home, "Use another").click();
  await head(home, /Scan it/);
  wire.plugged = true;
  await button(home, "It’s on a cable.").click();
  await opened(home);
  must((await home.locator(".copy").getAttribute("title")) === account, "taken off and connected again, it has the same account without a question");
  must(!wire.pressed, "the extension never pressed anything itself");
  if (b.errors.length) throw new Error(`errors in the pages:\n${b.errors.join("\n")}`);
} catch (e) {
  failed = e;
  if (process.env.SHOTS) for (const [i, p] of b.ctx.pages().entries()) await picture(p, { path: path.join(process.env.SHOTS, `cable-failed-${i}.png`) }).catch(() => {});
}
await b.close();
await q.stop();
if (failed) console.error(`FAILED after ${done.length}: ${failed.stack}\n${b.errors.join("\n")}`), process.exit(1);
console.log(`\n${done.length} checks passed`);
process.exit(0);

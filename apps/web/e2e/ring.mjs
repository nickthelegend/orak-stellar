#!/usr/bin/env node
// Demo 12, on Stellar testnet in a real Chrome: a phone becomes the Orak of a laptop. Two browsers that share nothing but the code on the
// laptop's screen, which is read from a picture of it, as a camera would.
//   pnpm web:build && pnpm test:browser:phone     the built site as vercel.json has it, with a relay on this computer; about two minutes
//   pnpm test:browser:phone local                 the laptop on `pnpm start`'s server: its code opens the page online, for which the built site stands in
//   ORAK_WEB=https://… pnpm test:browser:phone    a copy that is hosted elsewhere, with its own relay
// Both are Chrome on this computer: how Safari on an iPhone and Chrome on an Android phone do is tried by hand.
// SHOTS=dir saves each step. Every payment is checked on Horizon. A new account, faucet money only. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import jsQR from "jsqr";
import { serve } from "../../../packages/relay/src/relay.ts";
import { chrome, cutOff, finger, hostedCopy, onTop, picked, picture } from "./lib.mjs";

const own = process.env.ORAK_WEB ? undefined : serve();
if (own) await new Promise((r) => own.listen(0, "127.0.0.1", r));
const relay = own && `http://127.0.0.1:${own.address().port}/relay`, copy = own && (await hostedCopy({ relay })), PHONE = copy?.url ?? process.env.ORAK_WEB, PORT = 7460;
const bridge = own && process.argv.includes("local") && spawn(process.execPath, ["--import", "tsx", "src/server.ts", "--web"], { cwd: fileURLToPath(new URL("../../../packages/bridge", import.meta.url)), env: { ...process.env, ORAK_BRIDGE_PORT: String(PORT), ORAK_RELAY: relay }, stdio: "inherit" });
const BASE = bridge ? `http://localhost:${PORT}` : PHONE, SHOWN = bridge ? "https://orak-stellar.vercel.app" : PHONE;
for (let i = 0; bridge && i < 100 && !(await fetch(BASE).then(() => true, () => false)); i++) await new Promise((r) => setTimeout(r, 200));
const T0 = Date.now(), say = (m) => console.log(`${((Date.now() - T0) / 1000).toFixed(1).padStart(6)}s  ${m}`), errors = [], cuts = [];
const must = (ok, what) => {
  if (!ok) throw new Error(what);
  say(`ok       ${what}`);
};
const b = await chrome();
const page = async (who, o) => {
  const p = await (await b.newContext(o)).newPage(); // a context of its own: no storage in common
  p.on("console", (m) => m.type() === "error" && errors.push(`${who}: ${m.text()}`));
  p.on("pageerror", (e) => errors.push(`${who}: ${e.message}`));
  return p;
};
const laptop = await page("laptop", { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }), phone = await page("phone", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const { hold } = finger(phone), button = (p, name) => p.getByRole("button", { name }).first();
const head = (p, name, ms = 60_000) => p.getByRole("heading", { name }).first().waitFor({ timeout: ms });
const snap = async (name, at = [390, 375, 430], wide = [1440]) => {
  for (const [who, p] of [["laptop", laptop], ["phone", phone]]) for (const width of who === "phone" ? at : wide) {
    await p.setViewportSize({ width, height: { 1440: 900, 1280: 720, 480: 780 }[width] ?? 844 }), await p.waitForTimeout(900);
    const cut = [...(await p.evaluate(cutOff)), ...(await p.evaluate(onTop))], over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (cut.length || over > 0) cuts.push(`${name}, ${who} at ${width}: ${cut.join(", ")}${over > 0 ? ` scrolls sideways by ${over}px` : ""}`);
    if (process.env.SHOTS) await picture(p, { path: path.join(process.env.SHOTS, `ring-${name}-${who}-${width}.png`) });
  }
  await phone.setViewportSize({ width: 390, height: 844 });
  await laptop.setViewportSize({ width: 1440, height: 900 });
};
/** What a camera reads off the laptop's screen. */
const scan = async () => {
  const png = await laptop.locator(".qr").screenshot(), { data, width, height } = await laptop.evaluate(async (b64) => {
    const img = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))])), c = new OffscreenCanvas(img.width, img.height).getContext("2d");
    c.drawImage(img, 0, 0);
    return { data: [...c.getImageData(0, 0, img.width, img.height).data], width: img.width, height: img.height };
  }, png.toString("base64"));
  return jsQR(Uint8ClampedArray.from(data), width, height)?.data;
};
const pay = async (what) => {
  await button(laptop, "Ask the Orak").click({ timeout: 60_000 });
  await button(phone, "Pick up").click({ timeout: 30_000 });
  await picked(phone, "10 XLM", "review");
  await phone.waitForTimeout(700);
  if (what === "first") await snap("review", undefined, [1440, 1280, 480, 390]);
  await hold();
  await head(laptop, /^Landed/, 90_000);
  const { log } = await saved(), tx = log[0].tx.hash, on = await fetch(`https://horizon-testnet.stellar.org/transactions/${tx}`).then((r) => r.json());
  must(on.successful === true, `the ${what} payment landed: ${tx}`);
};
const saved = () => laptop.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith("orak.usb.") && k.endsWith(".v1")) ?? "") ?? "{}"));

let failed;
try {
  await laptop.goto(BASE + "/try");
  await button(laptop, "Use your phone").click({ timeout: 60_000 });
  await laptop.locator(".qr").waitFor();
  await laptop.waitForTimeout(900);
  if (process.env.SHOTS) await laptop.screenshot({ path: path.join(process.env.SHOTS, "ring-code-laptop-1440.png") }); // over long before anybody sees it
  const url = await scan(), t0 = Date.now();
  must(new RegExp(`^${SHOWN.replace(/\W/g, "\\$&")}/ring#[A-Za-z0-9_-]{43}$`).test(url ?? ""), "a camera can read the code");
  await phone.goto(url.replace(SHOWN, PHONE));
  await head(phone, /This phone/);
  must((await phone.evaluate(() => location.href)) === PHONE + "/ring", "the code is gone from the phone's address bar");
  await head(laptop, /Now tap/);
  must((await laptop.locator(".qr").count()) === 0, "and from the laptop");
  await snap("tap");
  await button(phone, "Switch it on").click();
  await picked(phone, "24 new backup words", "words", 60_000);
  await snap("words", [390]);
  await hold();
  await head(laptop, /^Send$/, 120_000);
  say(`         the account is open ${((Date.now() - t0) / 1000).toFixed(1)} s after the scan`);
  await head(phone, /It’s on|Keys made/);
  await snap("on");
  const kept = await phone.evaluate(async () => {
    const db = await new Promise((r) => (indexedDB.open("orak.ring").onsuccess = (e) => r(e.target.result))), all = await new Promise((r) => (db.transaction("pass").objectStore("pass").getAll().onsuccess = (e) => r(e.target.result)));
    db.close();
    return { n: all.length, open: all.some((x) => x.pass.key.extractable || x.pass.code.extractable), text: JSON.stringify({ ...sessionStorage, ...localStorage }) };
  });
  must(kept.n === 1 && !kept.open && !kept.text.includes(url.split("#")[1]), "the phone keeps its pair as keys that can't be read out, and the code nowhere as text");
  must(!(await laptop.evaluate(() => JSON.stringify({ ...sessionStorage, ...localStorage }))).includes(url.split("#")[1]), "nor does the laptop");
  await pay("first");
  await snap("landed");
  await button(laptop, "Send another").click();

  await phone.goto("about:blank"); // its page is thrown away
  await button(laptop, "Wake your phone").waitFor({ timeout: 10_000 });
  await snap("gone", [390]);
  await phone.goto(PHONE + "/ring");
  await button(phone, "Switch it on").click();
  await pay("second, after the phone's page was thrown away,");
  await laptop.reload();
  await pay("third, after the laptop's page was loaded again,");
  if (cuts.length) throw new Error(`cut off: ${cuts.join("; ")}`);
  if (errors.length) throw new Error(`console errors: ${errors.join(" | ")}`);
} catch (e) {
  failed = e;
  if (process.env.SHOTS) for (const [n, p] of [["laptop", laptop], ["phone", phone]]) await picture(p, { path: path.join(process.env.SHOTS, `ring-failed-${n}.png`) }).catch(() => {});
}
await b.close();
copy?.close(), own?.close(), own?.closeAllConnections(), bridge && bridge.kill();
if (failed) {
  console.error(`FAILED: ${failed.message}${errors.length ? `\n${errors.join("\n")}` : ""}`);
  process.exit(1);
}
say("PASS     a phone made its keys, signed three payments and was found again after a reload of either side.");

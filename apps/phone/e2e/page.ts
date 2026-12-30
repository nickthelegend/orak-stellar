// The website itself in Chrome, as `pnpm start` serves it, and the app on a virtual phone: the page shows its code, the app answers it, and a
// payment that somebody types on the page is held in the app and lands on Stellar's testnet. What round.ts does with a script for a laptop.
//   pnpm web:build && ORAK_AVD_HOME=dir ORAK_AVD=name tsx e2e/page.ts <app.apk> [dir for pictures]
// A new account and faucet money each time. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chrome } from "../../web/e2e/lib.mjs";
import { adb, sh, start } from "./emulator.mjs";
import { APP, PIN, find, holdOn, picture, see, tap, unlock, wait, wake, words } from "./hand.mjs";

const jsQR = createRequire(new URL("../../web/package.json", import.meta.url))("jsqr") as (d: Uint8ClampedArray, w: number, h: number) => { data: string } | null;
const [apk, shots] = process.argv.slice(2), PORT = 7466, SITE = "https://orak-stellar.vercel.app", T0 = Date.now();
const say = (m: string) => console.log(`${((Date.now() - T0) / 1000).toFixed(1).padStart(6)}s  ${m}`);
const must = (ok: unknown, what: string) => { if (!ok) throw new Error(what); say(`ok   ${what}`); };
if (!fs.existsSync(fileURLToPath(new URL("../../web/dist/index.html", import.meta.url)))) throw new Error("Setup required: pnpm web:build");
if (shots) fs.mkdirSync(shots, { recursive: true });

const server = spawn(process.execPath, ["--import", "tsx", "src/server.ts", "--web"], { cwd: fileURLToPath(new URL("../../../packages/bridge", import.meta.url)), env: { ...process.env, ORAK_BRIDGE_PORT: String(PORT) }, stdio: "ignore" });
const phone = await start(), b = await chrome();
const laptop = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(), button = (name: string) => laptop.getByRole("button", { name }).first();
const head = (name: RegExp, ms = 60_000) => laptop.getByRole("heading", { name }).first().waitFor({ timeout: ms });
const both = async (name: string) => { if (shots) await laptop.screenshot({ path: path.join(shots, `page-${name}-laptop.png`) }), await picture(path.join(shots, `page-${name}-phone.png`)); };
const log = (): Promise<{ tx?: { hash: string } }[]> => laptop.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith("orak.usb.") && k.endsWith(".v1")) ?? "") ?? "{}").log ?? []);
let failed: Error | undefined;
try {
  // ---- the app, with keys of its own
  await sh("wm density reset; settings put system font_scale 1.0; cmd statusbar collapse");
  await adb("uninstall", APP).catch(() => {}), await adb("install", apk);
  await sh(`locksettings set-pin ${PIN} 2>&1 || locksettings set-pin --old ${PIN} ${PIN}`).catch(() => {});
  await wake(), await sh(`am start -n ${APP}/io.github.nickthelegend.orak.MainActivity`);
  await tap("Make my keys"), await find("Write these down.");
  const w = await words();
  await tap("I wrote them");
  for (let i = 0; i < 3; i++) await tap(w[Number((await find(/^Word \d+\?/)).text.match(/\d+/)![0]) - 1]), await wait(500);
  await unlock(), await find(/Connect/);
  say("     the app has its keys");

  // ---- the page's code, off a picture of the laptop's screen
  for (let i = 0; i < 60 && !(await fetch(`http://localhost:${PORT}`).then(() => true, () => false)); i++) await wait(300);
  await laptop.goto(`http://localhost:${PORT}/try`);
  await button("Use your phone").click({ timeout: 60_000 });
  await laptop.locator(".qr").waitFor(), await wait(900);
  const png = (await laptop.locator(".qr").screenshot()).toString("base64");
  const seen = await laptop.evaluate(async (b64) => {
    const img = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))])), c = new OffscreenCanvas(img.width, img.height).getContext("2d")!;
    c.drawImage(img, 0, 0);
    return { data: [...c.getImageData(0, 0, img.width, img.height).data], width: img.width, height: img.height };
  }, png);
  const url = jsQR(Uint8ClampedArray.from(seen.data), seen.width, seen.height)?.data ?? "";
  must(new RegExp(`^${SITE}/ring#[A-Za-z0-9_-]{43}$`).test(url), "the page shows a code that a camera can read");
  await sh(`am start -a android.intent.action.VIEW -d '${url}' ${APP}`);
  await tap("Answer it"), await tap("Allow", 15_000).catch(() => {}), await find("It’s on.", 60_000); // Android asks about notices since 13
  await head(/^Send$/, 150_000);
  must(true, "the app answers the website: an account of its own on testnet, opened from the page");
  await both("on");

  // ---- what the page asks
  await button("Ask the Orak").click({ timeout: 60_000 });
  await tap("Pick up", 60_000), await find("Hold to sign"), await wait(700);
  must((await see()).some((n) => n.text === "10" || /^10\b.*XLM/.test(n.text ?? "")), "the app shows the amount that stands on the page");
  await both("ask");
  await holdOn("Hold to sign"), await unlock();
  await head(/^Landed/, 120_000), await both("landed");
  const tx = (await log())[0].tx!, on = await fetch(`https://horizon-testnet.stellar.org/transactions/${tx.hash}`).then((r) => r.json() as Promise<{ successful?: boolean; source_account: string }>);
  must(on.successful === true, `a payment from the website, approved in the app: ${tx.hash}`);

  await button("Send another").click(), await button("Ask the Orak").click({ timeout: 60_000 });
  await tap("Pick up", 60_000), await find("Hold to sign"), await tap("Reject");
  await laptop.getByText(/Nothing signed|reject/i).first().waitFor({ timeout: 30_000 }), await both("rejected");
  await wait(12_000); // two ledgers
  const last = await fetch(`https://horizon-testnet.stellar.org/accounts/${on.source_account}/transactions?order=desc&limit=1&include_failed=true`).then((r) => r.json() as Promise<{ _embedded: { records: { hash: string }[] } }>);
  must(last._embedded.records[0].hash === tx.hash, "one rejected in the app: the website says so, and nothing reached the network after the payment before it");
} catch (e) {
  failed = e as Error;
  await both("failed").catch(() => {});
}
await b.close(), server.kill(), await phone.stop();
console.log(failed ? `FAILED: ${failed.stack}` : "PASS");
process.exit(failed ? 1 : 0);

// Shared by the browser tests: start Chrome, and a finger for the Orak's screen (panel coordinates, 320 x 480).
// Uses the Chrome on this computer (or PLAYWRIGHT_CHROME=/path); nothing is downloaded.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { xdr } from "@stellar/stellar-sdk";
import { chromium } from "playwright-core";

export const BASE = process.env.ORAK_WEB ?? "http://localhost:7457";
export async function chrome(args = []) {
  const at = process.env.PLAYWRIGHT_CHROME;
  try {
    return await chromium.launch({ args, ...(at ? { executablePath: at } : { channel: "chrome" }) });
  } catch (e) {
    console.error(`Setup required: Google Chrome, or PLAYWRIGHT_CHROME=/path/to/chrome\n${e.message.split("\n")[0]}`);
    process.exit(1);
  }
}
export async function reachable() {
  const r = await fetch(BASE).catch(() => null);
  if (!r?.ok) {
    console.error(`Setup required: nothing answers at ${BASE}. Run \`pnpm start\` in another terminal, or set ORAK_WEB.`);
    process.exit(1);
  }
}
export function finger(page) {
  const press = async (x, y, ms) => {
    const glass = page.locator(".orak-glass").first();
    let r = await glass.boundingBox(), was;
    do {
      was = r; // the phone moves on springs: wait until it stands
      await page.waitForTimeout(150);
      r = await glass.boundingBox();
    } while (!r || Math.hypot(r.x - was.x, r.y - was.y, r.width - was.width) > 0.5);
    await page.mouse.move(r.x + (x / 320) * r.width, r.y + (y / 480) * r.height);
    await page.mouse.down();
    await page.waitForTimeout(ms);
    await page.mouse.up();
  };
  return { hold: () => press(212, 437, 1500), reject: () => press(64, 437, 120), letGoEarly: () => press(212, 437, 500) };
}
/** The Orak's own frame buffer, as a PNG. */
export const screen = (page) =>
  page.locator(".orak-glass").first().evaluate((c) => c.toDataURL("image/png")).then((d) => Buffer.from(d.split(",")[1], "base64"));
/** The instruction budget a transaction declared. A fee bump declares none itself: it is on the transaction inside. */
export function budget(envelope) {
  const e = xdr.TransactionEnvelope.fromXdr(envelope, "base64"), ext = (e.v1 ?? e.feeBump?.tx?.innerTx?.v1)?.tx?.ext;
  return ext?.sorobanData && Number(ext.sorobanData.resources.instructions);
}

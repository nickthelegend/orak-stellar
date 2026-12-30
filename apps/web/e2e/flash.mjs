// pnpm test:browser:flash after building the QEMU image. A private build swaps the
// compiled-in manifest, never the production site. Chrome talks to QEMU through stdio.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { build } from "vite";
import { chrome, hostedCopy } from "./lib.mjs";
import { wire, wallet, testImage, image, serial } from "./flash-wire.mjs";

const outDir = path.resolve("../../firmware/build/flash-test");
await build({
  build: { outDir, emptyOutDir: true },
  plugins: [{
    name: "qemu-image", enforce: "pre",
    load(id) { if (id === path.resolve("src/flash/image.json")) return JSON.stringify(testImage); },
  }],
});
fs.writeFileSync(path.join(outDir, testImage.file), image);
const scripts = fs.readdirSync(path.join(outDir, "assets")).filter(n => n.endsWith(".js"));
assert.ok(scripts.some(n => fs.readFileSync(path.join(outDir, "assets", n)).includes(testImage.sha256)));
if (process.argv.includes("--build-only")) process.exit(0);

process.env.ORAK_DIST = outDir;
const browser = await chrome(), site = await hostedCopy();
try {
  const used = await wallet();
  for (const fault of ["unsupported", "chip", "wallet", "checksum", "pull", "md5", "success"]) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    const before = fault === "success" ? Buffer.alloc(image.length, 255) : used;
    let queue = Promise.resolve();
    const w = wire(before, fault, s => {
      queue = queue.then(() => page.evaluate(data => window.receive(data), s));
    });
    try {
      await page.exposeFunction("uart", w.uart);
      await page.exposeFunction("signals", w.signals);
      await page.addInitScript({ content: `Object.defineProperty(navigator, 'serial', {value: ${fault === "unsupported" ? "undefined" : `(${serial.toString()})(window)`}})` });
      if (fault === "checksum") {
        const corrupt = Buffer.from(image);
        corrupt[0x10001] ^= 1;
        await page.route("**/orak/qemu.bin", route => route.fulfill({ body: corrupt }));
      }
      await page.goto(site.url + "/flash");
      const button = name => page.getByRole("button", { name, exact: true });
      const see = (s, timeout = 30000) => page.getByText(s, { exact: true }).waitFor({ timeout });
      await see("Put Orak on your board");
      if (fault === "unsupported") await see("Open this in Chrome or Edge on a computer.");
      else {
        assert.equal(await page.locator("option:disabled").count(), 2);
        await button("Connect and read").click();
        if (fault === "chip") await see(/Wrong chip/);
        else {
          await see(fault === "success" ? /board appears empty/ : /wallet may be present/);
          const input = page.getByLabel("Type ERASE to continue");
          for (const value of ["", "erase", "ERASE "]) {
            await input.fill(value);
            assert.equal(await button("Erase and install").count(), 0);
          }
          if (fault === "wallet") {
            await button("Cancel").click();
            await button("Connect and read").waitFor();
          } else {
            await input.fill("ERASE");
            await button("Erase and install").click();
            if (fault === "checksum") await see(/checksum failed/);
            if (fault === "md5") {
              await see(/Verification failed/, 300000);
              assert.ok(w.now().equals(image));
            }
            if (fault === "pull") {
              await see(/Write interrupted/, 180000);
              assert.ok(!w.now().equals(before) && !w.now().equals(image));
            }
            if (fault === "success") {
              await see("Hello, Orak.", 300000);
              await see(testImage.fw);
            }
          }
        }
      }
      assert.equal(w.starts(), fault === "success" ? 1 : 0);
      if (!["pull", "md5", "success"].includes(fault)) assert.ok(w.now().equals(before));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      assert.deepEqual(errors, []);
      console.log("PASS", fault);
    } finally { await w.close(); await queue; await page.close(); }
  }
} finally { site.close(); await browser.close(); }

// Restoring from 24 words typed on the Orak itself, on the ESP32 firmware in Espressif QEMU (NOT the phone).
//   pnpm test:words:qemu     after firmware/tools/get-qemu.sh and firmware/tools/build.sh qemu; SHOTS=<folder> keeps its screens
// Each press goes in as the two wires a keypad key joins. Word 7 is typed wrong first, found by its number and put right.
// The words are SEP-0005's published test phrase. No network. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import path from "node:path";
import { PANEL, startQemuOrak } from "../src/index.js";
import { SEP5_24, independentKeys, presses, typeAll } from "./backup-words.js";

const q = await startQemuOrak("typed-words", 7472, { fresh: true });
const { link } = q;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const check = (ok: boolean, what: string) => {
  if (!ok) throw new Error(`FAIL: ${what}`);
  console.log(`ok   ${what}`);
};
const shot = async (name: string) => process.env.SHOTS && void (await q.screenshot(path.join(process.env.SHOTS, `${name}.png`)));
const on = async (screen: string, ms = 60_000) => {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await wait(300)) if ((await link.screen()) === screen) return true;
  return false;
};
let count = 0;
const type = async (keys: string) => {
  for (const k of keys) {
    const done = link.wait((m) => m.t === "keyed" && m.k === k, 10_000, `the ${k} key`);
    link.send({ t: "key", k, ms: 90 });
    await done;
    await wait(200); // it has to come up again before the next one counts
    count++;
  }
};

try {
  check(await on("no_keys"), "a new Orak has no keys");
  await shot("1-no-keys");
  await type("#");
  check(await on("entry"), "# on its keypad starts the words");
  const words = SEP5_24.split(" ");
  await type(presses(words[0]).slice(0, 3));
  await shot("2-suggestions");
  await type("***"); // take them back
  const t0 = Date.now(), before = count;
  await type(typeAll(words.map((w, i) => (i === 6 ? "zoo" : w)).join(" ")));
  console.log(`     ${count - before} presses for 24 words, ${Math.round((Date.now() - t0) / 1000)} s at this test's pace`);
  check(await on("entry"), "24 words that don't add up offer nothing");
  await shot("3-one-is-wrong");
  await type("07");
  await type(presses(words[6]));
  check(await on("restore"), "word 7, picked by number and typed again, completes them");
  await wait(4000); // it works out the ML-DSA-65 key for the screen
  await shot("4-hold-to-restore");
  const restored = link.wait((m) => m.t === "restored", 120_000, "the hold");
  for (let i = 0; i < 6 && (await link.screen()) === "restore"; i++) {
    link.send({ t: "key", k: "#", ms: PANEL.holdMs + 200 });
    await wait(4000);
  }
  await restored;
  const got = await link.keys(), want = independentKeys(SEP5_24);
  check(got.address === want.address, `today's key is the one those words stand for (${got.address})`);
  check(Buffer.compare(got.pq, want.pq.publicKey) === 0, `so is the quantum-safe one (${got.pqFingerprint})`);
  const heard = link.log.filter((l) => l.dir === "in").map((l) => l.line.toLowerCase());
  check(!heard.some((l) => words.some((w) => new RegExp(`\\b${w}\\b`).test(l))), `no word came out over USB, in ${heard.length} lines`);
  console.log("\nPASS in Espressif QEMU. That says nothing about the phone.");
} finally {
  await q.stop();
}
process.exit(0);

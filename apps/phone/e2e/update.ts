// An older signed app with keys, and a newer one installed over it: the same keys, and they still sign. The laptop is a script, and the
// signature is checked here; nothing is sent to Stellar.
//   ORAK_AVD_HOME=dir pnpm --filter orak-stellar-phone over <old.apk> <new.apk>
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Keypair } from "@stellar/stellar-sdk";
import { pqFingerprint } from "../../../packages/sdk/src/read.ts";
import { Ring, RingLink, newCode, newPass } from "../../../packages/sdk/src/ring.ts";
import { payloadOf, verifyOrak } from "../../../packages/sdk/src/signers.ts";
import { ACCOUNT, preimage, transferInvocation } from "../../../packages/sdk/test/asks.ts";
import { adb, sh, start } from "./emulator.mjs";
import { APP, PIN, find, holdOn, tap, unlock, wait, wake, words } from "./hand.mjs";

const RELAY = "https://orak-relay.201-18-198-162.sslip.io/relay", [was, now] = process.argv.slice(2);
if (!now) throw new Error("which two APKs? The old one first");
const must = (ok: unknown, what: string) => { if (!ok) throw new Error(what); console.log(`ok   ${what}`); };
const open = () => sh(`am start -n ${APP}/io.github.nickthelegend.orak.MainActivity`);
const version = async () => /versionName=(\S+)/.exec(await sh(`dumpsys package ${APP}`))![1];
const phone = await start();
let ring: Ring | undefined, failed: Error | undefined;
/** A laptop with a new code each time: the keys, and one signature by them. */
async function signs() {
  const code = newCode();
  ring = await Ring.start("laptop", await newPass(code), { url: RELAY });
  const link = new RingLink(ring);
  ring.on("fresh", () => void link.meet().catch(() => {}));
  await sh(`am start -a android.intent.action.VIEW -d 'https://orak-stellar.vercel.app/ring#${code}' ${APP}`);
  await tap("Answer it"), await tap("Allow", 8000).catch(() => {}); // Android asks about notices once
  await find("It’s on.", 60_000);
  await link.getHello();
  const keys = await link.keys(), pre = preimage(transferInvocation(ACCOUNT, Keypair.random().publicKey(), 125_000_000n), true), { id } = await link.request(pre), said = link.outcome(id, 120_000);
  await tap("Pick up"), await find("Hold to sign"), await wait(700), await holdOn("Hold to sign"), await unlock();
  verifyOrak(keys, payloadOf(pre), await said);
  await tap("Hang up"), await wait(1500), ring.close();
  return keys;
}
try {
  await sh("wm density reset; settings put system font_scale 1.0; cmd statusbar collapse");
  await adb("uninstall", APP).catch(() => {}), await adb("install", was);
  await sh(`locksettings set-pin ${PIN} 2>&1 || locksettings set-pin --old ${PIN} ${PIN}`).catch(() => {});
  await wake(), await open();
  const from = await version();
  await tap("Make my keys"), await find("Write these down.");
  const w = await words();
  await tap("I wrote them");
  for (let i = 0; i < 3; i++) await tap(w[Number((await find(/^Word \d+\?/)).text.match(/\d+/)![0]) - 1]), await wait(500);
  await unlock(), await find(/Connect/);
  const before = await signs();
  must(true, `${from} has keys, ${pqFingerprint(before.pq)}, and they sign`);

  await adb("install", "-r", now), await wake(), await open(), await find(/Connect/);
  const to = await version(), after = await signs();
  must(from !== to, `${to} was installed over it`);
  must(after.address === before.address && pqFingerprint(after.pq) === pqFingerprint(before.pq), "it has the same keys, and nobody typed a word");
  must(true, "they still sign: both signatures are genuine");
} catch (e) {
  failed = e as Error;
}
ring?.close();
await phone.stop();
console.log(failed ? `FAILED: ${failed.stack}` : "PASS");
process.exit(failed ? 1 : 0);

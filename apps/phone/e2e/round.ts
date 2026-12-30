// The whole round on a virtual phone with the signed app, against Stellar testnet and the public relay: keys made and checked, a laptop's
// code answered, payments approved, rejected and refused, the app closed, its process ended, the phone locked, asleep, without a network, and
// restarted. The laptop is the SDK's own RingLink; every payment is checked on Horizon. Faucet money only.
//   ORAK_AVD_HOME=dir pnpm --filter orak-stellar-phone round <app.apk> [dir for the pictures]
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Keypair, Operation } from "@stellar/stellar-sdk";
import { REPO, TESTNET, addr, deployContract, friendbot, i128, invokeAuthorized, none, orak as orakVal, orakSigner, submitSimple, u32, u64, uploadWasm, vec, type Claim, type OrakLink } from "../../../packages/sdk/src/index.ts";
import { pqFingerprint } from "../../../packages/sdk/src/read.ts";
import { PatientServer } from "../../../packages/sdk/src/patient.ts";
import { Ring, RingLink, newCode, newPass } from "../../../packages/sdk/src/ring.ts";
import { SEP5_24, independentKeys } from "../../../packages/sdk/test/backup-words.ts";
import { bytes } from "../test/bytes.ts";
import { adb, sh, start, up } from "./emulator.mjs";
import { APP, PIN, codePicture, find, holdOn, letIn, lookAt, picture, see, tap, unlock, wait, wake, words } from "./hand.mjs";

const RELAY = "https://orak-relay.201-18-198-162.sslip.io/relay", XLM = 10_000_000n, apk = process.argv[2], shots = process.argv[3], T0 = Date.now(), did: string[] = [];
if (!apk) throw new Error("which APK?");
const say = (m: string) => console.log(`${((Date.now() - T0) / 1000).toFixed(1).padStart(6)}s  ${m}`);
/** What Android says about itself when something didn't go as it should, beside the picture. The keys here are made for the round and hold test money. */
const evidence = async (name: string) => {
  const said = await sh("dumpsys window | grep -iE 'keyguard|lockscreen|mCurrentFocus|mFocusedApp'; dumpsys power | grep -E 'mWakefulness=|mStayOn='; dumpsys notification | grep -E 'Notification List|NotificationRecord|Archive' | head -20; dumpsys activity activities | grep -E 'topResumed|ResumedActivity|KeyguardShowing'; dumpsys webviewupdate | head -20; logcat -d -t 250 *:I; true").catch((e) => String(e));
  if (shots) fs.writeFileSync(path.join(shots, `${name}.txt`), said);
};
const must = (ok: unknown, what: string) => {
  if (!ok) throw new Error(what);
  did.push(what);
  say(`ok   ${what}`);
};
const shot = async (name: string) => { if (shots) await picture(path.join(shots, `${name}.png`)); };
const until = async (what: string, ok: () => unknown, ms = 40_000) => {
  for (const t0 = Date.now(); !(await ok()); await wait(200)) if (Date.now() - t0 > ms) throw new Error(`it never happened: ${what}`);
};
const open = () => sh(`am start -n ${APP}/io.github.nickthelegend.orak.MainActivity`);
/** The titles of the app's notices that are there now. Older Androids list the ones that are gone as well, further down. */
const notices = async () => {
  const all = (await sh("dumpsys notification --noredact")).split("\n"), at = all.findIndex((l) => /^ {2}Notification List:/.test(l)), end = all.findIndex((l, i) => i > at && !/^( {4}|\s*$)/.test(l));
  return at < 0 ? [] : all.slice(at, end < 0 ? undefined : end).join("\n").split("NotificationRecord").filter((n) => n.includes(`pkg=${APP} `)).map((n) => /android\.title=String \(([^)]*)\)/.exec(n)?.[1] ?? "").filter(Boolean);
};
/** Android's reader finds nothing in the shade while a clock runs in it, so "Open" is pressed where it stands. */
const fromTheNotice = async () => {
  await sh("cmd statusbar expand-notifications"), await wait(1500), await shot("notices");
  await tap(/^open$/i, 5000).catch(async () => sh(`input tap ${(await sh("getprop ro.build.version.sdk")).trim() === "29" ? "796 813" : "511 834"}`)); // the shade can't always be read; "Open" is there
};
if (shots) fs.mkdirSync(shots, { recursive: true });

const s = new PatientServer(TESTNET.rpc), payer = Keypair.random(), shop = Keypair.random();
const phone = await start();
let ring: Ring | undefined, failed: Error | undefined;
try {
  const api = Number(await sh("getprop ro.build.version.sdk"));
  say(`Android ${(await sh("getprop ro.build.version.release")).trim()}, ${(await sh("wm size")).trim()}, ${path.basename(apk)}`);
  if (process.env.ORAK_WEBVIEW) {
    for (const f of fs.readdirSync(process.env.ORAK_WEBVIEW).filter((f) => f.endsWith(".apk")).sort()) await adb("install", "-r", path.join(process.env.ORAK_WEBVIEW, f));
    const now = async () => /Current WebView package.*?(\d+)\.[\d.]+\)/.exec(await sh("dumpsys webviewupdate"));
    for (let i = 0; i < 30 && Number((await now())?.[1] ?? 0) < 90; i++) await wait(2000); // Android takes it over in its own time
    if (Number((await now())?.[1] ?? 0) < 90) throw new Error(`the newer WebView isn't used: ${await sh("dumpsys webviewupdate")}`);
    say(`     ${(await now())![0]}`);
  }
  await adb("uninstall", APP).catch(() => {});
  await sh("logcat -c; cmd statusbar collapse");
  // ORAK_SIZE=360,2 is a small phone whose owner likes large letters
  const [dp, text] = (process.env.ORAK_SIZE ?? "").split(",");
  await sh(`wm density ${dp ? Math.round((1080 * 160) / Number(dp)) : "reset"}; settings put system font_scale ${text ?? "1.0"}`);
  await adb("install", apk);
  if (/Error|fail/i.test(await sh(`locksettings set-pin ${PIN} 2>&1`).catch((e) => String(e)))) await sh(`locksettings set-pin --old ${PIN} ${PIN}`); // it has one from the last round
  await wake();
  await open();

  // ---- keys
  await tap("Make my keys");
  await find("Write these down.");
  const w = await words();
  must(w.length === 24, "24 words are shown");
  const black = await adb("exec-out", "screencap", "-p");
  must(black.length < 60_000, "a picture of that screen is black");
  await tap("I wrote them");
  for (let i = 0; i < 3; i++) {
    const n = Number((await find(/^Word \d+\?/)).text.match(/\d+/)![0]);
    if (!i) {
      const other = (await see()).find((x) => /^[a-z]+$/.test(x.text ?? "") && x.w > 300 && x.text !== w[n - 1]);
      await tap(other!.text), await find("That is another word.");
      must(true, "a wrong word is told");
    }
    await tap(w[n - 1]);
    await wait(500);
  }
  await unlock();
  await find(/Connect/);
  must(true, "the keys are made, and locked in with the phone's lock");
  await shot("connect");

  // ---- the laptop
  const code = newCode(), pass = await newPass(code);
  ring = await Ring.start("laptop", pass, { url: RELAY });
  const link = new RingLink(ring);
  ring.on("fresh", () => void link.meet().catch(() => {}));
  await sh(`am start -a android.intent.action.VIEW -d 'https://orak-stellar.vercel.app/ring#${code}' ${APP}`);
  await find(/Answer/);
  await wait(700), await shot("answer");
  must((ring as Ring).state === "none", "a link alone answers nobody");
  if (process.env.ORAK_NO_CAMERA) await tap("Answer it");
  else {
    await tap("No"), await find(/Connect/);
    await tap("Scan the code"), await tap(/^(While using the app|Allow)$/), await find(/^Scan the code/);
    const png = path.join(os.tmpdir(), `orak-code-${process.pid}.png`);
    codePicture(`https://orak-stellar.vercel.app/ring#${code}`, png);
    await lookAt(png), await wait(5000), await shot("scan");
    await until("the code is read", () => ring!.sealed.ready).finally(() => fs.rmSync(png));
    must(true, "the code is read by the phone's camera, off a wall");
  }
  if (api >= 33) await tap("Allow", 40_000); // notices
  await until("the two meet", () => ring!.sealed.ready);
  const hello = await link.getHello(), keys = await link.keys();
  must(hello.signer === "software" && hello.has_keys, `on the line with ${hello.board}, ${keys.pqFingerprint}`);
  await find("It’s on.");
  await wait(1200), await shot("on");

  // ---- an account that belongs to these keys
  await friendbot(payer.publicKey()), await friendbot(shop.publicKey());
  const up1 = await uploadWasm(s, payer, fs.readFileSync(path.join(REPO, "apps/web/public/orak/orak_account.wasm")));
  const acct = (await deployContract(s, payer, up1.wasmHash, [vec([orakVal(keys)]), u32(1), none(), addr(TESTNET.xlmSac), i128(50n * XLM), u64(120n)], crypto.getRandomValues(new Uint8Array(32)))).contractId;
  await submitSimple(s, payer, Operation.invokeContractFunction({ contract: TESTNET.xlmSac, function: "transfer", args: [addr(payer.publicKey()), addr(acct), i128(200n * XLM)] }));
  say(`     account ${acct}`);
  const pay = (xlm: number, claim: Claim = { to: shop.publicKey(), amount: String(xlm), label: "Corner shop" }) => {
    const ask = () => invokeAuthorized(s, { payer, account: acct, contract: TESTNET.xlmSac, fn: "transfer", args: [addr(acct), addr(shop.publicKey()), i128(BigInt(xlm) * XLM)], sign: orakSigner([{ slot: 0, link, keys, claim, waitMs: 120_000 }]) });
    // the testnet's server doesn't always know yet what the network knows. Nothing was asked of the phone at that point
    const x = (async () => { for (let i = 0; ; i++) try { return await ask(); } catch (e) { if (i === 4 || !/Account not found/.test(String(e))) throw e; say("     the testnet's server didn't know the payer, asked again"), await wait(4000); } })();
    x.catch(() => {});
    return x;
  };
  const landed = async (what: string, x: ReturnType<typeof pay>) => {
    const { simulation, tx } = await x;
    if (!simulation.ok || !tx) throw new Error(`${what}: ${simulation.error}`);
    const on: any = await fetch(`${TESTNET.horizon}/transactions/${tx.hash}`).then((r) => r.json());
    must(on.successful === true, `${what}: ${tx.hash}`);
  };
  /** Picks up. On a slow computer a tap can turn into a long press, which is no click: then once more, and it says so. */
  const pickUp = async (what: string | RegExp = "Hold to sign", ms?: number) => {
    for (let i = 0; ; i++) {
      await tap("Pick up", ms);
      try { return await find(what, 10_000); } catch (e) {
        if (i === 2) throw e;
        if (!(await see()).some((n) => n.text === "Pick up")) return await find(what, 30_000); // it did open, only slowly
        await evidence("pressed"), say("     pressed again: Pick up");
      }
    }
  };
  const approve = async () => {
    await find("Hold to sign");
    await wait(600);
    await holdOn("Hold to sign");
    await unlock();
  };

  let x = pay(10);
  await find("Pick up");
  await wait(500), await shot("rings");
  await pickUp(), await wait(700), await shot("ask");
  await holdOn("Hold to sign", 500), await wait(500);
  must((await see()).some((n) => /Hold to sign$/.test(n.text ?? "")), "half a hold signs nothing");
  await holdOn("Hold to sign");
  await find("Send 10 XLM?");
  must((await see()).some((n) => n.text === `To ${shop.publicKey().slice(0, 4)}…${shop.publicKey().slice(-4)}`), "Android's own window says the amount and the address too");
  await unlock();
  await shot("signed");
  await landed("a payment approved in the app", x);

  if (!process.env.ORAK_SHORT) { // the next ones are left out while the script itself is being repaired
  x = pay(5);
  await pickUp(), await tap("Reject");
  await wait(500), await shot("rejected");
  must(await x.then(() => false, (e) => /reject/i.test(e.message)), "a rejected one never leaves the laptop");

  const ask = (pre: Uint8Array) => (link as OrakLink).request(pre).then(() => "asked", (e: Error) => e.message);
  must(/won't sign/.test(await ask(bytes("harvest"))), "a call that it can't show is refused");
  await find("Not signed."), await wait(900), await shot("unreadable");
  await tap("OK");
  const real = await ask(bytes("mainnet"));
  must(/testnet/.test(real), "a request for real money is refused");
  await find("Not signed."), await wait(900), await shot("mainnet");
  await tap("OK");
  x = pay(3, { to: shop.publicKey(), amount: "1", label: "Corner shop" });
  await pickUp(/something else/), await wait(700), await shot("lie");
  must(!(await see()).some((n) => /Hold to sign$/.test(n.text ?? "")), "a laptop that names another amount gets no key to hold");
  await tap("Reject"), await x.catch(() => {});
  }
  await find("It’s on.");

  // ---- the app isn't open
  const [wide, high] = (await sh("wm size")).match(/\d+x\d+/g)!.at(-1)!.split("x").map(Number);
  const here = async () => (await sh("dumpsys activity activities")).includes(`${APP}/io.github.nickthelegend.orak.MainActivity t`);
  for (let i = 0; i < 9 && (await here()); i++) {
    await sh("input keyevent KEYCODE_HOME"), await wait(1200);
    await sh("input keyevent KEYCODE_APP_SWITCH"), await wait(1500 + 700 * i);
    if (i % 2) await sh(`input swipe ${wide * 0.15} ${high / 2} ${wide * 0.85} ${high / 2} 300`), await wait(1200); // its card may lie at the edge
    await sh(`input swipe ${wide / 2} ${high / 2} ${wide / 2} 50 ${120 + 60 * (i % 5)}`), await wait(1200);
  }
  await sh("input keyevent KEYCODE_HOME");
  must(!(await here()), "swiped away");
  must((await notices()).some((t) => /Waiting for your laptop/.test(t)), "its lasting notice stays");
  x = pay(2);
  await until("the notice", async () => (await notices()).some((t) => /A laptop asks/.test(t)));
  await wait(900), await shot("notice");
  must(true, "it rings with the app closed");
  await fromTheNotice();
  await pickUp(), await approve();
  await landed("a payment approved after the app was closed", x);

  // ---- the phone is locked and dark
  await wait(2500), await sh("input keyevent KEYCODE_HOME"), await sh("input keyevent KEYCODE_SLEEP"), await wait(1500);
  await sh("dumpsys battery unplug; dumpsys deviceidle force-idle"), await wait(1500);
  say(`     ${(await sh("dumpsys deviceidle get deep")).trim()}`);
  x = pay(2);
  await until("the screen lights up", async () => /mWakefulness=Awake/.test(await sh("dumpsys power | grep mWakefulness=")));
  await find("Pick up");
  must(!(await see()).some((n) => /Corner shop|XLM/.test(n.text ?? "")), "locked and asleep it lights up, and doesn't say what is asked");
  await shot("locked");
  await tap("Pick up"), await letIn();
  await approve();
  await landed("a payment approved from the lock screen, out of deep sleep", x);
  await sh("dumpsys deviceidle unforce; dumpsys battery reset");

  // ---- its process is ended, as by a phone without memory
  await sh("input keyevent KEYCODE_HOME");
  const pid = () => sh(`pidof ${APP}`).then((p) => p.trim(), () => "");
  const old = await pid();
  await adb("root").catch(() => {}), await wait(2500), await adb("wait-for-device");
  await sh(`kill -9 ${old}`);
  await until("Android starts it again", async () => { const p = await pid(); return p && p !== old; }, 60_000);
  await until("the two meet again", () => ring!.state === "here", 40_000);
  must((await link.getHello(30_000)).address === hello.address, "its process ended: it came back by itself, to the same laptop");

  // ---- no network
  await open(), await find("It’s on.");
  await sh("svc wifi disable; svc data disable");
  await find("No connection.", 60_000), await wait(600), await shot("offline");
  must(true, "without a network it says so");
  await until("the laptop misses it", () => ring!.state === "away", 60_000);
  x = pay(1);
  await wait(4000);
  await sh("svc wifi enable; svc data enable");
  await pickUp("Hold to sign", 90_000), await approve();
  await landed("asked while the phone had no network, approved when it was back", x);

  // ---- the phone is restarted
  await adb("reboot"), await wait(8000), await up();
  await wake();
  await until("it is on the line after a restart", () => ring!.state === "here", 120_000);
  must(!(await sh("dumpsys activity activities")).includes(`topResumedActivity=ActivityRecord{` + APP), "the phone was restarted and unlocked: it is on the line, and nobody opened the app");
  x = pay(1);
  await until("the notice", async () => (await notices()).some((t) => /A laptop asks/.test(t)), 60_000);
  await fromTheNotice();
  await pickUp(), await approve();
  await landed("a payment approved after the restart, with the same keys", x);

  // ---- what is left behind
  const log = await sh("logcat -d -b all"), run = w.slice(0, 3).join(" ");
  must(!log.includes(code) && !log.includes(run) && !log.includes(keys.address) && !log.includes(shop.publicKey()), "the phone's log holds no code, no words and no address");
  must(!/FATAL EXCEPTION[\s\S]{0,400}nickthelegend/.test(log), "nothing crashed");
  must(!/ALLOW_BACKUP/.test(await sh(`dumpsys package ${APP}`)), "Android backs nothing up");
  await find("It’s on."), await tap("Hang up");
  await until("the laptop hears it", () => ring!.state === "away", 20_000);
  await until("the lasting notice is gone", async () => !(await notices()).length, 10_000);
  must(true, "hung up: the laptop knows, and the notice is gone");
  await tap("About this Orak"), await tap("Erase it"), await find("Erase the keys?"), await holdOn("Hold to erase"), await unlock();
  await find(/becomes/, 15_000);
  must(true, "erased");

  // ---- 24 words from paper, a public test vector, with one of them wrong at first
  const paper = SEP5_24.split(" "), known = pqFingerprint(independentKeys(SEP5_24).pq.publicKey);
  await tap("I have 24 words"), await find("Word 1.");
  const at = Object.fromEntries((await see()).filter((k) => /^[a-z]$/.test(k.text ?? "")).map((k) => [k.text, k]));
  must(Object.keys(at).length === 26, "the app has its own letters: no keyboard learns the words");
  const type = async (word: string) => {
    await sh([...word.slice(0, 4)].map((c) => `input tap ${at[c].x} ${at[c].y}`).join("; ")), await wait(150);
    await tap(word);
  };
  for (const word of [...paper.slice(0, 23), paper[23] === "zoo" ? "zone" : "zoo"]) await type(word);
  await find("Are they right?"), await tap("Use these"), await find("One word is wrong.");
  must(true, "a wrong word is noticed");
  const all = await see(), last = all.find((n) => n.desc?.startsWith("24, "));
  await sh(`input tap ${last!.x} ${last!.y}`), await find("Word 24."), await type(paper[23]);
  await tap("Use these"), await unlock(), await find(/Connect/, 15_000);
  await tap("About this Orak"), await tap("Its key");
  must(await find(known).catch(() => null), `the same keys as from another program: ${known}`);
} catch (e) {
  failed = e as Error;
  await shot("failed").catch(() => {}), await evidence("failed");
}
ring?.close();
await phone.stop();
if (failed) {
  console.error(`FAILED: ${failed.stack}`);
  process.exit(1);
}
say(`PASS  ${did.length} checks`);
process.exit(0);

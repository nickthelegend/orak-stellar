// Pictures of the pages that Android draws itself, from the debug build's preview (the same word 24 times): at 360, 393 and 430 dp, and with
// the phone's text at its normal size, large, and as large as it gets.
//   ORAK_AVD_HOME=dir node e2e/looks.mjs <app-debug.apk> <dir>
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { mkdirSync } from "node:fs";
import path from "node:path";
import { adb, sh, start } from "./emulator.mjs";
import { picture, see, wait } from "./hand.mjs";

const [apk, out] = process.argv.slice(2), ID = "io.github.nickthelegend.orak.stellar.test", PAGES = ["words", "check", "seal", "restore", "review", "scan"];
mkdirSync(out, { recursive: true });
const phone = await start();
let bad = 0;
try {
  await adb("install", "-r", "-g", apk);
  await sh("cmd uimode night yes");
  for (const [dp, text] of [[360, 1], [393, 1], [430, 1], [360, 1.3], [360, 2]]) {
    await sh(`wm density ${Math.round((1080 * 160) / dp)}; settings put system font_scale ${text}`), await wait(2500);
    for (const page of PAGES) {
      await sh(`am start -S -W -n ${ID}/io.github.nickthelegend.orak.PreviewActivity -e page ${page}`), await wait(page === "scan" ? 3500 : 900);
      await picture(path.join(out, `${page}-${dp}-${text}.png`));
      // a word that is half under the edge of the part that scrolls isn't a small key
      const all = await see(), roll = all.find((n) => /ScrollView/.test(n.cls)), edge = roll ? roll.y + roll.h / 2 : 0;
      const small = all.filter((n) => !(roll && n.y < edge && Math.abs(n.y + n.h / 2 - edge) < 3) && n.app === ID && n.on && n.text && n.press && Math.min(n.h, n.w) * dp / 1080 < 47.5).map((n) => `${n.text} ${((n.w * dp) / 1080).toFixed()} by ${((n.h * dp) / 1080).toFixed()} dp`);
      if (small.length) bad++, console.log(`${page} ${dp} dp, text ${text}: too small a key: ${small.join(", ")}`);
    }
  }
} finally {
  await sh("wm density reset; settings put system font_scale 1.0").catch(() => {});
  await phone.stop();
}
console.log(`${PAGES.length * 5} pictures, ${bad} with a key that is too small`);
process.exit(bad ? 1 : 0);

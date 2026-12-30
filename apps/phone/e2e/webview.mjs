// A virtual phone with Android 10 has the WebView of its day, from 2019, and gets no updates: a phone in a pocket has had them since. This
// takes the WebView out of a virtual phone with a newer Android, for round.ts to install (ORAK_WEBVIEW). Both are Google's own system images.
//   ORAK_AVD_HOME=dir ORAK_AVD=newer node e2e/webview.mjs <dir>
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { mkdirSync } from "node:fs";
import path from "node:path";
import { adb, sh, start } from "./emulator.mjs";

const out = process.argv[2];
mkdirSync(out, { recursive: true });
const phone = await start();
try {
  const lib = (await sh("find /product /system -iname '*trichromelibrary*' 2>/dev/null")).split(/\s+/).filter((f) => /\.apk(\.gz)?$/.test(f)), web = (await sh("pm path com.google.android.webview")).split(/\s+/).filter(Boolean).map((l) => l.replace("package:", ""));
  console.log([...lib, ...web].join("\n"));
  for (const [i, f] of lib.entries()) await adb("pull", f, path.join(out, `1-library-${i}${f.endsWith(".gz") ? ".apk.gz" : ".apk"}`));
  for (const [i, f] of web.entries()) await adb("pull", f, path.join(out, `2-webview-${i}.apk`));
} finally {
  await phone.stop();
}
process.exit(0);

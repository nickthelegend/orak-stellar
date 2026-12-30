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
  // packed (.apk.gz) beside a "-Stub" that stands in for it, or plain
  const files = (await sh("find /product/app /system/app /system/product/app -name '*.apk*' 2>/dev/null; true")).split(/\s+/).filter((f) => /(trichromelibrary|webviewgoogle)[^/]*\.apk(\.gz)?$/i.test(f) && !/-Stub\.apk$/i.test(f));
  const names = new Map(files.map((f) => [`${/library/i.test(f) ? "1-library" : "2-webview"}.apk${f.endsWith(".gz") ? ".gz" : ""}`, f]));
  console.log([...names.values()].join("\n"));
  if (names.size < 2) throw new Error(`no WebView with its library in this image: ${files.join(", ") || "nothing"}`);
  for (const [name, f] of names) await adb("pull", f, path.join(out, name));
} finally {
  await phone.stop();
}
process.exit(0);

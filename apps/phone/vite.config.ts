// The app's screens: the website's own table, its sounds and its styles, with the pictures it needs, into one folder that goes into the APK.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { cpSync, mkdirSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const TABLE = here("../web/public/table");
/** A phone is held upright: only the tall view's pictures. */
const pictures = (): Plugin => ({
  name: "orak-pictures",
  closeBundle() {
    mkdirSync(here("dist/table"), { recursive: true });
    for (const f of readdirSync(TABLE)) if (f.startsWith("tall-")) cpSync(`${TABLE}/${f}`, here(`dist/table/${f}`));
  },
});

export default defineConfig({
  plugins: [react(), pictures()],
  resolve: { alias: { "@web": here("../web/src") }, dedupe: ["react", "react-dom", "motion"] },
  server: { port: 5187, fs: { allow: [here("../..")] } },
  build: { outDir: "dist", assetsInlineLimit: 0, target: "chrome90", modulePreload: false },
});

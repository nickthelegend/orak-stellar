import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
// @ts-expect-error a plain module: scripts/pack.mjs and the tests read it too
import { manifest } from "./manifest.mjs";

const write: Plugin = { name: "orak-manifest", generateBundle() { this.emitFile({ type: "asset", fileName: "manifest.json", source: JSON.stringify(manifest, null, 2) + "\n" }); } };
export default defineConfig({
  base: "./",
  plugins: [react(), write],
  build: {
    target: "chrome116",
    modulePreload: false,
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 3000,
    rollupOptions: {
      input: { popup: "popup.html", home: "home.html", ask: "ask.html", worker: "src/worker.ts" },
      output: { entryFileNames: (c) => (c.name === "worker" ? "worker.js" : "assets/[name].js"), chunkFileNames: "assets/[name].js", assetFileNames: "assets/[name][extname]" },
    },
  },
});

import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  build: { outDir: "dist", assetsInlineLimit: 0, chunkSizeWarningLimit: 1000 },
  server: { port: 5173, proxy: { "/api": "http://127.0.0.1:7457", "/relay": { target: process.env.ORAK_RELAY ?? "https://orak-relay.201-18-198-162.sslip.io", changeOrigin: true } } },
});

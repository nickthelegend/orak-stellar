import { defineConfig } from "vitest/config";
export default defineConfig({ test: { include: ["test/live.testnet.ts"], disableConsoleIntercept: true } });

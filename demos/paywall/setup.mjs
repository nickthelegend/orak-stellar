// Somebody else's Stellar app with our module in it: the x402 paywall from https://github.com/stellar/x402-stellar (Apache-2.0), at one
// fixed commit, with orak.patch on top. It builds beside this repository and nothing of it is kept in here.
//
//   ORAK_URL=http://localhost:5174 node demos/paywall/setup.mjs ../paywall     then what it prints
//
// The shop's address is made new here and only receives, so its key is thrown away. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Asset, BASE_FEE, Horizon, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

const REPO = "https://github.com/stellar/x402-stellar", COMMIT = "b8f68fbef46a45eb7fa87216836887f3062d58b3";
const USDC = new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(process.argv[2] ?? path.join(here, "../../../paywall")), app = path.join(root, "x402-stellar");
const port = process.env.PORT ?? "3001", run = (cmd, args, cwd = app, env = {}) => execFileSync(cmd, args, { cwd, stdio: "inherit", env: { ...process.env, ...env } });

if (!existsSync(app)) {
  mkdirSync(app, { recursive: true });
  run("git", ["init", "-q"]);
  run("git", ["fetch", "-q", "--depth", "1", REPO, COMMIT]);
  run("git", ["checkout", "-q", COMMIT]);
  run("git", ["apply", path.join(here, "orak.patch")]);
}
// the module as this repository has it, in the place where that one looks for its packages
const wallet = path.join(app, "packages/orak-wallet"), own = JSON.parse(readFileSync(path.join(here, "../../packages/wallet/package.json"), "utf8"));
cpSync(path.join(here, "../../packages/wallet/src"), path.join(wallet, "src"), { recursive: true });
writeFileSync(path.join(wallet, "package.json"), JSON.stringify({ name: own.name, version: own.version, private: true, license: own.license, type: own.type, exports: own.exports, peerDependencies: own.peerDependencies }, null, 2));

run("pnpm", ["install", "--no-frozen-lockfile"]);
// an approval made with one copy of Stellar's library can't be read by another copy
const [a, b] = ["packages/paywall", "packages/orak-wallet"].map((p) => realpathSync(path.join(app, p, "node_modules/@stellar/stellar-sdk")));
if (a !== b) throw new Error(`the page and the module have two copies of @stellar/stellar-sdk:\n${a}\n${b}\nGo back to its own pnpm-lock.yaml and run this again.`);
run("pnpm", ["--filter", "@x402-stellar/shared", "build"]);
run("pnpm", ["--filter", "@x402-stellar/paywall", "codegen"], app, process.env.ORAK_URL ? { ORAK_URL: process.env.ORAK_URL } : {});
run("pnpm", ["--filter", "@x402-stellar/paywall", "build"]);
run("pnpm", ["--filter", "@x402-stellar/simple-paywall-server", "build"]);

const env = path.join(app, "examples/simple-paywall/server/.env");
if (!existsSync(env)) {
  const shop = Keypair.random(), horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
  const got = await fetch(`https://friendbot.stellar.org?addr=${shop.publicKey()}`);
  if (!got.ok) throw new Error(`friendbot answered ${got.status}`);
  const tx = new TransactionBuilder(await horizon.loadAccount(shop.publicKey()), { fee: String(100 * Number(BASE_FEE)), networkPassphrase: Networks.TESTNET }).addOperation(Operation.changeTrust({ asset: USDC })).setTimeout(60).build();
  tx.sign(shop);
  await horizon.submitTransaction(tx);
  writeFileSync(env, `PORT=${port}\nNODE_ENV=production\nCORS_ORIGINS=http://localhost:${port}\nCLIENT_HOME_URL=http://localhost:${port}/protected/testnet\nPAYMENT_XLM=1\nPAYMENT_DESCRIPTION=A tip\nTESTNET_SERVER_STELLAR_ADDRESS=${shop.publicKey()}\nTESTNET_FACILITATOR_URL=https://www.x402.org/facilitator\n`);
}
console.log(`\ncd "${path.join(app, "examples/simple-paywall/server")}" && node dist/index.js\nhttp://localhost:${port}/protected/testnet`);

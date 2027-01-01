// Testnet endpoints. Orak Stellar is testnet-only (see SECURITY.md); nothing here points at mainnet.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Networks } from "@stellar/stellar-sdk";

// a browser has no process: the defaults apply there
const env: Record<string, string | undefined> = (globalThis as any).process?.env ?? {};

export const TESTNET = {
  name: "testnet",
  rpc: env.ORAK_RPC ?? "https://soroban-testnet.stellar.org",
  horizon: env.ORAK_HORIZON ?? "https://horizon-testnet.stellar.org",
  friendbot: "https://friendbot.stellar.org",
  passphrase: Networks.TESTNET,
  explorer: "https://stellar.expert/explorer/testnet",
  /** Stellar Asset Contract for native XLM on testnet. */
  xlmSac: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
  /** Circle's testnet USDC (issuer GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5). */
  usdcSac: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
  usdcIssuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
} as const;

export const txUrl = (hash: string) => `${TESTNET.explorer}/tx/${hash}`;
export const contractUrl = (id: string) => `${TESTNET.explorer}/contract/${id}`;
export const accountUrl = (id: string) => `${TESTNET.explorer}/account/${id}`;
export const horizonTxUrl = (hash: string) => `${TESTNET.horizon}/transactions/${hash}`;

/** The context string both Orak signatures are bound to (contract: ORAK_CONTEXT). */
export const ORAK_CONTEXT = "orak-stellar/v1";
export const AGENT_CONTEXT = "orak-agent/v1";
export const MLDSA65_PK = 1952;
export const MLDSA65_SIG = 3309;
/** What a Falcon-512 signature is bound to (contract: FALCON_CONTEXT in src/falcon.rs). */
export const FALCON_CONTEXT = "orak-stellar/falcon-512/v1";
export const FALCON512_PK = 897;
export const FALCON512_SIG = 666;
export const STROOPS = 10_000_000n;

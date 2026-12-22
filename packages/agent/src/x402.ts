// Paying for a page over x402 (https://x402.org), with the agent's allowance key for an Orak account. The official Stellar client builds
// the payment and the service's facilitator settles it; only the signature is ours, because the payer is a contract account. Nothing here
// checks a limit: the account contract does, when the payment runs. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { authorizeEntry, type Keypair, type rpc } from "@stellar/stellar-sdk";
import { decodePaymentRequiredHeader, decodePaymentResponseHeader, encodePaymentSignatureHeader } from "@x402/core/http";
import type { PaymentRequired, PaymentRequirements } from "@x402/core/types";
import { ExactStellarScheme } from "@x402/stellar/exact/client";
import { TESTNET, addr, agentSigner, i128, invokeAuthorized, type FeeWatch } from "orak-stellar-sdk/browser";

export const NETWORK = "stellar:testnet";

/** What a service wants for one look at a page. */
export interface Offer {
  url: string;
  /** the service's own words about the page */
  about?: string;
  /** in the token's smallest unit, 10,000,000 to one */
  units: bigint;
  asset: "XLM" | "USDC" | string;
  to: string;
  required: PaymentRequired;
  accepts: PaymentRequirements;
}
export interface Page {
  status: number;
  type: string;
  text: string;
}
export interface Paid extends Page {
  /** the transaction the service says it settled the payment in */
  tx?: string;
}

/** The account's contract refused the payment. Nothing was sent. */
export class RefusedError extends Error {
  constructor(readonly offer: Offer, message: string) {
    super(message);
    this.name = "RefusedError";
  }
}
/** The same payment as a plain call, for `whyRefused` (the contract's reason) and `submitRefused` (its refusal on chain). */
export const asCall = (offer: Offer, from: Payer, payer: Keypair, units = offer.units) =>
  ({ payer, account: from.account, contract: offer.accepts.asset, fn: "transfer", args: [addr(from.account), addr(offer.to), i128(units)], sign: agentSigner(from.key) });

const read = async (r: Response): Promise<Page> => ({ status: r.status, type: r.headers.get("content-type") ?? "", text: await r.text() });

/** Asks for a page. Either it is free, or this is what it costs. */
export async function ask(url: string, get: typeof fetch = fetch): Promise<{ page: Page } | { offer: Offer }> {
  const r = await get(url);
  if (r.status !== 402) return { page: await read(r) };
  const head = r.headers.get("payment-required");
  if (!head) throw new Error(`${url} wants a payment but doesn't say how (no x402 version 2 header).`);
  const required = decodePaymentRequiredHeader(head);
  const accepts = required.accepts.find((a) => a.scheme === "exact" && a.network === NETWORK);
  if (!accepts) throw new Error(`${url} doesn't take payments on Stellar's testnet.`);
  return {
    offer: {
      url, required, accepts, to: accepts.payTo, units: BigInt(accepts.amount),
      about: required.resource?.description || undefined,
      asset: accepts.asset === TESTNET.usdcSac ? "USDC" : accepts.asset === TESTNET.xlmSac ? "XLM" : accepts.asset,
    },
  };
}

/** The service pays the network's fee, up to a ceiling of its own, and this payment costs more than that. */
export class TooDearForServiceError extends Error {
  constructor(url: string) {
    super(`${new URL(url).host} pays the network fee itself, and this payment's is above its limit.`);
    this.name = "TooDearForServiceError";
  }
}

export interface Payer {
  account: string;
  /** the agent's own ed25519 secret: it can spend its allowance and nothing else */
  key: Uint8Array;
  /**
   * The first payment an agent ever makes writes the account's record of what was spent today, and storing it costs about 0.1 XLM. That is
   * over what a service agrees to pay, so somebody else has to have it written once: `firstPayment` below, paid by a fee payer of ours.
   */
  start?: () => Promise<unknown>;
}

/** Pays the offer from the Orak account with the agent's key, and brings the page back. */
export async function pay(offer: Offer, from: Payer, get: typeof fetch = fetch): Promise<Paid> {
  try {
    return await payOnce(offer, from, get);
  } catch (e) {
    if (!(e instanceof TooDearForServiceError) || !from.start) throw e;
    await from.start();
    return payOnce(offer, from, get);
  }
}
/** The smallest payment there is, 0.0000001, to the service: what the allowance lets the agent do, and it counts towards its day. */
export const firstPayment = (s: rpc.Server, payer: Keypair, from: Payer, offer: Offer, fee?: FeeWatch) =>
  invokeAuthorized(s, { ...asCall(offer, from, payer, 1n), fee });

async function payOnce(offer: Offer, from: Payer, get: typeof fetch): Promise<Paid> {
  const sign = agentSigner(from.key);
  const scheme = new ExactStellarScheme({
    address: from.account,
    signAuthEntry: async () => {
      throw new Error("a contract account is signed for by authorizeEntry");
    },
    authorizeEntry: (entry: any, _s: unknown, validUntil: number, passphrase?: string) =>
      authorizeEntry(entry, async (preimage: any, payload: Uint8Array) => ({ signatureScVal: await sign({ entry, preimage: preimage.toXdr(), payload, validUntil }) }), validUntil, passphrase ?? TESTNET.passphrase),
  } as never);
  const made = await scheme.createPaymentPayload(2, offer.accepts).catch((e: Error) => {
    const text = `${e.message} ${String((e as { cause?: unknown }).cause ?? "")}`;
    if (/Error\(Auth, /.test(text)) throw new RefusedError(offer, text);
    throw e;
  });
  const payment = { ...made, accepted: offer.accepts, resource: offer.required.resource };
  const r = await get(offer.url, { headers: { "PAYMENT-SIGNATURE": encodePaymentSignatureHeader(payment as never) } });
  const page = await read(r), receipt = r.headers.get("payment-response"), settled = receipt ? decodePaymentResponseHeader(receipt) : undefined;
  if (r.status !== 200 || settled?.success === false) {
    const again = r.headers.get("payment-required"), why = settled?.errorReason ?? (again ? decodePaymentRequiredHeader(again).error : undefined) ?? page.text.slice(0, 200);
    if (/fee_exceeds_maximum/.test(why)) throw new TooDearForServiceError(offer.url);
    throw new Error(`${offer.url} answered ${r.status} to the payment: ${why}`);
  }
  return { ...page, tx: settled?.transaction };
}

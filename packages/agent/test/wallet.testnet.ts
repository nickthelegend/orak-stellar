// The module for Stellar Wallets Kit pays Stellar's own x402 demo service (https://stellar.org/x402-demo) with the Orak itself, no agent
// and no allowance: the official x402 client asks the module, the Orak reads the payment and approves it, the service takes it. On testnet.
// Real: the service, its facilitator, the account, both signatures, the payment. Not here: a browser. The window the module opens is played
// by this script, which does what /sign does. The Orak is the firmware as WebAssembly, not the phone. Run by hand: pnpm test:wallet:testnet
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { ExactStellarScheme } from "@x402/stellar/exact/client";
import { decodePaymentResponseHeader, encodePaymentSignatureHeader } from "@x402/core/http";
import { TESTNET, fromB64, orakSigner, payloadOf, swapStep, type AuthRequest, type Review } from "orak-stellar-sdk";
import { OrakModule, TAG, type Asked, type Said } from "orak-stellar-wallet";
import { authorizeContract } from "orak-stellar-wallet/authorize";
import { check, s, usdc, withAccount, xlm } from "./orak.js";

const { offer, account, link, keys, hold, approve } = await withAccount();
await approve(await swapStep(s, account, 200_000n)); // 0.02 USDC to pay with
const had = await usdc(account);

// ---- the browser's part: one window, and the page in it
const BASE = "https://orak.example";
let hear: (e: unknown) => void = () => {}, shown: Review | undefined;
const answer = (x: Said) => queueMicrotask(() => hear({ data: { tag: TAG, ...x }, origin: BASE, source: page }));
const page = {
  closed: false,
  close() { this.closed = true; },
  async postMessage(q: Asked) {
    if (q.t === "address") return answer({ t: "address", address: account });
    const preimage = fromB64(q.entry), sign = orakSigner([{ slot: 0, link, keys, waitMs: 60_000, onReview: (r: Review) => ((shown = r), hold()) }]);
    const signed = await sign({ preimage, payload: payloadOf(preimage) } as AuthRequest);
    answer({ t: "entry", signed: signed.toXdr("base64"), address: account });
  },
};
const kept = new Map<string, string>();
Object.assign(globalThis, {
  window: { open: () => ((page.closed = false), answer({ t: "ready" }), page) },
  addEventListener: (_: string, f: typeof hear) => (hear = f),
  removeEventListener: () => {},
  localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) },
});

// ---- the app's part, as an app has it
const wallet = new OrakModule({ base: BASE }), { address } = await wallet.getAddress();
check(address === account, "the module gave the app the account's address");
const scheme = new ExactStellarScheme({ address, signAuthEntry: (e: string, o?: object) => wallet.signAuthEntry(e, { ...o, address }), authorizeEntry: authorizeContract } as never);
const made = await scheme.createPaymentPayload(2, offer.accepts);
check(!!shown && !shown.mismatch && shown.to === offer.to && shown.asset === "USDC", `the Orak read the payment from its bytes: "${shown!.title}"`);
const r = await fetch(offer.url, { headers: { "PAYMENT-SIGNATURE": encodePaymentSignatureHeader({ ...made, accepted: offer.accepts, resource: offer.required.resource } as never) } });
const receipt = r.headers.get("payment-response"), paid = receipt ? decodePaymentResponseHeader(receipt) : undefined, text = await r.text();
check(r.status === 200 && !!paid?.success, `the service took it and gave the page (${text.length} characters)${r.status === 200 ? "" : `: ${r.status} ${text.slice(0, 300)}`}`);
const on = await fetch(`${TESTNET.horizon}/transactions/${paid!.transaction}`).then((x) => x.json() as any);
console.log(`      ${paid!.transaction}  0.01 USDC for the page  (${xlm(on.fee_charged)}, paid by ${on.fee_account.slice(0, 6)}…)`);
check(on.successful === true && had - (await usdc(account)) === offer.units, "Horizon: successful, and exactly 0.01 USDC left the account");
console.log("\nPASS on testnet. The window was played by this script, and the Orak was the firmware as WebAssembly.");
process.exit(0);

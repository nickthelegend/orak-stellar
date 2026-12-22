// SEP-0007 payment links (web+stellar:pay): what a shop asks for, and whether the shop it names really asked. A link that breaks
// the standard, or that this account can't pay the way it says, is refused with the reason in a few words.
// https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0007.md (v2.1.0)
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { ed25519 } from "@noble/curves/ed25519.js";
import { Account, MuxedAccount, StrKey } from "@stellar/stellar-sdk";
import { TESTNET } from "./network.js";

export type Memo = { type: "id"; value: string } | { type: "text"; value: string } | { type: "hash" | "return"; value: string };
export interface PayRequest {
  uri: string;
  /** G…, M… or C… */
  destination: string;
  /** none: the person says how much */
  amount?: string;
  /** no issuer: XLM */
  asset: { code: string; issuer?: string };
  memo?: Memo;
  msg?: string;
  /** what the link claims. Show it only after checkOrigin(): the standard says so */
  claims?: { domain: string; signature: Uint8Array };
}
export class LinkError extends Error {}
const no = (why: string): never => {
  throw new LinkError(why);
};

const FIELDS = new Set(["destination", "amount", "asset_code", "asset_issuer", "memo", "memo_type", "callback", "msg", "network_passphrase", "origin_domain", "signature"]);
const MAX = 2n ** 63n - 1n;

export function parsePay(text: string, network: string = TESTNET.passphrase): PayRequest {
  const uri = text.trim(), m = /^web\+stellar:([a-z]*)\?(.*)$/s.exec(uri);
  if (!m) return no("That isn’t a Stellar payment link.");
  if (m[1] === "tx") return no("That link holds a whole transaction. Orak pays only payment links.");
  if (m[1] !== "pay" || uri.length > 4000 || /[\s#]/.test(uri)) return no("That isn’t a Stellar payment link.");
  const p: Record<string, string> = {};
  for (const part of m[2].split("&")) {
    const i = part.indexOf("="), k = i < 0 ? part : part.slice(0, i);
    if (k in p) return no(`That link says “${k}” twice.`);
    try {
      if (FIELDS.has(k)) p[k] = decodeURIComponent(part.slice(i + 1));
    } catch {
      return no("That link is damaged.");
    }
  }

  // the standard: no passphrase means the public network
  if ((p.network_passphrase ?? "Public Global Stellar Network ; September 2015") !== network) return no("That link is for another Stellar network. This is testnet.");
  const d = p.destination ?? "";
  if (d.includes("*")) return no("Orak can’t look up names like that. It needs an address.");
  if (!StrKey.isValidEd25519PublicKey(d) && !StrKey.isValidMed25519PublicKey(d) && !StrKey.isValidContract(d)) return no("That link’s address is damaged.");
  if (p.amount !== undefined && (!/^\d{1,12}(\.\d{1,7})?$/.test(p.amount) || units(p.amount) <= 0n || units(p.amount) > MAX)) return no("That link’s amount is damaged.");

  const code = p.asset_code ?? "XLM", issuer = p.asset_issuer;
  if (!/^[A-Za-z0-9]{1,12}$/.test(code) || (issuer !== undefined && !StrKey.isValidEd25519PublicKey(issuer)) || (!issuer && code !== "XLM")) return no("That link’s token is damaged.");

  let memo: Memo | undefined;
  if (p.memo !== undefined && p.memo !== "") {
    const type = p.memo_type ?? "MEMO_TEXT", bytes = new TextEncoder().encode(p.memo).length;
    if (type === "MEMO_ID" && /^\d{1,20}$/.test(p.memo) && BigInt(p.memo) < 2n ** 64n) memo = { type: "id", value: BigInt(p.memo).toString() };
    else if (type === "MEMO_TEXT" && bytes <= 28) memo = { type: "text", value: p.memo };
    else if ((type === "MEMO_HASH" || type === "MEMO_RETURN") && fromBase64(p.memo)?.length === 32) memo = { type: type === "MEMO_HASH" ? "hash" : "return", value: p.memo };
    else return no("That link’s memo is damaged.");
    if (memo.type === "id" && !d.startsWith("G")) return no(d.startsWith("M") ? "That link gives two memos." : "That link’s address can’t take a memo.");
  }
  // "sign it and send it to us" instead of "pay it": the wallet would hand over a signed transaction
  if (p.callback) return no("That shop wants the signed payment itself. Orak only pays on Stellar.");
  if ([...(p.msg ?? "")].length > 300) return no("That link’s message is too long.");

  let claims: PayRequest["claims"];
  if (p.origin_domain !== undefined) {
    if (!p.signature) return no("That link names a shop and doesn’t prove it.");
    if (!/^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/i.test(p.origin_domain)) return no("That link’s shop name is damaged.");
    const signature = fromBase64(p.signature);
    if (signature?.length !== 64) return no("That link’s signature is damaged.");
    claims = { domain: p.origin_domain.toLowerCase(), signature };
  }
  return { uri, destination: d, amount: p.amount, asset: issuer ? { code, issuer } : { code }, memo, msg: p.msg || undefined, claims };
}

/** What a shop signs: 35 zeros, a 4, a fixed prefix, and the link without its signature. */
export function signedPart(uri: string): Uint8Array {
  const text = new TextEncoder().encode("stellar.sep.7 - URI Scheme" + uri.replace(/&signature=[^&]*/, "").replace(/\?signature=[^&]*&?/, "?"));
  const out = new Uint8Array(36 + text.length);
  out[35] = 4;
  out.set(text, 36);
  return out;
}

/** The key in a domain's stellar.toml that signs its links: a plain top-level line, before the first table. */
export function signingKey(toml: string): string | undefined {
  const top = toml.split(/^\s*\[/m)[0];
  const key = /^\s*URI_REQUEST_SIGNING_KEY\s*=\s*(["'])(G[A-Z2-7]{55})\1/m.exec(top)?.[2];
  return key && StrKey.isValidEd25519PublicKey(key) ? key : undefined;
}
export const tomlUrl = (domain: string) => `https://${domain}/.well-known/stellar.toml`;

/** The shop's name, once its own key says that the link is its own. Always asks the domain again, as the standard wants. */
export async function checkOrigin(r: PayRequest, get: (url: string) => Promise<string> = getToml): Promise<{ domain: string; key: string } | null> {
  if (!r.claims) return null;
  const { domain, signature } = r.claims, toml = await get(tomlUrl(domain)).catch(() => no(`${domain} didn’t answer, so the link can’t be checked.`));
  const key = signingKey(toml) ?? no(`${domain} has no key for its links.`);
  if (!ed25519.verify(signature, signedPart(r.uri), StrKey.decodeEd25519PublicKey(key))) return no(`${domain} didn’t make this link, or somebody changed it.`);
  return { domain, key };
}
async function getToml(url: string): Promise<string> {
  const r = await fetch(url, { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`${r.status}`);
  const text = await r.text();
  if (text.length > 100_000) throw new Error("too long"); // SEP-0001's own limit
  return text;
}

/** Where the payment goes on chain. A memo that is a number travels in the address (M…), and the Orak reads it from what it signs.
 *  Any other memo can't go with a payment from a contract account: the network refuses a memo on such a transaction. */
export function payTo(r: PayRequest): { to: string; carries: boolean } {
  if (r.memo?.type === "id") return { to: new MuxedAccount(new Account(r.destination, "0"), r.memo.value).accountId(), carries: true };
  return { to: r.destination, carries: !r.memo };
}
export const units = (amount: string): bigint => {
  const [w, f = ""] = amount.split(".");
  return BigInt(w) * 10_000_000n + BigInt((f + "0000000").slice(0, 7));
};
function fromBase64(s: string): Uint8Array | undefined {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(s) || s.length % 4) return;
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

// ScVal encoders for the Orak account's contract types (contracts/orak-account/src/lib.rs). A #[contracttype]
// struct is an ScMap with symbol keys in sorted order; an enum variant is a Vec [Symbol(name), value];
// Option::None is Void. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { Address, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { MLDSA65_PK, MLDSA65_SIG } from "./network.js";

export const bytes = (b: Uint8Array) => xdr.ScVal.scvBytes(Uint8Array.from(b));
export const sym = (s: string) => xdr.ScVal.scvSymbol(s);
export const u32 = (n: number) => xdr.ScVal.scvU32(n);
export const u64 = (n: bigint | number) => nativeToScVal(BigInt(n), { type: "u64" });
export const i128 = (n: bigint | number) => nativeToScVal(BigInt(n), { type: "i128" });
export const addr = (a: string) => new Address(a).toScVal();
export const none = () => xdr.ScVal.scvVoid();
export const vec = (items: xdr.ScVal[]) => xdr.ScVal.scvVec(items);

/** A contracttype struct: keys sorted, as the host expects. */
export function struct(fields: Record<string, xdr.ScVal>): xdr.ScVal {
  const keys = Object.keys(fields).sort();
  return xdr.ScVal.scvMap(keys.map((k) => new xdr.ScMapEntry({ key: sym(k), val: fields[k] })));
}
export const variant = (name: string, value?: xdr.ScVal) => vec(value === undefined ? [sym(name)] : [sym(name), value]);

function need(b: Uint8Array, n: number, what: string) {
  if (b.length !== n) throw new Error(`${what} must be ${n} bytes, got ${b.length}`);
  return b;
}

export interface OrakKeys {
  ed: Uint8Array; // 32
  pq: Uint8Array; // 1952
}
export const orak = (k: OrakKeys) =>
  struct({ ed: bytes(need(k.ed, 32, "ed25519 key")), pq: bytes(need(k.pq, MLDSA65_PK, "ML-DSA-65 key")) });

export interface OrakSignature {
  device: number;
  ed: Uint8Array; // 64
  pq?: Uint8Array; // 3309, or missing (the attacker's ed25519-only try)
}
export const orakSig = (s: OrakSignature) =>
  struct({
    device: u32(s.device),
    ed: bytes(need(s.ed, 64, "ed25519 signature")),
    pq: s.pq ? bytes(need(s.pq, MLDSA65_SIG, "ML-DSA-65 signature")) : none(),
  });

export const proofOrak = (sigs: OrakSignature[]) =>
  variant("Orak", vec([...sigs].sort((a, b) => a.device - b.device).map(orakSig)));

export interface WebAuthnAssertion {
  authenticatorData: Uint8Array;
  clientDataJSON: Uint8Array;
  signature: Uint8Array; // compact r||s, low s
}
export const proofPasskey = (a: WebAuthnAssertion) =>
  variant(
    "Passkey",
    struct({
      authenticator_data: bytes(a.authenticatorData),
      client_data_json: bytes(a.clientDataJSON),
      signature: bytes(need(a.signature, 64, "P-256 signature")),
    }),
  );

export const proofAgent = (sig: Uint8Array) => variant("Agent", bytes(need(sig, 64, "agent signature")));

export interface AgentPolicy {
  key: Uint8Array;
  token: string;
  recipients: string[];
  perPayment: bigint;
  perDay: bigint;
}
export const agentPolicy = (p: AgentPolicy) =>
  struct({
    key: bytes(need(p.key, 32, "agent key")),
    token: addr(p.token),
    recipients: vec(p.recipients.map(addr)),
    per_payment: i128(p.perPayment),
    per_day: i128(p.perDay),
  });

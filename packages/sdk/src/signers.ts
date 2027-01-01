// The three kinds of approval the Orak account accepts, as AuthSigners for chain.ts:
//   orakSigner    an Orak (the physical device, the firmware in Espressif QEMU, or the software Orak in a page) signs
//                 ed25519 + ML-DSA-65, or ed25519 + Falcon-512 when it is asked to
//   agentSigner   an AI agent's own ed25519 key (software, by design: it is the agent's allowance key)
//   passkeySigner a P-256 WebAuthn assertion (the web app uses the browser's passkey; the CLI uses a software P-256
//                 key in WebAuthn format, labelled as such)
// Every Orak signature is checked here before it goes anywhere, so a bad device answer fails loudly on the laptop.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { ed25519 } from "@noble/curves/ed25519.js";
import { p256 } from "@noble/curves/nist.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { falcon512padded } from "@noble/post-quantum/falcon.js";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import type { xdr } from "@stellar/stellar-sdk";
import { toB64Url, toHex } from "./bytes.js";
import type { AuthRequest, AuthSigner } from "./chain.js";
import { OrakLink, PANEL, type Claim, type Keys, type PqScheme, type Review, type Signed, type SignerKind } from "./protocol.js";
import { AGENT_CONTEXT, FALCON512_SIG, FALCON_CONTEXT, ORAK_CONTEXT } from "./network.js";
import { proofAgent, proofOrak, proofPasskey, type OrakSignature } from "./scval.js";

const utf8 = (s: string) => new TextEncoder().encode(s);
const cat = (...a: Uint8Array[]) => {
  const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0));
  let o = 0;
  for (const x of a) {
    out.set(x, o);
    o += x.length;
  }
  return out;
};

/** What every signature covers: sha256 of the authorization preimage, as the network computes it. */
export const payloadOf = (preimage: Uint8Array) => sha256(preimage);

/** Both halves of an Orak approval, checked against the device's public keys. Throws on anything off. The length says which kind the
 *  second half is, as it does for the contract. */
export function verifyOrak(keys: Pick<Keys, "ed" | "pq" | "falcon">, payload: Uint8Array, s: Pick<Signed, "ed" | "pq">) {
  if (!ed25519.verify(s.ed, cat(utf8(ORAK_CONTEXT), payload), keys.ed))
    throw new Error("the Orak's ed25519 signature does not verify");
  if (s.pq.length === FALCON512_SIG) {
    if (!keys.falcon) throw new Error("a Falcon-512 signature, and no Falcon key to check it with");
    if (!falcon512padded.verify(s.pq, cat(utf8(FALCON_CONTEXT), payload), keys.falcon)) throw new Error("the Orak's Falcon-512 signature does not verify");
  } else if (!ml_dsa65.verify(s.pq, payload, keys.pq, { context: utf8(ORAK_CONTEXT) }))
    throw new Error("the Orak's ML-DSA-65 signature does not verify");
}

/** One step of an Orak approval, for logs and the web app. */
export interface OrakEvent {
  device: number;
  signer: SignerKind;
  review?: Review;
  signed?: Omit<Signed, "payload" | "ed" | "pq"> & { pqBytes: number };
  screenshots?: string[];
}

export interface OrakSignerOptions {
  /** the device's slot in the account's Orak list */
  slot: number;
  link: OrakLink;
  keys: Keys;
  /** what the laptop claims the payment is (the device compares it with the bytes) */
  claim?: Claim;
  /** QEMU only: inject the hold (or the Reject tap) with a finger over serial, or "manual" to leave it to the caller
   * (the bridge waits for the person to hold the web app's button); ignored for the physical device */
  qemuAction?: "hold" | "reject" | "manual";
  /** QEMU only: called with the review on screen, before the finger (for screenshots) */
  onReview?: (r: Review) => Promise<void> | void;
  onSigned?: (s: Signed) => Promise<void> | void;
  /** how long to wait for the person, in ms (default three minutes) */
  waitMs?: number;
  /** the quantum-safe half: ML-DSA-65, or Falcon-512 on an account that takes it (and `keys.falcon` to check it with) */
  pq?: PqScheme;
  events?: OrakEvent[];
}

/** Asks one Orak for its approval of one auth entry. */
export async function orakApprove(o: OrakSignerOptions, req: AuthRequest): Promise<OrakSignature> {
  const signer = o.link.hello?.signer;
  if (signer === "host-test") throw new Error("refusing a host-test harness signature for a network transaction");
  const { id, review } = await o.link.request(req.preimage, o.claim, o.pq);
  if (review.payload !== toHex(req.payload))
    throw new Error(`the Orak hashed a different payload (${review.payload}) than the laptop (${toHex(req.payload)})`);
  const answer = o.link.outcome(id, o.waitMs); // listening before anything else is awaited: a quick hang-up must not be missed
  answer.catch(() => {});
  await o.onReview?.(review);
  if (signer === "qemu" && o.qemuAction !== "manual") {
    const act = o.qemuAction ?? "hold";
    const at = act === "hold" ? PANEL.hold : review.mismatch ? PANEL.rejectWide : PANEL.reject;
    await o.link.touch(at.x, at.y, act === "hold" ? PANEL.holdMs : 120);
  }
  const signed = await answer;
  if ((signed.pq.length === FALCON512_SIG) !== (o.pq === "falcon-512")) throw new Error("the Orak signed with the other quantum-safe signature, not the one it was asked for");
  verifyOrak(o.keys, req.payload, signed);
  await o.onSigned?.(signed);
  o.events?.push({
    device: o.slot,
    signer: signed.signer,
    review,
    signed: { id: signed.id, signer: signed.signer, signMs: signed.signMs, attempts: signed.attempts, pqBytes: signed.pq.length },
  });
  return { device: o.slot, ed: signed.ed, pq: signed.pq };
}

/** An AuthSigner for one or more Oraks (the treasury asks two). */
export function orakSigner(devices: OrakSignerOptions[]): AuthSigner {
  return async (req) => {
    const sigs: OrakSignature[] = [];
    for (const d of devices) sigs.push(await orakApprove(d, req));
    return proofOrak(sigs);
  };
}

/** The classical half of an Orak approval, made with a stolen ed25519 secret. */
export const ed25519Half = (payload: Uint8Array, edSecret: Uint8Array) => ed25519.sign(cat(utf8(ORAK_CONTEXT), payload), edSecret);

/** The hacked-laptop attacker: it holds the ed25519 key and nothing else. */
export function ed25519OnlySigner(slot: number, edSecret: Uint8Array): AuthSigner {
  return async (req) => proofOrak([{ device: slot, ed: ed25519Half(req.payload, edSecret) }]);
}

export function agentSigner(secret: Uint8Array): AuthSigner {
  return async (req) => proofAgent(ed25519.sign(cat(utf8(AGENT_CONTEXT), req.payload), secret));
}

/**
 * A WebAuthn assertion made by a SOFTWARE P-256 key, in exactly the browser's format (authenticatorData ||
 * sha256(clientDataJSON), challenge = base64url(payload)). The web app uses a real passkey instead; demos that use
 * this say so ("software P-256 passkey").
 */
export function softwarePasskeySigner(secret: Uint8Array, rpId = "orak.local", origin = "https://orak.local"): AuthSigner {
  return async (req) => {
    const ad = cat(sha256(utf8(rpId)), new Uint8Array([0x05, 0, 0, 0, 1]));
    const cdj = utf8(
      JSON.stringify({ type: "webauthn.get", challenge: toB64Url(req.payload), origin, crossOrigin: false }),
    );
    const msg = sha256(cat(ad, sha256(cdj)));
    const sig = p256.sign(msg, secret, { prehash: false, lowS: true });
    return proofPasskey({ authenticatorData: ad, clientDataJSON: cdj, signature: sig });
  };
}
export const softwarePasskeyPublic = (secret: Uint8Array) => p256.getPublicKey(secret, false);

export type { xdr };

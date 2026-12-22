// A real browser passkey (Touch ID, Windows Hello, a phone or a security key) as the account's recovery key: a P-256
// WebAuthn assertion over the Soroban authorization payload, in the shape contracts/orak-account checks.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { p256 } from "@noble/curves/nist.js";
import { fromB64, proofPasskey, toB64, type AuthSigner } from "orak-stellar-sdk/browser";

export interface SavedPasskey { id: string; pub: string }

/** Passkeys need a secure page whose host is a name: https, or localhost (not 127.0.0.1). */
export const passkeysWork = () => window.isSecureContext && "PublicKeyCredential" in window && !/^\d+(\.\d+){3}$/.test(location.hostname);

function plain(e: unknown): Error {
  const n = (e as Error)?.name;
  if (n === "NotAllowedError") return new Error("The passkey prompt was closed. Nothing changed.");
  if (n === "NotSupportedError") return new Error("This browser or key can't make a P-256 passkey.");
  return e as Error;
}

export async function createPasskey(): Promise<SavedPasskey> {
  const cred = (await navigator.credentials
    .create({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rp: { name: "Orak Stellar" },
        user: { id: crypto.getRandomValues(new Uint8Array(16)), name: "Orak testnet recovery", displayName: "Orak testnet recovery" },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }],
        authenticatorSelection: { userVerification: "preferred", residentKey: "preferred" },
        timeout: 120_000,
      },
    })
    .catch((e) => {
      throw plain(e);
    })) as PublicKeyCredential;
  const spki = (cred.response as AuthenticatorAttestationResponse).getPublicKey();
  if (!spki) throw new Error("This passkey isn't P-256, which is what Stellar can check.");
  const pub = new Uint8Array(spki).slice(-65); // the SPKI of an uncompressed P-256 point ends with 04 || x || y
  if (pub.length !== 65 || pub[0] !== 4) throw new Error("This passkey isn't P-256, which is what Stellar can check.");
  return { id: toB64(new Uint8Array(cred.rawId)), pub: toB64(pub) };
}

export const passkeySigner =
  (k: SavedPasskey): AuthSigner =>
  async (req) => {
    const cred = (await navigator.credentials
      .get({
        publicKey: {
          challenge: Uint8Array.from(req.payload),
          allowCredentials: [{ type: "public-key", id: Uint8Array.from(fromB64(k.id)) }],
          userVerification: "preferred",
          timeout: 120_000,
        },
      })
      .catch((e) => {
        throw plain(e);
      })) as PublicKeyCredential;
    const r = cred.response as AuthenticatorAssertionResponse;
    // Browsers answer DER and may use a high s; Soroban wants 64 bytes with a low one.
    const sig = p256.Signature.fromBytes(new Uint8Array(r.signature), "der");
    const low = sig.hasHighS() ? new p256.Signature(sig.r, p256.Point.Fn.ORDER - sig.s) : sig;
    return proofPasskey({
      authenticatorData: new Uint8Array(r.authenticatorData),
      clientDataJSON: new Uint8Array(r.clientDataJSON),
      signature: low.toBytes("compact"),
    });
  };

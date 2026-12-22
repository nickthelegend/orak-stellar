// The Orak's key derivation in TypeScript (firmware: src/core/keys.h). Only the ed25519 half: it is what the "steal the
// ed25519 key" attack takes from a software Orak's storage, and what the firmware tests check the device against.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { hmac } from "@noble/hashes/hmac.js";
import { sha512 } from "@noble/hashes/sha2.js";
import { entropyToMnemonic, mnemonicToSeedSync } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";

/** SLIP-0010 for ed25519, every index hardened. */
export function slip10(seed: Uint8Array, path: number[]): Uint8Array {
  let I = hmac(sha512, new TextEncoder().encode("ed25519 seed"), seed);
  for (const i of path) {
    const data = new Uint8Array(37);
    data.set(I.subarray(0, 32), 1);
    new DataView(data.buffer).setUint32(33, (i | 0x80000000) >>> 0);
    I = hmac(sha512, I.subarray(32), data);
  }
  return I.slice(0, 32);
}

/** The ed25519 secret (SEP-0005 account 0) behind 32 bytes of Orak entropy. */
export function ed25519FromEntropy(entropy: Uint8Array): Uint8Array {
  return slip10(mnemonicToSeedSync(entropyToMnemonic(entropy, wordlist)), [44, 148, 0]);
}

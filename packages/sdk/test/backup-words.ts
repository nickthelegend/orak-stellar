// The 24 backup words without the firmware: the keys they stand for (@scure/bip39, a SLIP-0010 written here,
// @noble/post-quantum) and how a person types them on the Orak, from the word list alone. Copyright (c) 2026 Nivesh Gajengi. MIT License.
import { hmac } from "@noble/hashes/hmac.js";
import { sha512 } from "@noble/hashes/sha2.js";
import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { mnemonicToSeedSync } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { Keypair } from "@stellar/stellar-sdk";

/** SEP-0005's own published phrase: a public test vector. */
export const SEP5_24 =
  "bench hurt jump file august wise shallow faculty impulse spring exact slush thunder author capable act festival slice deposit sauce coconut afford frown better";
export const SEP5_24_ACCOUNT0 = "GC3MMSXBWHL6CPOAVERSJITX7BH76YU252WGLUOM5CJX3E7UCYZBTPJQ";

const enc = new TextEncoder();
function slip10(seed: Uint8Array, path: number[]) {
  let I = hmac(sha512, enc.encode("ed25519 seed"), seed);
  for (const i of path) {
    const data = new Uint8Array(37);
    data.set(I.slice(0, 32), 1);
    new DataView(data.buffer).setUint32(33, (i | 0x80000000) >>> 0);
    I = hmac(sha512, I.slice(32), data);
  }
  return I.slice(0, 32);
}
export function independentKeys(words: string) {
  const seed = mnemonicToSeedSync(words);
  const edSecret = slip10(seed, [44, 148, 0]);
  const xi = hmac(sha512, enc.encode("Orak ML-DSA-65 seed v1"), seed).slice(0, 32);
  const pq = ml_dsa65.keygen(xi);
  return { address: Keypair.fromRawEd25519Seed(Buffer.from(edSecret)).publicKey(), edSecret, xi, pq };
}

/** Backup words as presses on the phone's twelve keys, from the word list alone: digits until the word is one of the four on the
 *  screen, 0 to move to it, # to take it. */
const digit = (c: string) => "22233344455566677778889999"[c.charCodeAt(0) - 97], code = (w: string) => [...w].map(digit).join("");
export function matches(typed: string) {
  const fit = wordlist.filter((w) => code(w).startsWith(typed));
  return [...fit.filter((w) => w.length === typed.length), ...fit.filter((w) => w.length > typed.length)];
}
export function presses(word: string) {
  for (let n = 1; ; n++) {
    const typed = code(word).slice(0, n), at = matches(typed).indexOf(word);
    if (at < 4 || n === word.length) return typed + "0".repeat(at) + "#";
  }
}
export const typeAll = (words: string) => words.split(" ").map(presses).join("");

/* The backup words (BIP39) and the key paths that make the same words open the same account in other wallets:
 * SLIP-0010 ed25519 (Solana, Phantom: m/44'/501'/0'/0') and BIP32 secp256k1 (Base, MetaMask: m/44'/60'/0'/0/0,
 * in bip32.c where the edition has secp256k1). Plain C with its own SHA-512, tested on the host against the published
 * vectors only: trezor/python-mnemonic vectors.json, SLIP-0010's test vectors and BIP39's english.txt.
 *
 * The words are secret. Nothing here logs, prints or keeps them: callers wipe what they pass in.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/* ---- SHA-512 and what BIP39 / SLIP-0010 / BIP32 build on it */
typedef struct {
  uint64_t h[8];
  uint8_t buf[128];
  uint64_t len; /* bytes so far */
  size_t n;     /* bytes in buf */
} gk_sha512;
void gk_sha512_init(gk_sha512 *c);
void gk_sha512_update(gk_sha512 *c, const uint8_t *d, size_t n);
void gk_sha512_final(gk_sha512 *c, uint8_t out[64]);
void gk_sha512_once(const uint8_t *d, size_t n, uint8_t out[64]);
void gk_hmac_sha512(const uint8_t *key, size_t klen, const uint8_t *msg, size_t mlen, uint8_t out[64]);
/** PBKDF2-HMAC-SHA512, out at most 64 bytes (one block: all BIP39 needs). */
void gk_pbkdf2_sha512(const uint8_t *pw, size_t pwlen, const uint8_t *salt, size_t slen, uint32_t iter, uint8_t *out, size_t outlen);

/* ---- BIP39, English */
#define BIP39_WORDS 2048
#define BIP39_MAX_WORDS 24
const char *bip39_word(int i);   /* 0..2047 */
int bip39_find(const char *w);   /* index of the exact word, or -1 */
/** The words starting with `prefix` (in list order), at most `cap`; returns how many there are in all. Every English
 *  word is fixed by its first 4 letters, so a 4-letter prefix gives at most one. */
int bip39_prefix(const char *prefix, int *out, int cap);
/** Entropy of 16, 20, 24, 28 or 32 bytes to 12..24 word indices (11 bits each, the checksum in the last word). */
int bip39_from_entropy(const uint8_t *ent, size_t n, uint16_t *idx);
/** Back again, checking the checksum: the entropy length, or 0 if the words don't check out (wrong count or sum). */
size_t bip39_to_entropy(const uint16_t *idx, int nwords, uint8_t *ent);
/** The 64-byte seed: PBKDF2-HMAC-SHA512(words joined by spaces, "mnemonic" + passphrase, 2048). NFKD is the identity
 *  for the English list and ASCII passphrases (the device uses none). */
void bip39_seed(const uint16_t *idx, int nwords, const char *passphrase, uint8_t seed[64]);

/* ---- SLIP-0010 ed25519 (hardened steps only, as the spec allows) */
#define BIP32_H 0x80000000u
/** False if a step isn't hardened. key = the ed25519 private seed (what sol_pubkey takes). */
bool slip10_ed25519(const uint8_t *seed, size_t n, const uint32_t *path, int depth, uint8_t key[32], uint8_t chain[32]);

/** Solana's account 0, as Phantom and Solflare derive it: m/44'/501'/0'/0'. */
void bip39_solana_key(const uint8_t seed[64], uint8_t key[32]);
/** Solana account n: m/44'/501'/n'/0' (account 1 is the bot's key on the Orak). */
void bip39_solana_key_n(const uint8_t seed[64], uint32_t account, uint8_t key[32]);

#ifdef __cplusplus
}
#endif

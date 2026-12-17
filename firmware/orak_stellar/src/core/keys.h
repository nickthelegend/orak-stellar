/* Orak Stellar's two keys, both from the same backup words.
 *
 *   24 words (256 bits of entropy from the device RNG, BIP39 English)
 *     -> BIP39 seed S = PBKDF2-HMAC-SHA512(words, "mnemonic", 2048)            64 bytes
 *     -> ed25519 key  = SLIP-0010(S, m/44'/148'/0')   (SEP-0005: the same G address any Stellar wallet derives)
 *     -> ML-DSA xi    = HMAC-SHA512(key "Orak ML-DSA-65 seed v1", S)[0..32]    32 bytes, FIPS 204 KeyGen_internal(xi)
 *
 * The two branches are independent HMAC outputs of S: learning the ed25519 key (a stolen laptop copy, or one day a
 * quantum computer working back from the public key) says nothing about xi. Restoring the words on a fresh Orak
 * gives the same two keys byte for byte (firmware/test checks this against the TypeScript SDK).
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#pragma once
#include <stdint.h>
#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif

#define OK_MLDSA_LABEL "Orak ML-DSA-65 seed v1"

/* seed: the 64-byte BIP39 seed. ed_secret: the ed25519 private seed (32). xi: the ML-DSA-65 key generation seed. */
void ok_derive(const uint8_t seed[64], uint8_t ed_secret[32], uint8_t xi[32]);

#ifdef __cplusplus
}
#endif

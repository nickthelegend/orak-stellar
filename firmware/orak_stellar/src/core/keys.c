/* See keys.h. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "keys.h"
#include "bip39.h"
#include "hash.h"
#include <string.h>

void ok_derive(const uint8_t seed[64], uint8_t ed_secret[32], uint8_t xi[32]) {
  static const uint32_t SEP5[3] = {44 | BIP32_H, 148 | BIP32_H, 0 | BIP32_H};
  uint8_t chain[32], mac[64];
  slip10_ed25519(seed, 64, SEP5, 3, ed_secret, chain);
  gk_hmac_sha512((const uint8_t *)OK_MLDSA_LABEL, strlen(OK_MLDSA_LABEL), seed, 64, mac);
  memcpy(xi, mac, 32);
  orak_gone(mac, sizeof mac);
  orak_gone(chain, sizeof chain);
}

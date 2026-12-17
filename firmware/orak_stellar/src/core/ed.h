/* ed25519 for Orak Stellar, over the vendored rweather/Crypto Ed25519 (src/ed25519, MIT), as in Orak Solana.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#pragma once
#include <stdint.h>
#include <stddef.h>
#include <stdbool.h>
#ifdef __cplusplus
extern "C" {
#endif
void ok_ed_pub(const uint8_t secret[32], uint8_t pub[32]);
void ok_ed_sign(const uint8_t secret[32], const uint8_t pub[32], const uint8_t *msg, size_t n, uint8_t sig[64]);
bool ok_ed_verify(const uint8_t pub[32], const uint8_t *msg, size_t n, const uint8_t sig[64]);
#ifdef __cplusplus
}
#endif

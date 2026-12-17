/* See ed.h. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "ed.h"
#include "../ed25519/Ed25519.h"

extern "C" void ok_ed_pub(const uint8_t secret[32], uint8_t pub[32]) { Ed25519::derivePublicKey(pub, secret); }
extern "C" void ok_ed_sign(const uint8_t secret[32], const uint8_t pub[32], const uint8_t *msg, size_t n, uint8_t sig[64]) {
  Ed25519::sign(sig, secret, pub, msg, n);
}
extern "C" bool ok_ed_verify(const uint8_t pub[32], const uint8_t *msg, size_t n, const uint8_t sig[64]) {
  return Ed25519::verify(sig, pub, msg, n);
}

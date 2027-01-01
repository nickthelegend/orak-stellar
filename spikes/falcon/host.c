/* Host check: key from a seed, one Falcon-512 signature (original Round-3 hash), printed as hex.
 * Copyright (c) 2026 Nivesh Gajengi. MIT licence. */
#include <stdio.h>
#include <string.h>
#include "fndsa.h"
static void hex(const char *n, const uint8_t *b, size_t l) { printf("%s ", n); for (size_t i = 0; i < l; i++) printf("%02x", b[i]); printf("\n"); }
int main(void)
{
  uint8_t seed[32], rnd[40], sk[FNDSA_SIGN_KEY_SIZE(9)], pk[FNDSA_VRFY_KEY_SIZE(9)], sig[FNDSA_SIGNATURE_SIZE(9)];
  static uint8_t tmp[30239 + 8];
  const char *msg = "orak-stellar/falcon-512/v1ORAK-STELLAR-GATE-PAYLOAD-HASH-1"; /* domain || payload */
  for (int i = 0; i < 32; i++) seed[i] = (uint8_t)i;
  for (int i = 0; i < 40; i++) rnd[i] = (uint8_t)(0x80 + i);
  if (!fndsa_keygen_seeded_temp(9, seed, 32, sk, pk, tmp, sizeof tmp)) { fprintf(stderr, "keygen failed\n"); return 1; }
  size_t n = fndsa_sign_seeded_temp(sk, sizeof sk, "", 0, "\xFF", msg, 58, rnd, 40, sig, sizeof sig, tmp, sizeof tmp);
  if (!n) { fprintf(stderr, "sign failed\n"); return 1; }
  if (!fndsa_verify(sig, n, pk, sizeof pk, "", 0, "\xFF", msg, 58)) { fprintf(stderr, "own verify failed\n"); return 1; }
  hex("pk", pk, sizeof pk); hex("sig", sig, n); fprintf(stderr, "sk %zu pk %zu sig %zu bytes\n", sizeof sk, sizeof pk, n);
  return 0;
}

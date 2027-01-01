/* Keys and signatures for the account contract's Falcon tests, made by the Orak's own signer (src/core/falcon.c):
 *   make -C firmware/test falcon-vectors > contracts/orak-account/src/test/falcon.txt
 * Test keys: each seed is one byte, 32 times. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "../orak_stellar/src/core/falcon.h"
#include <stdio.h>
#include <string.h>
static void hex(const uint8_t *b, size_t n) { for (size_t i = 0; i < n; i++) printf("%02x", b[i]); }
int main(void) {
  const int who[] = {10, 11, 12, 99};
  for (int k = 0; k < 4; k++) {
    uint8_t seed[32], pk[OK_FALCON_PK], sig[OK_FALCON_SIG], rnd[OK_FALCON_RND] = {0}, p[32];
    memset(seed, who[k], 32);
    if (!ok_falcon_public(seed, pk)) return 1;
    printf("key %d ", who[k]), hex(pk, sizeof pk), puts("");
    for (int m = 7; m <= 8; m++) {
      memset(p, m, 32);
      if (!ok_falcon_sign(seed, p, rnd, sig)) return 1;
      printf("sig %d %d ", who[k], m), hex(sig, sizeof sig), puts("");
    }
  }
}

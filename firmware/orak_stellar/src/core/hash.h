// SHA-256 for Orak Solana. Copyright (c) 2026 Nivesh Gajengi. MIT License.
#pragma once
#include <stdint.h>
#include <stddef.h>
#include <string.h>
#ifdef __cplusplus
extern "C" {
#endif

/* Clears a secret for good. A compiler may drop a plain memset() on memory that nobody reads again, and Android's did
 * (../../../test/test_leftovers.c). The empty asm says that somebody might. */
static inline void orak_gone(void *p, size_t n) {
  memset(p, 0, n);
  __asm__ __volatile__("" : : "r"(p) : "memory");
}

typedef struct { uint32_t h[8]; uint8_t buf[64]; uint64_t total; size_t n; } orak_sha256;
void orak_sha256_init(orak_sha256 *c);
void orak_sha256_update(orak_sha256 *c, const uint8_t *data, size_t len);
void orak_sha256_final(orak_sha256 *c, uint8_t out[32]);
void orak_sha256_once(const uint8_t *data, size_t len, uint8_t out[32]);

#ifdef __cplusplus
}
#endif

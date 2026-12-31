/* malloc() and free() for test_leftovers.c: what is given back stays as it is, to be looked at. A file of its own, because the
 * compiler has to see the usual two while it builds the Orak: it knows what free() means, and that is why it may drop a
 * memset() before it. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include <stddef.h>
#include <stdint.h>

#define ALL (8u << 20)
_Alignas(16) uint8_t HEAP[ALL];
size_t HEAP_N;
void *malloc(size_t n) {
  size_t at = HEAP_N;
  if (n > ALL - at) return NULL;
  HEAP_N = at + ((n + 15) & ~(size_t)15);
  return HEAP + at;
}
void free(void *p) { (void)p; }
void arc4random_buf(void *b, size_t n) { /* the same dice every time, on every system */
  static uint8_t x = 1;
  for (uint8_t *p = (uint8_t *)b; n--; x = (uint8_t)(x * 5 + 77)) *p++ = x;
}

/* A tiny libc for the browser build: what the firmware and LVGL call, nothing else. Memory comes from LVGL's own
 * allocator and snprintf from LVGL's own printf, so there is one of each. Built with -fno-builtin.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "lvgl.h"
#include <stdarg.h>
#include <stddef.h>
#include <stdint.h>

void *memcpy(void *d, const void *s, size_t n) {
  uint8_t *a = d;
  const uint8_t *b = s;
  while (n--) *a++ = *b++;
  return d;
}
void *memmove(void *d, const void *s, size_t n) {
  uint8_t *a = d;
  const uint8_t *b = s;
  if (a < b)
    while (n--) *a++ = *b++;
  else
    while (n--) a[n] = b[n];
  return d;
}
void *memset(void *d, int c, size_t n) {
  uint8_t *a = d;
  while (n--) *a++ = (uint8_t)c;
  return d;
}
int memcmp(const void *a, const void *b, size_t n) {
  const uint8_t *x = a, *y = b;
  for (; n--; x++, y++)
    if (*x != *y) return *x - *y;
  return 0;
}
size_t strlen(const char *s) {
  size_t n = 0;
  while (s[n]) n++;
  return n;
}
int strcmp(const char *a, const char *b) {
  while (*a && *a == *b) a++, b++;
  return (uint8_t)*a - (uint8_t)*b;
}
int strncmp(const char *a, const char *b, size_t n) {
  while (n && *a && *a == *b) a++, b++, n--;
  return n ? (uint8_t)*a - (uint8_t)*b : 0;
}
char *strchr(const char *s, int c) {
  for (;; s++) {
    if (*s == (char)c) return (char *)s;
    if (!*s) return NULL;
  }
}
char *strrchr(const char *s, int c) {
  const char *r = NULL;
  for (;; s++) {
    if (*s == (char)c) r = s;
    if (!*s) return (char *)r;
  }
}
char *strstr(const char *h, const char *n) {
  size_t k = strlen(n);
  for (; *h; h++)
    if (!strncmp(h, n, k)) return (char *)h;
  return k ? NULL : (char *)h;
}
char *strcpy(char *d, const char *s) {
  char *e = d;
  while ((*e++ = *s++)) {}
  return d;
}
char *strcat(char *d, const char *s) {
  strcpy(d + strlen(d), s);
  return d;
}

void *malloc(size_t n) { return lv_malloc(n); }
void *realloc(void *p, size_t n) { return lv_realloc(p, n); }
void free(void *p) {
  if (p) lv_free(p);
}
void abort(void) { __builtin_trap(); }

int snprintf(char *out, size_t cap, const char *fmt, ...) {
  va_list a;
  va_start(a, fmt);
  int n = lv_vsnprintf(out, cap, fmt, a);
  va_end(a);
  return n;
}

/* 64 x 64 -> 128 bits for Falcon's key maker: clang calls it, and there is no compiler-rt in this build. In 32-bit halves, so that it
 * can't call itself. */
__int128 __multi3(__int128 a, __int128 b) {
  uint64_t al = (uint64_t)a, bl = (uint64_t)b, ah = (uint64_t)((unsigned __int128)a >> 64), bh = (uint64_t)((unsigned __int128)b >> 64);
  uint64_t a0 = (uint32_t)al, a1 = al >> 32, b0 = (uint32_t)bl, b1 = bl >> 32;
  uint64_t p0 = a0 * b0, p1 = a0 * b1, p2 = a1 * b0, p3 = a1 * b1;
  uint64_t mid = (p0 >> 32) + (uint32_t)p1 + (uint32_t)p2;
  uint64_t lo = (mid << 32) | (uint32_t)p0, hi = p3 + (p1 >> 32) + (p2 >> 32) + (mid >> 32) + al * bh + ah * bl;
  return (__int128)(((unsigned __int128)hi << 64) | lo);
}

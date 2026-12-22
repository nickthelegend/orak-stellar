#pragma once
#include <stddef.h>
#ifdef __cplusplus
extern "C" {
#endif
void *malloc(size_t n);
void *realloc(void *p, size_t n);
void free(void *p);
void abort(void) __attribute__((noreturn));
#define abs(x) __builtin_abs(x)
#define labs(x) __builtin_labs(x)
#ifdef __cplusplus
}
#endif

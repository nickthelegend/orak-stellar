/* The two C++ runtime hooks the ed25519 classes' vtables name. Nothing on the signing path calls them.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include <stddef.h>
extern "C" void __cxa_pure_virtual() { __builtin_trap(); }
void operator delete(void *) noexcept { __builtin_trap(); }
void operator delete(void *, size_t) noexcept { __builtin_trap(); }

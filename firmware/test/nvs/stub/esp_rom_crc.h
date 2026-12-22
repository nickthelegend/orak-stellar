#pragma once
#include <stdint.h>
static inline uint32_t esp_rom_crc32_le(uint32_t c, const uint8_t *b, uint32_t n) { c = ~c; while (n--) { c ^= *b++; for (int k = 0; k < 8; k++) c = c & 1 ? c >> 1 ^ 0xedb88320u : c >> 1; } return ~c; }

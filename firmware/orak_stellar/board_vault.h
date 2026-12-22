/* The vault's flash on the ESP32: a partition of its own, and what older firmware left elsewhere.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#pragma once
#include "esp_flash.h"
#include "esp_partition.h"
extern "C" {
#include "src/core/vault.h"
}

static const esp_partition_t *part(uint8_t subtype, const char *name) {
  return esp_partition_find_first((esp_partition_type_t)0x40, (esp_partition_subtype_t)subtype, name);
}
/* Not there when only the app was updated and the partition table is still the old one. Then every answer is "no", and
 * the vault changes nothing. */
static const esp_partition_t *vault_part(void) {
  static const esp_partition_t *p = part(1, "keys");
  return p;
}
/* Does this chip's flash read right through the driver that the vault uses? The partition table's first bytes are known. If they
 * come back wrong, so would the keys, and they could be taken for a torn record and cleared. (Found in Espressif QEMU, whose
 * flash answers quad reads one byte off; its image reads with two lines.) */
static bool reads_right(void) {
  static const uint8_t nvs[16] = {0xaa, 0x50, 1, 2, 0, 0x90, 0, 0, 0, 0x50, 0, 0, 'n', 'v', 's', 0};
  static int known = -1;
  uint8_t b[16];
  if (known < 0) known = esp_flash_read(NULL, b, 0x8000, sizeof b) == ESP_OK && !memcmp(b, nvs, sizeof b);
  return known;
}
static bool v_read(uint32_t at, void *to, size_t n) { return vault_part() && reads_right() && esp_partition_read(vault_part(), at, to, n) == ESP_OK; }
static bool v_write(uint32_t at, const void *from, size_t n) { return vault_part() && esp_partition_write(vault_part(), at, from, n) == ESP_OK; }
static bool v_erase(uint32_t at) { return vault_part() && esp_partition_erase_range(vault_part(), at, KV_SECTOR) == ESP_OK; }
static void v_rng(uint8_t *b, size_t n) { esp_fill_random(b, n); }
static uint32_t v_now(void) { return millis(); }

/* A crash dump from older firmware can hold a piece of a key. This one has no partition to write any. */
static bool v_tidy(void) {
  const esp_partition_t *p = part(2, "olddump");
  static uint32_t b[256];
  for (uint32_t at = 0; p && at < p->size; at += KV_SECTOR) {
    bool blank = true;
    for (uint32_t i = 0; blank && i < KV_SECTOR; i += sizeof b) {
      if (esp_partition_read(p, at + i, b, sizeof b) != ESP_OK) return false;
      for (uint32_t w : b) blank &= w == 0xffffffff;
    }
    if (!blank && esp_partition_erase_range(p, at, KV_SECTOR) != ESP_OK) return false;
  }
  return true;
}

/* Before the vault the 32 bytes were an NVS blob, "ent" in our own namespace. */
#define NVS_SPACE "orak-xlm"
static bool v_old_load(kv_keys *k) {
  k->kind = OA_KEYS_WORDS, k->n = 32;
  return prefs.isKey("ent") && prefs.getBytes("ent", k->b, 32) == 32;
}
/* NVS only marks a removed blob as erased and leaves its bytes in the flash until it needs the page. So its bytes are
 * overwritten with zeros here, today's and every older copy's, and nothing else in NVS is touched: another edition's
 * wallet may live there. A page is a header of 32 bytes, 2 bits for each entry (3 empty, 2 written, 0 erased), then 126
 * entries of 32 bytes: namespace, type, how many entries it spans, chunk, CRC, key[16], data[8]. */
static bool v_old_erase(void) {
  const esp_partition_t *p = esp_partition_find_first(ESP_PARTITION_TYPE_DATA, ESP_PARTITION_SUBTYPE_DATA_NVS, NULL);
  static uint8_t page[KV_SECTOR], zero[32];
  if (!p || (prefs.isKey("ent") && !prefs.remove("ent"))) return false;
  int space = -1;
  for (int pass = 0; pass < 2; pass++) /* first the number that NVS gave our namespace, then its blobs */
    for (uint32_t at = 0; at < p->size; at += sizeof page) {
      if (esp_partition_read(p, at, page, sizeof page) != ESP_OK) return false;
      for (int i = 0; i < 126; i++) {
        const uint8_t *e = page + 64 + i * 32;
        int state = page[32 + i / 4] >> i % 4 * 2 & 3;
        if (state == 3) continue;
        bool ours = pass ? e[0] == space && e[1] == 0x42 && !strncmp((const char *)e + 8, "ent", 16)
                         : state == 2 && e[0] == 0 && e[1] == 0x01 && !strncmp((const char *)e + 8, NVS_SPACE, 16);
        if (!pass && ours) space = e[24];
        for (int k = 1; pass && ours && !state && k < e[2] && i + k < 126; k++)
          if (esp_partition_write(p, at + 64 + (i + k) * 32, zero, 32) != ESP_OK) return false;
      }
    }
  return true;
}

static const kv_port VAULT = {v_read, v_write, v_erase, v_rng, v_now, v_tidy, v_old_load, nullptr, nullptr, v_old_erase};

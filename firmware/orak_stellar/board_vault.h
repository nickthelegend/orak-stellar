/* The vault's flash on the ESP32: a partition of its own, and what older firmware left elsewhere.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#pragma once
#include "esp_flash.h"
#include "esp_partition.h"
#include "nvs_flash.h"
extern "C" {
#include "src/core/settings.h"
#include "src/core/vault.h"
}

static const esp_partition_t *part(uint8_t subtype, const char *name) {
  return esp_partition_find_first((esp_partition_type_t)0x40, (esp_partition_subtype_t)subtype, name);
}
/* Our two sectors, and only where partitions.csv has them. Orak Solana and Orak Base call theirs "keys" too, right behind ours: with the
 * partition table of one of them under this app, as an install that stopped halfway can leave it, theirs would be opened, or wiped. None,
 * too, when only the app was updated and the table is still an older one. Then every answer is "no", nothing is read, written or erased,
 * and the settings aren't started either. */
#define KEYS_AT 0x310000
static const esp_partition_t *vault_part(void) {
  static const esp_partition_t *p = part(1, "keys");
  return p && p->address == KEYS_AT && p->size == KV_SECTOR * KV_SECTORS ? p : nullptr;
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
  const esp_partition_t *p = vault_part() ? part(2, "olddump") : nullptr;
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
#define NVS_ENT "ent"
static const esp_partition_t *nvs_part(void) { return esp_partition_find_first(ESP_PARTITION_TYPE_DATA, ESP_PARTITION_SUBTYPE_DATA_NVS, NULL); }
static bool n_read(uint32_t at, void *to, size_t n) { return reads_right() && esp_partition_read(nvs_part(), at, to, n) == ESP_OK; }
static bool n_write(uint32_t at, const void *from, size_t n) { return esp_partition_write(nvs_part(), at, from, n) == ESP_OK; }
static st_port nvs_port(void) { return {n_read, n_write, nvs_part() ? nvs_part()->size : 0}; }
static int OLD = ST_UNSURE;  /* is there an old wallet? Looked at before NVS started, which clears what it can't read (settings.h) */
static bool NVS_OFF;         /* so it wasn't started, and nothing can write there */
static int v_old_load(kv_keys *k) {
  if (OLD == ST_NONE) return 0;
  k->kind = OA_KEYS_WORDS, k->n = 32;
  return OLD == ST_THERE && prefs.isKey(NVS_ENT) && prefs.getBytes(NVS_ENT, k->b, 32) == 32 ? 1 : -1;
}
static bool v_old_erase(void) {
  const st_port p = nvs_port();
  return p.size && !NVS_OFF && !(prefs.isKey(NVS_ENT) && !prefs.remove(NVS_ENT)) && st_clear(&p, NVS_SPACE, NVS_ENT);
}

static const kv_port VAULT = {v_read, v_write, v_erase, v_rng, v_now, v_tidy, v_old_load, nullptr, nullptr, v_old_erase};

/* The Arduino core starts NVS before setup(). The linker puts this in its place (-Wl,--wrap=nvs_flash_init in tools/build.sh). */
#ifndef ORAK_NVS_WRAPPED
#error "Build this with firmware/tools/build.sh: without its linker flag, a start could erase an old wallet that it can't read"
#endif
extern "C" esp_err_t __real_nvs_flash_init(void);
extern "C" esp_err_t __wrap_nvs_flash_init(void) {
  if (!vault_part()) return NVS_OFF = true, ESP_FAIL;
  const st_port p = nvs_port();
  OLD = p.size ? st_look(&p, NVS_SPACE, NVS_ENT) : ST_UNSURE;
  NVS_OFF = OLD == ST_UNSURE && !kv_there(&VAULT);
  if (NVS_OFF) return ESP_FAIL;
  esp_err_t e = __real_nvs_flash_init();
  /* the core answers these two by erasing the whole partition, and another edition's wallet may be in it */
  return e == ESP_ERR_NVS_NO_FREE_PAGES || e == ESP_ERR_NVS_NEW_VERSION_FOUND ? ESP_FAIL : e;
}

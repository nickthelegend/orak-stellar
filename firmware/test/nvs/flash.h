/* The settings' flash, in memory, and ESP-IDF's NVS on top of it. The power can go at any write or erase, in the middle of it or right
 * after. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#pragma once
#include "nvs_storage.hpp"
#include <cstdio>
#include <cstring>
#include <cstdlib>
extern "C" {
#include "../../orak_stellar/src/core/settings.h"
}
static uint8_t F[5 * 4096];
static long CUT = -1, STEP;
struct Off {};
static uint32_t seed = 7;
static uint32_t rnd() {
  seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5;
  return seed;
}
static bool dies() { return CUT >= 0 && STEP++ == CUT; }
/* A write or an erase that a power cut stopped has reached some bits and not others: a few, half, or nearly all, and that differs from cut to cut. */
struct Some {
  int few = 1 + (int)(rnd() >> 8) % 14; // one bit in 2, 4, ... 16,384
  uint8_t flip = (rnd() >> 9) % 2 ? 0xff : 0; // or all but those
  uint32_t bits = 0;
  int left = 0;
  uint8_t operator()() {
    if (!left) {
      bits = ~0u, left = 4;
      for (int i = 0; i < few; i++) bits &= rnd() * 0x9e3779b1u ^ rnd() >> 7;
    }
    uint8_t b = (uint8_t)(bits >> --left * 8);
    return b ^ flip;
  }
};
struct Flash : nvs::Partition {
  const char *get_partition_name() override { return "nvs"; }
  esp_err_t read_raw(size_t a, void *d, size_t n) override { memcpy(d, F + a, n); return ESP_OK; }
  esp_err_t read(size_t a, void *d, size_t n) override { return read_raw(a, d, n); }
  esp_err_t write_raw(size_t a, const void *s, size_t n) override {
    const uint8_t *b = (const uint8_t *)s;
    if (dies()) { Some not_yet; for (size_t i = 0; i < n; i++) F[a + i] &= b[i] | not_yet(); throw Off(); }
    for (size_t i = 0; i < n; i++) F[a + i] &= b[i];
    if (dies()) throw Off();
    return ESP_OK;
  }
  esp_err_t write(size_t a, const void *s, size_t n) override { return write_raw(a, s, n); }
  esp_err_t erase_range(size_t a, size_t n) override {
    if (dies()) { if (rnd() % 2) memset(F + a, 0xff, rnd() % n); else { Some gone; for (size_t i = 0; i < n; i++) F[a + i] |= gone(); } throw Off(); }
    memset(F + a, 0xff, n);
    if (dies()) throw Off();
    return ESP_OK;
  }
  uint32_t get_address() override { return 0; }
  uint32_t get_size() override { return sizeof F; }
  bool get_readonly() override { return false; }
};
static bool f_read(uint32_t at, void *to, size_t n) { memcpy(to, F + at, n); return true; }
static void (*WATCH)(uint32_t at, size_t n); // sees every write of ours before it happens
static bool f_write(uint32_t at, const void *s, size_t n) { // our own, past NVS
  if (WATCH) WATCH(at, n);
  const uint8_t *b = (const uint8_t *)s;
  if (dies()) { Some not_yet; for (size_t i = 0; i < n; i++) F[at + i] &= b[i] | not_yet(); throw Off(); }
  for (size_t i = 0; i < n; i++) F[at + i] &= b[i];
  if (dies()) throw Off();
  return true;
}
static const st_port P = {f_read, f_write, sizeof F};

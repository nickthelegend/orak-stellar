// The PCF8574 keypad without the board: see keypad.h. Copyright (c) 2026 Nivesh Gajengi. MIT License.
#include "keypad.h"
#include <stdio.h>
#include <string.h>

const char GK_KP_CHARS[GK_KP_KEYS] = {'1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'};

static bool real_pair(uint8_t p) { return p < 64 && (p >> 3) < (p & 7); }

uint64_t gk_kp_scan(int (*drive_low_read)(void *ud, int a), void *ud) {
  uint64_t links = 0;
  for (int a = 0; a < 8; a++) {
    int port = drive_low_read(ud, a);
    if (port < 0) return 0;
    for (int b = a + 1; b < 8; b++)
      if (!(port >> b & 1)) links |= 1ull << (a * 8 + b);
  }
  return links;
}

int gk_kp_single(uint64_t links) {
  if (!links) return -1;
  if (links & (links - 1)) return -2;
  int p = 0;
  while (!(links & 1)) { links >>= 1; p++; }
  return real_pair((uint8_t)p) ? p : -2; /* a bit no board writes (b <= a) is noise, not a key */
}

uint16_t gk_kp_held(uint64_t links, const uint8_t map[GK_KP_KEYS]) {
  uint16_t m = 0;
  for (int k = 0; k < GK_KP_KEYS; k++)
    if (map[k] != GK_KP_NONE && real_pair(map[k]) && (links >> map[k] & 1)) m |= (uint16_t)(1u << k);
  return m;
}

bool gk_kp_map_ok(const uint8_t map[GK_KP_KEYS]) {
  int keys = 0;
  for (int k = 0; k < GK_KP_KEYS; k++) {
    if (map[k] == GK_KP_NONE) continue;
    if (!real_pair(map[k])) return false;
    for (int j = 0; j < k; j++) if (map[j] == map[k]) return false;
    keys++;
  }
  return keys > 0;
}

void gk_kp_pair_name(uint8_t pair, char out[8]) {
  if (pair == GK_KP_NONE || !real_pair(pair)) snprintf(out, 8, "none");
  else snprintf(out, 8, "P%d-P%d", pair >> 3, pair & 7);
}

void gk_kp_learn_start(gk_kp_learn *l) {
  memset(l, 0, sizeof *l);
  memset(l->map, GK_KP_NONE, sizeof l->map);
  l->phase = GK_KPL_RELEASE;
  l->cand = -3; /* no reading yet */
  l->same_as = -1;
}

static int advance(gk_kp_learn *l) {
  l->idx++;
  l->same_as = -1;
  l->several = false;
  l->cand = -3;
  if (l->idx >= GK_KP_KEYS) { l->phase = GK_KPL_DONE; return GK_KPE_DONE; }
  l->phase = GK_KPL_RELEASE;
  return GK_KPE_LEARNED;
}

int gk_kp_learn_step(gk_kp_learn *l, int reading, uint32_t now) {
  if (l->phase == GK_KPL_DONE) return GK_KPE_NONE;
  if (reading != l->cand) { l->cand = reading; l->cand_at = now; return GK_KPE_NONE; }
  if (now - l->cand_at < GK_KP_STABLE_MS) return GK_KPE_NONE;
  if (l->phase == GK_KPL_RELEASE) {
    if (reading != -1) return GK_KPE_NONE;
    l->phase = GK_KPL_PRESS;
    return GK_KPE_CHANGED;
  }
  /* GK_KPL_PRESS */
  if (reading == -1) return GK_KPE_NONE;
  if (reading == -2) {
    if (l->several) return GK_KPE_NONE;
    l->several = true;
    return GK_KPE_CHANGED;
  }
  for (int j = 0; j < GK_KP_KEYS; j++)
    if (j != l->idx && l->map[j] == (uint8_t)reading) {
      l->same_as = j;
      l->several = false;
      l->phase = GK_KPL_RELEASE; /* let go, then press the right one */
      return GK_KPE_SAME_AS;
    }
  l->map[l->idx] = (uint8_t)reading;
  int e = advance(l);
  return e == GK_KPE_DONE ? GK_KPE_DONE : GK_KPE_LEARNED;
}

int gk_kp_learn_skip(gk_kp_learn *l) {
  if (l->phase == GK_KPL_DONE) return GK_KPE_NONE;
  l->map[l->idx] = GK_KP_NONE;
  return advance(l);
}

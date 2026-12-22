/* See pad.h. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "pad.h"
#include "ui.h"
#include <string.h>

static uint8_t MAP[GK_KP_KEYS];
static bool MAP_OK, LEARNING;
static bool WAIT;           /* nothing fires until every key has been up once */
static uint16_t HELD, PREV; /* the keys the screens know are down; the last scan */
static uint32_t AT;
static gk_kp_learn L;
static void (*SAVE)(const uint8_t map[GK_KP_KEYS]);

static void learn(void) {
  gk_kp_learn_start(&L);
  LEARNING = true;
  ui_redraw();
}
void pad_init(const uint8_t *saved, bool held_at_boot, void (*save)(const uint8_t map[GK_KP_KEYS])) {
  SAVE = save;
  MAP_OK = saved && gk_kp_map_ok(saved);
  if (MAP_OK) memcpy(MAP, saved, sizeof MAP);
  HELD = PREV = 0;
  WAIT = true;
  LEARNING = false;
  if (!MAP_OK || held_at_boot) learn();
}
const gk_kp_learn *pad_learning(void) { return LEARNING ? &L : NULL; }
bool pad_due(uint32_t now) { return now - AT >= GK_KP_STABLE_MS; }

static void learned(int e) {
  if (e == GK_KPE_DONE && gk_kp_map_ok(L.map)) { /* saved now: a power cut on the last screen keeps it */
    memcpy(MAP, L.map, sizeof MAP);
    MAP_OK = true;
    if (SAVE) SAVE(MAP);
  }
  if (e != GK_KPE_NONE) ui_redraw();
}
void pad_skip(void) {
  if (LEARNING) learned(gk_kp_learn_skip(&L));
}
void pad_leave(void) {
  LEARNING = false;
  WAIT = true;
  ui_redraw();
}

void pad_scan(uint64_t links, uint32_t now) {
  AT = now;
  int one = gk_kp_single(links);
  if (LEARNING) {
    learned(gk_kp_learn_step(&L, one, now));
    return;
  }
  if (!MAP_OK) return;
  if (WAIT) {
    WAIT = one != -1;
    return;
  }
  uint16_t held = one >= 0 ? gk_kp_held(links, MAP) : 0;
  if (held == PREV && held != HELD) {
    uint16_t was = HELD;
    HELD = held;
    for (int k = 0; k < GK_KP_KEYS; k++)
      if ((was ^ held) >> k & 1) ui_key(GK_KP_CHARS[k], held >> k & 1);
  }
  PREV = held;
}

// The 3x4 keypad behind a PCF8574 I2C expander (config.h GORAK_KEYPAD 2), without the board: what the expander's
// readings mean, and the learn flow that maps the keypad's unlabelled holes to keys. Plain C, tested on the host.
//
// The board reads "links": for each expander pin a it drives a low and every pin b > a that reads low is joined to a
// (a pressed key joins its row and column). Bit a*8+b of the 64-bit mask is that pair. A key is one pair, learned once
// and saved as 12 bytes ("kpmap": keys 1..9, *, 0, #; GK_KP_NONE = skipped), so the holes can go to P0..P7 in any order.
// Copyright (c) 2026 Nivesh Gajengi. MIT License.
#pragma once
#include <stdbool.h>
#include <stdint.h>

#define GK_KP_KEYS 12
#define GK_KP_NONE 0xFF
#define GK_KP_STABLE_MS 20 /* the same reading twice, this far apart */
extern const char GK_KP_CHARS[GK_KP_KEYS]; /* "123456789*0#" */

/** One scan, as the board does it: for a = 0..7, drive_low_read(ud, a) writes ~(1 << a) to the expander and returns
 *  the port it reads back (-1 if the expander didn't answer: the scan stops and returns 0). Every pin b > a that reads
 *  low is joined to a. The board writes 0xFF after. */
uint64_t gk_kp_scan(int (*drive_low_read)(void *ud, int a), void *ud);
/** The one pair a links mask holds (a*8+b), -1 when nothing is pressed, -2 when several are (two keys, or a ghost). */
int gk_kp_single(uint64_t links);
/** Keys down (bit k = GK_KP_CHARS[k]) for a links mask and a learned map. */
uint16_t gk_kp_held(uint64_t links, const uint8_t map[GK_KP_KEYS]);
/** A saved map is usable: every entry is a real pair (a < b < 8) or GK_KP_NONE, no pair twice, at least one key. */
bool gk_kp_map_ok(const uint8_t map[GK_KP_KEYS]);
/** "P2-P5" for a pair, "none" for GK_KP_NONE. */
void gk_kp_pair_name(uint8_t pair, char out[8]);

/* ---- the learn flow: one key at a time, in GK_KP_CHARS order */
enum { GK_KPL_RELEASE, GK_KPL_PRESS, GK_KPL_DONE };
enum { GK_KPE_NONE, GK_KPE_CHANGED, GK_KPE_LEARNED, GK_KPE_SAME_AS, GK_KPE_DONE };
typedef struct {
  uint8_t map[GK_KP_KEYS];
  int idx;     /* the key being asked for */
  int phase;   /* GK_KPL_*: it starts by waiting for every key to be up (a key held at boot asked for this) */
  int cand;    /* the reading being confirmed, and since when */
  uint32_t cand_at;
  int same_as; /* after GK_KPE_SAME_AS: the key that pair already is */
  bool several; /* two keys down: "One key at a time" */
} gk_kp_learn;

void gk_kp_learn_start(gk_kp_learn *l);
/** Feed one reading (gk_kp_single of the links now) at time `now`; returns what happened (GK_KPE_*). */
int gk_kp_learn_step(gk_kp_learn *l, int reading, uint32_t now);
/** The user tapped Skip: this key stays GK_KP_NONE. Returns GK_KPE_DONE after the last key. */
int gk_kp_learn_skip(gk_kp_learn *l);

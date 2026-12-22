/* The phone's 12 keys: scans of the PCF8574 keypad (keypad.c, copied from Orak Solana) turned into keys going down and up
 * for the screens (ui_key), and the setup that learns which pair of wires is which key. Plain C, tested on the host.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#pragma once
#include "keypad.h"
#ifdef __cplusplus
extern "C" {
#endif
/** An expander answered. `saved`: the 12 learned bytes, or NULL. Setup starts when there is no usable map, or when a key
 *  was held at boot. `save` keeps a new map in flash. */
void pad_init(const uint8_t *saved, bool held_at_boot, void (*save)(const uint8_t map[GK_KP_KEYS]));
/** Time for another scan? (every GK_KP_STABLE_MS) */
bool pad_due(uint32_t now);
/** One scan (gk_kp_scan). A key counts once two scans agree. Two keys at once are no key, so the ghosts a matrix shows
 *  can never hold `#`; an expander that stops answering lets go of every key. */
void pad_scan(uint64_t links, uint32_t now);
/** The setup in progress, or NULL. */
const gk_kp_learn *pad_learning(void);
void pad_skip(void);  /* this key isn't there */
void pad_leave(void); /* Later, or Done */
#ifdef __cplusplus
}
#endif

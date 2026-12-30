/* The Orak inside the Android app. It is the firmware's own device logic (firmware/orak_stellar/src/app/oa.c, byte for byte the same
 * file), with the same reader, the same keys and the same two signatures, compiled for a phone. This file is only what a phone adds:
 *
 *   - At rest it knows the two PUBLIC keys and nothing else. The 32 secret bytes lie sealed by Android's Keystore (Vault.kt); they come
 *     in for one signature, after the person has held the key and the phone has seen their finger or its lock, and are wiped after it.
 *   - It answers testnet only. A request for another network is refused before anybody is asked.
 *   - From the wire it takes five questions: hello, keys, sign, screen, again. New keys and backup words are the phone's own business.
 *
 * One Orak a process, one caller at a time (Core.kt holds the lock). What the Orak says is collected and handed back by op_said().
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif

#define OP_ED 32
#define OP_PQ 1952
#define OP_ENT 32
#define OP_WORDS 24

void op_start(void);
/* The public halves of the keys that are sealed. */
void op_know(const uint8_t ed[OP_ED], const uint8_t pq[OP_PQ]);
/* The keys were erased, or can't be opened any more. */
void op_forget(void);
/* One line from the laptop. */
void op_line(const char *line);
/* Somebody holds the key, or let go: the laptop shows it. */
void op_holding(bool on);
/* Signs request `id`, if that is the one on the screen. `ent` is wiped by the caller too. 0: signed. */
enum { OP_SIGNED = 0, OP_NOT_THIS = -1 /* another request, or none, or one it doesn't sign */, OP_OTHER_KEYS = -2, OP_FAILED = -3 };
int op_sign(const char *id, const uint8_t ent[OP_ENT]);
bool op_reject(const char *id);
void op_dismiss(void);
int op_screen(void);
/* What the last calls said, one line each, and forgets it. */
const char *op_said(size_t *n);
/* The request on the screen, or the last refusal, as one JSON object: what it read in the bytes, and what the laptop claimed. */
const char *op_ask(size_t *n);

/* ---- making keys, and bringing them back */
bool op_public_of(const uint8_t ent[OP_ENT], uint8_t ed[OP_ED], uint8_t pq[OP_PQ]);
void op_words_of(const uint8_t ent[OP_ENT], uint16_t words[OP_WORDS]);
/* false: these aren't 24 words that belong together. */
bool op_entropy_of(const uint16_t words[OP_WORDS], uint8_t ent[OP_ENT]);
const char *op_word(int i);
void op_wipe(void *p, size_t n);
#ifdef __cplusplus
}
#endif

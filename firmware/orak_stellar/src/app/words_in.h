/* Typing the 24 backup words on the Orak itself, with the phone's twelve keys: one press per letter, as on an old phone
 * (2 = a, b or c). The word list has only 2,048 words, so three or four presses find almost any of them.
 * Plain C with no screen in it: ui.c draws this state, oa.c decides what the finished words are worth.
 * The state is secret. wi_wipe() it as soon as it isn't needed. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#pragma once
#include <stdbool.h>
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
#define WI_WORDS 24
#define WI_SHOW 4 /* matches on the screen at once */

typedef struct {
  uint16_t word[WI_WORDS]; /* indices into the BIP39 list */
  uint32_t have;           /* a bit for each word that is in */
  int at;                  /* the word being typed, 0..23 */
  char code[9];            /* the digits typed for it */
  int matches;             /* how many words they fit */
  int pick;                /* the marked one */
  bool miss;               /* the last digit fits no word, so it wasn't taken */
  bool list;               /* all 24 are in and don't add up: the list, to pick the wrong one */
  int tens;                /* on the list: the first digit of a word's number, or -1 */
  uint32_t asked;          /* a check of the written copy: only these words are typed. 0: all 24 */
} wi_state;

/* what a key did */
enum { WI_NOTHING, WI_CHANGED, WI_FULL /* the 24th word went in */, WI_LEAVE /* back out of the first word, or off the list */ };

void wi_start(wi_state *w);
void wi_check(wi_state *w, uint32_t words); /* a bit for each word to ask for */
void wi_wipe(wi_state *w);
/* The i-th word that fits the digits, as an index into the list (-1: none). Words that are complete come first. */
int wi_match(const wi_state *w, int i);
/* '2'..'9' a letter, '0' the next match, '1' the one before, '#' takes the marked one, '*' takes back a digit, then a word.
 * On the list: two digits, or one and '#', are a word's number; '*' leaves. */
int wi_key(wi_state *w, char k);
int wi_take(wi_state *w, int i); /* the i-th match, tapped */
int wi_edit(wi_state *w, int i); /* word i of the list, tapped: type it again */
void wi_wrong(wi_state *w);      /* the 24 don't add up */
#ifdef __cplusplus
}
#endif

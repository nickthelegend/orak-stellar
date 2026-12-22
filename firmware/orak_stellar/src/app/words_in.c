/* See words_in.h. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "words_in.h"
#include "../core/bip39.h"
#include <string.h>

#define ALL ((1u << WI_WORDS) - 1)
static char key_of(char c) { return "22233344455566677778889999"[c - 'a']; }

void wi_wipe(wi_state *w) {
  volatile uint8_t *p = (volatile uint8_t *)w; /* volatile: a compiler may not skip it */
  for (unsigned i = 0; i < sizeof *w; i++) p[i] = 0;
}
void wi_start(wi_state *w) {
  wi_wipe(w);
  w->tens = -1;
}

void wi_check(wi_state *w, uint32_t words) {
  wi_start(w);
  w->asked = words & ALL;
  w->have = ALL & ~w->asked;
  while (w->have >> w->at & 1 && w->at < WI_WORDS - 1) w->at++;
}

/* does the word start with these digits? 2 when they are all of it */
static int fits(const char *word, const char *code) {
  while (*code && *word && key_of(*word) == *code) word++, code++;
  return *code ? 0 : *word ? 1 : 2;
}
int wi_match(const wi_state *w, int i) {
  if (!w->code[0] || i < 0) return -1;
  for (int whole = 2; whole; whole--)
    for (int k = 0; k < BIP39_WORDS; k++)
      if (fits(bip39_word(k), w->code) == whole && i-- == 0) return k;
  return -1;
}
static int count(const char *code) {
  int n = 0;
  for (int k = 0; code[0] && k < BIP39_WORDS; k++) n += fits(bip39_word(k), code) != 0;
  return n;
}
static void retype(wi_state *w, int at) {
  w->at = at;
  memset(w->code, 0, sizeof w->code);
  w->matches = w->pick = 0;
  w->miss = false;
}

int wi_take(wi_state *w, int i) {
  int k = w->list ? -1 : wi_match(w, i);
  if (k < 0) return WI_NOTHING;
  w->word[w->at] = (uint16_t)k;
  w->have |= 1u << w->at;
  retype(w, w->at);
  if (w->have == ALL) return WI_FULL;
  while (w->have >> w->at & 1) w->at = (w->at + 1) % WI_WORDS;
  return WI_CHANGED;
}
int wi_edit(wi_state *w, int i) {
  if (!w->list || i < 0 || i >= WI_WORDS) return WI_NOTHING;
  w->list = false;
  w->tens = -1;
  retype(w, i);
  return WI_CHANGED;
}
void wi_wrong(wi_state *w) {
  w->list = true;
  w->tens = -1;
}

int wi_key(wi_state *w, char k) {
  bool digit = k >= '0' && k <= '9';
  if (w->list) {
    if (k == '#' && w->tens > 0) return wi_edit(w, w->tens - 1); /* "2" and OK is word 2 */
    if (k == '*' && w->tens < 0) return WI_LEAVE;
    if (k == '*') {
      w->tens = -1;
      return WI_CHANGED;
    }
    if (!digit) return WI_NOTHING;
    if (w->tens < 0) {
      if (k > '2') return wi_edit(w, k - '1'); /* no word 30: 3 to 9 are whole numbers */
      w->tens = k - '0';
      return WI_CHANGED;
    }
    int n = w->tens * 10 + (k - '0');
    w->tens = -1;
    wi_edit(w, n - 1);
    return WI_CHANGED;
  }
  size_t n = strlen(w->code);
  bool missed = w->miss;
  w->miss = false;
  if (k == '#') return wi_take(w, w->pick);
  if (k == '*') {
    if (n) {
      w->code[n - 1] = 0;
      w->matches = count(w->code);
      w->pick = 0;
    } else if (w->asked) return WI_LEAVE;
    else if (w->have == ALL) wi_wrong(w); /* it was picked from the list: back to it, unchanged */
    else if (!w->at) return WI_LEAVE;
    else {
      retype(w, w->at - 1);
      w->have &= ~(1u << w->at);
    }
    return WI_CHANGED;
  }
  if (k == '0' || k == '1') {
    if (!w->matches) return missed ? WI_CHANGED : WI_NOTHING;
    w->pick = (w->pick + (k == '0' ? 1 : w->matches - 1)) % w->matches;
    return WI_CHANGED;
  }
  if (!digit) return WI_NOTHING;
  char longer[sizeof w->code + 1];
  memcpy(longer, w->code, n);
  longer[n] = k;
  longer[n + 1] = 0;
  int m = n < sizeof w->code - 1 ? count(longer) : 0;
  if (m) {
    memcpy(w->code, longer, n + 2);
    w->matches = m;
    w->pick = 0;
  } else w->miss = true;
  return WI_CHANGED;
}

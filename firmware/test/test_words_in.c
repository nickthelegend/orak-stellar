/* Typing backup words on twelve keys (src/app/words_in.c), by itself: every word of the list, taking back, a wrong list, wiping.
 * The whole path, up to the keys, is in packages/sdk/test/device-core.test.ts. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "../orak_stellar/src/app/words_in.h"
#include "../orak_stellar/src/core/bip39.h"
#include <stdio.h>
#include <string.h>

static int PASSED, FAILED;
static void ok(bool good, const char *what) {
  printf("%s %s\n", good ? "ok   " : "FAIL ", what);
  good ? PASSED++ : FAILED++;
}
static char digit(char c) {
  static const char *const KEYS[] = {"abc", "def", "ghi", "jkl", "mno", "pqrs", "tuv", "wxyz"};
  for (int k = 0; k < 8; k++)
    if (strchr(KEYS[k], c)) return (char)('2' + k);
  return 0;
}
/* types word k until it is on the screen, moves to it and takes it; returns the presses, or -1 */
static int type(wi_state *w, int k) {
  int n = 0, at = w->at;
  for (const char *c = bip39_word(k); *c; c++) {
    n++;
    if (wi_key(w, digit(*c)) != WI_CHANGED || w->miss) return -1;
    for (int i = 0; i < WI_SHOW || !c[1]; i++) {
      int m = wi_match(w, i);
      if (m < 0) break;
      if (m != k) continue;
      for (int j = 0; j < i; j++, n++) wi_key(w, '0');
      int did = wi_key(w, '#');
      return (did == WI_CHANGED || did == WI_FULL) && w->word[at] == k ? n + 1 : -1;
    }
  }
  return -1;
}

int main(void) {
  wi_state w;
  int worst = 0, total = 0, bad = 0;
  for (int k = 0; k < BIP39_WORDS; k++) {
    wi_start(&w);
    int n = type(&w, k);
    if (n < 0) bad++;
    else total += n, worst = n > worst ? n : worst;
  }
  char s[96];
  snprintf(s, sizeof s, "all 2,048 words can be typed: %.1f presses each, %d at worst", total / 2048.0, worst);
  ok(!bad && worst <= 9, s);

  wi_start(&w);
  for (const char *c = "2226"; *c; c++) wi_key(&w, *c);
  ok(w.matches > 0 && !w.miss && !strcmp(w.code, "2226"), "digits that fit a word are taken");
  int m = w.matches;
  wi_key(&w, '9');
  ok(w.miss && !strcmp(w.code, "2226") && w.matches == m, "a digit that fits no word isn't, and it says so");
  wi_key(&w, '*');
  ok(!w.miss && !strcmp(w.code, "222"), "* takes back one digit");

  wi_start(&w);
  for (const char *c = "743"; *c; c++) wi_key(&w, *c); /* pig, ride, she... */
  int first = wi_match(&w, 0);
  wi_key(&w, '1');
  ok(w.pick == w.matches - 1, "1 goes back, around to the last match");
  wi_key(&w, '0');
  ok(w.pick == 0 && wi_match(&w, w.pick) == first, "0 goes on, around to the first");
  bool order = true, seen_longer = false;
  for (int i = 0; i < w.matches; i++) {
    bool whole = strlen(bip39_word(wi_match(&w, i))) == 3;
    order &= !(whole && seen_longer);
    seen_longer |= !whole;
  }
  ok(order && wi_match(&w, w.matches) == -1, "words that are complete come first");

  wi_start(&w);
  ok(wi_key(&w, '#') == WI_NOTHING && wi_key(&w, '0') == WI_NOTHING, "nothing typed: # and 0 do nothing");
  ok(wi_key(&w, '*') == WI_LEAVE, "* with nothing typed leaves, at the first word");
  type(&w, 5), type(&w, 6);
  ok(w.at == 2 && wi_key(&w, '*') == WI_CHANGED && w.at == 1 && w.have == 1, "* with nothing typed goes back a word");

  wi_start(&w);
  int did = WI_NOTHING;
  for (int i = 0; i < WI_WORDS; i++) {
    int n = type(&w, 100 + i);
    did = n > 0 && i == WI_WORDS - 1 && w.have == (1u << WI_WORDS) - 1 ? WI_FULL : did;
  }
  ok(did == WI_FULL, "the 24th word fills it");
  wi_wrong(&w);
  ok(wi_key(&w, '#') == WI_NOTHING && wi_key(&w, '0') == WI_CHANGED && wi_key(&w, '7') == WI_CHANGED && !w.list && w.at == 6, "on the list 0 7 opens word 7");
  ok(wi_key(&w, '*') == WI_CHANGED && w.list && w.word[6] == 106, "* goes back to the list, and the word is still there");
  wi_key(&w, '2'), wi_key(&w, '9');
  ok(w.list && w.tens == -1, "29 is no word");
  wi_key(&w, '2'), wi_key(&w, '#');
  ok(!w.list && w.at == 1, "2 and # is word 2");
  ok(type(&w, 2000) > 0 && w.word[1] == 2000 && w.have == (1u << WI_WORDS) - 1, "typing it again fills the list again");
  wi_wrong(&w);
  ok(wi_key(&w, '*') == WI_LEAVE, "* leaves the list");

  wi_wipe(&w);
  uint8_t sum = 0;
  for (size_t i = 0; i < sizeof w; i++) sum |= ((uint8_t *)&w)[i];
  ok(!sum, "wiping leaves nothing");
  printf("%d passed, %d failed\n", PASSED, FAILED);
  return FAILED != 0;
}

/* See pin.h. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "pin.h"
#include <stdio.h>
#include <string.h>

void pin_wipe(pin_entry *p) { kv_zero(p, sizeof *p); }
void pin_start(pin_entry *p, int step) {
  pin_wipe(p);
  p->step = step;
}

int pin_key(pin_entry *p, char k) {
  size_t n = strlen(p->typed);
  if (p->working || p->step == PIN_NONE) return PIN_NOTHING;
  if (k == '*') {
    p->hold = false;
    if (n) p->typed[n - 1] = 0;
    else if (p->step == PIN_UNLOCK) return PIN_NOTHING; /* nothing to go back to */
    else return PIN_LEAVE;
    return PIN_CHANGED;
  }
  if (k < '0' || k > '9' || n >= KV_PIN) return PIN_NOTHING;
  p->says[0] = 0;
  p->typed[n] = k;
  if (n + 1 < KV_PIN) return PIN_CHANGED;
  if (p->step == PIN_NEW) {
    memcpy(p->first, p->typed, sizeof p->first);
    kv_zero(p->typed, sizeof p->typed);
    p->step = PIN_AGAIN;
    return PIN_CHANGED;
  }
  if (p->step == PIN_AGAIN && strcmp(p->first, p->typed)) {
    pin_start(p, PIN_NEW);
    snprintf(p->says, sizeof p->says, "PINs didn't match. Choose again.");
    return PIN_CHANGED;
  }
  if (p->step != PIN_AGAIN && kv_tries_left() > 0 && kv_tries_left() <= PIN_FEW) {
    p->hold = true;
    return PIN_CHANGED;
  }
  p->working = true;
  return p->step == PIN_AGAIN ? PIN_CHOSEN : PIN_ASK;
}
int pin_held(pin_entry *p) {
  if (!p->hold || p->working) return PIN_NOTHING;
  p->hold = false;
  p->working = true;
  return PIN_ASK;
}

void pin_answer(pin_entry *p, int answer) {
  int left = kv_tries_left();
  unsigned wait = (unsigned)((kv_wait_ms() + 999) / 1000);
  pin_start(p, p->step);
  if (answer == KV_FLASH) snprintf(p->says, sizeof p->says, "Orak's memory didn't answer.");
  else if (wait) snprintf(p->says, sizeof p->says, wait < 120 ? "%sWait %u seconds." : "%sWait %u minutes.", answer == KV_WRONG ? "Wrong PIN. " : "", wait < 120 ? wait : (wait + 59) / 60);
  else if (left < 0) snprintf(p->says, sizeof p->says, "Wrong PIN");
  else snprintf(p->says, sizeof p->says, left == 1 ? "Wrong PIN. One more erases the keys." : "Wrong PIN. %d tries left.", left);
}

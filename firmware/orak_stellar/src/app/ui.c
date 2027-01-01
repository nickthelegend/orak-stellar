/* Orak Stellar's screens, drawn with the Orak shell v3 (src/ui/orak_ui.*, copied byte for byte from orak-shell).
 * Every screen reads only from oa.c: what it shows is what the device decoded from the bytes.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "ui.h"
#include "oa.h"
#include "pad.h"
#include "ui_parts.h"
#include "ui_pin.h"
#include "../core/bip39.h"
#include "../ui/orak_ui.h"
#include <stdio.h>
#include <string.h>

/* Where this copy runs. Anything but the board says so on every screen. */
static int WHERE;
#define SOFT (WHERE != UI_ON_DEVICE)
static const char *NOT_DEVICE(void) { return WHERE == UI_ON_WEB ? "Web - not the device" : "QEMU - not the device"; }
static uint32_t SHOWN_AT;
static bool KEY_HOLD; /* the keypad's # is what is holding the button */

/* A hold ends with the button it was on. And a finger that is down now meant the screen before: nothing here takes it until it has
 * lifted. LVGL sees to that only when what it was on goes away; on an empty place it would press whatever is drawn there next. */
static void clear(void) {
  ou_hold_reset();
  KEY_HOLD = false;
  for (lv_indev_t *i = NULL; (i = lv_indev_get_next(i));)
    if (lv_indev_get_state(i) == LV_INDEV_STATE_PRESSED) lv_indev_wait_release(i);
  lv_obj_clean(OU_ROOT);
  lv_obj_set_style_bg_color(OU_ROOT, lv_color_hex(C_BG), 0);
  lv_obj_set_style_bg_opa(OU_ROOT, LV_OPA_COVER, 0);
}

/* the status bar names the signer: a QEMU or browser build says so on every screen */
void ui_status(void) { ou_status_bar(SOFT ? NOT_DEVICE() : "Testnet", !SOFT); }

/* a 56-character StrKey as 4 lines of 14, so every character is on the screen */
static void address_block(lv_obj_t *p, const char *s, int x, int y, uint32_t color) {
  char line[16];
  size_t n = strlen(s);
  for (int i = 0; i * 14 < (int)n && i < 5; i++) {
    size_t k = n - (size_t)i * 14 < 14 ? n - (size_t)i * 14 : 14;
    memcpy(line, s + i * 14, k);
    line[k] = 0;
    lv_obj_t *l = ou_text_at(p, &gk_mono_14, color, line, x, y + i * 20);
    lv_obj_set_style_text_letter_space(l, 2, 0);
  }
}

static void reject_click(lv_event_t *e) {
  (void)e;
  oa_reject();
}
static void dismiss_click(lv_event_t *e) {
  (void)e;
  oa_dismiss();
}

/* ------------------------------------------------------------------ screens */
static void draw_boot(void) {
  ui_status();
  ou_loading(200, "Opening your keys");
}

static void draw_nokeys(void) {
  ui_status();
  switch (oa_trouble()) { /* it isn't sure that there are none: then it says so, and offers no new ones */
    case KV_FINE: break;
    case KV_HIDDEN:
      ou_empty_state(110, NULL, "Orak can't read its settings", "An older wallet may still be there, so nothing was changed. Start it again. If it stays like this, see the update guide.");
      return;
    case OA_SHUT:
      ou_empty_state(110, NULL, "Orak can't open its keys", "They are still there, and nothing was changed. Start it again.");
      return;
    case KV_DAMAGED:
      ou_empty_state(110, NULL, "The keys here are damaged", "Nothing was changed. Your 24 backup words bring the account back.");
      ou_key_button(16, 412, 288, "I have my 24 words", false, true, '#');
      return;
    default:
      ou_empty_state(110, NULL, "Orak's memory doesn't answer",
                     WHERE == UI_ON_WEB ? "This browser doesn't let the page keep anything, so it can't hold keys."
                                        : "Nothing was changed. This update went on without its new flash layout: put all of it on, with pnpm phone flash.");
      return;
  }
  ou_empty_state(110, NULL, "No keys on this Orak",
                 "Restore from your 24 backup words, or make new ones from the laptop app. The words never leave this "
                 "screen.");
  ou_key_button(16, 412, 288, "I have my 24 words", false, true, '#');
}

/* ---- typing the 24 backup words: the phone's own keys, drawn again for a finger */
#define ENTRY_TAKE 'a' /* what a tap on match i sends */
#define ENTRY_EDIT 'A' /* what a tap on word i of the list sends */
lv_obj_t *ui_key_box(int x, int y, int w, int h, uint32_t bg, int radius, char key) {
  lv_obj_t *b = ou_box(OU_ROOT, x, y, w, h, bg, radius);
  if (!key) return b;
  lv_obj_set_style_bg_color(b, lv_color_hex(C_SURF3), LV_STATE_PRESSED);
  lv_obj_add_flag(b, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_add_event_cb(b, ou_key_click, LV_EVENT_CLICKED, (void *)(intptr_t)key);
  return b;
}
static void draw_entry_pad(bool can_take) {
  static const char K[12] = {'1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'};
  static const char *const SAYS[12] = {"", "abc", "def", "ghi", "jkl", "mno", "pqrs", "tuv", "wxyz", LV_SYMBOL_BACKSPACE, "Next", "OK"};
  for (int i = 0; i < 12; i++) {
    int x = 16 + i % 3 * 98, y = OU_PAD_TOP + i / 3 * 56;
    if (K[i] == '#') {
      ou_key_button(x, y, 92, SAYS[i], can_take, can_take, '#');
      continue;
    }
    lv_obj_t *k = ui_key_box(x, y, 92, 50, K[i] == '1' ? C_SURF : C_SURF2, 16, K[i] == '1' ? 0 : K[i]);
    char d[2] = {K[i], 0};
    if (K[i] != '*') ou_text_at(k, &gk_mono_12, C_DIM, d, 10, 6);
    lv_obj_center(ou_text(k, K[i] == '*' ? &lv_font_montserrat_20 : &gk_sans_20, K[i] == '*' || K[i] == '0' ? C_MUTED : C_TEXT, SAYS[i]));
  }
}
/* the marked match: the letters already typed, then the rest of it dimmer */
static void draw_entry_word(const char *word, int typed) {
  const lv_font_t *f = lv_text_get_width(word, strlen(word), &gk_display_44, 0) <= 288 ? &gk_display_44 : &gk_sans_28;
  char head[12];
  snprintf(head, sizeof head, "%.*s", typed, word);
  int y = 62 + (lv_font_get_line_height(&gk_display_44) - lv_font_get_line_height(f)) / 2;
  ou_text_at(OU_ROOT, f, C_GOLD, head, 16, y);
  ou_text_at(OU_ROOT, f, C_MUTED, word + typed, 16 + lv_text_get_width(head, strlen(head), f, 0), y);
}
static void draw_entry(void) {
  const wi_state *w = oa_entry();
  char s[32];
  ui_status();
  if (!w) return;
  if (w->list) { /* the words are in and don't add up */
    ou_eyebrow(OU_ROOT, "CHECK YOUR WORDS", 16, 44);
    if (w->tens >= 0) snprintf(s, sizeof s, "%d_", w->tens), ou_text_right(OU_ROOT, &gk_mono_14, C_GOLD, s, 16, 42);
    ou_text_at(OU_ROOT, &gk_sans_20, C_TEXT, "One of these is wrong", 16, 62);
    ou_text_at(OU_ROOT, &gk_sans_14, C_MUTED, "Tap it, or type its number.", 16, 90);
    for (int i = 0; i < WI_WORDS; i++) {
      lv_obj_t *c = ui_key_box(16 + i / 8 * 98, 116 + i % 8 * 36, 92, 32, C_SURF2, 10, (char)(ENTRY_EDIT + i));
      snprintf(s, sizeof s, "%d", i + 1);
      ou_text_at(c, &gk_mono_12, C_DIM, s, 6, 9);
      ou_clip(ou_text_at(c, &gk_sans_14, C_TEXT, bip39_word(w->word[i]), 24, 7), 66);
    }
    ou_key_button(16, 412, 288, "Cancel", false, true, '*');
    return;
  }
  snprintf(s, sizeof s, "WORD %d OF %d", w->at + 1, WI_WORDS);
  ou_eyebrow(OU_ROOT, s, 16, 44);
  int typed = (int)strlen(w->code), done = w->at;
  if (w->miss) snprintf(s, sizeof s, "No such word");
  else snprintf(s, sizeof s, w->matches == 1 ? "1 word" : "%d words", w->matches);
  if (w->miss || typed) ou_text_right(OU_ROOT, &gk_mono_12, w->miss ? C_DOWN : C_MUTED, s, 16, 44);
  if (typed) {
    draw_entry_word(bip39_word(wi_match(w, w->pick)), typed);
    int from = w->pick / WI_SHOW * WI_SHOW;
    for (int i = from; i < from + WI_SHOW && i < w->matches; i++) {
      bool on = i == w->pick;
      lv_obj_t *c = ui_key_box(16 + (i - from) % 2 * 147, 122 + (i - from) / 2 * 46, 141, 40, on ? C_GOLD_DIM : C_SURF2, 20, (char)(ENTRY_TAKE + i - from));
      if (on) ou_border(c, C_GOLD, 1);
      lv_obj_center(ou_text(c, &gk_sans_16, on ? C_GOLD : C_TEXT, bip39_word(wi_match(w, i))));
    }
  } else {
    if (w->asked) snprintf(s, sizeof s, "Word %d?", w->at + 1);
    ou_text_at(OU_ROOT, &gk_sans_28, C_TEXT, w->asked ? s : "Type the word", 16, 70);
    ou_text_at(OU_ROOT, &gk_sans_16, C_MUTED, w->asked ? "From the copy you wrote down." : "One press for each letter.", 16, 110);
  }
  int all = WI_WORDS;
  if (w->asked) {
    all = done = 0;
    for (int i = 0; i < WI_WORDS; i++) all += w->asked >> i & 1, done += (w->asked & w->have) >> i & 1;
  }
  ou_meter(OU_ROOT, 16, 226, 288, done / (double)all);
  draw_entry_pad(typed > 0);
}
static void entry_key(char k) {
  const wi_state *w = oa_entry();
  if (!w) return;
  if (k >= ENTRY_TAKE) oa_entry_take(w->pick / WI_SHOW * WI_SHOW + k - ENTRY_TAKE);
  else if (k >= ENTRY_EDIT) oa_entry_edit(k - ENTRY_EDIT);
  else oa_entry_key(k);
}

#define HOME_PIN 'p' /* what a tap on it sends */
static void draw_home(void) {
  ui_status();
  ou_eyebrow(OU_ROOT, "STELLAR ACCOUNT KEY", 16, 44);
  lv_obj_t *h = ou_hero(OU_ROOT, 16, 66, 288, 140);
  ou_text_at(h, &gk_sans_14, C_MUTED, "ed25519, the curve Stellar uses", 18, 14);
  address_block(h, oa_address(), 18, 40, C_TEXT);

  lv_obj_t *c = ou_card(OU_ROOT, 16, 220, 288, 116);
  ou_text_at(c, &gk_sans_14, C_MUTED, "Post-quantum key", 18, 14);
  lv_obj_t *b = ou_badge(c, "ML-DSA-65", 0);
  lv_obj_align(b, LV_ALIGN_TOP_RIGHT, -16, 12);
  ou_text_at(c, &gk_sans_28, C_GOLD, oa_pq_fingerprint(), 18, 40);
  ou_wrap(ou_text_at(c, &gk_sans_14, C_MUTED, "Both keys come from your 24 words.", 18, 82), 252);

  lv_obj_t *w = ou_card(OU_ROOT, 16, 350, 288, 70);
  ou_box(w, 18, 31, 8, 8, C_UP, 4);
  ou_text_at(w, &gk_sans_16, C_TEXT, "Waiting for your laptop", 36, 14);
  ou_text_at(w, &gk_mono_12, C_MUTED, WHERE == UI_ON_WEB ? "this web page" : SOFT ? "USB serial (QEMU TCP)" : "USB serial", 36, 40);
  lv_obj_center(ou_text(ui_key_box(16, 430, 288, 40, C_SURF2, 20, HOME_PIN), &gk_sans_16, C_TEXT, oa_has_pin() ? "Lock, or change the PIN" : "Set a PIN"));
}

/* How much, and of what. The token's name never leaves the screen: a long amount sends it up to the heading's line. */
static void amount_row(int y, const char *what, const char *amount, const char *asset, uint32_t color, uint32_t asset_color) {
  ou_eyebrow(OU_ROOT, what, 16, y);
  lv_obj_t *m = ou_money(OU_ROOT, amount, 16, y + 16, color);
  lv_obj_update_layout(m);
  int w = lv_obj_get_width(m);
  if (w > 288) {
    lv_obj_delete(m);
    ou_text_at(OU_ROOT, &gk_sans_20, color, amount, 16, y + 32);
  }
  lv_obj_t *a = ou_text_at(OU_ROOT, &gk_sans_20, asset_color, asset, 16 + w + 8, y + 40);
  lv_obj_update_layout(a);
  if (16 + w + 8 + lv_obj_get_width(a) > 304) lv_obj_set_pos(a, 304 - lv_obj_get_width(a), y - 6);
}

static void draw_review(void) {
  const sx_review *r = oa_review();
  const oa_claim *c = oa_claim_now();
  bool bad = oa_mismatch();
  char sub[48];
  snprintf(sub, sizeof sub, "%s | to ledger %u", r->network, (unsigned)r->exp_ledger);
  ou_top_bar("Review", sub);
  if (SOFT) { /* the top bar has no right-hand slot: name the signer here too */
    lv_obj_t *q = ou_text(OU_ROOT, &gk_mono_12, C_DOWN, NOT_DEVICE());
    lv_obj_align(q, LV_ALIGN_TOP_RIGHT, -16, 10);
  }
  lv_obj_t *v = ou_badge(OU_ROOT, bad ? "WON'T SIGN" : "READ FROM BYTES", bad ? 2 : 0);
  lv_obj_set_pos(v, 16, 82);
  int y = 112;
  if (r->action == SX_ACT_SEND) {
    amount_row(y, "YOU SEND", r->amount, r->asset, bad ? C_DOWN : C_TEXT, C_GOLD);
    y += 76;
    ou_eyebrow(OU_ROOT, "TO", 16, y);
    lv_obj_t *card = ou_card(OU_ROOT, 16, y + 18, 288, 92);
    if (bad) ou_border(card, C_DOWN, 2);
    address_block(card, r->to_plain, 16, 8, bad ? C_DOWN : C_TEXT);
    y += 118;
  } else if (r->action == SX_ACT_ALLOW) {
    amount_row(y, "AN AGENT MAY PAY, EACH TIME", r->amount, r->asset, bad ? C_DOWN : C_TEXT, C_GOLD);
    y += 76;
    ou_eyebrow(OU_ROOT, "ONLY TO", 16, y);
    lv_obj_t *card = ou_card(OU_ROOT, 16, y + 18, 288, 92);
    if (bad) ou_border(card, C_DOWN, 2);
    address_block(card, r->to, 16, 8, bad ? C_DOWN : C_TEXT);
    y += 118;
    if (!bad) {
      char day[64];
      snprintf(day, sizeof day, "%s %s", r->day, r->asset);
      ou_fact(y, "Most in a day", day, C_TEXT);
      ou_fact(y + 28, "Its key", r->agent, C_TEXT);
      y += 56;
    }
  } else if (r->action == SX_ACT_SWAP) {
    amount_row(y, "YOU PAY", r->amount, r->asset, C_TEXT, C_GOLD);
    y += 76;
    amount_row(y, "YOU GET AT LEAST", r->get, r->get_asset, C_TEXT, C_GOLD);
    y += 84;
    ou_fact(y, "Swapped by", "Soroswap", C_TEXT);
    y += 28;
  } else if (r->action == SX_ACT_FRIENDS) { /* up to five whole addresses, each on two lines */
    ou_text_at(OU_ROOT, &gk_sans_20, C_TEXT, r->title, 16, y - 2);
    ou_wrap(ou_text_at(OU_ROOT, &gk_sans_14, C_MUTED, r->detail, 16, y + 26), 288);
    y += 70;
    for (int i = 0; i < r->nfriends; i++, y += 38) {
      char n[4], line[SX_STRKEY_LEN / 2 + 1];
      snprintf(n, sizeof n, "%d", i + 1);
      ou_text_at(OU_ROOT, &gk_mono_14, C_GOLD, n, 16, y + 6);
      for (int k = 0; k < 2; k++) {
        snprintf(line, sizeof line, "%s", r->friends[i] + k * (SX_STRKEY_LEN / 2));
        lv_obj_set_style_text_letter_space(ou_text_at(OU_ROOT, &gk_mono_12, C_TEXT, line, 40, y + k * 16), 1, 0);
      }
    }
    y += 2;
  } else if (r->action == SX_ACT_HELP) {
    ou_eyebrow(OU_ROOT, "FOR A FRIEND", 16, y);
    ou_text_at(OU_ROOT, &gk_sans_20, C_TEXT, r->title, 16, y + 16);
    if (r->code[0]) {
      ou_eyebrow(OU_ROOT, "ITS NEW ORAK'S CODE", 16, y + 52);
      ou_text_at(OU_ROOT, &gk_sans_28, C_GOLD, r->code, 16, y + 68);
    } else ou_wrap(ou_text_at(OU_ROOT, &gk_sans_14, C_MUTED, r->detail, 16, y + 52), 288);
    ou_eyebrow(OU_ROOT, "THE ACCOUNT", 16, y + 116);
    address_block(ou_card(OU_ROOT, 16, y + 134, 288, 92), r->contract, 16, 8, C_TEXT);
    y += 236;
  } else {
    ou_eyebrow(OU_ROOT, "ACCOUNT CHANGE", 16, y);
    ou_wrap(ou_text_at(OU_ROOT, &gk_sans_20, C_TEXT, r->title, 16, y + 18), 288);
    if (r->detail[0]) ou_wrap(ou_text_at(OU_ROOT, &gk_sans_14, C_MUTED, r->detail, 16, y + 74), 288);
    y += 140;
  }
  if (bad) {
    lv_obj_t *w = ou_box(OU_ROOT, 16, y, 288, 74, C_RED_BG, 14);
    char said[96];
    snprintf(said, sizeof said, "Laptop said: %s %s", c->label[0] ? c->label : "", c->to[0] ? c->to : "");
    ou_clip(ou_text_at(w, &gk_sans_14, C_DOWN, said, 12, 8), 264);
    ou_wrap(ou_text_at(w, &gk_sans_14, C_TEXT, oa_mismatch_why(), 12, 30), 264);
    ou_button(16, 412, 288, "Reject", false, true, reject_click);
    return;
  }
  if (r->memo[0]) {
    ou_fact(y, "Memo", r->memo, C_TEXT);
    y += 28;
  }
  if (r->from[0]) {
    char from[16];
    snprintf(from, sizeof from, "%.4s...%.4s", r->from, r->from + strlen(r->from) - 4);
    ou_fact(y, r->action == SX_ACT_SETTING || r->action == SX_ACT_ROTATE || r->action == SX_ACT_FRIENDS ? "Account" : r->action == SX_ACT_HELP ? "You" : "From", from, C_TEXT);
    y += 28;
  }
  /* a caller that gives a name and nothing to compare: a name is only what it says of itself */
  if (!c->present && c->label[0] && y <= 384) ou_fact(y, "Calls itself", c->label, C_DOWN);
  ou_button(16, 412, 96, "Reject", false, true, reject_click);
  ou_hold_button(120, 412, 184, "Hold to sign", NULL);
}

static void draw_signing(void) {
  ui_status();
  ou_spinner(150);
  lv_obj_t *t = ou_text(OU_ROOT, &gk_sans_20, C_TEXT, "Signing");
  lv_obj_align(t, LV_ALIGN_TOP_MID, 0, 240);
  lv_obj_t *s = ou_wrap(ou_text(OU_ROOT, &gk_sans_14, C_MUTED,
                                oa_falcon() ? "ed25519, then Falcon-512 as one big job. The key is made inside the job and wiped." : "ed25519, then ML-DSA-65 as one big job. The key is made inside the job and wiped."),
                        260);
  lv_obj_set_style_text_align(s, LV_TEXT_ALIGN_CENTER, 0);
  lv_obj_align(s, LV_ALIGN_TOP_MID, 0, 276);
}

static void draw_signed(void) {
  ui_status();
  ou_burst(160, 170);
  lv_obj_t *t = ou_text(OU_ROOT, &gk_sans_28, C_GOLD, "Signed");
  lv_obj_align(t, LV_ALIGN_TOP_MID, 0, 250);
  lv_obj_t *c = ou_card(OU_ROOT, 16, 300, 288, 92);
  char ms[40], at[16];
  snprintf(ms, sizeof ms, "%u ms%s", (unsigned)oa_last_sign_ms(), WHERE == UI_ON_WEB ? " (web)" : SOFT ? " (QEMU)" : "");
  if (oa_falcon()) snprintf(at, sizeof at, "%d bytes", OA_FALCON_SIG);
  else snprintf(at, sizeof at, "%d", oa_last_attempts());
  ou_fact_in(c, 10, 288, "Signatures", oa_falcon() ? "ed25519 + Falcon-512" : "ed25519 + ML-DSA-65", C_TEXT, true);
  ou_fact_in(c, 38, 288, oa_falcon() ? "Falcon time" : "ML-DSA time", ms, C_TEXT, true);
  ou_fact_in(c, 66, 288, oa_falcon() ? "Falcon signature" : "Attempts", at, C_TEXT, false);
  ou_button(16, 412, 288, "Done", false, true, dismiss_click);
}

static void draw_rejected(void) {
  ui_status();
  ou_empty_state(110, NULL, "Rejected", "Nothing was signed. The laptop got a refusal, not a signature.");
  ou_button(16, 412, 288, "Done", false, true, dismiss_click);
}

static void draw_refused(void) {
  ui_status();
  lv_obj_t *v = ou_badge(OU_ROOT, "WON'T SIGN", 2);
  lv_obj_set_pos(v, 16, 60);
  ou_wrap(ou_text_at(OU_ROOT, &gk_sans_20, C_TEXT, "Orak can't read this request", 16, 96), 288);
  ou_wrap(ou_text_at(OU_ROOT, &gk_sans_14, C_MUTED, oa_refusal(), 16, 160), 288);
  if (oa_refused_contract()[0]) {
    ou_eyebrow(OU_ROOT, "CONTRACT", 16, 216);
    address_block(ou_card(OU_ROOT, 16, 234, 288, 92), oa_refused_contract(), 16, 8, C_TEXT);
  }
  ou_button(16, 412, 288, "Done", false, true, dismiss_click);
}

static void draw_restore(void) {
  ui_status();
  ou_eyebrow(OU_ROOT, "RESTORE FROM WORDS", 16, 44);
  ou_text_at(OU_ROOT, &gk_sans_20, C_TEXT, "Use these keys?", 16, 68);
  lv_obj_t *h = ou_hero(OU_ROOT, 16, 104, 288, 120);
  address_block(h, oa_address(), 18, 14, C_TEXT);
  lv_obj_t *c = ou_card(OU_ROOT, 16, 238, 288, 84);
  ou_text_at(c, &gk_sans_14, C_MUTED, "ML-DSA-65 key", 18, 14);
  const char *fp = oa_pq_fingerprint();
  ou_text_at(c, &gk_sans_28, C_GOLD, fp[0] ? fp : "making...", 18, 36);
  if (oa_has_keys()) ou_wrap(ou_text_at(OU_ROOT, &gk_sans_14, C_DOWN, oa_has_pin() ? "They replace the keys on this Orak, and its PIN." : "They replace the keys that are on this Orak now.", 16, 336), 288);
  else ou_wrap(ou_text_at(OU_ROOT, &gk_sans_14, C_MUTED, "Same words, same keys: check the fingerprint against your account.", 16, 336), 288);
  ou_button(16, 412, 96, "Cancel", false, true, reject_click);
  ou_hold_button(120, 412, 184, "Hold to restore", NULL);
}

static void draw_words(void) {
  ui_status();
  ou_eyebrow(OU_ROOT, "WRITE THESE DOWN", 16, 44);
  for (int i = 0; i < 24; i++) {
    char w[24];
    snprintf(w, sizeof w, "%2d %s", i + 1, oa_words(i));
    ou_text_at(OU_ROOT, &gk_mono_12, C_TEXT, w, 16 + (i / 8) * 100, 70 + (i % 8) * 24);
  }
  lv_obj_t *c = ou_card(OU_ROOT, 16, 270, 288, 70);
  ou_text_at(c, &gk_sans_14, C_MUTED, "ML-DSA-65 key", 18, 12);
  const char *fp = oa_pq_fingerprint();
  ou_text_at(c, &gk_sans_20, C_GOLD, fp[0] ? fp : "making...", 18, 34);
  ou_wrap(ou_text_at(OU_ROOT, &gk_sans_14, C_MUTED, "The words never leave this screen. Keep them offline.", 16, 352), 288);
  ou_button(16, 412, 96, "Cancel", false, true, reject_click);
  ou_hold_button(120, 412, 184, "I wrote them", NULL);
}

/* Which wires are which key: asked once, one key at a time (Orak Solana's Keypad setup). */
static void draw_keypad(const gk_kp_learn *l) {
  ui_status();
  ou_eyebrow(OU_ROOT, "KEYPAD SETUP", 16, 44);
  int n = 0;
  for (int k = 0; k < GK_KP_KEYS; k++) n += l->map[k] != GK_KP_NONE;
  if (l->phase == GK_KPL_DONE) {
    char body[96];
    if (n) snprintf(body, sizeof body, "%d of %d keys. To do it again, hold a key while Orak starts.", n, GK_KP_KEYS);
    else snprintf(body, sizeof body, "No keys were pressed. Touch still does everything.");
    ou_empty_state(110, NULL, n ? "Keypad ready" : "No keypad", body);
    ou_key_button(16, 412, 288, "Done", true, true, '*');
    return;
  }
  lv_obj_t *q = ou_text(OU_ROOT, &gk_sans_20, C_TEXT, "Press this key on the keypad");
  lv_obj_align(q, LV_ALIGN_TOP_MID, 0, 82);
  lv_obj_t *card = ou_box(OU_ROOT, 94, 128, 132, 132, C_SURF, 28);
  ou_border(card, C_GOLD, 2);
  const char key[2] = {GK_KP_CHARS[l->idx], 0};
  lv_obj_center(ou_text(card, &gk_display_44, C_GOLD, key));
  for (int i = 0; i < GK_KP_KEYS; i++) { /* twelve dots: learned, skipped, this one, still to come */
    bool got = i < l->idx && l->map[i] != GK_KP_NONE, skipped = i < l->idx && !got;
    lv_obj_t *d = ou_box(OU_ROOT, 56 + i * 18, 300, 10, 10, got ? C_GOLD : skipped ? C_DIM : NONE, 5);
    if (!got && !skipped) ou_border(d, i == l->idx ? C_GOLD : C_LINE, 1);
  }
  char msg[64] = "No key on the keypad? Skip it.";
  bool bad = l->same_as >= 0 || l->several;
  if (l->same_as >= 0) snprintf(msg, sizeof msg, "That is the same as key %c. Try again.", GK_KP_CHARS[l->same_as]);
  else if (l->several) snprintf(msg, sizeof msg, "One key at a time");
  lv_obj_t *m = ou_text(OU_ROOT, &gk_sans_14, bad ? C_DOWN : C_MUTED, msg);
  lv_obj_align(m, LV_ALIGN_TOP_MID, 0, 334);
  ou_key_button(16, 412, 96, "Later", false, true, '*');
  ou_key_button(120, 412, 184, "Skip this key", true, true, '#');
}

void ui_redraw(void) { ui_show(oa_screen()); }
void ui_show(int s) {
  clear();
  SHOWN_AT = lv_tick_get();
  if (pad_learning()) { /* a request waits behind the setup: nothing on this screen can sign it */
    draw_keypad(pad_learning());
    return;
  }
  if (ui_pin_draw(s)) return;
  switch (s) {
    case OA_SCR_BOOT: draw_boot(); break;
    case OA_SCR_NOKEYS: draw_nokeys(); break;
    case OA_SCR_HOME: draw_home(); break;
    case OA_SCR_REVIEW: draw_review(); break;
    case OA_SCR_SIGNING: draw_signing(); break;
    case OA_SCR_SIGNED: draw_signed(); break;
    case OA_SCR_REJECTED: draw_rejected(); break;
    case OA_SCR_REFUSED: draw_refused(); break;
    case OA_SCR_RESTORE: draw_restore(); break;
    case OA_SCR_WORDS: draw_words(); break;
    case OA_SCR_ENTRY: draw_entry(); break;
    default: draw_home(); break;
  }
}

static bool back(void) {
  switch (oa_screen()) {
    case OA_SCR_REVIEW: case OA_SCR_RESTORE: case OA_SCR_WORDS: oa_reject(); return true;
    case OA_SCR_SIGNED: case OA_SCR_REJECTED: case OA_SCR_REFUSED: oa_dismiss(); return true;
    default: return false;
  }
}
/* taps on the shell's own buttons: the round back button, the keypad setup's, and the words' */
static void on_key(char k) {
  if (!pad_learning()) {
    if (oa_screen() == OA_SCR_ENTRY) entry_key(k);
    else if (oa_screen() == OA_SCR_NOKEYS && k == '#') oa_enter_words();
    else if (k == HOME_PIN) oa_pin_menu();
    else if (ui_pin_key(oa_screen(), k)) return;
    else if (k == '*') back();
  }
  else if (k == '#') pad_skip();
  else pad_leave();
}
bool ui_key(char k, bool down) {
  if (pad_learning()) return true;
  if (oa_screen() == OA_SCR_ENTRY) { /* all twelve keys are the word's: none of them reaches the page */
    if (down) entry_key(k);
    return true;
  }
  bool hold = k == '#' && oa_pin() && (oa_pin()->hold || KEY_HOLD); /* the hold on the PIN pad is the one every screen has */
  if (!hold && (oa_screen() == OA_SCR_PIN || oa_screen() == OA_SCR_PIN_MENU || oa_screen() == OA_SCR_WIPED || oa_screen() == OA_SCR_PIN_POWER)) return !down || ui_pin_key(oa_screen(), k);
  if (k == '#' && down && oa_screen() == OA_SCR_NOKEYS) return oa_enter_words();
  if (k == '*' && down && oa_screen() == OA_SCR_HOME && WHERE != UI_ON_WEB) return oa_pin_menu(); /* a page types amounts with this key */
  if (k == '*') return down && back();
  if (k != '#') return false;
  lv_obj_t *button = OU_HOLD_ARC ? lv_obj_get_parent(OU_HOLD_ARC) : NULL;
  if (!down) {
    if (!KEY_HOLD) return false;
    KEY_HOLD = false;
    if (button) lv_obj_send_event(button, LV_EVENT_RELEASED, NULL);
    return true;
  }
  if (!button) return oa_screen() != OA_SCR_REVIEW && back(); /* Done; never a way past WON'T SIGN */
  KEY_HOLD = true;
  lv_obj_send_event(button, LV_EVENT_PRESSED, NULL);
  return true;
}

void ui_init(int where) {
  WHERE = where;
  ou_init(lv_screen_active(), "Stellar", on_key, NULL);
}

/* the hold ring: called every frame */
void ui_tick(void) {
  static bool told;
  if (told != OU_HOLDING) oa_holding(told = OU_HOLDING);
  if (!OU_HOLDING) return;
  uint32_t held = lv_tick_get() - OU_HOLD_AT;
  if (OU_HOLD_ARC) lv_arc_set_value(OU_HOLD_ARC, held > OU_HOLD_MS ? OU_HOLD_MS : (int)held);
  if (held >= OU_HOLD_MS) {
    OU_HOLDING = false;
    oa_approve();
  }
}

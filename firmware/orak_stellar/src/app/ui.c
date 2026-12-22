/* Orak Stellar's screens, drawn with the Orak shell v3 (src/ui/orak_ui.*, copied byte for byte from orak-shell).
 * Every screen reads only from oa.c: what it shows is what the device decoded from the bytes.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "ui.h"
#include "oa.h"
#include "../ui/orak_ui.h"
#include <stdio.h>
#include <string.h>

/* Where this copy runs. Anything but the board says so on every screen. */
static int WHERE;
#define SOFT (WHERE != UI_ON_DEVICE)
static const char *NOT_DEVICE(void) { return WHERE == UI_ON_WEB ? "Web - not the device" : "QEMU - not the device"; }
static uint32_t SHOWN_AT;

static void clear(void) {
  ou_hold_reset();
  lv_obj_clean(OU_ROOT);
  lv_obj_set_style_bg_color(OU_ROOT, lv_color_hex(C_BG), 0);
  lv_obj_set_style_bg_opa(OU_ROOT, LV_OPA_COVER, 0);
}

/* the status bar names the signer: a QEMU or browser build says so on every screen */
static void status(void) { ou_status_bar(SOFT ? NOT_DEVICE() : "Testnet", !SOFT); }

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

/* The shell's hold button, cancelled when the finger slides off it. LVGL locks a press to the object it began on, so
 * without this a finger that slid away still signed after 1.2 s. (Set here: src/ui is a byte-for-byte copy.) */
static void hold_button(const char *label) {
  ou_hold_button(120, 412, 184, label, NULL);
  lv_obj_remove_flag(lv_obj_get_parent(OU_HOLD_ARC), LV_OBJ_FLAG_PRESS_LOCK);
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
  status();
  ou_loading(200, "Opening your keys");
}

static void draw_nokeys(void) {
  status();
  ou_empty_state(110, NULL, "No keys on this Orak",
                 "Restore from your 24 backup words, or make new ones from the laptop app. The words never leave this "
                 "screen.");
}

static void draw_home(void) {
  status();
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
  ou_hint("Every approval: ed25519 + ML-DSA-65");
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
    ou_eyebrow(OU_ROOT, "YOU SEND", 16, y);
    lv_obj_t *m = ou_money(OU_ROOT, r->amount, 16, y + 16, bad ? C_DOWN : C_TEXT);
    lv_obj_update_layout(m);
    ou_text_at(OU_ROOT, &gk_sans_20, r->asset_known ? C_GOLD : C_DOWN, r->asset,
               16 + lv_obj_get_width(m) + 8, y + 40);
    y += 76;
    ou_eyebrow(OU_ROOT, "TO", 16, y);
    lv_obj_t *card = ou_card(OU_ROOT, 16, y + 18, 288, 92);
    if (bad) ou_border(card, C_DOWN, 2);
    address_block(card, r->to, 16, 8, bad ? C_DOWN : C_TEXT);
    y += 118;
  } else {
    ou_eyebrow(OU_ROOT, r->action == SX_ACT_CALL ? "CONTRACT CALL" : "ACCOUNT CHANGE", 16, y);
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
  if (r->extra_calls) {
    char x[48];
    snprintf(x, sizeof x, "+ %d more call%s inside", r->extra_calls, r->extra_calls == 1 ? "" : "s");
    ou_text_at(OU_ROOT, &gk_sans_14, C_DOWN, x, 16, y);
    y += 22;
  }
  if (r->action == SX_ACT_SEND && r->from[0]) {
    char from[16];
    snprintf(from, sizeof from, "%.4s...%.4s", r->from, r->from + strlen(r->from) - 4);
    ou_fact(y, "From", from, C_TEXT);
  }
  ou_button(16, 412, 96, "Reject", false, true, reject_click);
  hold_button("Hold to sign");
}

static void draw_signing(void) {
  status();
  ou_spinner(150);
  lv_obj_t *t = ou_text(OU_ROOT, &gk_sans_20, C_TEXT, "Signing");
  lv_obj_align(t, LV_ALIGN_TOP_MID, 0, 240);
  lv_obj_t *s = ou_wrap(ou_text(OU_ROOT, &gk_sans_14, C_MUTED,
                                "ed25519, then ML-DSA-65 as one big job. The key is made inside the job and wiped."),
                        260);
  lv_obj_set_style_text_align(s, LV_TEXT_ALIGN_CENTER, 0);
  lv_obj_align(s, LV_ALIGN_TOP_MID, 0, 276);
}

static void draw_signed(void) {
  status();
  ou_burst(160, 170);
  lv_obj_t *t = ou_text(OU_ROOT, &gk_sans_28, C_GOLD, "Signed");
  lv_obj_align(t, LV_ALIGN_TOP_MID, 0, 250);
  lv_obj_t *c = ou_card(OU_ROOT, 16, 300, 288, 92);
  char ms[40], at[16];
  snprintf(ms, sizeof ms, "%u ms%s", (unsigned)oa_last_sign_ms(), WHERE == UI_ON_WEB ? " (web)" : SOFT ? " (QEMU)" : "");
  snprintf(at, sizeof at, "%d", oa_last_attempts());
  ou_fact_in(c, 10, 288, "Signatures", "ed25519 + ML-DSA-65", C_TEXT, true);
  ou_fact_in(c, 38, 288, "ML-DSA time", ms, C_TEXT, true);
  ou_fact_in(c, 66, 288, "Attempts", at, C_TEXT, false);
  ou_button(16, 412, 288, "Done", false, true, dismiss_click);
}

static void draw_rejected(void) {
  status();
  ou_empty_state(110, NULL, "Rejected", "Nothing was signed. The laptop got a refusal, not a signature.");
  ou_button(16, 412, 288, "Done", false, true, dismiss_click);
}

static void draw_refused(void) {
  status();
  lv_obj_t *v = ou_badge(OU_ROOT, "WON'T SIGN", 2);
  lv_obj_set_pos(v, 16, 60);
  ou_wrap(ou_text_at(OU_ROOT, &gk_sans_20, C_TEXT, "Orak can't read this request", 16, 96), 288);
  ou_wrap(ou_text_at(OU_ROOT, &gk_sans_14, C_MUTED, oa_refusal(), 16, 160), 288);
  ou_button(16, 412, 288, "Done", false, true, dismiss_click);
}

static void draw_restore(void) {
  status();
  ou_eyebrow(OU_ROOT, "RESTORE FROM WORDS", 16, 44);
  ou_wrap(ou_text_at(OU_ROOT, &gk_sans_20, C_TEXT, "These words open this account", 16, 66), 288);
  lv_obj_t *h = ou_hero(OU_ROOT, 16, 104, 288, 120);
  address_block(h, oa_address(), 18, 14, C_TEXT);
  lv_obj_t *c = ou_card(OU_ROOT, 16, 238, 288, 84);
  ou_text_at(c, &gk_sans_14, C_MUTED, "ML-DSA-65 key", 18, 14);
  const char *fp = oa_pq_fingerprint();
  ou_text_at(c, &gk_sans_28, C_GOLD, fp[0] ? fp : "making...", 18, 36);
  ou_wrap(ou_text_at(OU_ROOT, &gk_sans_14, C_MUTED, "Same words, same keys: check the fingerprint against your account.", 16, 336), 288);
  ou_button(16, 412, 96, "Cancel", false, true, reject_click);
  hold_button("Hold to restore");
}

static void draw_words(void) {
  status();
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
  hold_button("I wrote them");
}

void ui_show(int s) {
  clear();
  SHOWN_AT = lv_tick_get();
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
    default: draw_home(); break;
  }
}

static void on_key(char k) {
  if (k == '*') { /* the round back button */
    if (oa_screen() == OA_SCR_REVIEW || oa_screen() == OA_SCR_RESTORE || oa_screen() == OA_SCR_WORDS) oa_reject();
    else oa_dismiss();
  }
}

void ui_init(int where) {
  WHERE = where;
  ou_init(lv_screen_active(), "Stellar", on_key, NULL);
}

/* the hold ring: called every frame */
void ui_tick(void) {
  if (!OU_HOLDING) return;
  uint32_t held = lv_tick_get() - OU_HOLD_AT;
  if (OU_HOLD_ARC) lv_arc_set_value(OU_HOLD_ARC, held > OU_HOLD_MS ? OU_HOLD_MS : (int)held);
  if (held >= OU_HOLD_MS) {
    OU_HOLDING = false;
    oa_approve();
  }
}

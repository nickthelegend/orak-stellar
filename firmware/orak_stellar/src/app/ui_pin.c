/* See ui_pin.h. The PIN pad is Orak Solana's: the same six dots, keys and places. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "ui_pin.h"
#include "oa.h"
#include "ui_parts.h"
#include <string.h>

static void centred(const lv_font_t *f, uint32_t color, const char *s, int y) {
  lv_obj_align(ou_text(OU_ROOT, f, color, s), LV_ALIGN_TOP_MID, 0, y);
}

static void draw_pad(void) {
  static const char *const TITLE[] = {"", "Unlock Orak", "Your PIN now", "Your PIN now", "Choose a PIN", "Repeat your PIN"};
  static const char K[12] = {'1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', 0};
  const pin_entry *p = oa_pin();
  ui_status();
  if (!p) return;
  int n = (int)strlen(p->typed);
  centred(&gk_sans_20, C_TEXT, TITLE[p->step], 62);
  centred(&gk_sans_14, p->says[0] ? C_DOWN : C_MUTED, p->working ? "One moment" : p->says[0] ? p->says : "Six digits", 94);
  for (int i = 0; i < KV_PIN; i++) {
    lv_obj_t *d = ou_box(OU_ROOT, OU_W / 2 - 78 + i * 26 + 7, 146, 12, 12, i < n ? C_GOLD : NONE, 6);
    if (i >= n) ou_border(d, C_LINE, 1);
  }
  for (int i = 0; i < 12; i++) {
    if (!K[i] || (K[i] == '*' && !n && p->step == PIN_UNLOCK)) continue;
    char d[2] = {K[i], 0};
    lv_obj_t *k = ui_key_box(28 + i % 3 * 92, 196 + i / 3 * 64, 80, 54, C_SURF2, 16, p->working ? 0 : K[i]);
    if (K[i] == '*') lv_obj_center(ou_text(k, &gk_sans_16, C_MUTED, n ? "Del" : "Back"));
    else lv_obj_center(ou_text(k, &gk_sans_20, p->working ? C_DIM : C_TEXT, d));
  }
}

static void draw_menu(void) {
  bool on = oa_has_pin();
  const char *note = oa_pin_note();
  ui_status();
  ou_eyebrow(OU_ROOT, "PIN", 16, 44);
  ou_text_at(OU_ROOT, &gk_sans_28, C_TEXT, on ? "Your PIN is on" : "No PIN yet", 16, 66);
  ou_wrap(ou_text_at(OU_ROOT, &gk_sans_16, note[0] ? C_DOWN : C_MUTED, note[0] ? note : "Ten wrong tries erase the keys. Your 24 words bring them back.", 16, 110), 288);
  if (on) {
    ou_key_button(16, 190, 288, "1  Lock now", true, true, '1');
    ou_key_button(16, 252, 288, "2  Change PIN", false, true, '2');
    ou_key_button(16, 314, 288, "3  Remove PIN", false, true, '3');
  }
  ou_key_button(16, 412, on ? 288 : 96, "Back", false, true, '*');
  if (!on) ou_key_button(120, 412, 184, "Set a PIN", true, true, '#');
}

static void draw_wiped(void) {
  ui_status();
  ou_empty_state(110, NULL, "Keys erased", "Ten wrong PINs. Your 24 backup words bring them back.");
  ou_key_button(16, 412, 288, "I have my 24 words", true, true, '#');
}

bool ui_pin_draw(int screen) {
  if (screen == OA_SCR_PIN) draw_pad();
  else if (screen == OA_SCR_PIN_MENU) draw_menu();
  else if (screen == OA_SCR_WIPED) draw_wiped();
  else return false;
  return true;
}

bool ui_pin_key(int screen, char k) {
  if (screen == OA_SCR_PIN) oa_pin_key(k); /* all twelve keys are the PIN's: none of them reaches the page */
  else if (screen == OA_SCR_WIPED && k == '#') oa_enter_words();
  else if (screen != OA_SCR_PIN_MENU) return false;
  else if (k == '*') oa_pin_done();
  else if (oa_has_pin() && k == '1') oa_lock();
  else if (oa_has_pin() && k == '2') oa_pin_change();
  else if (oa_has_pin() && k == '3') oa_pin_remove();
  else if (!oa_has_pin() && k == '#') oa_pin_set();
  return true;
}

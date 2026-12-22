/* Orak shell v3: the shared look. See orak_ui.h. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "orak_ui.h"
#include <math.h>
#include <stdio.h>
#include <string.h>

lv_obj_t *OU_ROOT;
static const char *EDITION = "";
static void (*ON_KEY)(char);
static uint32_t (*NOW)(void);
bool OU_HOLDING;
uint32_t OU_HOLD_AT;
int OU_HOLD_TICKS;
lv_obj_t *OU_HOLD_ARC, *OU_HOLD_LABEL;
static bool (*HOLD_GATE)(void);
#define W OU_W
#define H OU_H

void ou_init(lv_obj_t *root, const char *edition, void (*on_key)(char), uint32_t (*now_ms)(void)) {
  OU_ROOT = root;
  EDITION = edition ? edition : "";
  ON_KEY = on_key;
  NOW = now_ms;
}
const char *ou_edition(void) { return EDITION; }
static uint32_t now(void) { return NOW ? NOW() : lv_tick_get(); }

/* ------------------------------------------------------------------ primitives */
lv_obj_t *ou_box(lv_obj_t *p, int x, int y, int w, int h, uint32_t bg, int radius) {
  lv_obj_t *o = lv_obj_create(p);
  lv_obj_remove_style_all(o);
  lv_obj_set_pos(o, x, y);
  lv_obj_set_size(o, w, h);
  if (bg != NONE) {
    lv_obj_set_style_bg_color(o, lv_color_hex(bg), 0);
    lv_obj_set_style_bg_opa(o, LV_OPA_COVER, 0);
  }
  lv_obj_set_style_radius(o, radius, 0);
  /* plain boxes don't take taps (LVGL makes every object clickable), so a tap on a row's monogram or a button's
   * label reaches the row or button itself; the ones that act add LV_OBJ_FLAG_CLICKABLE back */
  lv_obj_remove_flag(o, LV_OBJ_FLAG_SCROLLABLE | LV_OBJ_FLAG_CLICKABLE);
  return o;
}
lv_obj_t *ou_text(lv_obj_t *p, const lv_font_t *f, uint32_t color, const char *s) {
  lv_obj_t *l = lv_label_create(p);
  lv_obj_set_style_text_font(l, f, 0);
  lv_obj_set_style_text_color(l, lv_color_hex(color), 0);
  lv_label_set_text(l, s);
  return l;
}
lv_obj_t *ou_text_at(lv_obj_t *p, const lv_font_t *f, uint32_t color, const char *s, int x, int y) {
  lv_obj_t *l = ou_text(p, f, color, s);
  lv_obj_set_pos(l, x, y);
  return l;
}
lv_obj_t *ou_text_right(lv_obj_t *p, const lv_font_t *f, uint32_t color, const char *s, int margin, int y) {
  lv_obj_t *l = ou_text(p, f, color, s);
  lv_obj_align(l, LV_ALIGN_TOP_RIGHT, -margin, y);
  return l;
}
lv_obj_t *ou_wrap(lv_obj_t *l, int w) {
  lv_obj_set_width(l, w);
  lv_label_set_long_mode(l, LV_LABEL_LONG_WRAP);
  return l;
}
/* LVGL only dots a label whose height is fixed */
lv_obj_t *ou_clip(lv_obj_t *l, int w) {
  lv_obj_set_width(l, w);
  lv_obj_set_height(l, lv_font_get_line_height(lv_obj_get_style_text_font(l, 0)));
  lv_label_set_long_mode(l, LV_LABEL_LONG_DOT);
  return l;
}
void ou_border(lv_obj_t *o, uint32_t c, int w) {
  lv_obj_set_style_border_color(o, lv_color_hex(c), 0);
  lv_obj_set_style_border_width(o, w, 0);
}
lv_obj_t *ou_image(lv_obj_t *p, const lv_image_dsc_t *img, int x, int y) {
  lv_obj_t *i = lv_image_create(p);
  lv_image_set_src(i, img);
  lv_obj_set_pos(i, x, y);
  return i;
}
void ou_grad(lv_obj_t *o, uint32_t top, uint32_t bottom) {
  lv_obj_set_style_bg_color(o, lv_color_hex(top), 0);
  lv_obj_set_style_bg_opa(o, LV_OPA_COVER, 0);
  lv_obj_set_style_bg_grad_color(o, lv_color_hex(bottom), 0);
  lv_obj_set_style_bg_grad_dir(o, LV_GRAD_DIR_VER, 0);
}

/* ------------------------------------------------------------------ chrome */
void ou_status_bar(const char *right, bool ok) {
  lv_obj_t *t = ou_text_at(OU_ROOT, &gk_mono_12, C_GOLD, "ORAK", 16, 10);
  lv_obj_set_style_text_letter_space(t, 3, 0);
  /* the edition: a raised pill with a gold dot */
  lv_obj_t *chip = ou_box(OU_ROOT, 64, 6, 0, 20, C_SURF2, 10);
  lv_obj_set_width(chip, LV_SIZE_CONTENT);
  lv_obj_set_style_pad_left(chip, 18, 0);
  lv_obj_set_style_pad_right(chip, 9, 0);
  ou_box(chip, -10, 7, 6, 6, C_GOLD, 3);
  lv_obj_t *cl = ou_text(chip, &gk_mono_12, C_TEXT, EDITION);
  lv_obj_align(cl, LV_ALIGN_LEFT_MID, 0, 0);
  if (right && right[0]) {
    lv_obj_t *r = ou_clip(ou_text(OU_ROOT, &gk_mono_12, ok ? C_MUTED : C_DOWN, right), W - 160);
    lv_obj_set_style_text_align(r, LV_TEXT_ALIGN_RIGHT, 0);
    lv_obj_align(r, LV_ALIGN_TOP_RIGHT, -16, 10);
  }
}

static void (*NAV_CB)(int);
static void nav_click(lv_event_t *e) {
  if (NAV_CB) NAV_CB((int)(intptr_t)lv_event_get_user_data(e));
}
void ou_nav_bar(const char *const *labels, int n, int active, void (*cb)(int)) {
  NAV_CB = cb;
  lv_obj_t *bar = ou_box(OU_ROOT, 0, H - 52, W, 52, C_BG, 0);
  /* a soft edge instead of a rule: the list fades into the bar */
  lv_obj_t *fade = ou_box(OU_ROOT, 0, H - 64, W, 12, NONE, 0);
  ou_grad(fade, C_BG, C_BG);
  lv_obj_set_style_bg_main_opa(fade, LV_OPA_TRANSP, 0);
  lv_obj_set_style_bg_grad_opa(fade, LV_OPA_COVER, 0);
  int cw = W / n;
  for (int i = 0; i < n; i++) {
    bool on = i == active;
    lv_obj_t *b = ou_box(bar, i * cw, 0, cw, 52, NONE, 0);
    lv_obj_add_flag(b, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_add_event_cb(b, nav_click, LV_EVENT_CLICKED, (void *)(intptr_t)i);
    lv_obj_t *l = ou_text(b, &gk_sans_14, on ? C_GOLD : C_MUTED, labels[i]);
    lv_obj_align(l, LV_ALIGN_TOP_MID, 0, 13);
    if (on) {
      lv_obj_t *bar_on = ou_box(b, cw / 2 - 9, 37, 18, 3, NONE, 2);
      ou_grad(bar_on, C_GOLD_HI, C_GOLD_LO);
    }
  }
}
static void back_click(lv_event_t *e) {
  (void)e;
  if (ON_KEY) ON_KEY('*');
}
void ou_top_bar(const char *title, const char *sub) {
  ou_status_bar(NULL, true);
  lv_obj_t *back = ou_box(OU_ROOT, 0, 24, 64, 50, NONE, 0);
  lv_obj_add_flag(back, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_add_event_cb(back, back_click, LV_EVENT_CLICKED, NULL);
  lv_obj_t *c = ou_box(back, 12, 8, 36, 36, C_SURF2, 18);
  lv_obj_t *g = ou_text(c, &lv_font_montserrat_14, C_TEXT, LV_SYMBOL_LEFT);
  lv_obj_center(g);
  lv_obj_t *t = ou_clip(ou_text(OU_ROOT, &gk_sans_16, C_TEXT, title), 200);
  lv_obj_set_style_text_align(t, LV_TEXT_ALIGN_CENTER, 0);
  lv_obj_align(t, LV_ALIGN_TOP_MID, 0, sub ? 34 : 42);
  if (sub) {
    lv_obj_t *s = ou_clip(ou_text(OU_ROOT, &gk_mono_12, C_MUTED, sub), 210);
    lv_obj_set_style_text_align(s, LV_TEXT_ALIGN_CENTER, 0);
    lv_obj_align(s, LV_ALIGN_TOP_MID, 0, 56);
  }
}
void ou_hint(const char *s) {
  lv_obj_t *l = ou_text(OU_ROOT, &gk_mono_12, C_MUTED, s);
  lv_obj_align(l, LV_ALIGN_BOTTOM_MID, 0, -10);
}
lv_obj_t *ou_eyebrow(lv_obj_t *p, const char *s, int x, int y) {
  lv_obj_t *l = ou_text_at(p, &gk_mono_12, C_GOLD, s, x, y);
  lv_obj_set_style_text_letter_space(l, 1, 0);
  return l;
}

/* ------------------------------------------------------------------ surfaces */
lv_obj_t *ou_card(lv_obj_t *p, int x, int y, int w, int h) { return ou_box(p, x, y, w, h, C_SURF, OU_R_CARD); }
lv_obj_t *ou_hero(lv_obj_t *p, int x, int y, int w, int h) {
  lv_obj_t *c = ou_box(p, x, y, w, h, NONE, 22);
  ou_grad(c, 0x30281A, 0x131417);
  ou_border(c, C_GOLD, 1);
  lv_obj_set_style_border_opa(c, LV_OPA_30, 0);
  /* a faint highlight along the top edge, the way light catches the device's own gold */
  lv_obj_t *sheen = ou_box(c, 22, 0, w - 44, 1, C_GOLD_HI, 0);
  lv_obj_set_style_bg_opa(sheen, LV_OPA_50, 0);
  return c;
}
lv_obj_t *ou_money(lv_obj_t *p, const char *f, int x, int y, uint32_t color) {
  lv_obj_t *row = ou_box(p, x, y, LV_SIZE_CONTENT, LV_SIZE_CONTENT, NONE, 0);
  lv_obj_set_flex_flow(row, LV_FLEX_FLOW_ROW);
  lv_obj_set_flex_align(row, LV_FLEX_ALIGN_START, LV_FLEX_ALIGN_END, LV_FLEX_ALIGN_END);
  const char *dot = strrchr(f, '.');
  char whole[40];
  size_t n = dot ? (size_t)(dot - f) : strlen(f);
  if (n >= sizeof whole) n = sizeof whole - 1;
  memcpy(whole, f, n);
  whole[n] = 0;
  ou_text(row, &gk_display_44, color, whole);
  if (dot) {
    lv_obj_t *c = ou_text(row, &gk_sans_28, color == C_TEXT ? C_MUTED : color, dot);
    lv_obj_set_style_pad_bottom(c, 5, 0);
  }
  return row;
}
static lv_obj_t *pill(lv_obj_t *p, const char *s, uint32_t fg, uint32_t bg) {
  lv_obj_t *l = ou_text(p, &gk_mono_12, fg, s);
  lv_obj_set_style_bg_color(l, lv_color_hex(bg), 0);
  lv_obj_set_style_bg_opa(l, LV_OPA_COVER, 0);
  lv_obj_set_style_radius(l, 9, 0);
  lv_obj_set_style_pad_hor(l, 7, 0);
  lv_obj_set_style_pad_ver(l, 2, 0);
  return l;
}
lv_obj_t *ou_badge(lv_obj_t *p, const char *s, int kind) {
  static const uint32_t FG[] = {C_GOLD, C_UP, C_DOWN, C_MUTED}, BG[] = {C_GOLD_DIM, C_UP_BG, C_RED_BG, C_SURF2};
  if (kind < 0 || kind > 3) kind = 3;
  return pill(p, s, FG[kind], BG[kind]);
}
lv_obj_t *ou_change(lv_obj_t *p, double pc, int margin, int y) {
  char c[20];
  snprintf(c, sizeof c, "%s%.2f%%", pc >= 0 ? "+" : "", pc);
  lv_obj_t *l = pill(p, c, pc >= 0 ? C_UP : C_DOWN, pc >= 0 ? C_UP_BG : C_RED_BG);
  lv_obj_align(l, LV_ALIGN_TOP_RIGHT, -margin, y);
  return l;
}
void ou_meter(lv_obj_t *p, int x, int y, int w, double frac) {
  ou_box(p, x, y, w, 6, C_SURF2, 3);
  if (frac < 0) frac = 0;
  if (frac > 1) frac = 1;
  int fw = (int)(w * frac);
  if (fw > 0) {
    lv_obj_t *f = ou_box(p, x, y, fw < 6 ? 6 : fw, 6, NONE, 3);
    ou_grad(f, C_GOLD_HI, C_GOLD_LO);
  }
}
static const ou_logo_t *LOGOS;
static int NLOGOS;
void ou_set_logos(const ou_logo_t *table, int n) {
  LOGOS = table;
  NLOGOS = n;
}
const lv_image_dsc_t *ou_logo(const char *sym) {
  if (!sym || !LOGOS) return NULL;
  char k[16];
  size_t n = 0;
  const char *s = sym[0] == '$' ? sym + 1 : sym;
  size_t l = strlen(s);
  /* an xStock's "NVDAx": the upper-case ticker and a lower-case x */
  if (l > 2 && s[l - 1] == 'x' && s[l - 2] >= 'A' && s[l - 2] <= 'Z') l--;
  for (size_t i = 0; i < l && n < sizeof k - 1; i++) k[n++] = (char)(s[i] >= 'a' && s[i] <= 'z' ? s[i] - 32 : s[i]);
  k[n] = 0;
  for (int i = 0; i < NLOGOS; i++) if (!strcmp(LOGOS[i].key, k)) return LOGOS[i].img;
  return NULL;
}
void ou_mono(lv_obj_t *p, const char *sym, uint32_t c, int x, int y, int d) {
  const lv_image_dsc_t *logo = ou_logo(sym);
  if (logo) {
    lv_obj_t *i = lv_image_create(p);
    lv_image_set_src(i, logo);
    if (logo->header.w != d) lv_image_set_scale(i, (uint32_t)(256 * d / logo->header.w));
    lv_obj_set_size(i, d, d);
    lv_image_set_inner_align(i, LV_IMAGE_ALIGN_CENTER);
    lv_obj_set_pos(i, x, y);
    lv_obj_remove_flag(i, LV_OBJ_FLAG_CLICKABLE);
    return;
  }
  lv_obj_t *m = ou_box(p, x, y, d, d, c, d / 2);
  lv_obj_set_style_bg_opa(m, LV_OPA_20, 0);
  char s[3] = {(sym && sym[0] >= 0x21 && sym[0] < 0x7f) ? sym[0] : '*', 0, 0};
  if (s[0] == '$' && sym[1]) s[0] = sym[1];
  if (s[0] >= 'a' && s[0] <= 'z') s[0] -= 32;
  lv_obj_t *l = ou_text(m, d >= 40 ? &gk_sans_20 : &gk_sans_16, c, s);
  lv_obj_center(l);
}
void ou_fact(int y, const char *k, const char *v, uint32_t vc) {
  ou_text_at(OU_ROOT, &gk_sans_14, C_MUTED, k, 16, y);
  lv_obj_t *l = ou_clip(ou_text(OU_ROOT, &gk_mono_12, vc, v), W - 150);
  lv_obj_set_style_text_align(l, LV_TEXT_ALIGN_RIGHT, 0);
  lv_obj_align(l, LV_ALIGN_TOP_RIGHT, -16, y + 2);
}
void ou_fact_in(lv_obj_t *card, int y, int w, const char *k, const char *v, uint32_t vc, bool rule) {
  if (rule) {
    lv_obj_t *r = ou_box(card, 14, y, w - 28, 1, C_LINE, 0);
    lv_obj_set_style_bg_opa(r, LV_OPA_70, 0);
  }
  ou_text_at(card, &gk_sans_14, C_MUTED, k, 14, y + 5);
  lv_obj_t *l = ou_clip(ou_text(card, &gk_mono_12, vc, v), w - 126);
  lv_obj_set_style_text_align(l, LV_TEXT_ALIGN_RIGHT, 0);
  lv_obj_align(l, LV_ALIGN_TOP_RIGHT, -14, y + 7);
}

/* ------------------------------------------------------------------ states */
void ou_wallet_balances(int y, const char *fees_label, const char *cash_label,
                        const char *fees, const char *cash, const char *fee_symbol) {
  lv_obj_t *card = ou_card(OU_ROOT, 16, y, W - 32, 62);
  const char *labels[] = {fees_label, cash_label};
  const char *values[] = {fees, cash};
  for (int i = 0; i < 2; ++i) {
    int row = 2 + 28 * i;
    ou_fact_in(card, row, W - 32, fee_symbol ? "" : labels[i],
               values[i], C_TEXT, i != 0);
    if (fee_symbol) {
      ou_mono(card, i ? "USDC" : fee_symbol, i ? 0x2775CA : 0x9945FF, 14, row + 4, 20);
      ou_text_at(card, &gk_sans_14, C_MUTED, labels[i], 42, row + 5);
    }
  }
}

void ou_spinner(int y) {
  lv_obj_t *sp = lv_spinner_create(OU_ROOT);
  lv_obj_set_size(sp, 36, 36);
  lv_obj_align(sp, LV_ALIGN_TOP_MID, 0, y + 20);
  lv_obj_set_style_arc_color(sp, lv_color_hex(C_GOLD), LV_PART_INDICATOR);
  lv_obj_set_style_arc_color(sp, lv_color_hex(C_SURF2), LV_PART_MAIN);
  lv_obj_set_style_arc_width(sp, 3, LV_PART_INDICATOR);
  lv_obj_set_style_arc_width(sp, 3, LV_PART_MAIN);
}
void ou_loading(int y, const char *what) {
  ou_spinner(y);
  lv_obj_t *l = ou_text(OU_ROOT, &gk_sans_14, C_MUTED, what);
  lv_obj_align(l, LV_ALIGN_TOP_MID, 0, y + 68);
}
void ou_error_card(int y, const char *title, const char *err) {
  /* the card grows to fit the whole message (up to the space above the nav), so nothing readable is cut */
  lv_obj_t *c = ou_box(OU_ROOT, 16, y, W - 32, 108, C_RED_BG, OU_R_CARD);
  ou_box(c, 16, 19, 8, 8, C_DOWN, 4);
  ou_clip(ou_text_at(c, &gk_sans_16, C_DOWN, title, 32, 13), W - 80);
  lv_obj_t *e = ou_wrap(ou_text_at(c, &gk_mono_12, C_MUTED, err, 16, 42), W - 64);
  lv_obj_update_layout(e);
  int need = 42 + lv_obj_get_height(e) + 14, room = H - 60 - y;
  if (need > room) {
    need = room;
    lv_obj_set_height(e, room - 56);
    lv_label_set_long_mode(e, LV_LABEL_LONG_DOT);
  }
  lv_obj_set_height(c, need > 108 ? need : 108);
}
void ou_empty_state(int y, const lv_image_dsc_t *art, const char *title, const char *body) {
  if (art) {
    lv_obj_t *i = ou_image(OU_ROOT, art, 0, y);
    lv_obj_align(i, LV_ALIGN_TOP_MID, 0, y);
    y += art->header.h + 6;
  }
  lv_obj_t *t = ou_text(OU_ROOT, &gk_sans_16, C_TEXT, title);
  lv_obj_align(t, LV_ALIGN_TOP_MID, 0, y);
  lv_obj_t *b = ou_wrap(ou_text(OU_ROOT, &gk_sans_14, C_MUTED, body), W - 64);
  lv_obj_set_style_text_align(b, LV_TEXT_ALIGN_CENTER, 0);
  lv_obj_align(b, LV_ALIGN_TOP_MID, 0, y + 26);
}
/* the ring's centre rides in its user data: x in the high 16 bits, y in the low */
static void ring_size(void *o, int32_t v) {
  uint32_t c = (uint32_t)(uintptr_t)lv_obj_get_user_data((lv_obj_t *)o);
  int cx = (int)(c >> 16), cy = (int)(c & 0xFFFF);
  lv_obj_set_size((lv_obj_t *)o, v, v);
  lv_obj_set_style_radius((lv_obj_t *)o, v / 2, 0);
  lv_obj_set_pos((lv_obj_t *)o, cx - v / 2, cy - v / 2);
}
static void ring_opa(void *o, int32_t v) { lv_obj_set_style_border_opa((lv_obj_t *)o, (lv_opa_t)v, 0); }
void ou_burst(int cx, int cy) {
  for (int i = 0; i < 3; i++) {
    lv_obj_t *r = ou_box(OU_ROOT, cx - 5, cy - 5, 10, 10, NONE, 5);
    ou_border(r, i == 1 ? C_GOLD_HI : C_GOLD, i == 0 ? 3 : 2);
    lv_obj_set_style_border_opa(r, LV_OPA_TRANSP, 0);
    lv_obj_set_user_data(r, (void *)(uintptr_t)(((uint32_t)cx << 16) | (uint32_t)(cy & 0xFFFF)));
    lv_anim_t a;
    lv_anim_init(&a);
    lv_anim_set_var(&a, r);
    lv_anim_set_values(&a, 24, 220 - i * 40);
    lv_anim_set_duration(&a, 900);
    lv_anim_set_delay(&a, i * 160);
    lv_anim_set_path_cb(&a, lv_anim_path_ease_out);
    lv_anim_set_exec_cb(&a, ring_size);
    lv_anim_start(&a);
    lv_anim_t b;
    lv_anim_init(&b);
    lv_anim_set_var(&b, r);
    lv_anim_set_values(&b, 230, 0);
    lv_anim_set_duration(&b, 900);
    lv_anim_set_delay(&b, i * 160);
    lv_anim_set_exec_cb(&b, ring_opa);
    lv_anim_start(&b);
  }
}

/* ------------------------------------------------------------------ controls */
void ou_key_click(lv_event_t *e) {
  if (ON_KEY) ON_KEY((char)(intptr_t)lv_event_get_user_data(e));
}
static void style_button(lv_obj_t *b, bool primary, bool enabled) {
  if (primary && enabled) ou_grad(b, C_GOLD_HI, C_GOLD_LO);
  else {
    lv_obj_set_style_bg_color(b, lv_color_hex(enabled ? C_SURF2 : C_SURF), 0);
    lv_obj_set_style_bg_opa(b, LV_OPA_COVER, 0);
  }
  if (enabled) {
    lv_obj_set_style_bg_color(b, lv_color_hex(primary ? C_GOLD_LO : C_SURF3), LV_STATE_PRESSED);
    lv_obj_set_style_bg_grad_dir(b, LV_GRAD_DIR_NONE, LV_STATE_PRESSED);
  }
}
lv_obj_t *ou_button(int x, int y, int w, const char *label, bool primary, bool enabled, lv_event_cb_t cb) {
  lv_obj_t *b = ou_box(OU_ROOT, x, y, w, 50, NONE, 25);
  style_button(b, primary, enabled);
  if (cb && enabled) {
    lv_obj_add_flag(b, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_add_event_cb(b, cb, LV_EVENT_CLICKED, NULL);
  }
  lv_obj_t *l = ou_clip(ou_text(b, &gk_sans_16, primary && enabled ? C_BG : enabled ? C_TEXT : C_DIM, label), w - 10);
  lv_obj_set_style_text_align(l, LV_TEXT_ALIGN_CENTER, 0);
  lv_obj_center(l);
  return b;
}
lv_obj_t *ou_button_h(int x, int y, int w, int h, const char *label, bool primary, bool enabled, lv_event_cb_t cb) {
  lv_obj_t *b = ou_button(x, y, w, label, primary, enabled, cb);
  lv_obj_set_height(b, h);
  lv_obj_set_style_radius(b, h / 2, 0);
  return b;
}
lv_obj_t *ou_key_button(int x, int y, int w, const char *label, bool primary, bool enabled, char key) {
  lv_obj_t *b = ou_button(x, y, w, label, primary, enabled, NULL);
  if (enabled) {
    lv_obj_add_flag(b, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_add_event_cb(b, ou_key_click, LV_EVENT_CLICKED, (void *)(intptr_t)key);
  }
  return b;
}
lv_obj_t *ou_round_action(lv_obj_t *p, int cx, int y, const char *glyph, const char *label, bool enabled, char key) {
  lv_obj_t *hit = ou_box(p, cx - 32, y, 64, 74, NONE, 0);
  lv_obj_t *c = ou_box(hit, 8, 0, 48, 48, enabled ? C_SURF2 : C_SURF, 24);
  lv_obj_t *g = ou_text(c, &lv_font_montserrat_20, enabled ? C_GOLD : C_DIM, glyph);
  lv_obj_center(g);
  lv_obj_t *l = ou_text(hit, &gk_mono_12, enabled ? C_TEXT : C_DIM, label);
  lv_obj_align(l, LV_ALIGN_TOP_MID, 0, 54);
  if (enabled) {
    lv_obj_add_flag(hit, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_add_event_cb(hit, ou_key_click, LV_EVENT_CLICKED, (void *)(intptr_t)key);
    lv_obj_set_style_bg_color(c, lv_color_hex(C_SURF3), LV_STATE_PRESSED);
  }
  return hit;
}
void ou_chips(int y, const char **labels, int n, int active, char base) {
  int gap = 8, w = (W - 32 - (n - 1) * gap) / n;
  for (int i = 0; i < n; i++) {
    bool on = i == active;
    lv_obj_t *c = ou_box(OU_ROOT, 16 + i * (w + gap), y, w, 48, on ? C_GOLD_DIM : C_SURF2, 24);
    if (on) {
      ou_border(c, C_GOLD, 1);
      lv_obj_set_style_border_opa(c, LV_OPA_70, 0);
    }
    lv_obj_add_flag(c, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_add_event_cb(c, ou_key_click, LV_EVENT_CLICKED, (void *)(intptr_t)(base + i));
    lv_obj_t *l = ou_clip(ou_text(c, &gk_sans_14, on ? C_GOLD : C_TEXT, labels[i]), w - 8);
    lv_obj_set_style_text_align(l, LV_TEXT_ALIGN_CENTER, 0);
    lv_obj_center(l);
  }
}

/* ------------------------------------------------------------------ chart */
typedef struct {
  char tag[24];
} chart_ud;
/* a faded area under each line segment (LVGL's own example 5, gold to nothing) */
static void chart_draw(lv_event_t *e) {
  lv_draw_task_t *t = lv_event_get_draw_task(e);
  lv_draw_dsc_base_t *base = lv_draw_task_get_draw_dsc(t);
  if (base->part != LV_PART_ITEMS || lv_draw_task_get_type(t) != LV_DRAW_TASK_TYPE_LINE) return;
  lv_obj_t *obj = lv_event_get_target(e);
  lv_area_t co;
  lv_obj_get_coords(obj, &co);
  const lv_chart_series_t *ser = lv_chart_get_series_next(obj, NULL);
  lv_color_t c = lv_chart_get_series_color(obj, ser);
  lv_draw_line_dsc_t *ln = lv_draw_task_get_draw_dsc(t);
  int32_t full = lv_obj_get_height(obj);
  int32_t up = (int32_t)(LV_MIN(ln->p1.y, ln->p2.y) - co.y1) * 255 / full;
  int32_t lo = (int32_t)(LV_MAX(ln->p1.y, ln->p2.y) - co.y1) * 255 / full;
  const int32_t peak = 110; /* the strongest the fill gets, of 255 */
  lv_draw_triangle_dsc_t tri;
  lv_draw_triangle_dsc_init(&tri);
  tri.p[0].x = ln->p1.x;
  tri.p[0].y = ln->p1.y;
  tri.p[1].x = ln->p2.x;
  tri.p[1].y = ln->p2.y;
  tri.p[2].x = ln->p1.y < ln->p2.y ? ln->p1.x : ln->p2.x;
  tri.p[2].y = LV_MAX(ln->p1.y, ln->p2.y);
  tri.bg_grad.dir = LV_GRAD_DIR_VER;
  tri.bg_grad.stops[0].color = c;
  tri.bg_grad.stops[0].opa = (lv_opa_t)(peak * (255 - up) / 255);
  tri.bg_grad.stops[0].frac = 0;
  tri.bg_grad.stops[1].color = c;
  tri.bg_grad.stops[1].opa = (lv_opa_t)(peak * (255 - lo) / 255);
  tri.bg_grad.stops[1].frac = 255;
  lv_draw_triangle(base->layer, &tri);
  lv_draw_rect_dsc_t r;
  lv_draw_rect_dsc_init(&r);
  r.bg_grad.dir = LV_GRAD_DIR_VER;
  r.bg_grad.stops[0].color = c;
  r.bg_grad.stops[0].frac = 0;
  r.bg_grad.stops[0].opa = (lv_opa_t)(peak * (255 - lo) / 255);
  r.bg_grad.stops[1].color = c;
  r.bg_grad.stops[1].frac = 255;
  r.bg_grad.stops[1].opa = 0;
  lv_area_t a = {(int32_t)ln->p1.x, (int32_t)LV_MAX(ln->p1.y, ln->p2.y) - 1, (int32_t)ln->p2.x - 1, co.y2};
  lv_draw_rect(base->layer, &r, &a);
}
lv_obj_t *ou_chart(int x, int y, int w, int h, const double *v, int n, bool up, const char *tag) {
  lv_obj_t *ch = lv_chart_create(OU_ROOT);
  lv_obj_set_pos(ch, x, y);
  lv_obj_set_size(ch, w, h);
  lv_obj_set_style_bg_opa(ch, LV_OPA_TRANSP, 0);
  lv_obj_set_style_border_width(ch, 0, 0);
  lv_obj_set_style_radius(ch, 0, 0);
  lv_obj_set_style_pad_all(ch, 0, 0);
  lv_obj_set_style_pad_top(ch, 14, 0);
  lv_obj_set_style_pad_right(ch, 6, 0);
  lv_chart_set_div_line_count(ch, 0, 0);
  lv_chart_set_type(ch, LV_CHART_TYPE_LINE);
  lv_obj_set_style_size(ch, 0, 0, LV_PART_INDICATOR);
  lv_obj_set_style_line_width(ch, 2, LV_PART_ITEMS);
  lv_obj_remove_flag(ch, LV_OBJ_FLAG_CLICKABLE | LV_OBJ_FLAG_SCROLLABLE);
  lv_chart_set_point_count(ch, n > 1 ? n : 1);
  double lo = 1e18, hi = -1e18;
  for (int i = 0; i < n; i++) {
    if (v[i] < lo) lo = v[i];
    if (v[i] > hi) hi = v[i];
  }
  if (n == 0) lo = hi = 0;
  double pad = (hi - lo) * 0.12 + fabs(hi) * 0.0005 + 1e-9;
  double scale = hi < 10 ? 10000 : 100;
  lv_chart_set_range(ch, LV_CHART_AXIS_PRIMARY_Y, (int32_t)((lo - pad) * scale), (int32_t)((hi + pad * 0.4) * scale));
  lv_chart_series_t *ser = lv_chart_add_series(ch, lv_color_hex(up ? C_GOLD : C_DOWN), LV_CHART_AXIS_PRIMARY_Y);
  for (int i = 0; i < n; i++) lv_chart_set_value_by_id(ch, ser, i, (int32_t)(v[i] * scale));
  lv_obj_add_event_cb(ch, chart_draw, LV_EVENT_DRAW_TASK_ADDED, NULL);
  lv_obj_add_flag(ch, LV_OBJ_FLAG_SEND_DRAW_TASK_EVENTS);
  if (n > 1) {
    /* the last point: a dot with a stage-coloured rim, and the tag beside it */
    lv_obj_update_layout(ch);
    lv_point_t pt;
    lv_chart_get_point_pos_by_id(ch, ser, n - 1, &pt);
    int px = x + pt.x, py = y + pt.y;
    lv_obj_t *dot = ou_box(OU_ROOT, px - 5, py - 5, 10, 10, up ? C_GOLD : C_DOWN, 5);
    ou_border(dot, C_BG, 2);
    if (tag && tag[0]) {
      lv_obj_t *t = ou_badge(OU_ROOT, tag, up ? 0 : 2);
      lv_obj_update_layout(t);
      int tw = lv_obj_get_width(t), th = lv_obj_get_height(t);
      int tx = px - tw - 10, ty = py - th / 2;
      if (ty < y) ty = y;
      if (ty > y + h - th) ty = y + h - th;
      if (tx < x) tx = x;
      lv_obj_set_pos(t, tx, ty);
    }
  }
  return ch;
}

void ou_spark(lv_obj_t *p, int x, int y, int w, int h, const double *v, int n) {
  if (n < 3) return;
  lv_obj_t *ch = lv_chart_create(p);
  lv_obj_set_pos(ch, x, y);
  lv_obj_set_size(ch, w, h);
  lv_obj_set_style_bg_opa(ch, LV_OPA_TRANSP, 0);
  lv_obj_set_style_border_width(ch, 0, 0);
  lv_obj_set_style_pad_all(ch, 0, 0);
  lv_chart_set_div_line_count(ch, 0, 0);
  lv_chart_set_type(ch, LV_CHART_TYPE_LINE);
  lv_obj_set_style_size(ch, 0, 0, LV_PART_INDICATOR);
  lv_obj_set_style_line_width(ch, 2, LV_PART_ITEMS);
  lv_obj_remove_flag(ch, LV_OBJ_FLAG_CLICKABLE | LV_OBJ_FLAG_SCROLLABLE);
  lv_chart_set_point_count(ch, n);
  double lo = 1e18, hi = -1e18;
  for (int i = 0; i < n; i++) { if (v[i] < lo) lo = v[i]; if (v[i] > hi) hi = v[i]; }
  double pad = (hi - lo) * 0.08 + fabs(hi) * 0.0002 + 1e-9, scale = hi < 10 ? 10000 : 100;
  lv_chart_set_range(ch, LV_CHART_AXIS_PRIMARY_Y, (int32_t)((lo - pad) * scale), (int32_t)((hi + pad) * scale));
  lv_chart_series_t *ser = lv_chart_add_series(ch, lv_color_hex(v[n - 1] >= v[0] ? C_UP : C_DOWN), LV_CHART_AXIS_PRIMARY_Y);
  for (int i = 0; i < n; i++) lv_chart_set_value_by_id(ch, ser, i, (int32_t)(v[i] * scale));
}

/* ------------------------------------------------------------------ tickets */
void ou_numpad(bool can_review, const char *review) {
  static const char K[12] = {'1', '2', '3', '4', '5', '6', '7', '8', '9', '~', '0', 'Z'};
  for (int i = 0; i < 12; i++) {
    int r = i / 3, c = i % 3;
    lv_obj_t *k = ou_box(OU_ROOT, 16 + c * 74, OU_PAD_TOP + r * 56, 66, 50, C_SURF2, 16);
    lv_obj_set_style_bg_color(k, lv_color_hex(C_SURF3), LV_STATE_PRESSED);
    lv_obj_add_flag(k, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_add_event_cb(k, ou_key_click, LV_EVENT_CLICKED, (void *)(intptr_t)K[i]);
    char buf[4] = {K[i], 0, 0, 0};
    if (K[i] == '~') snprintf(buf, sizeof buf, "C");
    if (K[i] == 'Z') snprintf(buf, sizeof buf, "00");
    lv_obj_t *l = ou_text(k, K[i] == '~' ? &gk_sans_16 : &gk_sans_20, K[i] == '~' ? C_MUTED : C_TEXT, buf);
    lv_obj_center(l);
  }
  lv_obj_t *del = ou_box(OU_ROOT, 16 + 3 * 74, OU_PAD_TOP, 66, 50, C_SURF2, 16);
  lv_obj_set_style_bg_color(del, lv_color_hex(C_SURF3), LV_STATE_PRESSED);
  lv_obj_add_flag(del, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_add_event_cb(del, ou_key_click, LV_EVENT_CLICKED, (void *)(intptr_t)'<');
  lv_obj_t *dl = ou_text(del, &lv_font_montserrat_20, C_MUTED, LV_SYMBOL_BACKSPACE);
  lv_obj_center(dl);
  lv_obj_t *rv = ou_box(OU_ROOT, 16 + 3 * 74, OU_PAD_TOP + 56, 66, 3 * 50 + 2 * 6, NONE, 16);
  style_button(rv, true, can_review);
  if (can_review) {
    lv_obj_add_flag(rv, LV_OBJ_FLAG_CLICKABLE);
    lv_obj_add_event_cb(rv, ou_key_click, LV_EVENT_CLICKED, (void *)(intptr_t)'#');
  }
  lv_obj_t *rl = ou_text(rv, &gk_sans_16, can_review ? C_BG : C_DIM, review);
  lv_obj_center(rl);
}
static void caret_opa(void *o, int32_t v) { lv_obj_set_style_opa((lv_obj_t *)o, (lv_opa_t)v, 0); }
void ou_amount_big(const char *s, int y, bool caret) {
  const lv_font_t *font = &gk_display_44;
  const int available = W - 32 - (caret ? 12 : 0);
  size_t len = strlen(s);
  if (lv_text_get_width(s, len, font, 0) > available) font = &gk_sans_28;
  if (lv_text_get_width(s, len, font, 0) > available) font = &gk_sans_20;
  int inset = (lv_font_get_line_height(&gk_display_44) - lv_font_get_line_height(font)) / 2;
  lv_obj_t *a = ou_text(OU_ROOT, font, C_TEXT, s);
  lv_obj_align(a, LV_ALIGN_TOP_MID, caret ? -3 : 0, y + inset);
  if (!caret) return;
  lv_obj_t *c = ou_box(OU_ROOT, 0, 0, 2, lv_font_get_line_height(font) - 8, C_GOLD, 1);
  lv_obj_align_to(c, a, LV_ALIGN_OUT_RIGHT_MID, 4, 0);
  /* the caret blinks */
  lv_anim_t an;
  lv_anim_init(&an);
  lv_anim_set_var(&an, c);
  lv_anim_set_values(&an, LV_OPA_COVER, LV_OPA_TRANSP);
  lv_anim_set_duration(&an, 500);
  lv_anim_set_playback_duration(&an, 500);
  lv_anim_set_repeat_count(&an, LV_ANIM_REPEAT_INFINITE);
  lv_anim_set_exec_cb(&an, caret_opa);
  lv_anim_start(&an);
}
lv_obj_t *ou_row(lv_obj_t *list, int i, int y, int h, bool selected, lv_event_cb_t cb) {
  lv_obj_t *r = ou_box(list, 8, y, W - 16, h, selected ? C_SURF : NONE, 16);
  lv_obj_add_flag(r, LV_OBJ_FLAG_CLICKABLE);
  if (cb) lv_obj_add_event_cb(r, cb, LV_EVENT_CLICKED, (void *)(intptr_t)i);
  lv_obj_set_style_bg_color(r, lv_color_hex(C_SURF2), LV_STATE_PRESSED);
  lv_obj_set_style_bg_opa(r, LV_OPA_COVER, LV_STATE_PRESSED);
  if (selected) ou_box(r, 0, h / 2 - 12, 3, 24, C_GOLD, 2);
  return r;
}
lv_obj_t *ou_list_area(int y, int h) {
  lv_obj_t *list = ou_box(OU_ROOT, 0, y, W, h, NONE, 0);
  lv_obj_add_flag(list, LV_OBJ_FLAG_SCROLLABLE | LV_OBJ_FLAG_CLICKABLE); /* drag anywhere to scroll */
  lv_obj_set_scrollbar_mode(list, LV_SCROLLBAR_MODE_OFF);
  return list;
}
void ou_section(lv_obj_t *list, int *y, const char *s) {
  ou_eyebrow(list, s, 16, *y + 8);
  *y += 30;
}

/* ------------------------------------------------------------------ hold to sign */
/* LVGL locks a press to the object it began on and says nothing when the finger slides off it, so the button looks for
 * itself. The slack is for a resistive panel's wander; it is no wider than the gap to the button beside it. */
#define HOLD_SLACK 8
static bool slid_off(lv_obj_t *b) {
  lv_point_t p;
  lv_area_t a;
  lv_indev_get_point(lv_indev_active(), &p);
  lv_obj_get_coords(b, &a);
  return p.x < a.x1 - HOLD_SLACK || p.x > a.x2 + HOLD_SLACK || p.y < a.y1 - HOLD_SLACK || p.y > a.y2 + HOLD_SLACK;
}
static void hold_cancel(lv_event_t *e) {
  if (!OU_HOLDING) return;
  OU_HOLDING = false;
  if (OU_HOLD_ARC) lv_arc_set_value(OU_HOLD_ARC, 0);
  if (OU_HOLD_LABEL) lv_label_set_text(OU_HOLD_LABEL, (const char *)lv_event_get_user_data(e));
}
static void hold_event(lv_event_t *e) {
  lv_event_code_t c = lv_event_get_code(e);
  if (c == LV_EVENT_PRESSED) {
    if (HOLD_GATE && !HOLD_GATE()) return;
    OU_HOLDING = true;
    OU_HOLD_AT = now();
    OU_HOLD_TICKS = 0;
    if (OU_HOLD_LABEL) lv_label_set_text(OU_HOLD_LABEL, "Keep holding…");
  } else if (c == LV_EVENT_RELEASED || c == LV_EVENT_PRESS_LOST) {
    hold_cancel(e);
  } else if (c == LV_EVENT_PRESSING && slid_off(lv_event_get_current_target(e))) {
    lv_indev_wait_release(lv_indev_active()); /* nothing more from this finger until it lifts, even if it comes back */
    hold_cancel(e);
  }
}
void ou_hold_button(int x, int y, int w, const char *label, bool (*gate)(void)) {
  HOLD_GATE = gate;
  lv_obj_t *b = ou_box(OU_ROOT, x, y, w, 50, NONE, 25);
  ou_grad(b, C_GOLD_HI, C_GOLD_LO);
  lv_obj_add_flag(b, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_add_event_cb(b, hold_event, LV_EVENT_ALL, (void *)label);
  /* the ring sits in a dark well, so it reads as a dial filling up */
  lv_obj_t *well = ou_box(b, 9, 9, 32, 32, C_BG, 16);
  lv_obj_set_style_bg_opa(well, LV_OPA_20, 0);
  lv_obj_t *a = lv_arc_create(b);
  lv_obj_remove_style(a, NULL, LV_PART_KNOB);
  lv_obj_remove_flag(a, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_size(a, 32, 32);
  lv_obj_set_pos(a, 9, 9);
  lv_arc_set_bg_angles(a, 0, 360);
  lv_arc_set_rotation(a, 270);
  lv_arc_set_range(a, 0, OU_HOLD_MS);
  lv_arc_set_value(a, OU_HOLDING ? (int)(now() - OU_HOLD_AT) : 0);
  lv_obj_set_style_arc_width(a, 4, LV_PART_MAIN);
  lv_obj_set_style_arc_width(a, 4, LV_PART_INDICATOR);
  lv_obj_set_style_arc_color(a, lv_color_hex(C_BG), LV_PART_MAIN);
  lv_obj_set_style_arc_opa(a, LV_OPA_20, LV_PART_MAIN);
  lv_obj_set_style_arc_color(a, lv_color_hex(C_BG), LV_PART_INDICATOR);
  lv_obj_set_style_arc_rounded(a, true, LV_PART_INDICATOR);
  lv_obj_t *l = ou_text(b, &gk_sans_16, C_BG, OU_HOLDING ? "Keep holding…" : label);
  lv_obj_align(l, LV_ALIGN_CENTER, 16, 0);
  OU_HOLD_ARC = a;
  OU_HOLD_LABEL = l;
}
void ou_hold_reset(void) {
  OU_HOLDING = false;
  OU_HOLD_ARC = OU_HOLD_LABEL = NULL;
}

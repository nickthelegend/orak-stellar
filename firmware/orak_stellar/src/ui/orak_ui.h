/* Orak shell v3: the one LVGL look every Orak edition draws with (Solana, Base, X Layer).
 *
 * This folder is copied byte for byte into each edition's firmware (src/ui/) by orak-shell/sync.sh, which also writes
 * SHELL.txt (the shell commit and each file's SHA-256). An edition's own app.c keeps its screens and its chain; it
 * draws them only with what is declared here, so a change to the look lands on all three editions at once.
 *
 * Screen size 320x480 (ESP32-3248S035, ST7796, portrait). Fonts: Geist and Geist Mono (OFL), converted with
 * lv_font_conv into each edition's src/fonts.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#pragma once
#include "lvgl.h"
#include <stdbool.h>
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif

#define ORAK_SHELL_VERSION "3.0.0"

/* ------------------------------------------------------------------ tokens */
#define C_BG 0x07080A       /* the stage */
#define C_SURF 0x121418     /* cards */
#define C_SURF2 0x1A1D23    /* raised: secondary buttons, chips, keys */
#define C_SURF3 0x23272F    /* pressed */
#define C_LINE 0x23272F     /* hairlines inside tables only */
#define C_TEXT 0xF3F1EC     /* bone */
#define C_MUTED 0x8A8F99
#define C_DIM 0x5B606A
#define C_GOLD 0xE2C17C     /* the one accent */
#define C_GOLD_HI 0xF6E2AE  /* the top of a gold gradient */
#define C_GOLD_LO 0xC49A52  /* the bottom of a gold gradient */
#define C_GOLD_DIM 0x2B2519 /* gold on the stage, 15 % */
#define C_GOLD_INK 0x3A2E17 /* text on gold when it isn't the stage colour */
#define C_UP 0x41D48B
#define C_UP_BG 0x0F2A1D
#define C_DOWN 0xF0565C
#define C_RED_BG 0x2E1214
#define NONE 0xFFFFFFFF
#define OU_W 320
#define OU_H 480
#define OU_R_CARD 18
#define OU_NAV_H 56
#define OU_HOLD_MS 1200

LV_FONT_DECLARE(gk_sans_14)
LV_FONT_DECLARE(gk_sans_16)
LV_FONT_DECLARE(gk_sans_20)
LV_FONT_DECLARE(gk_sans_28)
LV_FONT_DECLARE(gk_display_44)
LV_FONT_DECLARE(gk_mono_12)
LV_FONT_DECLARE(gk_mono_14)

/* The screen every helper draws on when it isn't given a parent. The edition's app sets it once at boot. */
extern lv_obj_t *OU_ROOT;
/* The edition: "Solana", "Base" or "X Layer". Shown in the status bar's chip. */
void ou_init(lv_obj_t *root, const char *edition, void (*on_key)(char), uint32_t (*now_ms)(void));
const char *ou_edition(void);

/* ------------------------------------------------------------------ primitives */
lv_obj_t *ou_box(lv_obj_t *p, int x, int y, int w, int h, uint32_t bg, int radius);
lv_obj_t *ou_text(lv_obj_t *p, const lv_font_t *f, uint32_t color, const char *s);
lv_obj_t *ou_text_at(lv_obj_t *p, const lv_font_t *f, uint32_t color, const char *s, int x, int y);
lv_obj_t *ou_text_right(lv_obj_t *p, const lv_font_t *f, uint32_t color, const char *s, int margin, int y);
lv_obj_t *ou_wrap(lv_obj_t *l, int w);
lv_obj_t *ou_clip(lv_obj_t *l, int w); /* one line, cut with "…" */
void ou_border(lv_obj_t *o, uint32_t c, int w);
lv_obj_t *ou_image(lv_obj_t *p, const lv_image_dsc_t *img, int x, int y);
/* a vertical gradient on any box: top colour to bottom colour */
void ou_grad(lv_obj_t *o, uint32_t top, uint32_t bottom);

/* Voice row inside the edition's existing Settings list. */
void ou_voice_row(lv_obj_t *row);

/* ------------------------------------------------------------------ chrome */
/* the top 30 px: the ORAK wordmark, the edition chip, and on the right what the app passes (network, link, battery) */
void ou_status_bar(const char *right, bool ok);
/* the bottom nav: n labels, the active one gold with a pill under it; a tap calls cb(index) */
void ou_nav_bar(const char *const *labels, int n, int active, void (*cb)(int));
/* a sub-screen's top: a round back button (sends '*'), the title, an optional mono line under it */
void ou_top_bar(const char *title, const char *sub);
void ou_hint(const char *s);
/* a small mono heading in gold caps with letter spacing */
lv_obj_t *ou_eyebrow(lv_obj_t *p, const char *s, int x, int y);

/* ------------------------------------------------------------------ surfaces */
lv_obj_t *ou_card(lv_obj_t *p, int x, int y, int w, int h);
/* the gold hero: a card whose fill runs from deep gold to the surface, with a 1 px gold rim at 35 % */
lv_obj_t *ou_hero(lv_obj_t *p, int x, int y, int w, int h);
/* a big amount with its cents set smaller and dimmer: "$1,234" + ".56". Returns the container. */
lv_obj_t *ou_money(lv_obj_t *p, const char *formatted, int x, int y, uint32_t color);
/* a pill: kind 0 gold, 1 up (green), 2 down (red), 3 muted */
lv_obj_t *ou_badge(lv_obj_t *p, const char *s, int kind);
/* a change pill "+1.24 %" / "-0.40 %" (green / red), right-aligned at margin, y */
lv_obj_t *ou_change(lv_obj_t *p, double pct, int margin, int y);
/* a gold progress bar, frac 0..1 */
void ou_meter(lv_obj_t *p, int x, int y, int w, double frac);
/* Real logos: each edition registers its table (made by tools/make-logos.py) once at boot. Keys are upper-case
 * symbols without '$' and without an xStock's trailing 'x' (NVDA, WIF, SOL). */
typedef struct {
  const char *key;
  const lv_image_dsc_t *img;
} ou_logo_t;
void ou_set_logos(const ou_logo_t *table, int n);
const lv_image_dsc_t *ou_logo(const char *sym); /* NULL when the edition has no logo for it */
/* an asset's mark at (x, y), d px wide: its real logo when there is one, else a tinted circle with its first letter */
void ou_mono(lv_obj_t *p, const char *sym, uint32_t c, int x, int y, int d);
/* key: value rows. ou_fact draws on OU_ROOT at y; ou_fact_in draws inside a card at y with a hairline above */
void ou_fact(int y, const char *k, const char *v, uint32_t vc);
void ou_fact_in(lv_obj_t *card, int y, int w, const char *k, const char *v, uint32_t vc, bool rule);

/* Wallet amounts or their explicit read states. An optional fee symbol enables the logo column. */
void ou_wallet_balances(int y, const char *fees_label, const char *cash_label,
                        const char *fees, const char *cash, const char *fee_symbol);

/* ------------------------------------------------------------------ states */
void ou_spinner(int y);
void ou_loading(int y, const char *what);
void ou_error_card(int y, const char *title, const char *err); /* grows to fit the message */
void ou_empty_state(int y, const lv_image_dsc_t *art, const char *title, const char *body);
/* gold rings that open out from (cx, cy) once: the moment a signature lands */
void ou_burst(int cx, int cy);

/* ------------------------------------------------------------------ controls */
/* a pill button, 50 px tall: primary = the gold gradient, else a raised surface. cb may be NULL. */
lv_obj_t *ou_button(int x, int y, int w, const char *label, bool primary, bool enabled, lv_event_cb_t cb);
/* the same at another height (the X Layer console's button bar uses 46 and 34) */
lv_obj_t *ou_button_h(int x, int y, int w, int h, const char *label, bool primary, bool enabled, lv_event_cb_t cb);
/* the same, and a tap sends `key` to the app's key handler (the screens' logic lives in one place) */
lv_obj_t *ou_key_button(int x, int y, int w, const char *label, bool primary, bool enabled, char key);
/* a round 48 px action with a label under it (sends `key`) */
lv_obj_t *ou_round_action(lv_obj_t *p, int cx, int y, const char *glyph, const char *label, bool enabled, char key);
/* a row of n pill chips; the active one is gold. A tap on chip i sends base + i. */
void ou_chips(int y, const char **labels, int n, int active, char base);
void ou_key_click(lv_event_t *e); /* an event cb that sends (char)user_data as a key */

/* ------------------------------------------------------------------ chart */
/* a line chart with a faded gold (or red) area under it, a dot on the last point and a tag with `tag` beside it.
 * x/w are the chart's place on OU_ROOT; v holds n values. */
lv_obj_t *ou_chart(int x, int y, int w, int h, const double *v, int n, bool up, const char *tag);

/* a row sparkline: the series as a 2 px line, green when it ends up, red when down (nothing drawn for n < 3) */
void ou_spark(lv_obj_t *p, int x, int y, int w, int h, const double *v, int n);

/* ------------------------------------------------------------------ tickets */
/* The ticket numpad: 3x4 digits (C, 0, 00 on the last row) and a column with delete over a tall Review.
 * 66x50 keys, bottom at OU_H - 12. Taps send '0'-'9', '~' (clear), 'Z' (00), '<' (delete), '#' (review). */
#define OU_PAD_TOP (OU_H - 12 - 4 * 50 - 3 * 6)
void ou_numpad(bool can_review, const char *review);
/* the amount being typed, centred at y, with a gold caret */
void ou_amount_big(const char *s, int y, bool caret);
/* a list row: selected rows get the raised surface and a gold tick on the left; a tap calls cb(i) */
lv_obj_t *ou_row(lv_obj_t *list, int i, int y, int h, bool selected, lv_event_cb_t cb);
/* a scrollable area on OU_ROOT */
lv_obj_t *ou_list_area(int y, int h);
/* a mono section heading inside a list; moves *y down */
void ou_section(lv_obj_t *list, int *y, const char *s);

/* ------------------------------------------------------------------ hold to sign */
/* The Sign button signs only after OU_HOLD_MS: the ring fills; lifting early (or sliding off) cancels, so one tap
 * never signs. The app's tick moves OU_HOLD_ARC and signs when the time is up; gate (may be NULL) is asked on the
 * press, and false ignores it. */
extern bool OU_HOLDING;
extern uint32_t OU_HOLD_AT;
extern int OU_HOLD_TICKS;
extern lv_obj_t *OU_HOLD_ARC, *OU_HOLD_LABEL;
void ou_hold_button(int x, int y, int w, const char *label, bool (*gate)(void));
void ou_hold_reset(void); /* on every screen change */

#ifdef __cplusplus
}
#endif

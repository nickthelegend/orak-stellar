/* The browser Orak: the firmware's own device logic (src/app/oa.c, src/core, mldsa-native) and its own screens
 * (src/app/ui.c, the Orak shell, LVGL) compiled to WebAssembly. This file is only the board glue, the part that
 * orak_stellar.ino is on the ESP32: a frame buffer instead of the panel, a pointer instead of the touch controller, the
 * page's buttons instead of the keypad's wires, the page's storage instead of flash and crypto.getRandomValues instead of the RNG.
 *
 * It is SOFTWARE: the keys sit in the page's memory and storage, so any code in the page could read them. Every screen
 * says "Web - not the device" and every reply says "signer":"software". Testnet play money only.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "../orak_stellar/src/app/oa.h"
#include "../orak_stellar/src/app/ui.h"
#include "../orak_stellar/src/ui/orak_ui.h"
#include <lvgl.h>
#include <string.h>

#define EXPORT(name) __attribute__((export_name(#name)))
#define IMPORT(name) __attribute__((import_module("orak"), import_name(#name)))

IMPORT(send) void js_send(const char *line, uint32_t n);
IMPORT(random) void js_random(uint8_t *buf, uint32_t n);
/* the vault's two sectors, in the page's storage */
IMPORT(flash_read) int js_flash_read(uint32_t at, void *to, uint32_t n);
IMPORT(flash_write) int js_flash_write(uint32_t at, const void *from, uint32_t n);
IMPORT(flash_erase) int js_flash_erase(uint32_t at);
/* 32 bytes that a page from before the vault kept there: the keys as they are. They are gone once the vault has written */
IMPORT(flash_old) int js_flash_old(uint8_t ent[32]);
IMPORT(now) uint32_t js_now(void);

#define W 320
#define H 480
#define STRIP 40
static uint32_t FB[W * H]; /* RGBA, what putImageData wants */
static uint16_t BUF[W * STRIP];
static int DIRTY;
static int32_t TX, TY;
static int TDOWN;
static char LINE[OA_LINE_MAX];

static void flush(lv_display_t *d, const lv_area_t *a, uint8_t *px) {
  const uint16_t *s = (const uint16_t *)px;
  for (int y = a->y1; y <= a->y2; y++)
    for (int x = a->x1; x <= a->x2; x++) {
      uint32_t p = *s++, r = p >> 11, g = p >> 5 & 63, b = p & 31;
      FB[y * W + x] = 0xff000000u | (b << 3 | b >> 2) << 16 | (g << 2 | g >> 4) << 8 | (r << 3 | r >> 2);
    }
  DIRTY = 1;
  lv_display_flush_ready(d);
}
static void touch_read(lv_indev_t *i, lv_indev_data_t *data) {
  (void)i;
  data->point.x = TX;
  data->point.y = TY;
  data->state = TDOWN ? LV_INDEV_STATE_PRESSED : LV_INDEV_STATE_RELEASED;
}

static void hal_send(const char *line) { js_send(line, (uint32_t)strlen(line)); }
static void hal_rng(uint8_t *b, size_t n) { js_random(b, (uint32_t)n); }
static bool v_read(uint32_t at, void *to, size_t n) { return js_flash_read(at, to, (uint32_t)n) == 1; }
static bool v_write(uint32_t at, const void *from, size_t n) { return js_flash_write(at, from, (uint32_t)n) == 1; }
static bool v_erase(uint32_t at) { return js_flash_erase(at) == 1; }
static bool v_old(kv_keys *k) {
  k->kind = OA_KEYS_WORDS, k->n = 32;
  return js_flash_old(k->b) == 1;
}
static uint32_t hal_now(void) { return js_now(); }
static void hal_screen(int s) { ui_show(s); }

/* The big job: the ESP32 gives it a task; a page has one thread, so it waits for the screen that announces it to be
 * drawn once and then runs in one go. */
static void (*JOB_FN)(void *);
static void *JOB_ARG;
static int JOB_WAIT;
static uint32_t JOB_MS;
static bool hal_big_job(void (*fn)(void *), void *arg) {
  if (JOB_FN) return false;
  JOB_FN = fn;
  JOB_ARG = arg;
  JOB_WAIT = 2;
  return true;
}

static const kv_port VAULT = {.read = v_read, .write = v_write, .erase = v_erase, .rng = hal_rng, .now_ms = hal_now, .old_load = v_old};
#define PIN_MS 250 /* the page stands still for that long, twice when a PIN is set */
static const oa_hal HAL = {hal_send, hal_rng, &VAULT, PIN_MS, hal_big_job, hal_now, hal_screen,
                           "software", "WebAssembly in a browser (not the device)", false, NULL};

EXPORT(boot) void boot(void) {
  lv_init();
  lv_tick_set_cb(js_now);
  lv_display_t *d = lv_display_create(W, H);
  lv_display_set_flush_cb(d, flush);
  lv_display_set_buffers(d, BUF, NULL, sizeof BUF, LV_DISPLAY_RENDER_MODE_PARTIAL);
  lv_indev_t *t = lv_indev_create();
  lv_indev_set_type(t, LV_INDEV_TYPE_POINTER);
  lv_indev_set_read_cb(t, touch_read);
  ui_init(UI_ON_WEB);
  oa_init(&HAL);
}

/* One turn of the firmware's loop(). Returns 1 when the frame buffer changed. */
EXPORT(tick) int tick(void) {
  if (JOB_FN && --JOB_WAIT < 0) {
    void (*fn)(void *) = JOB_FN;
    JOB_FN = NULL;
    uint32_t t0 = js_now();
    fn(JOB_ARG);
    JOB_MS = js_now() - t0;
  }
  oa_poll();
  ui_tick();
  lv_timer_handler();
  int d = DIRTY;
  DIRTY = 0;
  return d;
}
EXPORT(frame) const uint32_t *frame(void) { return FB; }
EXPORT(rx) char *rx(void) { return LINE; }
EXPORT(rx_cap) uint32_t rx_cap(void) { return sizeof LINE; }
/* the page wrote n bytes at rx(): one line from the laptop, as USB serial would deliver it */
EXPORT(line) void line(uint32_t n) {
  if (n >= sizeof LINE) {
    hal_send("{\"t\":\"error\",\"error\":\"line too long\"}");
    return;
  }
  LINE[n] = 0;
  oa_line(LINE);
}
EXPORT(touch) void touch(int x, int y, int down) {
  TX = x;
  TY = y;
  TDOWN = down;
}
/* one of the phone's 12 keys, down or up. 0: it means nothing on this screen, so the page may use it */
EXPORT(key) int key(int k, int down) { return ui_key((char)k, down != 0); }
EXPORT(screen) int screen(void) { return oa_screen(); }
/* how much of the 1.2 s hold is done, 0..1000 */
EXPORT(hold) int hold(void) {
  if (!OU_HOLDING) return 0;
  uint32_t held = lv_tick_get() - OU_HOLD_AT;
  return held >= OU_HOLD_MS ? 1000 : (int)(held * 1000 / OU_HOLD_MS);
}
/* how long the last big job took, without the wait for a frame */
EXPORT(job_ms) uint32_t job_ms(void) { return JOB_MS; }
EXPORT(deterministic) void deterministic(int on) { oa_set_deterministic(on != 0); }

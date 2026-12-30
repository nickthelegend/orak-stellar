/*
 * Orak Stellar firmware: a post-quantum hardware signer for Stellar on the HW-951 (ESP32-WROOM-32, no PSRAM).
 * Copyright (c) 2026 Nivesh Gajengi. MIT licence.
 *
 * The laptop talks to Orak over USB serial (115200, one JSON object per line: src/app/oa.h). Orak decodes the Soroban
 * authorization it is asked to sign, shows it with the Orak shell, and after a 1.2 s hold signs sha256(preimage) with
 * ed25519 AND ML-DSA-65 (mldsa-native, FIPS 204, context "orak-stellar/v1"). ML-DSA runs as one "big job": its own
 * FreeRTOS task with a 20 KB stack taken from the heap, one at a time, nothing else heavy alongside (no Wi-Fi in this
 * edition), then the task is deleted and the secret key wiped.
 *
 * Two builds (firmware/tools/build.sh):
 *   ORAK_QEMU=0  the HW-951: ST7796 panel + XPT2046 touch (LovyanGFX), the 3x4 keypad on a PCF8574, keys in NVS.
 *   ORAK_QEMU=1  Espressif QEMU (not the device): draws to QEMU's virtual RGB panel (esp_rgb, 0x21000000), and a
 *                {"t":"touch",...} or {"t":"key",...} line from the serial port stands in for a finger. Every screen says
 *                "QEMU - not the device" and every reply carries "signer":"qemu".
 */
#include <Arduino.h>
#include <Preferences.h>
#include <lvgl.h>
#include "esp_heap_caps.h"
#include "esp_random.h"
#include "bootloader_random.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
extern "C" {
#include "src/app/oa.h"
#include "src/app/pad.h"
#include "src/app/ui.h"
}

#ifndef ORAK_QEMU
#define ORAK_QEMU 0
#endif
#define ORAK_SIGN_STACK 20480 /* the gate measured a 14,156-byte high-water mark (sign + printf + SHA-256) */

static Preferences prefs;

/* ------------------------------------------------------------------ display + touch */
static const size_t BUF_PX = 320 * 10; /* one 320x10 strip, 6.4 KB, as in Orak Solana */
static uint32_t tick_ms(void) { return millis(); }

#if ORAK_QEMU
/* QEMU's virtual RGB panel (qemu hw/display/esp_rgb.c; register map from idf-extra-components esp_lcd_qemu_rgb) */
static volatile uint32_t *const RGB = (volatile uint32_t *)0x21000000;
enum { RGB_WIN_SIZE = 1, RGB_FROM = 2, RGB_TO = 3, RGB_CONTENT = 4, RGB_STATUS = 5, RGB_BPP = 6 };
/* QEMU copies a pending update only when it refreshes the console (a screendump, or a display), so LVGL's strips are
 * written into QEMU's own frame buffer (0x20000000, outside the ESP32's RAM) and the whole window is marked for update
 * from there: the screen always holds every strip, whenever QEMU reads it. */
static uint16_t *const VRAM = (uint16_t *)0x20000000;
static void flush(lv_display_t *d, const lv_area_t *a, uint8_t *px) {
  int w = a->x2 - a->x1 + 1;
  const uint16_t *src = (const uint16_t *)px;
  for (int y = a->y1; y <= a->y2; y++, src += w) memcpy(VRAM + y * 320 + a->x1, src, (size_t)w * 2);
  RGB[RGB_FROM] = 0;
  RGB[RGB_TO] = 320u << 16 | 480u;
  RGB[RGB_CONTENT] = 0x20000000;
  RGB[RGB_STATUS] = 1;
  lv_display_flush_ready(d);
}
/* a finger from the serial port: {"t":"touch","x":..,"y":..,"ms":..}. Each one is a new finger: the last one lifts first, also when
 * the chip was too busy to look at the panel in between. */
static int32_t T_X, T_Y;
static uint32_t T_UNTIL;
static struct { int32_t x, y; uint32_t ms; } T_NEXT;
static void touch_read(lv_indev_t *i, lv_indev_data_t *data) {
  (void)i;
  data->point.x = T_X;
  data->point.y = T_Y;
  data->state = !T_NEXT.ms && (int32_t)(T_UNTIL - millis()) > 0 ? LV_INDEV_STATE_PRESSED : LV_INDEV_STATE_RELEASED;
  if (!T_NEXT.ms) return;
  T_X = T_NEXT.x;
  T_Y = T_NEXT.y;
  T_UNTIL = millis() + T_NEXT.ms;
  T_NEXT.ms = 0;
}
static long jnum(const char *line, const char *key) {
  const char *p = strstr(line, key);
  return p ? strtol(p + strlen(key), NULL, 10) : -1;
}
/* a key from the serial port: {"t":"key","k":"#","ms":1300}. It joins the two wires the phone's own keypad joins (rows
 * P1 P6 P5 P3, columns P2 P0 P4, as learned on the HW-951), so the scan's debounce and map run here too. */
static const uint8_t WIRES[GK_KP_KEYS] = {1 * 8 + 2, 0 * 8 + 1, 1 * 8 + 4, 2 * 8 + 6, 0 * 8 + 6, 4 * 8 + 6,
                                          2 * 8 + 5, 0 * 8 + 5, 4 * 8 + 5, 2 * 8 + 3, 0 * 8 + 3, 3 * 8 + 4};
static uint64_t K_LINKS;
static uint32_t K_UNTIL;
static uint8_t K_DOWN, K_UP; /* scans */
static struct {
  bool there() { return true; }
  /* down for its time and for three scans at least, then up for three before it says so: a slow computer scans less often */
  uint64_t links() {
    if (!K_LINKS) return 0;
    if ((int32_t)(K_UNTIL - millis()) > 0 || K_DOWN < 3) return K_DOWN += K_DOWN < 3, K_LINKS;
    if (++K_UP == 3) K_LINKS = 0, Serial.print("{\"t\":\"key_up\"}\n");
    return 0;
  }
} pad;
static bool qemu_key(const char *line) {
  const char *k = strstr(line, "\"k\":\"");
  if (!strstr(line, "\"t\":\"key\"") || !k) return false;
  const char *at = k[5] ? (const char *)memchr(GK_KP_CHARS, k[5], GK_KP_KEYS) : NULL;
  if (!at) return false;
  long ms = jnum(line, "\"ms\":");
  K_LINKS = 1ull << WIRES[at - GK_KP_CHARS];
  K_DOWN = K_UP = 0;
  K_UNTIL = millis() + (uint32_t)(ms > 0 ? ms : 80);
  Serial.printf("{\"t\":\"keyed\",\"k\":\"%c\",\"ms\":%ld,\"note\":\"QEMU: injected over serial\"}\n", *at, ms > 0 ? ms : 80);
  return true;
}
static bool qemu_touch(const char *line) {
  if (!strstr(line, "\"t\":\"touch\"")) return false;
  long x = jnum(line, "\"x\":"), y = jnum(line, "\"y\":"), ms = jnum(line, "\"ms\":");
  if (x < 0 || y < 0) return true;
  T_NEXT = {(int32_t)x, (int32_t)y, (uint32_t)(ms > 0 ? ms : 80)};
  Serial.printf("{\"t\":\"touched\",\"x\":%ld,\"y\":%ld,\"ms\":%ld,\"note\":\"QEMU: injected over serial\"}\n", x, y,
                ms > 0 ? ms : 80);
  return true;
}
#else
#include "board_display.h"
#include "board_keypad.h"
static GorakDisplay tft;
static Keypad pad;
static void flush(lv_display_t *d, const lv_area_t *a, uint8_t *px) {
  int w = a->x2 - a->x1 + 1, h = a->y2 - a->y1 + 1;
  tft.pushImage(a->x1, a->y1, w, h, (uint16_t *)px);
  lv_display_flush_ready(d);
}
static void touch_read(lv_indev_t *i, lv_indev_data_t *data) {
  (void)i;
  static bool down = false;
  static int32_t lx = 0, ly = 0;
  static uint32_t seen = 0;
  int32_t x, y;
  if (tft.getTouch(&x, &y)) {
    down = true;
    lx = x;
    ly = y;
    seen = millis();
  } else if (down && millis() - seen > 40) {
    down = false; /* a light finger drops out for a few ms: hold the last point 40 ms */
  }
  data->point.x = lx;
  data->point.y = ly;
  data->state = down ? LV_INDEV_STATE_PRESSED : LV_INDEV_STATE_RELEASED;
}
/* While the keypad is being set up, and only then: which wires a pressed key joins, for finding a loose one. {"t":"wires","joined":"P2-P5"}
 * Outside the setup no key is ever told to the laptop: some of them are a PIN. */
static void tell_wires(uint64_t links) {
  static uint64_t told;
  if (!pad_learning() || links == told) return;
  told = links;
  Serial.print("{\"t\":\"wires\",\"joined\":\"");
  bool more = false;
  for (int p = 0; p < 64; p++) {
    if (!(links >> p & 1)) continue;
    Serial.printf("%sP%d-P%d", more ? " " : "", p >> 3, p & 7);
    more = true;
  }
  Serial.print("\"}\n");
}
static void touch_setup(void) {
  uint16_t cal[8];
  if (prefs.isKey("tcal") && prefs.getBytes("tcal", cal, sizeof cal) == sizeof cal) {
    tft.setTouchCalibrate(cal);
    return;
  }
  uint16_t gold = tft.color888(0xE2, 0xC1, 0x7C), bg = tft.color888(0x07, 0x08, 0x0A);
  tft.fillScreen(bg);
  tft.setTextColor(tft.color888(0xF3, 0xF1, 0xEC), bg);
  tft.setTextDatum(textdatum_t::middle_center);
  tft.drawString("Tap the tip of each arrow", 160, 220);
  tft.calibrateTouch(cal, gold, bg, 24);
  prefs.putBytes("tcal", cal, sizeof cal);
  tft.fillScreen(bg);
}
#endif

/* ------------------------------------------------------------------ HAL for oa.c */
static void hal_send(const char *line) {
  char tail[OA_TAIL];
  Serial.write((const uint8_t *)line, oa_tail(line, tail));
  Serial.println(tail);
}
static void hal_rng(uint8_t *b, size_t n) { esp_fill_random(b, n); }
#include "board_vault.h"

static void (*JOB_FN)(void *);
static void *JOB_ARG;
static volatile bool JOB_BUSY;
static uint32_t JOB_HWM;
static void job_task(void *) {
  JOB_FN(JOB_ARG);
  JOB_HWM = (uint32_t)uxTaskGetStackHighWaterMark(NULL);
  JOB_BUSY = false;
  vTaskDelete(NULL);
}
/* The one big job: its own task, its stack from the heap, deleted when done. */
static bool hal_big_job(void (*fn)(void *), void *arg) {
  if (JOB_BUSY) return false;
  JOB_FN = fn;
  JOB_ARG = arg;
  JOB_BUSY = true;
  if (xTaskCreatePinnedToCore(job_task, "orak_big_job", ORAK_SIGN_STACK, NULL, 1, NULL, 1) != pdPASS) {
    JOB_BUSY = false;
    return false;
  }
  return true;
}
static uint32_t hal_now(void) { return millis(); }
static void hal_screen(int s) { ui_show(s); }

#if ORAK_QEMU
/* {"t":"crash"}: the next time keys are worked out, it crashes with them on the stack. For the test that looks for them in
 * the flash afterwards. */
static bool CRASH;
static void hal_crash(void) { if (CRASH) abort(); }
#else
static void (*const hal_crash)(void) = nullptr;
#endif

static bool hal_power_dropped(void) { return esp_reset_reason() == ESP_RST_BROWNOUT; }

#define PIN_MS 1500 /* how long checking a PIN takes: the chip measures its own rounds when one is set */
static const oa_hal HAL = {hal_send, hal_rng, &VAULT, PIN_MS, hal_big_job, hal_now, hal_screen,
                           ORAK_QEMU ? "qemu" : "device",
                           ORAK_QEMU ? "Espressif QEMU esp32 (not the device)" : "HW-951 ESP32-WROOM-32",
                           ORAK_QEMU, /* only a QEMU build takes words from the laptop, for its test keys */
                           hal_crash, hal_power_dropped};

/* ------------------------------------------------------------------ setup / loop */
static char LINE[OA_LINE_MAX];
static size_t LINE_N;
static bool LINE_LONG;

void setup() {
  Serial.setRxBufferSize(8192);
  Serial.begin(115200);
  bootloader_random_enable(); /* a true RNG with no radio on: the gate's finding */
  prefs.begin(NVS_SPACE, false);
#if !ORAK_QEMU
  tft.init();
  tft.setRotation(ORAK_ROTATION);
  tft.setSwapBytes(true); /* LVGL draws RGB565 low byte first, the panel wants the high one first: without this, gold is green */
  tft.setBrightness(200);
  if (!NVS_OFF) touch_setup(); /* or it would ask for the arrows at every start, for a screen without a button */
#else
  RGB[RGB_BPP] = 16;
  RGB[RGB_WIN_SIZE] = 320u << 16 | 480u;
#endif
  lv_init();
  lv_tick_set_cb(tick_ms);
  lv_display_t *d = lv_display_create(320, 480);
  lv_display_set_flush_cb(d, flush);
  void *buf = heap_caps_malloc(BUF_PX * 2, MALLOC_CAP_DMA);
  lv_display_set_buffers(d, buf, nullptr, BUF_PX * 2, LV_DISPLAY_RENDER_MODE_PARTIAL);
  lv_indev_t *t = lv_indev_create();
  lv_indev_set_type(t, LV_INDEV_TYPE_POINTER);
  lv_indev_set_read_cb(t, touch_read);
  ui_init(ORAK_QEMU);
  Serial.printf("{\"t\":\"boot\",\"fw\":\"orak-stellar " OA_FW_VERSION "\",\"signer\":\"%s\",\"heap\":%u}\n",
                HAL.signer, (unsigned)heap_caps_get_free_size(MALLOC_CAP_8BIT));
  oa_init(&HAL);
#if ORAK_QEMU
  pad_init(WIRES, false, nullptr);
#else
  if (uint8_t at = pad.begin()) {
    uint8_t map[GK_KP_KEYS];
    bool saved = prefs.isKey("kpmap") && prefs.getBytes("kpmap", map, sizeof map) == sizeof map;
    Serial.printf("{\"t\":\"keypad\",\"at\":\"PCF8574 0x%02X\",\"learned\":%s}\n", at, saved ? "true" : "false");
    /* touch does everything, so nobody has to teach it the keys: that setup opens only for a key held while it starts */
    bool held = pad.links() != 0;
    if (saved || held) pad_init(saved ? map : nullptr, held, [](const uint8_t *m) { prefs.putBytes("kpmap", m, GK_KP_KEYS); });
  }
#endif
}

void loop() {
  while (Serial.available()) {
    int c = Serial.read();
    if (c == '\n' || c == '\r') {
      if (LINE_N && !LINE_LONG) {
        LINE[LINE_N] = 0;
#if ORAK_QEMU
        if (strstr(LINE, "\"t\":\"crash\"")) CRASH = true;
        else if (!qemu_touch(LINE) && !qemu_key(LINE))
#endif
          oa_line(LINE);
      } else if (LINE_LONG) {
        Serial.print("{\"t\":\"error\",\"error\":\"line too long\"}\n");
      }
      LINE_N = 0;
      LINE_LONG = false;
    } else if (LINE_N + 1 < sizeof LINE) {
      LINE[LINE_N++] = (char)c;
    } else {
      LINE_LONG = true;
    }
  }
  oa_poll();
  if (pad.there() && pad_due(millis())) {
    uint64_t links = pad.links();
#if !ORAK_QEMU
    tell_wires(links);
#endif
    pad_scan(links, millis());
  }
  ui_tick();
  lv_timer_handler();
  static uint32_t last_hwm;
  if (JOB_HWM && JOB_HWM != last_hwm) {
    last_hwm = JOB_HWM;
    Serial.printf("{\"t\":\"stats\",\"job_stack_unused_min\":%u,\"job_stack\":%u,\"heap_min\":%u}\n",
                  (unsigned)JOB_HWM, (unsigned)ORAK_SIGN_STACK,
                  (unsigned)heap_caps_get_minimum_free_size(MALLOC_CAP_8BIT));
  }
  delay(5);
}

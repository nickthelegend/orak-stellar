/*
 * Orak Stellar spike: Falcon-512 on the HW-951 (ESP32-WROOM-32, no PSRAM).
 * Copyright (c) 2026 Nivesh Gajengi. MIT licence.
 *
 * Signer: Thomas Pornin's c-fn-dsa at 3aa50485 (public domain), integer-only
 * floating point, in its original Falcon (Round-3) mode, because that is what
 * the verifier on Stellar checks today. FIPS 206 isn't published.
 *
 * Prints "GATE ..." lines at 115200 baud:
 *   1. a key from seed 00..1f must give the same public key and signature as
 *      the host build (spikes/falcon/host.c);
 *   2. 50 signatures with the hardware RNG: time, verified on the chip;
 *   3. stack high-water mark and heap low-water mark;
 *   4. then a key made from the hardware RNG, which never leaves the chip:
 *      "SIGN <64 hex>" on the serial line answers with the Falcon
 *      signature over "orak-stellar/falcon-512/v1" || those 32 bytes.
 * This is the chip code only: no screen, no buttons, no approval.
 */
#include <Arduino.h>
#include <string.h>
#include "bootloader_random.h"
#include "esp_cpu.h"
#include "esp_heap_caps.h"
#include "esp_random.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "mbedtls/sha256.h"
extern "C" {
#include "src/fndsa/fndsa.h"
}

#ifndef ORAK_SIGN_STACK
#define ORAK_SIGN_STACK 12288
#endif
#ifndef ORAK_GATE_RUNS
#define ORAK_GATE_RUNS 50
#endif
#define RUNS ORAK_GATE_RUNS
#define SKB FNDSA_SIGN_KEY_SIZE(9)
#define PKB FNDSA_VRFY_KEY_SIZE(9)
#define SIGB FNDSA_SIGNATURE_SIZE(9)
#define TMPB (59 * 512 + 31 + 1)
#define ROUND3 "\xFF" /* c-fn-dsa's name for the original Falcon hash */

static const char DOMAIN[] = "orak-stellar/falcon-512/v1";
#define DOML 26
static const char *EXPECT_PK = "260a7461fe86845dde0643b976c11694925cc8515ceefd9d9e19e4708f7e5d24";
static const char *EXPECT_SIG = "a55058b747e206b315e7a6d0a2c95de9729bc4626e4ad87d66e8cce160d5f6aa";
static TaskHandle_t g_loop_task;

static void heap_line(const char *at)
{
  Serial.printf("GATE heap at=%s free=%u largest=%u min_ever=%u\n", at, (unsigned)heap_caps_get_free_size(MALLOC_CAP_8BIT),
                (unsigned)heap_caps_get_largest_free_block(MALLOC_CAP_8BIT), (unsigned)heap_caps_get_minimum_free_size(MALLOC_CAP_8BIT));
}
static void hex_line(const char *name, const uint8_t *b, size_t n)
{
  Serial.printf("GATE %s ", name);
  for (size_t i = 0; i < n; i++) Serial.printf("%02x", b[i]);
  Serial.print("\n");
}
static bool sha_is(const char *name, const uint8_t *b, size_t n, const char *want)
{
  uint8_t h[32]; char hex[65];
  mbedtls_sha256(b, n, h, 0);
  for (int i = 0; i < 32; i++) sprintf(hex + 2 * i, "%02x", h[i]);
  bool ok = strcmp(hex, want) == 0;
  Serial.printf("GATE %s_sha256 %s %s\n", name, hex, ok ? "MATCH" : "MISMATCH");
  return ok;
}
static int cmp_u32(const void *a, const void *b)
{
  uint32_t x = *(const uint32_t *)a, y = *(const uint32_t *)b;
  return (x > y) - (x < y);
}
static uint32_t pct(const uint32_t *s, int n, int p) { int r = (p * n + 99) / 100; return s[(r < 1 ? 1 : r) - 1]; }

static size_t sign(uint8_t *sig, const uint8_t *sk, const uint8_t payload[32], const uint8_t rnd[40], uint8_t *tmp)
{
  uint8_t msg[DOML + 32];
  memcpy(msg, DOMAIN, DOML);
  memcpy(msg + DOML, payload, 32);
  return fndsa_sign_seeded_temp(sk, SKB, "", 0, ROUND3, msg, sizeof msg, rnd, 40, sig, SIGB, tmp, TMPB);
}
static int check(const uint8_t *sig, const uint8_t *pk, const uint8_t payload[32], uint8_t *tmp)
{
  uint8_t msg[DOML + 32];
  memcpy(msg, DOMAIN, DOML);
  memcpy(msg + DOML, payload, 32);
  return fndsa_verify_temp(sig, SIGB, pk, PKB, "", 0, ROUND3, msg, sizeof msg, tmp, TMPB);
}

static void sign_task(void *)
{
  uint8_t *pk = (uint8_t *)malloc(PKB), *sk = (uint8_t *)malloc(SKB), *sig = (uint8_t *)malloc(SIGB);
  uint8_t *tmp = (uint8_t *)malloc(TMPB);
  uint32_t *us = (uint32_t *)malloc(RUNS * 4);
  uint8_t seed[32], rnd[40], payload[32];
  int fails = 0;
  bool ok = false;
  int64_t t0;
  uint32_t k[5];
  if (!pk || !sk || !sig || !tmp || !us) { Serial.println("GATE FAIL out of heap"); goto out; }
  heap_line("buffers");

  for (int i = 0; i < 32; i++) seed[i] = (uint8_t)i;
  for (int i = 0; i < 40; i++) rnd[i] = (uint8_t)(0x80 + i);
  memcpy(payload, "ORAK-STELLAR-GATE-PAYLOAD-HASH-1", 32);
  t0 = esp_timer_get_time();
  if (!fndsa_keygen_seeded_temp(9, seed, 32, sk, pk, tmp, TMPB)) { Serial.println("GATE FAIL keygen"); goto out; }
  Serial.printf("GATE keygen us=%lld\n", esp_timer_get_time() - t0);
  if (!sha_is("pk", pk, PKB, EXPECT_PK)) { Serial.println("GATE FAIL key differs from the host"); goto out; }
  t0 = esp_timer_get_time();
  if (sign(sig, sk, payload, rnd, tmp) != SIGB) { Serial.println("GATE FAIL sign"); goto out; }
  Serial.printf("GATE det_sign us=%lld\n", esp_timer_get_time() - t0);
  if (!sha_is("sig", sig, SIGB, EXPECT_SIG)) { Serial.println("GATE FAIL signature differs from the host"); goto out; }
  t0 = esp_timer_get_time();
  if (!check(sig, pk, payload, tmp)) { Serial.println("GATE FAIL verify"); goto out; }
  Serial.printf("GATE verify us=%lld\n", esp_timer_get_time() - t0);

  for (int i = 0; i < RUNS; i++) {
    esp_fill_random(rnd, 40);
    esp_fill_random(payload, 32);
    t0 = esp_timer_get_time();
    size_t n = sign(sig, sk, payload, rnd, tmp);
    us[i] = (uint32_t)(esp_timer_get_time() - t0);
    if (n != SIGB || !check(sig, pk, payload, tmp)) fails++;
    vTaskDelay(1);
  }
  qsort(us, RUNS, 4, cmp_u32);
  Serial.printf("GATE sign runs=%d fails=%d p50_us=%u p90_us=%u p99_us=%u max_us=%u\n", RUNS, fails, pct(us, RUNS, 50), pct(us, RUNS, 90), pct(us, RUNS, 99), us[RUNS - 1]);
  for (int i = 0; i < 5; i++) { /* keys from fresh seeds: how long a new one takes */
    esp_fill_random(seed, 32);
    t0 = esp_timer_get_time();
    fndsa_keygen_seeded_temp(9, seed, 32, sk, pk, tmp, TMPB);
    k[i] = (uint32_t)(esp_timer_get_time() - t0);
  }
  Serial.printf("GATE keygens_us %u %u %u %u %u\n", k[0], k[1], k[2], k[3], k[4]);
  memset(seed, 0, sizeof seed);
  Serial.printf("GATE stack size=%u unused=%u used=%u\n", (unsigned)ORAK_SIGN_STACK, (unsigned)uxTaskGetStackHighWaterMark(NULL),
                (unsigned)(ORAK_SIGN_STACK - uxTaskGetStackHighWaterMark(NULL)));
  heap_line("end");
  ok = fails == 0;
  Serial.println(ok ? "GATE DONE" : "GATE FAIL a signature didn't verify");

  if (ok) {
    hex_line("live_pk", pk, PKB);
    Serial.println("GATE READY");
    char line[80]; size_t at = 0;
    for (;;) {
      int c = Serial.read();
      if (c < 0) { vTaskDelay(2); continue; }
      if (c != '\n') { if (c != '\r' && at < sizeof line - 1) line[at++] = (char)c; continue; }
      line[at] = 0; at = 0;
      bool good = strlen(line) == 69 && strncmp(line, "SIGN ", 5) == 0;
      for (int i = 0; good && i < 32; i++) { char b[3] = {line[5 + 2 * i], line[6 + 2 * i], 0}, *e; payload[i] = (uint8_t)strtoul(b, &e, 16); good = *e == 0; }
      if (!good) { Serial.println("GATE REFUSED not SIGN <64 hex>"); continue; }
      esp_fill_random(rnd, 40);
      if (sign(sig, sk, payload, rnd, tmp) != SIGB) { Serial.println("GATE FAIL sign"); continue; }
      hex_line("live_sig", sig, SIGB);
    }
  }
out:
  free(pk); free(sk); free(sig); free(tmp); free(us);
  xTaskNotifyGive(g_loop_task);
  vTaskDelete(NULL);
}

void setup()
{
  Serial.setRxBufferSize(512);
  Serial.begin(115200);
  delay(300);
  Serial.printf("\nGATE start scheme=Falcon-512 cpu_mhz=%u sign_stack=%u tmp=%u psram=%u\n", (unsigned)getCpuFrequencyMhz(), (unsigned)ORAK_SIGN_STACK, (unsigned)TMPB, (unsigned)ESP.getPsramSize());
  bootloader_random_enable(); /* radio is off: turn the chip's noise source on */
  heap_line("boot");
  g_loop_task = xTaskGetCurrentTaskHandle();
  if (xTaskCreatePinnedToCore(sign_task, "sign", ORAK_SIGN_STACK, NULL, 5, NULL, 1) != pdPASS) Serial.println("GATE FAIL no memory for the task");
}
void loop() { ulTaskNotifyTake(pdTRUE, portMAX_DELAY); }

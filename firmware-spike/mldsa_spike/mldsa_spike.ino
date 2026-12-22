/*
 * Orak Stellar day-1 gate: ML-DSA on the HW-951 (ESP32-WROOM-32, no PSRAM).
 * Copyright (c) 2026 Nivesh Gajengi. MIT licence.
 *
 * Runs keygen and signing in their own FreeRTOS task, whose stack FreeRTOS
 * takes from the heap, and prints machine-readable "GATE ..." lines at
 * 115200 baud:
 *   1. keygen from xi = 00..1f; the public key's SHA-256 must match the host
 *      vector (spikes/vectors/SHA256SUMS), which Soroban accepted;
 *   2. a deterministic signature (rnd = 0, empty context) must match the host's
 *      byte for byte (SHA-256 compared), and verify on the device;
 *   3. 50 hedged signatures (rnd from the hardware RNG, context
 *      "orak-stellar/v1"): time in microseconds and CPU cycles, and the
 *      rejection-sampling attempt each one took; p50 / p90 / p99 / max;
 *   4. the task's stack high-water mark and the heap's low-water mark;
 *   5. the public key and the last signature in hex, so flash.sh can hand them
 *      to the Soroban test (spikes/verify, ignored test "device_*").
 *
 * Build flags (firmware-spike/build.sh sets them):
 *   ORAK_MLDSA_LEVEL   65 (default) or 44
 *   ORAK_SIGN_STACK    bytes of stack for the signing task
 *   ORAK_GATE_WIFI     1 = bring Wi-Fi up in station mode first (no network
 *                      needed), so the heap numbers include the Wi-Fi driver
 */
#include <Arduino.h>
#include <string.h>
#include "esp_heap_caps.h"
#include "esp_timer.h"
#include "esp_random.h"
#include "esp_cpu.h"
#include "bootloader_random.h"
#include "mbedtls/sha256.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "vendor/mldsa/mldsa_native.h"
#if ORAK_GATE_WIFI
#include <WiFi.h>
#endif

#ifndef ORAK_SIGN_STACK
#define ORAK_SIGN_STACK 20480 /* ML-DSA-65 chain 13,840 B (build.sh report) + printf/SHA-256 + margin */
#endif
#ifndef ORAK_GATE_WIFI
#define ORAK_GATE_WIFI 0
#endif

#define LVL MLD_CONFIG_PARAMETER_SET
#define PKB MLDSA_PUBLICKEYBYTES(LVL)
#define SKB MLDSA_SECRETKEYBYTES(LVL)
#define SIGB MLDSA_BYTES(LVL)
#ifndef ORAK_GATE_RUNS
#define ORAK_GATE_RUNS 50 /* the phone does 500 (demos/src/phone.ts), so its p99 is a real one */
#endif
#define RUNS ORAK_GATE_RUNS

/* Filled by mldsa-native's FINISH hook (orak_mldsa_config.h): the 0-based
 * rejection-sampling attempt that produced the signature. */
volatile uint16_t orak_mldsa_last_attempt;

/* SHA-256 of the host vectors (spikes/vectors/SHA256SUMS). */
#if LVL == 65
static const char *EXPECT_PK = "d666806e11cee19a7c989f7445f90dd419cf4d2d51db8c0fdb4c0f0a542238c9";
static const char *EXPECT_DET = "a347a4fc20a058ed5e4a8de4e1ef2e79b71ae555091952116b7012791012842d";
#else
static const char *EXPECT_PK = "9f107644c1084526af3bc8098680b05499a2325a644e388fb4f970e058d19d46";
static const char *EXPECT_DET = "008083d1e965a61df1a3f6b772c8b9e0dd6ba985be2299995ff2d70cf4f837bd";
#endif

static const char MSG[] = "ORAK-STELLAR-GATE-PAYLOAD-HASH-1"; /* 32 bytes, as on the host */
static const char CTX[] = "orak-stellar/v1";

static TaskHandle_t g_loop_task;
static volatile bool g_ok = false;

static void heap_line(const char *at)
{
  Serial.printf("GATE heap at=%s free=%u largest=%u min_ever=%u\n", at,
                (unsigned)heap_caps_get_free_size(MALLOC_CAP_8BIT),
                (unsigned)heap_caps_get_largest_free_block(MALLOC_CAP_8BIT),
                (unsigned)heap_caps_get_minimum_free_size(MALLOC_CAP_8BIT));
}

static void sha256_hex(const uint8_t *b, size_t n, char out[65])
{
  uint8_t h[32];
  mbedtls_sha256(b, n, h, 0);
  for (int i = 0; i < 32; i++) sprintf(out + 2 * i, "%02x", h[i]);
}

static void hex_line(const char *name, const uint8_t *b, size_t n)
{
  Serial.printf("GATE %s ", name);
  for (size_t i = 0; i < n; i++) Serial.printf("%02x", b[i]);
  Serial.print("\n");
}

static int cmp_u32(const void *a, const void *b)
{
  uint32_t x = *(const uint32_t *)a, y = *(const uint32_t *)b;
  return (x > y) - (x < y);
}

/* Nearest-rank percentile of a sorted array. With 50 runs, p99 is the max. */
static uint32_t pct(const uint32_t *sorted, int n, int p)
{
  int rank = (p * n + 99) / 100;
  if (rank < 1) rank = 1;
  return sorted[rank - 1];
}

/* FIPS 204 Algorithm 2: M' = 0 || |ctx| || ctx || M, then Sign_internal. */
static int sign_with(uint8_t *sig, const uint8_t *sk, const uint8_t *ctx, size_t ctxlen,
                     const uint8_t rnd[MLDSA_RNDBYTES])
{
  uint8_t pre[MLD_DOMAIN_SEPARATION_MAX_BYTES];
  size_t prelen = orak_mldsa_prepare_domain_separation_prefix(pre, NULL, 0, ctx, ctxlen,
                                                              MLD_PREHASH_NONE);
  if (prelen == 0) return -100;
  return orak_mldsa_signature_internal(sig, (const uint8_t *)MSG, 32, pre, prelen, rnd, sk, 0);
}

static void sign_task(void *)
{
  uint8_t *pk = (uint8_t *)heap_caps_malloc(PKB, MALLOC_CAP_8BIT);
  uint8_t *sk = (uint8_t *)heap_caps_malloc(SKB, MALLOC_CAP_8BIT);
  uint8_t *sig = (uint8_t *)heap_caps_malloc(SIGB, MALLOC_CAP_8BIT);
  uint32_t *us = (uint32_t *)heap_caps_malloc(RUNS * sizeof(uint32_t), MALLOC_CAP_8BIT);
  uint32_t *cyc = (uint32_t *)heap_caps_malloc(RUNS * sizeof(uint32_t), MALLOC_CAP_8BIT);
  uint8_t xi[MLDSA_SEEDBYTES], rnd[MLDSA_RNDBYTES];
  char hex[65];
  int rc, fails = 0, attempts_sum = 0, attempts_max = 0;
  int64_t t0;
  uint32_t c0;

  if (!pk || !sk || !sig || !us || !cyc)
  {
    Serial.println("GATE FAIL out of heap for the key and signature buffers");
    goto out;
  }
  heap_line("buffers");

  for (int i = 0; i < MLDSA_SEEDBYTES; i++) xi[i] = (uint8_t)i;
  t0 = esp_timer_get_time();
  c0 = esp_cpu_get_cycle_count();
  rc = orak_mldsa_keypair_internal(pk, sk, xi);
  Serial.printf("GATE keygen rc=%d us=%lld cycles=%u\n", rc, esp_timer_get_time() - t0,
                (unsigned)(esp_cpu_get_cycle_count() - c0));
  if (rc != 0) { Serial.println("GATE FAIL keygen"); goto out; }
  sha256_hex(pk, PKB, hex);
  Serial.printf("GATE pk_sha256 %s %s\n", hex, strcmp(hex, EXPECT_PK) == 0 ? "MATCH" : "MISMATCH");
  if (strcmp(hex, EXPECT_PK) != 0) fails++;

  memset(rnd, 0, sizeof rnd);
  t0 = esp_timer_get_time();
  rc = sign_with(sig, sk, NULL, 0, rnd);
  Serial.printf("GATE det_sign rc=%d us=%lld attempt=%u\n", rc, esp_timer_get_time() - t0,
                (unsigned)orak_mldsa_last_attempt);
  sha256_hex(sig, SIGB, hex);
  Serial.printf("GATE det_sig_sha256 %s %s\n", hex, strcmp(hex, EXPECT_DET) == 0 ? "MATCH" : "MISMATCH");
  if (rc != 0 || strcmp(hex, EXPECT_DET) != 0) fails++;
  t0 = esp_timer_get_time();
  c0 = esp_cpu_get_cycle_count();
  rc = orak_mldsa_verify(sig, (const uint8_t *)MSG, 32, NULL, 0, pk);
  Serial.printf("GATE verify rc=%d us=%lld cycles=%u\n", rc, esp_timer_get_time() - t0,
                (unsigned)(esp_cpu_get_cycle_count() - c0));
  if (rc != 0) fails++;

  for (int i = 0; i < RUNS; i++)
  {
    esp_fill_random(rnd, sizeof rnd);
    t0 = esp_timer_get_time();
    c0 = esp_cpu_get_cycle_count();
    rc = sign_with(sig, sk, (const uint8_t *)CTX, sizeof CTX - 1, rnd);
    cyc[i] = esp_cpu_get_cycle_count() - c0;
    us[i] = (uint32_t)(esp_timer_get_time() - t0);
    int a = (int)orak_mldsa_last_attempt + 1;
    attempts_sum += a;
    if (a > attempts_max) attempts_max = a;
    int vr = orak_mldsa_verify(sig, (const uint8_t *)MSG, 32, (const uint8_t *)CTX, sizeof CTX - 1, pk);
    Serial.printf("GATE sign i=%d rc=%d verify=%d us=%u cycles=%u attempts=%d\n", i, rc, vr,
                  (unsigned)us[i], (unsigned)cyc[i], a);
    if (rc != 0 || vr != 0) fails++;
    vTaskDelay(1); /* let the idle task run */
  }
  qsort(us, RUNS, sizeof us[0], cmp_u32);
  qsort(cyc, RUNS, sizeof cyc[0], cmp_u32);
  Serial.printf("GATE sign_ms runs=%d min=%.1f p50=%.1f p90=%.1f p99=%.1f max=%.1f\n",
                RUNS, us[0] / 1000.0, pct(us, RUNS, 50) / 1000.0, pct(us, RUNS, 90) / 1000.0,
                pct(us, RUNS, 99) / 1000.0, us[RUNS - 1] / 1000.0);
  Serial.printf("GATE sign_cycles p50=%u p99=%u max=%u\n", (unsigned)pct(cyc, RUNS, 50),
                (unsigned)pct(cyc, RUNS, 99), (unsigned)cyc[RUNS - 1]);
  Serial.printf("GATE attempts mean=%.2f max=%d\n", attempts_sum / (double)RUNS, attempts_max);

  hex_line("pk_hex", pk, PKB);
  hex_line("msg_hex", (const uint8_t *)MSG, 32);
  hex_line("ctx_hex", (const uint8_t *)CTX, sizeof CTX - 1);
  hex_line("sig_ctx_hex", sig, SIGB);

  /* uxTaskGetStackHighWaterMark is in bytes on ESP-IDF (StackType_t = uint8_t). */
  {
    unsigned hwm = (unsigned)uxTaskGetStackHighWaterMark(NULL);
    Serial.printf("GATE stack size=%u unused_min=%u used_max=%u\n", (unsigned)ORAK_SIGN_STACK, hwm,
                  (unsigned)ORAK_SIGN_STACK - hwm);
  }
  heap_line("after_runs");
  g_ok = fails == 0;

out:
  if (sk) memset(sk, 0, SKB);
  memset(xi, 0, sizeof xi);
  heap_caps_free(pk);
  heap_caps_free(sk);
  heap_caps_free(sig);
  heap_caps_free(us);
  heap_caps_free(cyc);
  xTaskNotifyGive(g_loop_task);
  vTaskDelete(NULL);
}

void setup()
{
  Serial.begin(115200);
  delay(1500);
  /* The RNG is a true RNG only while an entropy source runs (RF, or this). */
  bootloader_random_enable();
  Serial.printf("\nGATE start level=ML-DSA-%d cpu_mhz=%u sign_stack=%u wifi=%d psram=%u\n", LVL,
                (unsigned)getCpuFrequencyMhz(), (unsigned)ORAK_SIGN_STACK, ORAK_GATE_WIFI,
                (unsigned)ESP.getPsramSize());
  heap_line("boot");
#if ORAK_GATE_WIFI
  WiFi.mode(WIFI_STA);
  delay(500);
  heap_line("wifi_sta");
#endif
  g_loop_task = xTaskGetCurrentTaskHandle();
  /* xTaskCreatePinnedToCore takes the task's stack from the heap. */
  if (xTaskCreatePinnedToCore(sign_task, "orak_sign", ORAK_SIGN_STACK, NULL, 1, NULL, 1) != pdPASS)
  {
    Serial.printf("GATE FAIL cannot create the signing task (%u-byte stack)\n", (unsigned)ORAK_SIGN_STACK);
    return;
  }
  ulTaskNotifyTake(pdTRUE, portMAX_DELAY);
  heap_line("task_gone");
  Serial.printf("GATE DONE %s\n", g_ok ? "ok" : "FAIL");
}

void loop()
{
  delay(1000);
}

/* Orak Stellar host harness: the device logic (src/app/oa.c and src/core) compiled for the Mac, speaking the same
 * line protocol on stdin/stdout. FOR TESTS ONLY: it reports signer "host-test", and the SDK refuses to submit anything
 * a host-test signer signed. Lines starting with '!' stand for taps on the screen:
 *   !approve   the hold completed      !reject   Reject tapped      !dismiss   back home
 *   !enter     "I have my 24 words"   !k 2       one of the phone's keys, while words or a PIN are typed
 *   !menu      the PIN's menu (!k 1 locks, !k 2 changes, !k 3 removes, !k # sets, !k * leaves)
 *   !asked     which word it is asking for
 *   !det       deterministic ML-DSA (rnd = 0), for byte-for-byte vectors
 * Flash: the file named by ORAK_HOST_FLASH is the vault's two sectors (absent = an empty device). A file of 32 bytes is what
 * firmware from before the vault kept: the keys as they are. With ORAK_HOST_DROPPED set, its voltage had fallen before this start.
 * With ORAK_HOST_HIDDEN, it can't tell whether older firmware left keys. With ORAK_HOST_FULL, it has no memory left to work out the
 * quantum-safe key.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "../orak_stellar/src/app/oa.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/time.h>

#undef malloc
void *malloc(size_t n);
void *host_malloc(size_t n) { return n == OA_MLDSA_SK && getenv("ORAK_HOST_FULL") ? NULL : malloc(n); }

static void send(const char *line) {
  char tail[OA_TAIL];
  fwrite(line, 1, oa_tail(line, tail), stdout);
  puts(tail);
  fflush(stdout);
}
static void rng(uint8_t *b, size_t n) {
  FILE *f = fopen("/dev/urandom", "rb");
  if (!f || fread(b, 1, n, f) != n) abort();
  fclose(f);
}
static const char *flash(void) { return getenv("ORAK_HOST_FLASH"); }
#define SIZE (KV_SECTOR * KV_SECTORS)
static uint8_t MEM[SIZE], OLD[33];
static size_t OLD_N;
static void open_flash(void) {
  memset(MEM, 0xff, SIZE);
  FILE *f = flash() ? fopen(flash(), "rb") : NULL;
  if (!f) return;
  OLD_N = fread(OLD, 1, sizeof OLD, f);
  if (OLD_N > 32) {
    memcpy(MEM, OLD, OLD_N);
    if (fread(MEM + OLD_N, 1, SIZE - OLD_N, f) != SIZE - OLD_N) abort();
    OLD_N = 0;
  }
  fclose(f);
}
static bool keep(void) {
  FILE *f = flash() ? fopen(flash(), "wb") : NULL;
  if (!f) return !flash();
  bool ok = fwrite(MEM, 1, SIZE, f) == SIZE;
  return fclose(f) == 0 && ok;
}
static bool f_read(uint32_t at, void *to, size_t n) { return memcpy(to, MEM + at, n) != NULL; }
static bool f_write(uint32_t at, const void *from, size_t n) {
  for (size_t i = 0; i < n; i++) MEM[at + i] &= ((const uint8_t *)from)[i];
  return keep();
}
static bool f_erase(uint32_t at) { return memset(MEM + at, 0xff, KV_SECTOR) && keep(); }
static int old_load(kv_keys *k) {
  if (getenv("ORAK_HOST_HIDDEN")) return -1;
  if (OLD_N != 32) return 0;
  k->kind = OA_KEYS_WORDS, k->n = 32;
  memcpy(k->b, OLD, 32);
  return 1;
}
static bool old_erase(void) { return !(OLD_N = 0); } /* the file was overwritten when they moved in */
static bool job(void (*fn)(void *), void *arg) {
  fn(arg); /* synchronously: the Mac has stack to spare */
  return true;
}
static uint32_t now(void) {
  struct timeval tv;
  gettimeofday(&tv, NULL);
  return (uint32_t)(tv.tv_sec * 1000 + tv.tv_usec / 1000);
}
static bool dropped(void) { return getenv("ORAK_HOST_DROPPED") != NULL; }
static void screen(int s) { fprintf(stderr, "[screen %d]\n", s); }

static void key(char k) { /* what ui.c does with it */
  switch (oa_screen()) {
    case OA_SCR_PIN: oa_pin_key(k); break;
    case OA_SCR_WIPED: if (k == '#') oa_enter_words(); break;
    case OA_SCR_PIN_POWER: if (k == '#') oa_power_try(); break;
    case OA_SCR_PIN_MENU: k == '1' ? oa_lock() : k == '2' ? oa_pin_change() : k == '3' ? oa_pin_remove() : k == '#' ? oa_pin_set() : oa_pin_done(); break;
    default: oa_entry_key(k);
  }
}

int main(void) {
  static const kv_port vault = {.read = f_read, .write = f_write, .erase = f_erase, .rng = rng, .now_ms = now, .old_load = old_load, .old_erase = old_erase};
  static const oa_hal hal = {send, rng, &vault, 1, job, now, screen, "host-test", "Mac host harness (not a device)", true, NULL, dropped};
  open_flash();
  oa_init(&hal);
  oa_poll();
  static char line[OA_LINE_MAX];
  while (fgets(line, sizeof line, stdin)) {
    line[strcspn(line, "\r\n")] = 0;
    if (!strcmp(line, "!approve")) oa_approve();
    else if (!strcmp(line, "!reject")) oa_reject();
    else if (!strcmp(line, "!dismiss")) oa_dismiss();
    else if (!strcmp(line, "!enter")) oa_enter_words();
    else if (!strcmp(line, "!menu")) oa_pin_menu();
    else if (!strncmp(line, "!k ", 3)) key(line[3]);
    else if (!strcmp(line, "!asked")) printf("{\"t\":\"asked\",\"word\":%d}\n", oa_entry() ? oa_entry()->at + 1 : 0), fflush(stdout);
    else if (!strcmp(line, "!det")) oa_set_deterministic(true);
    else oa_line(line);
    oa_poll();
  }
  return 0;
}

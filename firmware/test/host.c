/* Orak Stellar host harness: the device logic (src/app/oa.c and src/core) compiled for the Mac, speaking the same
 * line protocol on stdin/stdout. FOR TESTS ONLY: it reports signer "host-test", and the SDK refuses to submit anything
 * a host-test signer signed. Lines starting with '!' stand for taps on the screen:
 *   !approve   the hold completed      !reject   Reject tapped      !dismiss   back home
 *   !enter     "I have my 24 words"   !k 2       one of the phone's keys, while words are typed
 *   !det       deterministic ML-DSA (rnd = 0), for byte-for-byte vectors
 * Flash: the file named by ORAK_HOST_FLASH holds the 32 bytes of entropy (absent = an empty device).
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "../orak_stellar/src/app/oa.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/time.h>

static void send(const char *line) {
  fputs(line, stdout);
  fputc('\n', stdout);
  fflush(stdout);
}
static void rng(uint8_t *b, size_t n) {
  FILE *f = fopen("/dev/urandom", "rb");
  if (!f || fread(b, 1, n, f) != n) abort();
  fclose(f);
}
static const char *flash(void) { return getenv("ORAK_HOST_FLASH"); }
static bool load(uint8_t ent[32]) {
  const char *p = flash();
  FILE *f = p ? fopen(p, "rb") : NULL;
  if (!f) return false;
  bool ok = fread(ent, 1, 32, f) == 32;
  fclose(f);
  return ok;
}
static void save(const uint8_t ent[32]) {
  const char *p = flash();
  FILE *f = p ? fopen(p, "wb") : NULL;
  if (!f) return;
  fwrite(ent, 1, 32, f);
  fclose(f);
}
static bool job(void (*fn)(void *), void *arg) {
  fn(arg); /* synchronously: the Mac has stack to spare */
  return true;
}
static uint32_t now(void) {
  struct timeval tv;
  gettimeofday(&tv, NULL);
  return (uint32_t)(tv.tv_sec * 1000 + tv.tv_usec / 1000);
}
static void screen(int s) { fprintf(stderr, "[screen %d]\n", s); }

int main(void) {
  static const oa_hal hal = {send, rng, load, save, job, now, screen, "host-test", "Mac host harness (not a device)", true};
  oa_init(&hal);
  oa_poll();
  static char line[OA_LINE_MAX];
  while (fgets(line, sizeof line, stdin)) {
    line[strcspn(line, "\r\n")] = 0;
    if (!strcmp(line, "!approve")) oa_approve();
    else if (!strcmp(line, "!reject")) oa_reject();
    else if (!strcmp(line, "!dismiss")) oa_dismiss();
    else if (!strcmp(line, "!enter")) oa_enter_words();
    else if (!strncmp(line, "!k ", 3)) oa_entry_key(line[3]);
    else if (!strcmp(line, "!det")) oa_set_deterministic(true);
    else oa_line(line);
    oa_poll();
  }
  return 0;
}

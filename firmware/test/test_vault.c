/* The key vault (src/core/vault.c) on a flash whose power is cut at every step of every write and erase: a wrong try, a
 * right one, setting, changing and removing a PIN, moving a full sector, the wipe, keys from older firmware (bare ones, and
 * ones locked with a PIN of their own), and the starts that clean up after each of them, cut again. PBKDF2 runs 1 round here;
 * its own vectors are in the BIP39 tests.
 *   make -C firmware/test vault        Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "../orak_stellar/src/core/bip39.h"
#include <setjmp.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
/* the vault itself, with every guess at the PIN counted: what the attacker is after */
static void guess(const uint8_t *pw, size_t pn, const uint8_t *salt, size_t sn, uint32_t rounds, uint8_t *out, size_t n);
#define gk_pbkdf2_sha512 guess
#include "../orak_stellar/src/core/vault.c"
#undef gk_pbkdf2_sha512

static int CHECKS, FAILED;
static const char *DOING = "";
static long CUT_AT = -1, LAST_CUT = -1; /* the power goes at this step (-1: never) */
#define CHECK(c, ...) do { CHECKS++; if (!(c)) { FAILED++; printf("FAIL %s, power cut at step %ld: ", DOING, CUT_AT < 0 ? LAST_CUT : CUT_AT); printf(__VA_ARGS__); printf("\n"); if (FAILED > 20) exit(1); } } while (0)

/* ------------------------------------------------------------------ flash */
#define SIZE (KV_SECTOR * KV_SECTORS)
static uint8_t F[SIZE], OLD[128], DUMP[64]; /* the vault's sectors, where older firmware kept its keys, and what a crash of it left */
static long STEP;
static jmp_buf POWER;
static uint32_t SEED = 1;
static int HOW; /* how a write or an erase is torn: 0 in order, 1 bits at random, 2 the record's half only, 3 the marks' half only */
static uint32_t rnd(void) {
  SEED ^= SEED << 13, SEED ^= SEED >> 17, SEED ^= SEED << 5;
  return SEED;
}
static bool DEAF; /* it says yes and writes nothing */
static int NOISE; /* this many reads come back with a wrong bit */
static int NOISE_AT = -1, SKIP; /* or only the read after this many */
static long HOLE = -1, DEAD_FROM = -1; /* no read that touches this byte works, or any from here to the end of the sector */
static bool dies(void) { return CUT_AT >= 0 && STEP++ == CUT_AT; }
static long GUESSES;
static bool FROM_FLASH; /* the last guess was at a record that is in the flash, not at one about to be written */
static void guess(const uint8_t *pw, size_t pn, const uint8_t *salt, size_t sn, uint32_t rounds, uint8_t *out, size_t n) {
  if (dies()) longjmp(POWER, 1); /* counted, and not checked yet */
  FROM_FLASH = false;
  GUESSES++;
  for (int i = 0; i < KV_SECTORS; i++)
    if (!memcmp(F + i * KV_SECTOR + offsetof(record, salt), salt, 32)) FROM_FLASH = true;
  gk_pbkdf2_sha512(pw, pn, salt, sn, rounds, out, n);
  if (dies()) longjmp(POWER, 1); /* checked, and the answer lost */
}

static bool f_read(uint32_t at, void *to, size_t n) {
  if (at + n > SIZE) abort();
  if (HOLE >= (long)at && HOLE < (long)(at + n)) return false;
  if (DEAD_FROM >= 0 && (long)(at + n) > DEAD_FROM && at < (uint32_t)(DEAD_FROM / KV_SECTOR + 1) * KV_SECTOR) return false;
  memcpy(to, F + at, n);
  if ((NOISE && NOISE--) || (NOISE_AT >= 0 && NOISE_AT-- == 0)) ((uint8_t *)to)[rnd() % n] ^= (uint8_t)(1 << rnd() % 8);
  return true;
}
static bool f_write(uint32_t at, const void *from, size_t n) {
  const uint8_t *b = from;
  if (at + n > SIZE) abort();
  if (DEAF) return true;
  if (HOW) { /* a page is programmed all at once: any of its bits may have made it */
    for (int k = 0; k < 4; k++)
      if (dies()) {
        for (size_t i = 0; i < n; i++) F[at + i] &= b[i] | (uint8_t)(k == 0 ? rnd() | rnd() | rnd() : k == 1 ? rnd() : k == 2 ? rnd() & rnd() & rnd() : 0xff);
        longjmp(POWER, 1);
      }
  } else
    for (size_t i = 0; i < n; i++) {
      if (dies()) {
        F[at + i] &= b[i] | (uint8_t)rnd();
        longjmp(POWER, 1);
      }
      F[at + i] &= b[i];
    }
  if (HOW)
    for (size_t i = 0; i < n; i++) F[at + i] &= b[i];
  if (dies()) longjmp(POWER, 1);
  return true;
}
static bool f_erase(uint32_t at) {
  if (at % KV_SECTOR) abort();
  for (int k = 0; k < 16; k++)
    if (dies()) {
      for (uint32_t i = 0; i < KV_SECTOR; i++) {
        bool gone = HOW == 0 ? i < (uint32_t)k * 256 : HOW == 2 ? i < 0x100 : HOW == 3 ? i >= 0x100 : false;
        F[at + i] |= gone ? 0xff : HOW == 1 ? (uint8_t)(k < 5 ? rnd() & rnd() & rnd() : k < 10 ? rnd() : rnd() | rnd() | rnd()) : 0;
      }
      longjmp(POWER, 1);
    }
  memset(F + at, 0xff, KV_SECTOR);
  if (dies()) longjmp(POWER, 1);
  return true;
}
static void f_rng(uint8_t *b, size_t n) { while (n--) *b++ = (uint8_t)(rnd() >> 7); }
/* 0xA5: 32 bare bytes. 0xB6: a salt of 8, 96 bytes locked with a PIN, 8 to check it with, and whether its words were checked */
static bool O_BLIND; /* the settings can't be read: there may be old keys or not */
static int o_load(kv_keys *k) {
  if (O_BLIND) return -1;
  if (OLD[0] != 0xA5) return 0;
  k->kind = 1, k->n = 32;
  memcpy(k->b, OLD + 1, 32);
  return 1;
}
static int o_locked(void) { return O_BLIND ? -1 : OLD[0] == 0xB6 ? OLD[113] : KV_NO_OLD; }
static void o_pad(const char *pin, uint8_t h[64]) { gk_hmac_sha512(OLD + 1, 8, (const uint8_t *)pin, strlen(pin), h); }
static uint8_t o_byte(const uint8_t h[64], int i) { return (uint8_t)(h[i % 32] + i); }
static bool o_try(const char *pin, kv_keys *k) {
  uint8_t h[64];
  if (dies()) longjmp(POWER, 1);
  GUESSES++;
  o_pad(pin, h);
  if (dies()) longjmp(POWER, 1);
  if (o_locked() <= 0 || memcmp(OLD + 105, h + 32, 8)) return false;
  k->kind = 7, k->n = 96;
  for (int i = 0; i < 96; i++) k->b[i] = OLD[9 + i] ^ o_byte(h, i);
  return true;
}
static void o_lock(const kv_keys *k, const char *pin, int words) {
  uint8_t h[64];
  OLD[0] = 0xB6, f_rng(OLD + 1, 8), o_pad(pin, h);
  for (int i = 0; i < 96; i++) OLD[9 + i] = k->b[i] ^ o_byte(h, i);
  memcpy(OLD + 105, h + 32, 8);
  OLD[113] = (uint8_t)words;
}
static uint32_t NOW;
static uint32_t f_now(void) { return NOW; }
static bool f_tidy(void) {
  for (int i = 0; i < 64; i++) {
    if (DUMP[i] == 0xff) continue;
    if (dies()) longjmp(POWER, 1);
    DUMP[i] = 0xff;
  }
  return true;
}
static bool WIPING; /* because a person asked for it */
static bool o_erase(void) {
  if (!spent() && !WIPING) { /* unless it is being wiped, there has to be a new copy in the flash by now */
    record now;
    bool there = (load(0, &now) || load(1, &now)) && !(now.flags & F_OLD);
    CHECK(there && (!(now.flags & F_PIN) || FROM_FLASH), "the old keys go before the new copy was opened from the flash");
  }
  for (int i = 0; i < 128; i++) { /* its name goes first: worse than anything NVS does, the bytes stay behind unnamed */
    if (dies()) longjmp(POWER, 1);
    OLD[i] = 0xff;
  }
  return true;
}
static const kv_port PORT = {f_read, f_write, f_erase, f_rng, f_now, f_tidy, o_load, o_locked, o_try, o_erase};

/* ------------------------------------------------------------------ people */
/* 96 bytes, as an edition with more than the words to keep has, and 32 */
static const kv_keys KEYS = {7, 96, "an ed25519 key here, and then an ML-DSA seed, and last of all a chain code: that makes 95 bytes"},
                     OTHER = {1, 32, "SOMEBODY ELSE'S 24 WORDS, FOR 32"}, WORDS32 = {1, 32, "these 32 bytes are the 24 words"};
static bool is(const kv_keys *a, const kv_keys *b) { return a->kind == b->kind && a->n == b->n && !memcmp(a->b, b->b, a->n); }
#define PIN_A "271828"
#define PIN_B "314159"
static bool find(const uint8_t *hay, size_t hn, const uint8_t *what, size_t n) {
  for (size_t i = 0; i + n <= hn; i++)
    if (!memcmp(hay + i, what, n)) return true;
  return false;
}
/* 8 bytes in a row of the keys, anywhere */
static bool bare(const kv_keys *k) {
  for (int i = 0; i + 8 <= k->n; i += 4)
    if (find(F, SIZE, k->b + i, 8) || find(OLD, sizeof OLD, k->b + i, 8) || find(DUMP, sizeof DUMP, k->b + i, 8)) return true;
  return false;
}
static void fresh(void) {
  memset(F, 0xff, sizeof F);
  memset(OLD, 0xff, sizeof OLD);
  memset(DUMP, 0xff, sizeof DUMP);
}
static void start(void) { CHECK(kv_begin(&PORT), "the flash works, so a start does"); }
static bool unlock(const char *pin) { /* as the Orak does it */
  kv_keys e;
  bool ok = kv_try(pin, &e) == KV_OK && is(&e, &KEYS) && (kv_is_old() ? kv_move_in(&e, pin, 1) : kv_opened());
  kv_forget_try();
  return ok;
}
static void with_pin(const char *pin) {
  fresh();
  start();
  CHECK(kv_save(&KEYS, true), "keys are saved");
  if (pin) CHECK(kv_set_pin(&KEYS, pin, 1), "a PIN is set");
}

/* ------------------------------------------------------------------ every cut */
static uint8_t F0[SIZE], OLD0[128], DUMP0[64];
/* Runs `act` from the flash as it is now with the power going at every step, then `after` on what is left: once with a calm
 * start, and `again` times with that start cut too, at places all along it. */
static bool STARTED = true; /* false: `act` is itself the start */
static void every_cut(const char *what, void (*act)(void), void (*after)(void), int again) {
  long total = 0;
  memcpy(F0, F, SIZE), memcpy(OLD0, OLD, 128), memcpy(DUMP0, DUMP, 64);
  for (HOW = 0; HOW < 4; HOW++) {
    volatile long at = 0, length = 0;
    for (volatile bool cut = true; cut; at++) {
      for (volatile int second = -1; second < again; second++) {
        DOING = what;
        memcpy(F, F0, SIZE), memcpy(OLD, OLD0, 128), memcpy(DUMP, DUMP0, 64);
        SEED = (uint32_t)(at * 7919 + HOW * 104729 + 1);
        CUT_AT = -1;
        if (STARTED) kv_begin(&PORT);
        STEP = 0, CUT_AT = at;
        if (setjmp(POWER) == 0) {
          act();
          cut = false; /* past the last step */
          break;
        }
        if (second >= 0) { /* the power goes again while it cleans up */
          STEP = 0, CUT_AT = (second * length + (long)(rnd() % (uint32_t)length)) / again; /* all along it */
          if (setjmp(POWER) == 0) kv_begin(&PORT);
        }
        STEP = 0, CUT_AT = 1L << 40;
        kv_begin(&PORT);
        if (second < 0) length = STEP; /* how much a start has to clean up here */
        CUT_AT = -1;
        LAST_CUT = at;
        after();
        LAST_CUT = -1;
        total++;
        if (!length) break;
      }
    }
  }
  HOW = 0, CUT_AT = -1;
  printf("ok   %-58s %6ld starts\n", what, total);
}

static kv_keys GOT;
static int BEFORE; /* tries left before */
static void a_wrong_try(void) { kv_try("000000", &GOT); }
static void after_wrong(void) {
  CHECK(kv_has_pin(), "it is still locked");
  CHECK(!kv_cut_short() || kv_tries_left() < BEFORE, "it says a check was cut short, and counted nothing");
  CHECK(kv_tries_left() <= BEFORE && kv_tries_left() >= BEFORE - 2, "%d tries left of %d", kv_tries_left(), BEFORE);
  CHECK(!bare(&KEYS), "the keys can't be read");
  CHECK(unlock(PIN_A), "the right PIN opens it");
  CHECK(kv_tries_left() == KV_TRIES, "then there are ten tries again");
}
static void a_right_try(void) {
  if (kv_try(PIN_A, &GOT) == KV_OK) kv_opened();
}
static void tried_only(void) { kv_try(PIN_A, &GOT); }
static void after_right(void) {
  CHECK(kv_has_pin() && !bare(&KEYS), "it is locked again");
  CHECK(kv_tries_left() == BEFORE || kv_tries_left() == BEFORE - 1 || kv_tries_left() == KV_TRIES, "%d tries left of %d", kv_tries_left(), BEFORE);
  CHECK(unlock(PIN_A), "the right PIN opens it");
}
static void set_a(void) { kv_set_pin(&KEYS, PIN_A, 1); }
static void after_set(void) {
  kv_keys e;
  if (kv_has_pin()) {
    CHECK(!bare(&KEYS), "with a PIN, no copy of the bare keys is left");
    CHECK(!kv_read(&e), "and they can't be read without it");
    CHECK(unlock(PIN_A), "the PIN opens it");
  } else CHECK(kv_read(&e) && is(&e, &KEYS) && kv_words_checked(), "or nothing changed");
}
static uint8_t A_BOX[160]; /* the salt, the box and the tag that PIN_A opens */
static void change_to_b(void) {
  if (kv_try(PIN_A, &GOT) == KV_OK && kv_opened()) kv_set_pin(&KEYS, PIN_B, 1);
}
static void after_change(void) {
  CHECK(kv_has_pin() && !bare(&KEYS), "it has a PIN");
  bool old_there = find(F, SIZE, A_BOX, 16) || find(F, SIZE, A_BOX + 32, 16) || find(F, SIZE, A_BOX + 128, 16);
  bool b = unlock(PIN_B), a = !b && unlock(PIN_A);
  CHECK(a != b, "one of the two PINs opens it");
  CHECK(b != old_there, "with the new PIN nothing is left that the old one opens");
}
static void remove_it(void) {
  if (kv_try(PIN_A, &GOT) == KV_OK && kv_opened()) kv_remove_pin(&KEYS);
}
static void after_remove(void) {
  kv_keys e;
  if (kv_has_pin()) CHECK(!bare(&KEYS) && unlock(PIN_A), "the old PIN still opens it");
  else {
    CHECK(kv_read(&e) && is(&e, &KEYS), "or the keys open without one");
    CHECK(!find(F, SIZE, A_BOX, 16) && !find(F, SIZE, A_BOX + 128, 16), "and nothing is left that a PIN could be guessed from");
  }
}
static void old_locked(void) { /* an Orak whose older firmware had a PIN, on its first start with this one */
  fresh();
  o_lock(&KEYS, PIN_A, KV_OLD_WORDS);
  start();
}
static void move_in(void) { unlock(PIN_A); }
static void after_move(void) {
  CHECK(kv_has_pin() && !bare(&KEYS), "it is locked");
  CHECK(unlock(PIN_A), "with the same PIN");
  CHECK(!kv_is_old() && kv_tries_left() == KV_TRIES, "and the keys are in the vault");
  for (int i = 0; i < 128; i++)
    if (OLD[i] != 0xff) { CHECK(false, "something is left of the old copy"); break; }
  kv_begin(&PORT);
  CHECK(!kv_is_old() && kv_has_pin() && unlock(PIN_A), "after a restart too");
}
static void after_wipe(void) {
  if (kv_has_keys()) { /* cut before the tenth try was in flash: it was never checked */
    CHECK(kv_tries_left() >= 1 && !bare(&KEYS), "%d tries left", kv_tries_left());
    CHECK(kv_try("000000", &GOT) == KV_WIPED, "the next wrong one is the last");
  }
  CHECK(!kv_has_keys(), "no keys");
  CHECK(!find(F, SIZE, A_BOX, 8) && !find(F, SIZE, A_BOX + 32, 8) && !find(F, SIZE, A_BOX + 128, 8), "nothing is left of them");
  CHECK(!find(OLD, sizeof OLD, A_BOX, 8) && !find(OLD, sizeof OLD, A_BOX + 32, 8), "nor where they were before");
  for (int i = 0; i < SIZE; i++)
    if (F[i] != 0xff) { CHECK(false, "the flash isn't blank"); break; }
  CHECK(kv_save(&KEYS, true) && kv_has_keys() && !kv_has_pin(), "the 24 words bring them back");
}
static void save_other(void) { kv_save(&OTHER, false); }
static void after_other(void) {
  kv_keys e;
  if (kv_has_pin()) CHECK(unlock(PIN_A), "the old keys and their PIN");
  else {
    CHECK(kv_read(&e) && is(&e, &OTHER) && !kv_words_checked(), "or the new keys, without a PIN");
    CHECK(!bare(&KEYS), "and nothing of the old ones");
    CHECK(!kv_set_pin(&OTHER, PIN_B, 1) && !kv_has_pin(), "no PIN before the words are checked");
  }
}
static void save_first(void) { kv_save(&KEYS, true); }
static void after_first(void) {
  kv_keys e;
  if (kv_has_keys()) CHECK(kv_read(&e) && is(&e, &KEYS), "all of the keys");
  else CHECK(kv_save(&KEYS, true), "or none, and they can be saved again");
}
static void old_in(void) { kv_begin(&PORT); }
static void after_old(void) {
  kv_keys e;
  CHECK(kv_read(&e) && is(&e, &WORDS32), "the keys are there");
  CHECK(!find(OLD, sizeof OLD, WORDS32.b, 8), "and only in the vault");
  CHECK(!kv_words_checked() && !kv_set_pin(&WORDS32, PIN_A, 1), "their words were never checked here, so no PIN yet");
  CHECK(kv_mark_words() && kv_set_pin(&WORDS32, PIN_A, 1) && !bare(&WORDS32), "after that check there may be one");
}
static void mark_words(void) { kv_mark_words(); }
static void after_mark(void) { CHECK(kv_mark_words() && kv_words_checked(), "the check can be done again"); }

/* The attack: wrong PINs, with the plug pulled at the same step of each try, or at any. How many were really checked? */
static void attack(const char *what, bool old) {
  kv_keys e;
  long worst = 0;
  DOING = what;
  for (HOW = 0; HOW < 4; HOW++)
    for (volatile long at = 0; at < 800; at++) {
      CUT_AT = -1;
      if (old) old_locked();
      else with_pin(PIN_A);
      SEED = (uint32_t)(at * 31 + HOW + 7);
      GUESSES = 0;
      for (volatile int i = 0; i < 200 && kv_has_keys(); i++) {
        volatile int left = kv_tries_left();
        volatile long was = GUESSES;
        STEP = 0, CUT_AT = at < 60 ? at : (long)(rnd() % 12);
        if (setjmp(POWER) == 0) kv_try("000000", &e);
        CUT_AT = -1;
        kv_begin(&PORT);
        if (kv_has_keys() && GUESSES > was) CHECK(kv_tries_left() < left, "a try was checked and not counted");
      }
      if (GUESSES > worst) worst = GUESSES;
    }
  HOW = 0;
  CHECK(worst == KV_TRIES, "%ld guesses", worst);
  printf("ok   %-58s %6ld guesses at most\n", DOING, worst);
}

/* no words were ever checked: it never wipes, and each try has to wait */
static int BEFORE_WRONG;
static void a_late_try(void) { NOW += 3600000, kv_try("000000", &GOT); }
static void after_late(void) {
  CHECK(kv_has_pin() && !bare(&KEYS) && kv_tries_left() == -1, "still locked, and it never wipes");
  CHECK((int)WRONG >= BEFORE_WRONG && (int)WRONG <= BEFORE_WRONG + 3, "%d open tries of %d", (int)WRONG, BEFORE_WRONG);
  CHECK(kv_wait_ms() == 3600000 && kv_try(PIN_A, &GOT) == KV_WAIT && (int)WRONG >= BEFORE_WRONG, "at every start the wait begins again");
  NOW += 3600000;
  CHECK(unlock(PIN_A) && !WRONG && !kv_wait_ms(), "after it the right PIN opens it");
}
static void without_words(void) {
  static const uint32_t S[] = {0, 0, 0, 30, 60, 120, 240, 480, 960, 1920, 3600, 3600};
  kv_keys e;
  DOING = "a PIN whose words were never checked";
  fresh();
  o_lock(&KEYS, PIN_A, KV_OLD_NO_WORDS);
  start();
  CHECK(kv_is_old() && kv_tries_left() == -1, "it never wipes");
  for (int i = 0; i < 12; i++) {
    CHECK(kv_wait_ms() == S[i] * 1000, "try %d waits %u s", i + 1, (unsigned)S[i]);
    if (S[i]) {
      GUESSES = 0, NOW += S[i] * 1000 - 1;
      CHECK(kv_try(PIN_A, &e) == KV_WAIT && !GUESSES && (int)WRONG == i, "too early: not checked, not counted, not even the right one");
      NOW++;
    }
    CHECK(kv_try("000000", &e) == KV_WRONG, "wrong try %d", i + 1);
  }
  start();
  CHECK(kv_wait_ms() == 3600000 && WRONG == 12, "a restart gives nothing back");
  NOW += 3600000;
  CHECK(kv_try(PIN_A, &e) == KV_OK && kv_move_in(&e, PIN_A, 1) && !kv_is_old() && !kv_words_checked() && kv_tries_left() == -1, "it moves in as it was");
  for (int i = 0; i < 1500; i++) { /* the sector fills with wrong tries, and they move along */
    NOW += 3600000;
    if (kv_try("000000", &e) != KV_WRONG || (int)WRONG != i + 1) { CHECK(false, "wrong try %d: %d open", i + 1, (int)WRONG); break; }
    if (i % 7 == 0) kv_begin(&PORT);
  }
  CHECK(!kv_mark_words(), "the words can't be ticked off while wrong tries are open");
  NOW += 3600000;
  CHECK(unlock(PIN_A) && !WRONG, "the right PIN still opens it");
  CHECK(kv_try(PIN_A, &e) == KV_OK && kv_opened() && kv_set_pin(&e, PIN_B, 1) && unlock(PIN_B) && !kv_words_checked(), "its PIN can change");
  CHECK(kv_mark_words() && kv_tries_left() == KV_TRIES, "once the words are checked, ten wrong tries wipe it");
  for (int i = 0; i < KV_TRIES; i++) kv_try("000000", &e);
  CHECK(!kv_has_keys(), "as any other");
  /* a day of guessing, with the plug pulled whenever it asks to wait */
  fresh();
  o_lock(&KEYS, PIN_A, KV_OLD_NO_WORDS);
  start();
  GUESSES = 0;
  for (uint32_t t = 0; t < 86400; t += 10) {
    NOW += 10000;
    if (kv_try("000000", &e) == KV_WAIT && t % 50 == 0 && t < 3600) kv_begin(&PORT);
  }
  CHECK(GUESSES > 20 && GUESSES < 34, "%ld guesses in a day", GUESSES);
  printf("ok   %-58s %6ld guesses in a day\n", DOING, GUESSES);
  BEFORE_WRONG = (int)WRONG;
  every_cut("a wrong try on it", a_late_try, after_late, 24);
  memcpy(F, F0, SIZE), memcpy(OLD, OLD0, 128);
  start();
  while (SLOTS - NEXT_SLOT > SPARE) NOW += 3600000, kv_try("000000", &e);
  BEFORE_WRONG = (int)WRONG;
  every_cut("the wrong try that fills a sector, and the move", a_late_try, after_late, 24);
}

/* The counter of a wallet that is still where older firmware locked it. When the counter is damaged the wallet is whole all the same, so it
 * has to open; and nobody may get a try out of the damage, nor may a wipe come of a count that is a guess. */
static void old_with(int wrong, int words) {
  kv_keys e;
  fresh();
  o_lock(&KEYS, PIN_A, words);
  start();
  for (int i = 0; i < wrong; i++) NOW += 3600000, kv_try("000000", &e);
}
static int in_use(void) { return load(0, &(record){0}) ? 0 : 1; }
static void flip(int sector, int bit) { F[sector * KV_SECTOR + bit / 8] ^= (uint8_t)(1 << bit % 8); }
static int LEAST; /* open tries that the next start has to know of */
static void after_damage(void) {
  GUESSES = 0;
  CHECK(kv_is_old() && kv_has_pin() && !bare(&KEYS), "it asks for the old PIN");
  CHECK((int)WRONG >= LEAST && WRONG <= KV_TRIES, "%d open tries, and there were %d", (int)WRONG, LEAST);
  CHECK(kv_tries_left() == -1, "a guess at the count never wipes");
  uint32_t wait = kv_wait_ms();
  CHECK(wait >= 30000 && kv_try(PIN_A, &GOT) == KV_WAIT && kv_try("000000", &GOT) == KV_WAIT && !GUESSES, "nothing is checked before the wait is over");
  NOW += wait;
  CHECK(unlock(PIN_A) && !kv_is_old() && OLD[0] == 0xff && !kv_wait_ms(), "then the right PIN opens it and moves it in");
}
static void after_there(void) {
  bool there = kv_there(&PORT);
  if (there) memset(OLD, 0xff, sizeof OLD); /* the board may start the settings now, and that can erase them */
  kv_begin(&PORT);
  CHECK(there != kv_is_old() && unlock(PIN_A), "\"the keys are in the vault\" is only said when they are");
}
/* Other words over an old wallet: it has to go first. Two wallets side by side, and damage to the new one would bring back the old one */
static void other_words(void) {
  WIPING = true;
  if (kv_wipe()) kv_save(&OTHER, true);
  WIPING = false;
}
static void after_other_words(void) {
  uint8_t was[SIZE];
  kv_keys e;
  WIPING = false;
  if (kv_is_old()) { /* cut in the wipe: the person does it again. Until then there is nothing new */
    CHECK(!kv_save(&OTHER, true), "no new keys while an old wallet may be there");
    other_words();
  } else if (!kv_has_keys()) CHECK(kv_save(&OTHER, true), "or they can be saved now");
  CHECK(kv_read(&e) && is(&e, &OTHER) && OLD[0] == 0xff && !bare(&KEYS), "the new keys, and nothing of the old ones");
  int s = in_use();
  flip(s, (int)(rnd() % (sizeof(record) * 8)));
  memcpy(was, F, SIZE);
  CHECK(!kv_begin(&PORT) && kv_trouble() == KV_DAMAGED && !kv_has_keys() && !memcmp(was, F, SIZE), "damaged, they never turn into the old wallet");
}
static void damaged_counter(void) {
  static const int TRIED[] = {0, 2, 3, 6, 9};
  kv_keys e;
  uint8_t was[SIZE], old[128];
  DOING = "a damaged counter of an old wallet";
  for (int t = 0; t < 5; t++)
    for (int words = KV_OLD_NO_WORDS; words <= KV_OLD_WORDS; words++)
      for (int bit = 0; bit < (int)sizeof(record) * 8; bit++) { /* the flag that says "old" is one of them */
        int hit = bit / 8;
        old_with(TRIED[t], words);
        CHECK(!kv_there(&PORT), "the vault doesn't have the keys yet");
        flip(in_use(), bit);
        CHECK(!kv_there(&PORT), "bit %d: nor does it say so now", bit);
        start();
        bool known = hit < (int)offsetof(record, wrong) || hit >= (int)offsetof(record, rounds);
        LEAST = TRIED[t] > KV_FREE_TRIES ? TRIED[t] : KV_FREE_TRIES;
        CHECK(!known || (int)WRONG == LEAST, "bit %d: %d open tries, and there were %d", bit, (int)WRONG, TRIED[t]);
        if (bit % 5 == 0) kv_begin(&PORT); /* what it made of it stays */
        after_damage();
        if (bit % 97) continue;
        old_with(TRIED[t], words);
        flip(in_use(), bit);
        start();
        for (int i = 0; i < 3 * KV_TRIES; i++) {
          NOW += 3600000;
          CHECK(kv_try("000000", &e) == KV_WRONG, "bit %d: wrong try %d", bit, i + 1);
        }
        NOW += 3600000;
        CHECK(unlock(PIN_A), "bit %d: it isn't wiped", bit);
      }
  for (int k = 0; k < 40; k++) { /* the whole page of the record: gone, zeros, or anything */
    old_with(9, k % 2 ? KV_OLD_WORDS : KV_OLD_NO_WORDS);
    int s = in_use();
    SEED = (uint32_t)k + 1;
    for (int i = 0; i < 256; i++) F[s * KV_SECTOR + i] = k / 2 == 0 ? 0xff : k / 2 == 1 ? 0 : (uint8_t)rnd();
    start();
    LEAST = 9;
    after_damage();
  }
  printf("ok   %s\n", DOING);

  DOING = "a damaged counter, and settings that can't be read";
  old_with(6, KV_OLD_NO_WORDS);
  flip(in_use(), 200);
  memcpy(was, F, SIZE);
  O_BLIND = true;
  for (int i = 0; i < 3; i++)
    CHECK(!kv_begin(&PORT) && !kv_has_keys() && kv_trouble() == KV_HIDDEN && !memcmp(was, F, SIZE) && OLD[0] == 0xB6, "it opens nothing and changes nothing");
  O_BLIND = false;
  start();
  LEAST = 6;
  after_damage();
  printf("ok   %s\n", DOING);

  /* the copy in the vault, damaged before the old one went, and after */
  DOING = "a damaged copy of an old wallet";
  for (int bit = 0; bit < (int)sizeof(record) * 8; bit++) {
    old_with(0, KV_OLD_WORDS);
    memcpy(old, OLD, sizeof OLD);
    CHECK(unlock(PIN_A) && OLD[0] == 0xff && kv_there(&PORT), "it moves in");
    int s = in_use();
    for (int i = 0; i < 5; i++) kv_try("000000", &e);
    flip(s, bit);
    memcpy(was, F, SIZE);
    CHECK(!kv_begin(&PORT) && !kv_has_keys() && kv_trouble() == KV_DAMAGED && !memcmp(was, F, SIZE), "bit %d: the old one is gone, so it says that its keys are damaged, and clears nothing", bit);
    memcpy(OLD, old, sizeof OLD); /* as if the power had gone just before the old one did */
    memset(F + s * KV_SECTOR + MARK_CLEAN, 0xff, 4);
    start();
    LEAST = 5;
    after_damage();
  }
  printf("ok   %s\n", DOING);

  /* the thief pulls the plug at any step of the start that replaces the counter, and tries at once */
  STARTED = false;
  LEAST = 9;
  for (int words = KV_OLD_NO_WORDS; words <= KV_OLD_WORDS; words++) {
    old_with(9, words);
    flip(in_use(), 77);
    every_cut(words == KV_OLD_WORDS ? "a damaged counter, its words checked" : "a damaged counter", old_in, after_damage, 24);
  }
  STARTED = true;
  DOING = "guessing on a damaged counter with the plug pulled";
  GUESSES = 0;
  for (HOW = 0; HOW < 4; HOW++)
    for (volatile long at = 0; at < 900; at++) {
      CUT_AT = -1;
      long before = GUESSES;
      old_with(9, KV_OLD_WORDS);
      GUESSES = before;
      flip(in_use(), (int)at);
      SEED = (uint32_t)(at * 13 + HOW + 3);
      for (volatile int i = 0; i < 6; i++) {
        STEP = 0, CUT_AT = i % 2 ? (long)(rnd() % 900) : at;
        if (setjmp(POWER) == 0) kv_begin(&PORT), kv_try("000000", &e), kv_try("000000", &e);
      }
    }
  HOW = 0, CUT_AT = -1;
  CHECK(!GUESSES, "%ld guesses", GUESSES);
  printf("ok   %-58s %6ld guesses\n", DOING, GUESSES);
  old_with(0, KV_OLD_WORDS);
  every_cut("is it in the vault yet?", move_in, after_there, 24);
  DOING = "other words over an old wallet";
  old_with(2, KV_OLD_WORDS);
  memcpy(was, F, SIZE), memcpy(old, OLD, sizeof OLD);
  CHECK(!kv_save(&OTHER, true) && !memcmp(was, F, SIZE) && !memcmp(old, OLD, sizeof OLD) && unlock(PIN_A), "they are refused, and the old one still opens");
  old_with(2, KV_OLD_WORDS);
  every_cut("other words over an old wallet", other_words, after_other_words, 24);
}

static uint32_t still(void) { return 5; }
static uint32_t T;
static uint32_t ticking(void) { return T += 100; }

int main(void) {
  kv_keys e;
  DOING = "without a power cut";
  with_pin(NULL);
  CHECK(kv_read(&e) && is(&e, &KEYS), "keys without a PIN open");
  CHECK(!kv_set_pin(&KEYS, "12345", 1) && !kv_set_pin(&KEYS, PIN_A, 0), "a PIN has six digits, and some rounds");
  CHECK(kv_set_pin(&KEYS, PIN_A, 1) && kv_has_pin() && !kv_read(&e) && !bare(&KEYS), "a PIN locks them");
  start();
  CHECK(kv_has_pin() && kv_tries_left() == KV_TRIES, "after a restart too");
  CHECK(!kv_set_pin(&KEYS, PIN_B, 1) && !kv_remove_pin(&KEYS), "changing or removing it takes the old one");
  CHECK(kv_try("271829", &e) == KV_WRONG && !kv_set_pin(&KEYS, PIN_B, 1) && !kv_opened(), "and a wrong one won't do");
  CHECK(kv_tries_left() == KV_TRIES - 1, "a wrong try is counted");
  start();
  CHECK(kv_tries_left() == KV_TRIES - 1, "and stays counted after a restart");
  CHECK(!kv_cut_short(), "that one had its answer");
  CHECK(unlock(PIN_A) && kv_tries_left() == KV_TRIES && !kv_set_pin(&KEYS, PIN_B, 1), "opening it is no leave to change the PIN later");
  CHECK(kv_try(PIN_A, &e) == KV_OK && kv_opened() && kv_set_pin(&e, PIN_B, 1) && !unlock(PIN_A) && unlock(PIN_B), "with the old PIN it changes");
  CHECK(kv_try(PIN_B, &e) == KV_OK && kv_opened() && kv_remove_pin(&e) && !kv_has_pin() && kv_read(&e) && is(&e, &KEYS), "or goes");
  with_pin(PIN_A);
  for (int i = 1; i < KV_TRIES; i++) CHECK(kv_try("000000", &e) == KV_WRONG && kv_tries_left() == KV_TRIES - i, "wrong try %d", i);
  CHECK(unlock(PIN_A) && kv_tries_left() == KV_TRIES, "the right PIN works on the tenth try");
  for (int i = 1; i < KV_TRIES; i++) kv_try("000000", &e);
  CHECK(kv_try("000000", &e) == KV_WIPED && !kv_has_keys() && !kv_has_pin(), "ten wrong ones wipe it");
  start();
  CHECK(!kv_has_keys(), "for good");
  with_pin(PIN_A);
  for (int i = 0; i < 2000; i++) { /* the sector fills up and moves, many times */
    if (i % 3 == 0) kv_try("000000", &e);
    if (!unlock(PIN_A) || kv_tries_left() != KV_TRIES) { CHECK(false, "opening number %d", i); break; }
    if (i % 5 == 0) kv_begin(&PORT);
  }
  CHECK(kv_rounds_for(1000, still) == KV_MIN_ROUNDS && kv_rounds_for(1000, ticking) == KV_MIN_ROUNDS, "never fewer rounds than the least");
  CHECK(kv_rounds_for(1000000, ticking) == 5000000, "nor more than the most");
  printf("ok   %-58s\n", "without a power cut");

  attack("guessing with the plug pulled", false);
  attack("the same on a PIN from older firmware", true);

  with_pin(PIN_A);
  BEFORE = KV_TRIES;
  every_cut("a wrong try", a_wrong_try, after_wrong, 24);
  for (int i = 0; i < 5; i++) kv_try("000000", &e);
  BEFORE = KV_TRIES - 5;
  memcpy(F, F0, SIZE);
  start();
  for (int i = 0; i < 5; i++) kv_try("000000", &e);
  every_cut("the sixth wrong try", a_wrong_try, after_wrong, 24);
  memcpy(F, F0, SIZE);
  every_cut("a right try after five wrong ones", a_right_try, after_right, 24);

  /* the power goes after the PIN was right and before the keys were up: still counted, still locked, still opens */
  DOING = "between a right PIN and the open keys";
  memcpy(F, F0, SIZE);
  start();
  tried_only();
  start();
  CHECK(kv_has_pin() && kv_tries_left() == KV_TRIES - 6, "the try stays counted: %d left", kv_tries_left());
  CHECK(kv_cut_short(), "and the next start can say that it was cut short");
  uint8_t now[SIZE];
  memcpy(now, F, SIZE);
  kv_rehearse();
  CHECK(!memcmp(now, F, SIZE) && !FROM_FLASH && kv_cut_short() && kv_tries_left() == KV_TRIES - 6, "a rehearsal is no try, and no guess at what is in the flash");
  CHECK(unlock(PIN_A) && kv_tries_left() == KV_TRIES && !kv_cut_short(), "and the next right one opens it");
  start();
  CHECK(!kv_cut_short(), "after which there is nothing to say");
  printf("ok   %-58s\n", DOING);

  with_pin(NULL);
  every_cut("setting a PIN", set_a, after_set, 24);
  with_pin(PIN_A);
  for (int s = 0; s < 2; s++)
    if (F[s * KV_SECTOR] != 0xff) memcpy(A_BOX, F + s * KV_SECTOR + offsetof(record, salt), 160);
  every_cut("changing the PIN", change_to_b, after_change, 24);
  memcpy(F, F0, SIZE);
  every_cut("removing the PIN", remove_it, after_remove, 24);
  memcpy(F, F0, SIZE);
  every_cut("new keys over old ones with a PIN", save_other, after_other, 24);
  memcpy(F, F0, SIZE);
  start();
  for (int i = 1; i < KV_TRIES; i++) kv_try("000000", &e);
  every_cut("the tenth wrong try, and the wipe", a_wrong_try, after_wipe, 24);

  with_pin(PIN_A);
  while (F[0] != 0xff ? F[0x200 + 435 * 8] == 0xff : F[KV_SECTOR + 0x200 + 435 * 8] == 0xff) unlock(PIN_A);
  BEFORE = KV_TRIES;
  every_cut("the try that fills a sector, and the move", a_right_try, after_right, 24);

  fresh();
  every_cut("the first keys", save_first, after_first, 24);
  fresh();
  start();
  kv_save(&KEYS, false);
  every_cut("the mark that the words were checked", mark_words, after_mark, 24);
  fresh();
  OLD[0] = 0xA5, memcpy(OLD + 1, WORDS32.b, 32);
  STARTED = false;
  every_cut("keys from older firmware", old_in, after_old, 24);

  /* a crash of older firmware left a piece of the keys behind */
  STARTED = true;
  with_pin(PIN_A);
  memcpy(DUMP + 9, KEYS.b, 40);
  STARTED = false;
  every_cut("a crash dump from older firmware", old_in, after_set, 24);

  /* keys that older firmware locked with a PIN */
  fresh();
  o_lock(&KEYS, PIN_A, KV_OLD_WORDS);
  BEFORE = KV_TRIES;
  every_cut("a locked key from older firmware, first start", old_in, after_move, 24);
  STARTED = true;
  DOING = "a locked key from older firmware, no power cut";
  old_locked();
  CHECK(kv_has_pin() && kv_is_old() && kv_tries_left() == KV_TRIES && kv_words_checked(), "it asks for the old PIN");
  CHECK(!kv_move_in(&KEYS, PIN_A, 1) && !kv_set_pin(&KEYS, PIN_B, 1) && !kv_remove_pin(&KEYS), "nothing moves before it is typed");
  CHECK(kv_try("000000", &e) == KV_WRONG && kv_tries_left() == KV_TRIES - 1, "wrong ones are counted before the move");
  start();
  CHECK(kv_tries_left() == KV_TRIES - 1 && !kv_move_in(&KEYS, PIN_A, 1), "also after a restart");
  CHECK(kv_try(PIN_A, &e) == KV_OK && is(&e, &KEYS) && kv_move_in(&e, PIN_A, 1) && !kv_is_old(), "the right one moves them");
  CHECK(kv_words_checked() && OLD[0] == 0xff && unlock(PIN_A) && !unlock(PIN_B), "with their PIN");
  printf("ok   %s\n", DOING);
  old_locked();
  every_cut("a wrong try on it", a_wrong_try, after_move, 24);
  every_cut("moving it into the vault", move_in, after_move, 24);
  old_locked();
  memset(A_BOX, 0, sizeof A_BOX), memcpy(A_BOX, OLD + 1, 40), memcpy(A_BOX + 128, OLD + 105, 8);
  for (int i = 1; i < KV_TRIES; i++) kv_try("000000", &e);
  every_cut("the tenth wrong try on it, and the wipe", a_wrong_try, after_wipe, 24);

  /* a flash that says it wrote and didn't: worn out, or held off on purpose. No try may be checked then */
  with_pin(PIN_A);
  DOING = "a flash that writes nothing";
  DEAF = true;
  long before = GUESSES;
  for (int i = 0; i < 20; i++) CHECK(kv_try(i ? "000000" : PIN_A, &e) == KV_FLASH, "a try that wasn't counted gets no answer");
  CHECK(GUESSES == before, "and isn't checked");
  DEAF = false;
  start();
  CHECK(kv_tries_left() == KV_TRIES && unlock(PIN_A), "the keys are still there once it works again");
  printf("ok   %s\n", DOING);

  /* a start that reads its own flash wrong a few times */
  DOING = "a start that misreads";
  for (int bare = 0; bare < 2; bare++)
    for (int i = 1; i <= 4; i++) {
      with_pin(PIN_A);
      if (bare) kv_try(PIN_A, &e), kv_remove_pin(&KEYS);
      else kv_try("000000", &e);
      NOISE = i;
      start();
      NOISE = 0;
      if (bare) CHECK(kv_read(&e) && is(&e, &KEYS), "the keys are still there");
      else CHECK(kv_tries_left() == KV_TRIES - 1 && unlock(PIN_A), "the keys are still there, and the open try still counts");
    }
  with_pin(PIN_A);
  for (int i = 1; i < KV_TRIES; i++) kv_try("000000", &e);
  for (SKIP = 0; SKIP < 2000; SKIP++) { /* one wrong bit in any of the reads that count the tries: nine are not ten */
    NOISE_AT = SKIP % (2 * SLOTS / BLOCK + 20);
    start();
    CHECK(kv_tries_left() == 1 && kv_has_keys(), "read %d: %d tries left", SKIP, kv_tries_left());
  }
  NOISE_AT = -1;
  printf("ok   %s\n", DOING);

  DOING = "a part of the log that can't be read";
  for (int slot = 0; slot < SLOTS; slot += 37) { /* that slot counts as a try, and its neighbours don't */
    with_pin(PIN_A);
    kv_try("000000", &e);
    HOLE = (F[0] == 0xff ? KV_SECTOR : 0) + LOG + slot * 8;
    start();
    CHECK(kv_tries_left() == KV_TRIES - (slot ? 2 : 1), "slot %d: %d tries left", slot, kv_tries_left());
    HOLE = -1;
    start();
    /* near the end it looks full and moves to the other sector, with the try it counted */
    CHECK(kv_tries_left() == KV_TRIES - (slot > SLOTS - SPARE ? 2 : 1) && unlock(PIN_A), "slot %d: and none is lost", slot);
  }
  printf("ok   %s\n", DOING);

  /* "it can't be read" is not "there is none" */
  uint8_t was[SIZE];
  DOING = "old settings that can't be read";
  fresh();
  OLD[0] = 0xA5, memcpy(OLD + 1, WORDS32.b, 32);
  O_BLIND = true;
  for (int i = 0; i < 3; i++) CHECK(!kv_begin(&PORT) && !kv_has_keys() && OLD[0] == 0xA5 && blank(0) && blank(1), "it opens nothing and changes nothing");
  O_BLIND = false;
  start();
  CHECK(kv_read(&e) && is(&e, &WORDS32) && OLD[0] == 0xff, "and they move in once it can");
  O_BLIND = true;
  start();
  CHECK(kv_read(&e) && is(&e, &WORDS32), "what is in the vault doesn't depend on them");
  O_BLIND = false;
  printf("ok   %s\n", DOING);

  DOING = "a record that is damaged";
  for (int bit = 0; bit < (int)sizeof(record) * 8; bit++)
    for (int bare = 0; bare < 2; bare++) {
      fresh();
      start();
      kv_save(&KEYS, true);
      if (!bare) kv_set_pin(&KEYS, PIN_A, 1);
      int s = load(0, &(record){0}) ? 0 : 1;
      F[s * KV_SECTOR + bit / 8] ^= (uint8_t)(1 << bit % 8);
      memcpy(was, F, SIZE);
      CHECK(!kv_begin(&PORT) && !kv_has_keys() && !memcmp(was, F, SIZE), "bit %d: it opens nothing and clears nothing", bit);
      F[s * KV_SECTOR + bit / 8] ^= (uint8_t)(1 << bit % 8);
      start();
      CHECK(bare ? kv_read(&e) && is(&e, &KEYS) : unlock(PIN_A), "bit %d: and it opens when it reads right again", bit);
      if (bit % 37) continue;
      memcpy(F, was, SIZE); /* the person has the words, and types them */
      kv_begin(&PORT);
      CHECK(kv_save(&OTHER, true) && kv_read(&e) && is(&e, &OTHER) && blank(s ? 0 : 1) + blank(s) == 1, "bit %d: typed words take its place, and nothing of it stays", bit);
      start();
      CHECK(kv_read(&e) && is(&e, &OTHER), "bit %d: also after a restart", bit);
    }
  printf("ok   %s\n", DOING);

  DOING = "a log that can't be read";
  with_pin(PIN_A);
  kv_try("000000", &e);
  DEAD_FROM = (F[0] == 0xff ? KV_SECTOR : 0) + LOG;
  memcpy(was, F, SIZE);
  CHECK(!kv_begin(&PORT) && !kv_has_keys() && !memcmp(was, F, SIZE), "a wipe needs ten tries that are really there");
  DEAD_FROM = -1;
  start();
  CHECK(kv_tries_left() == KV_TRIES - 1, "and none is forgotten");
  DEAD_FROM = (F[0] == 0xff ? KV_SECTOR : 0) + LOG; /* it stops answering while it runs */
  memcpy(was, F, SIZE);
  CHECK(kv_try("000000", &e) == KV_FLASH && kv_try("000000", &e) == KV_FLASH && kv_has_keys(), "nor may a try end in one");
  DEAD_FROM = -1;
  start();
  CHECK(kv_tries_left() < KV_TRIES - 1 && kv_tries_left() > 0 && unlock(PIN_A), "those tries count");
  DEAD_FROM = (F[0] == 0xff ? KV_SECTOR : 0) + 0x100; /* the marks: were the words checked, is this the last copy */
  memcpy(was, F, SIZE);
  CHECK(!kv_begin(&PORT) && !kv_has_keys() && !memcmp(was, F, SIZE), "marks that can't be read: nothing is taken for a no");
  DEAD_FROM = -1;
  printf("ok   %s\n", DOING);

  /* the tenth wrong try, when something left a dump since the start */
  with_pin(PIN_A);
  DOING = "a dump left before the wipe";
  for (int i = 1; i < KV_TRIES; i++) kv_try("000000", &e);
  memcpy(DUMP + 9, KEYS.b, 40);
  CHECK(kv_try("000000", &e) == KV_WIPED && DUMP[9] == 0xff && DUMP[48] == 0xff, "the wipe clears it too, without waiting for the next start");
  printf("ok   %s\n", DOING);

  without_words();
  damaged_counter();
  printf("\n%s: %d checks\n", FAILED ? "FAIL" : "PASS", CHECKS);
  return FAILED != 0;
}

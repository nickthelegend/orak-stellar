/* What the code leaves in memory when it is done with a secret. A compiler may drop a memset() on memory that nobody reads
 * again, and Android's did. So this builds the Android app's core (phone.c around the firmware's oa.c) with the app's own
 * optimizer, runs each job that touches a secret on a stack of its own, and then looks through that whole stack, and through
 * the memory it gave back, for pieces of the 24 words, the seed and the keys: 8 bytes in a row are enough, as they are or as
 * the hashes turn them round.
 *   make -C firmware/test leftovers
 * The wallet here is made up. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include <stddef.h>
void arc4random_buf(void *b, size_t n); /* leftovers_heap.c: an older Linux has none */
#include "phone.c"
#include "../orak_stellar/src/fndsa/inner.h"
#include <pthread.h>
#include <stdio.h>
#include <sys/mman.h>

#define STACK (2u << 20)
#define PAINT 0xA7
static int PASSED, FAILED;
static uint8_t *AREA;

/* leftovers_heap.c: every byte that was asked for, given back or not */
extern uint8_t HEAP[];
extern size_t HEAP_N;

/* ---- the pieces to look for */
typedef struct { uint8_t b[8]; const char *of; } piece;
static piece PIECES[120000];
static size_t N_PIECES;
static int by_bytes(const void *a, const void *b) { return memcmp(a, b, 8); }
static void add(const uint8_t *b, const char *of) {
  piece *p = &PIECES[N_PIECES++];
  memcpy(p->b, b, 8);
  p->of = of;
}
static void secret(const char *of, const void *data, size_t n) {
  const uint8_t *s = (const uint8_t *)data;
  static const uint8_t PAD[3] = {0, 0x36, 0x5c}; /* as it is, and as HMAC's inner and outer key */
  for (size_t i = 0; i + 8 <= n; i++)
    for (int k = 0; k < 3; k++) {
      uint8_t as_is[8], by8[8], by4[8]; /* SHA-512 reads words of 8 bytes, SHA-256 of 4, the highest byte first */
      for (int j = 0; j < 8; j++) as_is[j] = s[i + j] ^ PAD[k];
      for (int j = 0; j < 8; j++) by8[j] = as_is[7 - j], by4[j] = as_is[(j & 4) + 3 - (j & 3)];
      add(as_is, of);
      if (i % 8 == 0) add(by8, of);
      if (i % 4 == 0) add(by4, of);
    }
}

/* ---- one job on a painted stack */
static uint8_t ENT[32], ED[OP_ED], PQ[OP_PQ], BACK[32];
static uint16_t WORDS[OP_WORDS];
static bool DID;
/* The job runs 64 KB further down, so what a thread does at its end can't cover what the job left. */
static volatile size_t DEEP = 64 << 10; /* volatile: else the compiler sees that nobody uses it */
static void *on_it(void *fn) {
  volatile uint8_t *room = (volatile uint8_t *)__builtin_alloca(DEEP);
  room[0] = PAINT;
  ((void (*)(void))fn)();
  return room[0] == PAINT ? NULL : fn;
}
static const char *SEEN[16];
static int N_SEEN;
static size_t pieces_in(const uint8_t *from, const uint8_t *to) {
  size_t found = 0;
  for (; from + 8 <= to; from++) {
    const piece *p = (const piece *)bsearch(from, PIECES, N_PIECES, sizeof *PIECES, by_bytes);
    if (!p) continue;
    found++;
    int k = 0;
    while (k < N_SEEN && SEEN[k] != p->of) k++;
    if (k == N_SEEN && N_SEEN < 16) SEEN[N_SEEN++] = p->of;
  }
  return found;
}
static size_t look(const char *what, void (*job)(void)) {
  size_t heap = HEAP_N;
  memset(AREA, PAINT, STACK);
  pthread_attr_t at;
  pthread_t t;
  DID = false;
  if (pthread_attr_init(&at) || pthread_attr_setstack(&at, AREA, STACK) || pthread_create(&t, &at, on_it, (void *)job) || pthread_join(t, NULL)) {
    puts("FAIL  no thread with a stack of its own");
    exit(1);
  }
  size_t used = 0;
  while (used < STACK && AREA[used] == PAINT) used++;
  used = STACK - used; /* with the 64 KB above it */
  N_SEEN = 0;
  size_t stack = pieces_in(AREA + STACK - used, AREA + STACK), given_back = pieces_in(HEAP + heap, HEAP + HEAP_N);
  if (!what) return stack;
  bool ok = DID && !stack && !given_back;
  ok ? PASSED++ : FAILED++;
  printf("%s  %s: %s (%zu KB of stack, %zu KB given back)", ok ? "ok  " : "FAIL", what,
         !DID ? "it didn't work" : ok ? "nothing left" : !stack ? "secrets in what was given back" : given_back ? "secrets in both" : "secrets on the stack",
         used / 1024 - 64, (HEAP_N - heap) / 1024);
  for (int k = 0; k < N_SEEN; k++) printf("%s%s", k ? ", " : " <- ", SEEN[k]);
  puts("");
  return stack + given_back;
}

static void job_public(void) { DID = op_public_of(ENT, ED, PQ); }
static void job_words(void) { op_words_of(ENT, WORDS), DID = true; }
static void job_back(void) { DID = op_entropy_of(WORDS, BACK); }
/* the 24 words alone, the way every Orak goes from them to its two keys */
static void job_derive(void) {
  static uint8_t ed[32], pub[32], xi[32], fx[32];
  derive_from_entropy(ENT, ed, pub, xi, fx);
  DID = !memcmp(pub, ED, 32);
}
/* what op_sign() does between the finger and the answer */
static void job_signature(void) {
  uint8_t pub[OP_ED];
  derive_from_entropy(ENT, ED_SECRET, pub, XI, FX);
  job_sign();
  DID = JOB_RC == 0;
  kv_zero(ED_SECRET, sizeof ED_SECRET);
  kv_zero(XI, sizeof XI);
  kv_zero(FX, sizeof FX);
}
static void job_falcon(void) { FALCON = true, job_signature(), FALCON = false; }
static void job_falcon_public(void) {
  uint8_t pub[OP_ED];
  derive_from_entropy(ENT, ED_SECRET, pub, XI, FX);
  job_falcon_pk();
  DID = JOB_RC == 0;
  kv_zero(ED_SECRET, sizeof ED_SECRET);
  kv_zero(XI, sizeof XI);
  kv_zero(FX, sizeof FX);
}
/* f, g and F, the way the signer works with them: one byte each */
static void secret_falcon(const uint8_t fx[32]) {
  static uint8_t fsk[FNDSA_SIGN_KEY_SIZE(9)], fpk[OK_FALCON_PK], tmp[59 * 512 + 31];
  static int8_t f[3][512];
  if (!fndsa_keygen_seeded_temp(9, fx, 32, fsk, fpk, tmp, sizeof tmp)) exit(puts("FAIL  no Falcon key"));
  secret("the Falcon key", fsk + 1, sizeof fsk - 1);
  const uint8_t *at = fsk + 1;
  for (int k = 0; k < 3; k++) {
    at += fndsa_trim_i8_decode(9, at, f[k], k < 2 ? 6 : 8);
    secret("the Falcon key's small numbers", f[k], 512);
  }
}
/* the test itself: a job that forgets to clean up has to be seen */
static void job_careless(void) {
  uint8_t copy[32];
  memcpy(copy, ENT, 32);
  __asm__ __volatile__("" : : "r"(copy) : "memory");
  DID = true;
}

int main(void) {
  AREA = (uint8_t *)mmap(NULL, STACK, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANON, -1, 0);
  if (AREA == MAP_FAILED) return puts("FAIL  no memory"), 1;
  op_start();
  if (!PQ_SIG) PQ_SIG = (uint8_t *)malloc(OA_MLDSA_SIG); /* else the first request does this */
  for (int i = 0; i < 32; i++) ENT[i] = (uint8_t)(i * 73 + 41);
  /* every step's secret, worked out here once */
  static uint8_t seed[64], ed[32], xi[32], fx[32], chain[32], key[64], sk[OA_MLDSA_SK];
  static char words[24 * 9];
  op_words_of(ENT, WORDS);
  for (int i = 0; i < 24; i++) strcat(strcat(words, i ? " " : ""), op_word(WORDS[i]));
  gk_sha512_once((const uint8_t *)words, strlen(words), key);
  bip39_seed(WORDS, 24, "", seed);
  ok_derive(seed, ed, xi);
  ok_derive_falcon(seed, fx);
  static const uint32_t PATH[3] = {44 | BIP32_H, 148 | BIP32_H, 0 | BIP32_H};
  secret("the 32 bytes behind the words", ENT, 32);
  secret("the words", words, strlen(words));
  secret("the words' numbers", WORDS, sizeof WORDS);
  secret("the words' hash", key, 64);
  secret("the seed", seed, 64);
  for (int depth = 0; depth <= 3; depth++) {
    static uint8_t k[32];
    slip10_ed25519(seed, 64, PATH, depth, k, chain);
    secret(depth == 3 ? "the ed25519 key" : "a key above the ed25519 key", k, 32);
    secret("a chain code", chain, 32);
  }
  secret("the ML-DSA seed", xi, 32);
  if (orak_mldsa_keypair_internal(PQ, sk, xi)) return puts("FAIL  no key"), 1;
  secret("the ML-DSA key", sk + 32, 32); /* K. rho before it and tr after it are public or made from what is */
  secret("the ML-DSA key", sk + 128, 128 * 11); /* s1 and s2 */
  secret("the Falcon seed", fx, 32);
  secret_falcon(fx);
  qsort(PIECES, N_PIECES, sizeof *PIECES, by_bytes);

  look("the public keys from the 32 bytes", job_public);
  look("the two keys from the words", job_derive);
  look("one signature with both keys", job_signature);
  look("one signature with ed25519 and Falcon-512", job_falcon);
  look("the Falcon public key", job_falcon_public);
  look("the words from the 32 bytes", job_words);
  look("the 32 bytes from the words", job_back);
  if (!look(NULL, job_careless)) return puts("FAIL  a job that leaves its secret behind wasn't noticed: this test sees nothing"), 1;
  printf("%d of %d jobs leave no secret in memory\n", PASSED, PASSED + FAILED);
  return FAILED != 0;
}

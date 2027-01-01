/* See falcon.h. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "falcon.h"
#include "hash.h"
#include "../fndsa/fndsa.h"
#include <stdlib.h>
#include <string.h>

#define LOGN 9
#define ROUND3 "\xFF" /* c-fn-dsa's name for the original Falcon hash */
#define TMP (59 * 512 + 31)
#define DOM (sizeof OK_FALCON_DOMAIN - 1)
_Static_assert(OK_FALCON_PK == FNDSA_VRFY_KEY_SIZE(LOGN) && OK_FALCON_SIG == FNDSA_SIGNATURE_SIZE(LOGN), "Falcon-512");

typedef struct {
  uint8_t sk[FNDSA_SIGN_KEY_SIZE(LOGN)], pk[OK_FALCON_PK], tmp[TMP];
} work;

/* c-fn-dsa leaves pieces of the key on the stack it used (under 3 KB). This goes over the same place. */
static __attribute__((noinline)) void clean_stack(void) {
  uint8_t room[4096];
  orak_gone(room, sizeof room);
}
static void done(work *w) {
  clean_stack();
  orak_gone(w, sizeof *w);
  free(w);
}

bool ok_falcon_public(const uint8_t seed[32], uint8_t pk[OK_FALCON_PK]) {
  work *w = (work *)malloc(sizeof *w);
  if (!w) return false;
  bool ok = fndsa_keygen_seeded_temp(LOGN, seed, 32, w->sk, w->pk, w->tmp, TMP) != 0;
  if (ok) memcpy(pk, w->pk, OK_FALCON_PK);
  done(w);
  return ok;
}

bool ok_falcon_sign(const uint8_t seed[32], const uint8_t payload[32], const uint8_t rnd[OK_FALCON_RND], uint8_t sig[OK_FALCON_SIG]) {
  uint8_t m[DOM + 32];
  work *w = (work *)malloc(sizeof *w);
  if (!w) return false;
  memcpy(m, OK_FALCON_DOMAIN, DOM);
  memcpy(m + DOM, payload, 32);
  bool ok = fndsa_keygen_seeded_temp(LOGN, seed, 32, w->sk, w->pk, w->tmp, TMP) &&
            fndsa_sign_seeded_temp(w->sk, sizeof w->sk, "", 0, ROUND3, m, sizeof m, rnd, OK_FALCON_RND, sig, OK_FALCON_SIG, w->tmp, TMP) == OK_FALCON_SIG &&
            /* check our own work before it leaves the device */
            fndsa_verify_temp(sig, OK_FALCON_SIG, w->pk, OK_FALCON_PK, "", 0, ROUND3, m, sizeof m, w->tmp, TMP);
  done(w);
  return ok;
}

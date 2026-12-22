/* Orak Stellar device logic: see oa.h. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "oa.h"
#include "../core/bip39.h"
#include "../core/ed.h"
#include "../core/hash.h"
#include "../core/keys.h"
#include "../../vendor/mldsa/mldsa_native.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#if MLD_CONFIG_PARAMETER_SET != 65
#error "Orak Stellar signs with ML-DSA-65"
#endif

/* Filled by mldsa-native's FINISH hook (orak_mldsa_config.h): the 0-based rejection-sampling attempt. */
volatile uint16_t orak_mldsa_last_attempt;

static const oa_hal *H;
static int SCREEN = OA_SCR_BOOT;

/* ---- keys (the ed25519 secret and xi stay in RAM; sk is made inside each job and wiped) */
static bool HAVE_KEYS;
static uint8_t ED_SECRET[32], ED_PUB[32], XI[32];
static uint8_t *PQ_PK; /* heap, once computed */
static char ADDR[72], FP[12];

/* ---- a candidate key set (restore / new words) waiting for the hold */
static bool CAND;
static uint8_t C_ENT[32], C_ED_SECRET[32], C_ED_PUB[32], C_XI[32];
static uint8_t *C_PQ_PK;
static char C_ADDR[72], C_FP[12];
static uint16_t WORDS[24];
static bool SHOW_WORDS;
static bool CAND_IS_NEW;
static wi_state IN; /* the words being typed */

/* ---- the request on screen */
static char REQ_ID[40];
static uint8_t PRE[OA_MAX_PREIMAGE];
static size_t PRE_N;
static uint8_t PAYLOAD[32];
static sx_auth AUTH;
static sx_review REVIEW;
static oa_claim CLAIM;
static bool MISMATCH;
static char MISMATCH_WHY[96];
static char REFUSAL[96];

/* ---- the big job */
enum { JOB_NONE, JOB_PK, JOB_CAND_PK, JOB_SIGN };
static volatile int JOB;
static volatile bool JOB_DONE;
static int JOB_RC;
static uint8_t ED_SIG[64];
static uint8_t *PQ_SIG;
static uint32_t SIGN_MS, JOB_T0;
static int ATTEMPTS;
static bool DETERMINISTIC;

static char OUT[6400];

/* ------------------------------------------------------------------ small helpers */
static const char B64[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

static size_t b64_enc(const uint8_t *in, size_t n, char *out) {
  size_t o = 0;
  for (size_t i = 0; i < n; i += 3) {
    uint32_t v = (uint32_t)in[i] << 16 | (i + 1 < n ? (uint32_t)in[i + 1] << 8 : 0) | (i + 2 < n ? in[i + 2] : 0);
    out[o++] = B64[v >> 18 & 63];
    out[o++] = B64[v >> 12 & 63];
    out[o++] = i + 1 < n ? B64[v >> 6 & 63] : '=';
    out[o++] = i + 2 < n ? B64[v & 63] : '=';
  }
  out[o] = 0;
  return o;
}

static int b64_val(char c) {
  const char *p = c ? strchr(B64, c) : NULL;
  return p ? (int)(p - B64) : -1;
}

/* -1 on a bad character or overflow */
static long b64_dec(const char *s, uint8_t *out, size_t cap) {
  size_t n = strlen(s), o = 0;
  if (n % 4) return -1;
  for (size_t i = 0; i < n; i += 4) {
    int v[4];
    for (int k = 0; k < 4; k++) v[k] = s[i + k] == '=' ? 0 : b64_val(s[i + k]);
    if (v[0] < 0 || v[1] < 0 || v[2] < 0 || v[3] < 0) return -1;
    uint32_t x = (uint32_t)v[0] << 18 | (uint32_t)v[1] << 12 | (uint32_t)v[2] << 6 | (uint32_t)v[3];
    int bytes = s[i + 2] == '=' ? 1 : s[i + 3] == '=' ? 2 : 3;
    if (o + (size_t)bytes > cap) return -1;
    out[o++] = (uint8_t)(x >> 16);
    if (bytes > 1) out[o++] = (uint8_t)(x >> 8);
    if (bytes > 2) out[o++] = (uint8_t)x;
  }
  return (long)o;
}

static void hex(const uint8_t *b, size_t n, char *out) {
  static const char D[] = "0123456789abcdef";
  for (size_t i = 0; i < n; i++) {
    out[2 * i] = D[b[i] >> 4];
    out[2 * i + 1] = D[b[i] & 15];
  }
  out[2 * n] = 0;
}

/* The value of "key" in a flat JSON object: a string (no escapes) or a bare number. */
static bool jget(const char *line, const char *key, char *out, size_t cap) {
  char pat[48];
  snprintf(pat, sizeof pat, "\"%s\":", key);
  const char *p = strstr(line, pat);
  if (!p) return false;
  p += strlen(pat);
  while (*p == ' ') p++;
  size_t n = 0;
  if (*p == '"') {
    p++;
    while (p[n] && p[n] != '"') {
      if (p[n] == '\\') return false;
      n++;
    }
    if (p[n] != '"') return false;
  } else {
    while (p[n] && p[n] != ',' && p[n] != '}' && p[n] != ' ') n++;
  }
  if (n + 1 > cap) return false;
  memcpy(out, p, n);
  out[n] = 0;
  return true;
}

static void send_error(const char *id, const char *why) {
  snprintf(OUT, sizeof OUT, "{\"t\":\"error\",\"id\":\"%s\",\"error\":\"%s\"}", id ? id : "", why);
  H->send(OUT);
}

static void set_screen(int s) {
  SCREEN = s;
  if (H->screen) H->screen(s);
}

static void fingerprint(const uint8_t *pk, char out[12]) {
  uint8_t h[32];
  orak_sha256_once(pk, OA_MLDSA_PK, h);
  snprintf(out, 12, "#%02x%02x%02x%02x", h[0], h[1], h[2], h[3]);
}

static void address_of(const uint8_t pub[32], char out[72]) {
  sx_addr a = {SX_ADDR_ACCOUNT, {0}, 0};
  memcpy(a.key, pub, 32);
  sx_strkey(&a, out);
}

/* words -> seed -> both keys (the ed25519 half right away; xi for the ML-DSA job) */
static void derive_from_entropy(const uint8_t ent[32], uint8_t ed_secret[32], uint8_t ed_pub[32], uint8_t xi[32]) {
  uint16_t idx[24];
  uint8_t seed[64];
  bip39_from_entropy(ent, 32, idx);
  bip39_seed(idx, 24, "", seed);
  ok_derive(seed, ed_secret, xi);
  ok_ed_pub(ed_secret, ed_pub);
  memset(seed, 0, sizeof seed);
  memset(idx, 0, sizeof idx);
}

/* ------------------------------------------------------------------ the big job */
static void job_keygen(uint8_t *pk_out, const uint8_t xi[32]) {
  uint8_t *sk = (uint8_t *)malloc(OA_MLDSA_SK);
  if (!sk) {
    JOB_RC = -2;
    return;
  }
  JOB_RC = orak_mldsa_keypair_internal(pk_out, sk, xi);
  memset(sk, 0, OA_MLDSA_SK);
  free(sk);
}

static void job_sign(void) {
  uint8_t *pk = (uint8_t *)malloc(OA_MLDSA_PK);
  uint8_t *sk = (uint8_t *)malloc(OA_MLDSA_SK);
  if (!pk || !sk || !PQ_SIG) {
    JOB_RC = -2;
    goto out;
  }
  /* ed25519 over "orak-stellar/v1" || payload */
  {
    uint8_t m[sizeof OA_CONTEXT - 1 + 32];
    memcpy(m, OA_CONTEXT, sizeof OA_CONTEXT - 1);
    memcpy(m + sizeof OA_CONTEXT - 1, PAYLOAD, 32);
    ok_ed_sign(ED_SECRET, ED_PUB, m, sizeof m, ED_SIG);
  }
  /* ML-DSA-65, pure FIPS 204 with context: M' = 0 || |ctx| || ctx || payload, hedged (rnd from the RNG) */
  JOB_RC = orak_mldsa_keypair_internal(pk, sk, XI);
  if (JOB_RC != 0) goto out;
  {
    uint8_t pre[MLD_DOMAIN_SEPARATION_MAX_BYTES], rnd[MLDSA_RNDBYTES];
    size_t prelen = orak_mldsa_prepare_domain_separation_prefix(pre, NULL, 0, (const uint8_t *)OA_CONTEXT,
                                                                 sizeof OA_CONTEXT - 1, MLD_PREHASH_NONE);
    if (DETERMINISTIC) memset(rnd, 0, sizeof rnd);
    else H->rng(rnd, sizeof rnd);
    JOB_RC = prelen ? orak_mldsa_signature_internal(PQ_SIG, PAYLOAD, 32, pre, prelen, rnd, sk, 0) : -100;
    ATTEMPTS = (int)orak_mldsa_last_attempt + 1;
    /* check our own work before it leaves the device */
    if (JOB_RC == 0)
      JOB_RC = orak_mldsa_verify(PQ_SIG, PAYLOAD, 32, (const uint8_t *)OA_CONTEXT, sizeof OA_CONTEXT - 1, pk);
  }
out:
  if (sk) {
    memset(sk, 0, OA_MLDSA_SK);
    free(sk);
  }
  free(pk);
}

static void job_entry(void *arg) {
  (void)arg;
  switch (JOB) {
    case JOB_PK: job_keygen(PQ_PK, XI); break;
    case JOB_CAND_PK: job_keygen(C_PQ_PK, C_XI); break;
    case JOB_SIGN: job_sign(); break;
    default: break;
  }
  JOB_DONE = true;
}

static bool start_job(int kind) {
  if (JOB != JOB_NONE) return false;
  JOB = kind;
  JOB_DONE = false;
  JOB_RC = 0;
  JOB_T0 = H->now_ms();
  if (!H->big_job(job_entry, NULL)) {
    JOB = JOB_NONE;
    return false;
  }
  return true;
}

/* ------------------------------------------------------------------ replies */
static void send_hello(void) {
  snprintf(OUT, sizeof OUT,
           "{\"t\":\"hello\",\"fw\":\"orak-stellar " OA_FW_VERSION "\",\"edition\":\"Stellar\",\"signer\":\"%s\","
           "\"board\":\"%s\",\"has_keys\":%s,\"address\":\"%s\",\"pq_fp\":\"%s\",\"context\":\"" OA_CONTEXT "\","
           "\"pq\":\"ML-DSA-65\",\"screen\":%d}",
           H->signer, H->board, HAVE_KEYS ? "true" : "false", HAVE_KEYS ? ADDR : "", HAVE_KEYS && PQ_PK ? FP : "",
           SCREEN);
  H->send(OUT);
}

static void send_keys(void) {
  if (!HAVE_KEYS || !PQ_PK) {
    send_error("", HAVE_KEYS ? "keys still loading" : "no keys: set up or restore this Orak first");
    return;
  }
  char edhex[65];
  hex(ED_PUB, 32, edhex);
  int n = snprintf(OUT, sizeof OUT, "{\"t\":\"keys\",\"address\":\"%s\",\"ed\":\"%s\",\"pq_fp\":\"%s\",\"pq\":\"",
                   ADDR, edhex, FP);
  n += (int)b64_enc(PQ_PK, OA_MLDSA_PK, OUT + n);
  snprintf(OUT + n, sizeof OUT - (size_t)n, "\"}");
  H->send(OUT);
}

/* ------------------------------------------------------------------ requests */
static bool amounts_equal(const char *a, const char *b) {
  /* "12.5" vs "12.50" vs "12.5000000" */
  char x[48], y[48];
  snprintf(x, sizeof x, "%s", a);
  snprintf(y, sizeof y, "%s", b);
  for (char *s = x; s; s = (s == x ? y : NULL)) {
    if (strchr(s, '.')) {
      size_t n = strlen(s);
      while (n && s[n - 1] == '0') s[--n] = 0;
      if (n && s[n - 1] == '.') s[--n] = 0;
    }
  }
  return strcmp(x, y) == 0;
}

static void refuse(const char *why) {
  snprintf(REFUSAL, sizeof REFUSAL, "%s", why);
  snprintf(OUT, sizeof OUT, "{\"t\":\"refused\",\"id\":\"%s\",\"reason\":\"%s\"}", REQ_ID, why);
  H->send(OUT);
  set_screen(OA_SCR_REFUSED);
}

/* a person is in the middle of something here: nothing the laptop sends may change the screen under their finger */
static bool busy(void) {
  return SCREEN == OA_SCR_REVIEW || SCREEN == OA_SCR_SIGNING || SCREEN == OA_SCR_RESTORE || SCREEN == OA_SCR_WORDS || SCREEN == OA_SCR_ENTRY;
}

static void handle_sign(const char *line) {
  static char b64[OA_MAX_PREIMAGE * 4 / 3 + 8];
  if (!jget(line, "id", REQ_ID, sizeof REQ_ID)) snprintf(REQ_ID, sizeof REQ_ID, "r");
  if (busy()) {
    send_error(REQ_ID, "busy: another request is on the screen");
    return;
  }
  if (!HAVE_KEYS || !PQ_PK) {
    send_error(REQ_ID, "no keys: set up or restore this Orak first");
    return;
  }
  if (!jget(line, "preimage", b64, sizeof b64)) {
    refuse("no preimage, or it is too long");
    return;
  }
  long n = b64_dec(b64, PRE, sizeof PRE);
  if (n <= 0) {
    refuse("preimage is not base64");
    return;
  }
  PRE_N = (size_t)n;
  char err[64];
  if (!sx_parse_auth(PRE, PRE_N, &AUTH, err, sizeof err)) {
    char why[96];
    snprintf(why, sizeof why, "can't read the bytes: %s", err);
    refuse(why);
    return;
  }
  sx_review_build(&AUTH, &REVIEW);
  orak_sha256_once(PRE, PRE_N, PAYLOAD);

  memset(&CLAIM, 0, sizeof CLAIM);
  CLAIM.present = jget(line, "claim_to", CLAIM.to, sizeof CLAIM.to);
  jget(line, "claim_amount", CLAIM.amount, sizeof CLAIM.amount);
  jget(line, "claim_label", CLAIM.label, sizeof CLAIM.label);
  MISMATCH = false;
  MISMATCH_WHY[0] = 0;
  if (CLAIM.present) {
    if (REVIEW.action != SX_ACT_SEND) {
      MISMATCH = true;
      snprintf(MISMATCH_WHY, sizeof MISMATCH_WHY, "The laptop showed a payment. The bytes are not one.");
    } else if (strcmp(CLAIM.to, REVIEW.to) != 0) {
      MISMATCH = true;
      snprintf(MISMATCH_WHY, sizeof MISMATCH_WHY, "The laptop showed another address.");
    } else if (CLAIM.amount[0] && !amounts_equal(CLAIM.amount, REVIEW.amount)) {
      MISMATCH = true;
      snprintf(MISMATCH_WHY, sizeof MISMATCH_WHY, "The laptop showed %s, the bytes say %s.", CLAIM.amount,
               REVIEW.amount);
    }
  }
  set_screen(OA_SCR_REVIEW);
  snprintf(OUT, sizeof OUT,
           "{\"t\":\"review\",\"id\":\"%s\",\"title\":\"%s\",\"to\":\"%s\",\"amount\":\"%s\",\"asset\":\"%s\","
           "\"network\":\"%s\",\"mismatch\":%s,\"payload\":\"",
           REQ_ID, REVIEW.title, REVIEW.to, REVIEW.amount, REVIEW.asset, REVIEW.network, MISMATCH ? "true" : "false");
  size_t o = strlen(OUT);
  hex(PAYLOAD, 32, OUT + o);
  strcat(OUT, "\"}");
  H->send(OUT);
}

static bool words_to_entropy(const char *s, uint8_t ent[32]) {
  char w[16];
  int nw = 0;
  uint16_t idx[24];
  while (*s) {
    while (*s == ' ') s++;
    if (!*s) break;
    size_t n = 0;
    while (s[n] && s[n] != ' ') n++;
    if (n >= sizeof w || nw >= 24) return false;
    memcpy(w, s, n);
    w[n] = 0;
    int i = bip39_find(w);
    if (i < 0) return false;
    idx[nw++] = (uint16_t)i;
    s += n;
  }
  bool ok = nw == 24 && bip39_to_entropy(idx, 24, ent) == 32;
  memset(idx, 0, sizeof idx);
  memset(w, 0, sizeof w);
  return ok;
}

static void begin_candidate(bool is_new) {
  derive_from_entropy(C_ENT, C_ED_SECRET, C_ED_PUB, C_XI);
  address_of(C_ED_PUB, C_ADDR);
  if (!C_PQ_PK) C_PQ_PK = (uint8_t *)malloc(OA_MLDSA_PK);
  CAND = true;
  CAND_IS_NEW = is_new;
  C_FP[0] = 0;
  if (!C_PQ_PK || !start_job(JOB_CAND_PK)) {
    CAND = false;
    send_error("", "out of memory for the new key");
    return;
  }
  set_screen(is_new ? OA_SCR_WORDS : OA_SCR_RESTORE);
}

/* ---- typing the 24 words here */
bool oa_enter_words(void) {
  if (busy() || SCREEN == OA_SCR_BOOT) return false;
  wi_start(&IN);
  set_screen(OA_SCR_ENTRY);
  return true;
}
static void entry_did(int what) {
  if (what == WI_LEAVE) {
    wi_wipe(&IN);
    H->send("{\"t\":\"error\",\"error\":\"cancelled on the device\"}");
    set_screen(HAVE_KEYS ? OA_SCR_HOME : OA_SCR_NOKEYS);
    return;
  }
  if (what == WI_FULL) {
    if (bip39_to_entropy(IN.word, WI_WORDS, C_ENT) == 32) {
      wi_wipe(&IN);
      SHOW_WORDS = false;
      begin_candidate(false);
      return;
    }
    memset(C_ENT, 0, 32);
    wi_wrong(&IN);
  }
  if (what != WI_NOTHING && H->screen) H->screen(SCREEN);
}
void oa_entry_key(char k) {
  if (SCREEN == OA_SCR_ENTRY) entry_did(wi_key(&IN, k));
}
void oa_entry_take(int i) {
  if (SCREEN == OA_SCR_ENTRY) entry_did(wi_take(&IN, i));
}
void oa_entry_edit(int i) {
  if (SCREEN == OA_SCR_ENTRY) entry_did(wi_edit(&IN, i));
}

static void handle_restore(const char *line) {
  if (busy()) {
    send_error("", "busy: another request is on the screen");
    return;
  }
  if (!strstr(line, "\"words\"")) {
    if (!oa_enter_words()) send_error("", "busy: still starting");
    return;
  }
  if (!H->words_from_laptop) {
    send_error("", "type the words on the Orak: it takes none from the laptop");
    return;
  }
  char *words = (char *)malloc(400);
  if (!words) {
    send_error("", "out of memory");
    return;
  }
  bool ok = jget(line, "words", words, 400) && words_to_entropy(words, C_ENT);
  memset(words, 0, 400);
  free(words);
  if (!ok) {
    send_error("", "those aren't 24 valid backup words (word list or checksum)");
    return;
  }
  SHOW_WORDS = false;
  begin_candidate(false);
}

static void handle_new_keys(void) {
  if (busy()) {
    send_error("", "busy: another request is on the screen");
    return;
  }
  H->rng(C_ENT, 32);
  bip39_from_entropy(C_ENT, 32, WORDS);
  SHOW_WORDS = true;
  begin_candidate(true);
}

void oa_line(const char *line) {
  char t[24];
  if (!jget(line, "t", t, sizeof t)) return; /* not for us (boot noise, blank lines) */
  if (!strcmp(t, "hello")) send_hello();
  else if (!strcmp(t, "keys")) send_keys();
  else if (!strcmp(t, "sign")) handle_sign(line);
  else if (!strcmp(t, "restore")) handle_restore(line);
  else if (!strcmp(t, "new_keys")) handle_new_keys();
  else if (!strcmp(t, "screen")) {
    static const char *NAMES[] = {"boot", "home", "review", "signing", "signed", "rejected", "refused", "restore",
                                  "words", "no_keys", "entry"};
    snprintf(OUT, sizeof OUT, "{\"t\":\"screen\",\"screen\":\"%s\"}", NAMES[SCREEN]);
    H->send(OUT);
  } else if (!strcmp(t, "touch")) {
    /* handled by the board glue in QEMU builds; a real device ignores it */
  } else send_error("", "unknown request");
}

/* ------------------------------------------------------------------ approve / reject */
void oa_approve(void) {
  if (SCREEN == OA_SCR_REVIEW) {
    if (MISMATCH) return; /* only Reject is offered */
    if (!PQ_SIG) PQ_SIG = (uint8_t *)malloc(OA_MLDSA_SIG);
    if (!start_job(JOB_SIGN)) {
      refuse("busy: could not start the signing job");
      return;
    }
    set_screen(OA_SCR_SIGNING);
  } else if ((SCREEN == OA_SCR_RESTORE || SCREEN == OA_SCR_WORDS) && CAND && C_FP[0]) {
    H->save_entropy(C_ENT);
    memcpy(ED_SECRET, C_ED_SECRET, 32);
    memcpy(ED_PUB, C_ED_PUB, 32);
    memcpy(XI, C_XI, 32);
    if (!PQ_PK) PQ_PK = (uint8_t *)malloc(OA_MLDSA_PK);
    if (PQ_PK) memcpy(PQ_PK, C_PQ_PK, OA_MLDSA_PK);
    memcpy(ADDR, C_ADDR, sizeof ADDR);
    memcpy(FP, C_FP, sizeof FP);
    HAVE_KEYS = PQ_PK != NULL;
    memset(C_ENT, 0, 32);
    memset(C_ED_SECRET, 0, 32);
    memset(C_XI, 0, 32);
    memset(WORDS, 0, sizeof WORDS);
    SHOW_WORDS = false;
    CAND = false;
    snprintf(OUT, sizeof OUT, "{\"t\":\"%s\",\"address\":\"%s\",\"pq_fp\":\"%s\"}",
             CAND_IS_NEW ? "new_keys" : "restored", ADDR, FP);
    H->send(OUT);
    set_screen(OA_SCR_HOME);
  }
}

void oa_reject(void) {
  if (SCREEN == OA_SCR_REVIEW) {
    snprintf(OUT, sizeof OUT, "{\"t\":\"rejected\",\"id\":\"%s\",\"reason\":\"%s\"}", REQ_ID,
             MISMATCH ? "owner rejected: the laptop showed something else" : "owner rejected");
    H->send(OUT);
    set_screen(OA_SCR_REJECTED);
  } else if (SCREEN == OA_SCR_RESTORE || SCREEN == OA_SCR_WORDS) {
    memset(C_ENT, 0, 32);
    memset(C_ED_SECRET, 0, 32);
    memset(C_XI, 0, 32);
    memset(WORDS, 0, sizeof WORDS);
    CAND = false;
    SHOW_WORDS = false;
    H->send("{\"t\":\"error\",\"error\":\"cancelled on the device\"}");
    set_screen(HAVE_KEYS ? OA_SCR_HOME : OA_SCR_NOKEYS);
  }
}

void oa_dismiss(void) {
  if (SCREEN == OA_SCR_SIGNED || SCREEN == OA_SCR_REJECTED || SCREEN == OA_SCR_REFUSED)
    set_screen(HAVE_KEYS ? OA_SCR_HOME : OA_SCR_NOKEYS);
}

/* ------------------------------------------------------------------ poll */
void oa_poll(void) {
  if (JOB == JOB_NONE || !JOB_DONE) return;
  int kind = JOB;
  JOB = JOB_NONE;
  if (kind == JOB_PK) {
    if (JOB_RC == 0) fingerprint(PQ_PK, FP);
    HAVE_KEYS = JOB_RC == 0;
    set_screen(HAVE_KEYS ? OA_SCR_HOME : OA_SCR_NOKEYS);
  } else if (kind == JOB_CAND_PK) {
    if (JOB_RC == 0) fingerprint(C_PQ_PK, C_FP);
    else {
      CAND = false;
      send_error("", "ML-DSA key generation failed");
      set_screen(HAVE_KEYS ? OA_SCR_HOME : OA_SCR_NOKEYS);
    }
    if (H->screen) H->screen(SCREEN); /* redraw with the fingerprint */
  } else if (kind == JOB_SIGN) {
    SIGN_MS = H->now_ms() - JOB_T0;
    if (JOB_RC != 0) {
      refuse("signing failed on the device");
      return;
    }
    char edsig[129], payload[65];
    hex(ED_SIG, 64, edsig);
    hex(PAYLOAD, 32, payload);
    int n = snprintf(OUT, sizeof OUT,
                     "{\"t\":\"signed\",\"id\":\"%s\",\"signer\":\"%s\",\"payload\":\"%s\",\"ed_sig\":\"%s\","
                     "\"sign_ms\":%u,\"attempts\":%d,\"pq_sig\":\"",
                     REQ_ID, H->signer, payload, edsig, (unsigned)SIGN_MS, ATTEMPTS);
    n += (int)b64_enc(PQ_SIG, OA_MLDSA_SIG, OUT + n);
    snprintf(OUT + n, sizeof OUT - (size_t)n, "\"}");
    H->send(OUT);
    set_screen(OA_SCR_SIGNED);
  }
}

/* ------------------------------------------------------------------ init and reads */
void oa_init(const oa_hal *hal) {
  H = hal;
  uint8_t ent[32];
  if (H->load_entropy && H->load_entropy(ent)) {
    derive_from_entropy(ent, ED_SECRET, ED_PUB, XI);
    memset(ent, 0, sizeof ent);
    address_of(ED_PUB, ADDR);
    PQ_PK = (uint8_t *)malloc(OA_MLDSA_PK);
    if (PQ_PK && start_job(JOB_PK)) {
      set_screen(OA_SCR_BOOT);
      return;
    }
  }
  set_screen(OA_SCR_NOKEYS);
}

int oa_screen(void) { return SCREEN; }
bool oa_has_keys(void) { return HAVE_KEYS; }
const char *oa_address(void) { return (SCREEN == OA_SCR_RESTORE || SCREEN == OA_SCR_WORDS) && CAND ? C_ADDR : ADDR; }
const char *oa_pq_fingerprint(void) { return (SCREEN == OA_SCR_RESTORE || SCREEN == OA_SCR_WORDS) && CAND ? C_FP : FP; }
const sx_review *oa_review(void) { return &REVIEW; }
const oa_claim *oa_claim_now(void) { return &CLAIM; }
bool oa_mismatch(void) { return MISMATCH; }
const char *oa_mismatch_why(void) { return MISMATCH_WHY; }
const char *oa_refusal(void) { return REFUSAL; }
uint32_t oa_last_sign_ms(void) { return SIGN_MS; }
int oa_last_attempts(void) { return ATTEMPTS; }
const char *oa_words(int i) { return SHOW_WORDS && i >= 0 && i < 24 ? bip39_word(WORDS[i]) : ""; }
const wi_state *oa_entry(void) { return SCREEN == OA_SCR_ENTRY ? &IN : NULL; }
const char *oa_signer(void) { return H ? H->signer : ""; }
void oa_set_deterministic(bool on) { DETERMINISTIC = on; }

/* Orak Stellar device logic: see oa.h. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "oa.h"
#include "../core/bip39.h"
#include "../core/ed.h"
#include "../core/hash.h"
#include "../core/keys.h"
#if OA_FALCON
#include "../core/falcon.h"
#endif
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
#if OA_FALCON
static uint8_t FX[32], C_FX[32]; /* the Falcon key's seed, and the candidate's */
static uint8_t *FALCON_PK;       /* heap, once the laptop has asked for it */
#define FX_OF(x) x
#else
#define FX_OF(x) NULL
#endif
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
static bool CAND_TYPED; /* every one of them, here */

/* ---- the PIN */
static bool LOCKED;     /* there are keys, and they are encrypted: nobody typed the PIN yet */
static int TROUBLE;     /* oa_trouble() */
static bool SHAKY, DROPPED; /* no PIN before the power was tried out; and the chip says its voltage had fallen */
static pin_entry PIN;
static kv_keys HELD;    /* the keys, while the vault opens them or locks them anew */
static int TRY;
static char NOTE[64];
static uint32_t USED;   /* when somebody last did something here */
#define IDLE_MS (10 * 60000u) /* with a PIN, that long without use locks it */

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
static bool FALCON; /* it asks for Falcon-512 */
static char REFUSED_CALLS[70]; /* the contract it would have called, when it could read that much */

/* ---- the big job */
enum { JOB_NONE, JOB_PK, JOB_CAND_PK, JOB_SIGN, JOB_TRY, JOB_SET_PIN, JOB_REHEARSE, JOB_FALCON_PK };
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

static const char *const NAMES[] = {"boot", "home", "review", "signing", "signed", "rejected", "refused", "restore",
                                    "words", "no_keys", "entry", "pin", "pin_menu", "wiped", "pin_power"};

static void redraw(void) {
  USED = H->now_ms();
  if (H->screen) H->screen(SCREEN);
}
/* The laptop hears which screen is up, never what is typed or shown on it. Not through OUT: that keeps the last answer. */
static void set_screen(int s) {
  bool moved = s != SCREEN;
  SCREEN = s;
  redraw();
  if (!moved) return;
  char at[40];
  snprintf(at, sizeof at, "{\"t\":\"at\",\"screen\":\"%s\"}", NAMES[s]);
  H->send(at);
}
void oa_holding(bool on) { H->send(on ? "{\"t\":\"hold\",\"on\":true}" : "{\"t\":\"hold\",\"on\":false}"); }

/* A cable can lose a byte. A line may end with ,"crc":"<CRC-32 of everything before it>"}: then a damaged one is not read. */
static uint32_t crc32(const char *p, size_t n) {
  uint32_t c = 0xffffffff;
  while (n--) {
    c ^= (uint8_t)*p++;
    for (int k = 0; k < 8; k++) c = c >> 1 ^ (0xedb88320 & (0u - (c & 1)));
  }
  return ~c;
}
static bool whole(const char *line) {
  static const char KEY[] = ",\"crc\":\"";
  const char *end = NULL;
  for (const char *p = line; (p = strstr(p, KEY)); p++) end = p;
  if (!end) return true;
  char want[OA_TAIL];
  snprintf(want, sizeof want, "%08x\"}", (unsigned)crc32(line, (size_t)(end - line)));
  return !strcmp(end + sizeof KEY - 1, want);
}
size_t oa_tail(const char *line, char tail[OA_TAIL]) {
  size_t n = strlen(line) - 1;
  snprintf(tail, OA_TAIL, ",\"crc\":\"%08x\"}", (unsigned)crc32(line, n));
  return n;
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

/* words -> seed -> the keys (the ed25519 half right away; xi for the ML-DSA job, fx for the Falcon one) */
static void derive_from_entropy(const uint8_t ent[32], uint8_t ed_secret[32], uint8_t ed_pub[32], uint8_t xi[32], uint8_t *fx) {
  uint16_t idx[24];
  uint8_t seed[64];
  bip39_from_entropy(ent, 32, idx);
  bip39_seed(idx, 24, "", seed);
  ok_derive(seed, ed_secret, xi);
  if (fx) ok_derive_falcon(seed, fx);
  ok_ed_pub(ed_secret, ed_pub);
  if (H->crash_test) H->crash_test();
  kv_zero(seed, sizeof seed);
  kv_zero(idx, sizeof idx);
}
static void forget_falcon(void) {
#if OA_FALCON
  kv_zero(FX, 32);
  free(FALCON_PK);
  FALCON_PK = NULL;
#endif
}
/* the opened keys leave the memory */
static void forget_keys(void) {
  HAVE_KEYS = false;
  kv_zero(ED_SECRET, 32);
  kv_zero(ED_PUB, 32);
  kv_zero(XI, 32);
  kv_zero(ADDR, sizeof ADDR);
  kv_zero(FP, sizeof FP);
  if (PQ_PK) kv_zero(PQ_PK, OA_MLDSA_PK);
  forget_falcon();
}
static void forget_candidate(void) {
#if OA_FALCON
  kv_zero(C_FX, 32);
#endif
  kv_zero(C_ENT, 32);
  kv_zero(C_ED_SECRET, 32);
  kv_zero(C_XI, 32);
  kv_zero(WORDS, sizeof WORDS);
  SHOW_WORDS = CAND = CAND_TYPED = false;
}
static int resting(void) { return LOCKED ? SHAKY ? OA_SCR_PIN_POWER : OA_SCR_PIN : HAVE_KEYS ? OA_SCR_HOME : OA_SCR_NOKEYS; }

/* ------------------------------------------------------------------ the big job */
static void job_keygen(uint8_t *pk_out, const uint8_t xi[32]) {
  uint8_t *sk = (uint8_t *)malloc(OA_MLDSA_SK);
  if (!sk) {
    JOB_RC = -2;
    return;
  }
  JOB_RC = orak_mldsa_keypair_internal(pk_out, sk, xi);
  kv_zero(sk, OA_MLDSA_SK);
  free(sk);
}

/* ed25519 over "orak-stellar/v1" || payload */
static void sign_ed(void) {
  uint8_t m[sizeof OA_CONTEXT - 1 + 32];
  memcpy(m, OA_CONTEXT, sizeof OA_CONTEXT - 1);
  memcpy(m + sizeof OA_CONTEXT - 1, PAYLOAD, 32);
  ok_ed_sign(ED_SECRET, ED_PUB, m, sizeof m, ED_SIG);
}
#if OA_FALCON
static void job_falcon_pk(void) {
  if (!FALCON_PK) FALCON_PK = (uint8_t *)malloc(OK_FALCON_PK);
  JOB_RC = FALCON_PK && ok_falcon_public(FX, FALCON_PK) ? 0 : -2;
}
static void job_sign_falcon(void) {
  uint8_t rnd[OK_FALCON_RND];
  if (DETERMINISTIC) memset(rnd, 0, sizeof rnd);
  else H->rng(rnd, sizeof rnd);
  if (PQ_SIG) sign_ed();
  JOB_RC = PQ_SIG && ok_falcon_sign(FX, PAYLOAD, rnd, PQ_SIG) ? 0 : -2;
  kv_zero(rnd, sizeof rnd);
}
#endif

static void job_sign(void) {
#if OA_FALCON
  if (FALCON) {
    job_sign_falcon();
    return;
  }
#endif
  uint8_t *pk = (uint8_t *)malloc(OA_MLDSA_PK);
  uint8_t *sk = (uint8_t *)malloc(OA_MLDSA_SK);
  if (!pk || !sk || !PQ_SIG) {
    JOB_RC = -2;
    goto out;
  }
  sign_ed();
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
    kv_zero(sk, OA_MLDSA_SK);
    free(sk);
  }
  free(pk);
}

/* One try at the PIN. To unlock, the keys are worked out here too: only when they are up do the tries start again. */
static void job_try(void) {
  TRY = kv_try(PIN.typed, &HELD);
  if (TRY != KV_OK || PIN.step != PIN_UNLOCK) return;
  if (HELD.kind == OA_KEYS_WORDS && HELD.n == 32) {
    derive_from_entropy(HELD.b, ED_SECRET, ED_PUB, XI, FX_OF(FX));
    job_keygen(PQ_PK, XI);
  } else JOB_RC = -3;
  kv_zero(&HELD, sizeof HELD);
}
static void job_set_pin(void) {
  bool ok = (kv_has_pin() || kv_read(&HELD)) && kv_set_pin(&HELD, PIN.typed, kv_rounds_for(H->pin_ms, H->now_ms));
  kv_zero(&HELD, sizeof HELD);
  JOB_RC = ok ? 0 : -1;
}

static void job_entry(void *arg) {
  (void)arg;
  switch (JOB) {
    case JOB_PK: job_keygen(PQ_PK, XI); break;
    case JOB_CAND_PK: job_keygen(C_PQ_PK, C_XI); break;
    case JOB_SIGN: job_sign(); break;
#if OA_FALCON
    case JOB_FALCON_PK: job_falcon_pk(); break;
#endif
    case JOB_TRY: job_try(); break;
    case JOB_REHEARSE: kv_rehearse(); break;
    case JOB_SET_PIN: job_set_pin(); break;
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
#if OA_FALCON
#define FALCON_TOO "\"falcon\":true,"
#else
#define FALCON_TOO ""
#endif
static void send_hello(void) {
  snprintf(OUT, sizeof OUT,
           "{\"t\":\"hello\",\"fw\":\"orak-stellar " OA_FW_VERSION "\",\"edition\":\"Stellar\",\"signer\":\"%s\","
           "\"board\":\"%s\",\"has_keys\":%s,\"pin\":%s,\"locked\":%s,\"address\":\"%s\",\"pq_fp\":\"%s\",\"context\":\"" OA_CONTEXT "\","
           "\"pq\":\"ML-DSA-65\"," FALCON_TOO "\"screen\":%d}",
           H->signer, H->board, HAVE_KEYS || LOCKED || JOB == JOB_PK ? "true" : "false", kv_has_pin() ? "true" : "false", LOCKED ? "true" : "false", HAVE_KEYS ? ADDR : "", HAVE_KEYS && PQ_PK ? FP : "",
           SCREEN);
  H->send(OUT);
}

static const char IS_LOCKED[] = "locked: type the PIN on the Orak";
static void send_keys(void) {
  if (!HAVE_KEYS || !PQ_PK) {
    send_error("", LOCKED ? IS_LOCKED : JOB == JOB_PK ? "keys still loading" : "no keys: set up or restore this Orak first");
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

#if OA_FALCON
static void send_falcon(void) {
  int n = snprintf(OUT, sizeof OUT, "{\"t\":\"falcon\",\"address\":\"%s\",\"pq\":\"", ADDR);
  n += (int)b64_enc(FALCON_PK, OK_FALCON_PK, OUT + n);
  snprintf(OUT + n, sizeof OUT - (size_t)n, "\"}");
  H->send(OUT);
}
static void handle_falcon(void) {
  if (!HAVE_KEYS) send_error("", LOCKED ? IS_LOCKED : JOB == JOB_PK ? "keys still loading" : "no keys: set up or restore this Orak first");
  else if (FALCON_PK && JOB != JOB_FALCON_PK) send_falcon();
  else if (JOB != JOB_FALCON_PK && !start_job(JOB_FALCON_PK)) send_error("", "busy: try again in a moment"); /* else the answer comes with the job */
}
#endif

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

static void refuse_call(const char *why, const char *contract) {
  snprintf(REFUSAL, sizeof REFUSAL, "%s", why);
  snprintf(REFUSED_CALLS, sizeof REFUSED_CALLS, "%s", contract);
  snprintf(OUT, sizeof OUT, "{\"t\":\"refused\",\"id\":\"%s\",\"reason\":\"%s\",\"contract\":\"%s\"}", REQ_ID, why, contract);
  H->send(OUT);
  set_screen(OA_SCR_REFUSED);
}
static void refuse(const char *why) { refuse_call(why, ""); }

/* a person is in the middle of something here: nothing the laptop sends may change the screen under their finger */
static bool busy(void) {
  return SCREEN == OA_SCR_REVIEW || SCREEN == OA_SCR_SIGNING || SCREEN == OA_SCR_RESTORE || SCREEN == OA_SCR_WORDS || SCREEN == OA_SCR_ENTRY ||
         SCREEN == OA_SCR_PIN_MENU || (SCREEN == OA_SCR_PIN && !LOCKED);
}

static void send_review(void) {
  snprintf(OUT, sizeof OUT,
           "{\"t\":\"review\",\"id\":\"%s\",\"title\":\"%s\",\"to\":\"%s\",\"amount\":\"%s\",\"asset\":\"%s\","
           "\"memo\":\"%s\",\"day\":\"%s\",\"agent\":\"%s\",\"network\":\"%s\",\"mismatch\":%s,",
           REQ_ID, REVIEW.title, REVIEW.to, REVIEW.amount, REVIEW.asset, REVIEW.memo, REVIEW.day, REVIEW.agent, REVIEW.network, MISMATCH ? "true" : "false");
  if (REVIEW.code[0]) snprintf(OUT + strlen(OUT), 32, "\"code\":\"%s\",", REVIEW.code);
  if (FALCON) strcat(OUT, "\"pq\":\"Falcon-512\",");
  if (REVIEW.nfriends) {
    strcat(OUT, "\"friends\":[");
    for (int i = 0; i < REVIEW.nfriends; i++) snprintf(OUT + strlen(OUT), SX_STRKEY_LEN + 8, "%s\"%s\"", i ? "," : "", REVIEW.friends[i]);
    strcat(OUT, "],");
  }
  strcat(OUT, "\"payload\":\"");
  size_t o = strlen(OUT);
  hex(PAYLOAD, 32, OUT + o);
  strcat(OUT, "\"}");
  H->send(OUT);
}

static void handle_sign(const char *line) {
  static char b64[OA_MAX_PREIMAGE * 4 / 3 + 8];
  char id[sizeof REQ_ID];
  if (!jget(line, "id", id, sizeof id)) snprintf(id, sizeof id, "r");
  if (SCREEN == OA_SCR_REVIEW && !strcmp(id, REQ_ID)) { /* the answer got lost: the request on the screen stays as it was read */
    send_review();
    return;
  }
  if (busy()) {
    send_error(id, "busy: another request is on the screen");
    return;
  }
  memcpy(REQ_ID, id, sizeof REQ_ID);
  if (!HAVE_KEYS || !PQ_PK) {
    send_error(REQ_ID, LOCKED ? IS_LOCKED : "no keys: set up or restore this Orak first");
    return;
  }
  if (!jget(line, "preimage", b64, sizeof b64)) {
    refuse("no preimage, or it is too long");
    return;
  }
  char pq[16];
  FALCON = jget(line, "pq", pq, sizeof pq);
  if (FALCON && (!OA_FALCON || strcmp(pq, "falcon-512"))) {
    FALCON = false;
    refuse("it asks for a signature this Orak can't make");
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
  if (REVIEW.wont[0]) {
    refuse_call(REVIEW.wont, REVIEW.contract);
    return;
  }
  orak_sha256_once(PRE, PRE_N, PAYLOAD);

  memset(&CLAIM, 0, sizeof CLAIM);
  CLAIM.present = jget(line, "claim_to", CLAIM.to, sizeof CLAIM.to);
  jget(line, "claim_amount", CLAIM.amount, sizeof CLAIM.amount);
  jget(line, "claim_label", CLAIM.label, sizeof CLAIM.label);
  jget(line, "claim_asset", CLAIM.asset, sizeof CLAIM.asset);
  bool allowance = jget(line, "claim_day", CLAIM.day, sizeof CLAIM.day);
  MISMATCH = false;
  MISMATCH_WHY[0] = 0;
  if (CLAIM.present) {
    if (REVIEW.action != (allowance ? SX_ACT_ALLOW : SX_ACT_SEND)) {
      MISMATCH = true;
      snprintf(MISMATCH_WHY, sizeof MISMATCH_WHY, "The laptop showed %s. The bytes are not one.", allowance ? "an allowance" : "a payment");
    } else if (strcmp(CLAIM.to, REVIEW.to) != 0) {
      MISMATCH = true;
      snprintf(MISMATCH_WHY, sizeof MISMATCH_WHY, "The laptop showed another address.");
    } else if (CLAIM.amount[0] && !amounts_equal(CLAIM.amount, REVIEW.amount)) {
      MISMATCH = true;
      snprintf(MISMATCH_WHY, sizeof MISMATCH_WHY, "The laptop showed %s, the bytes say %s.", CLAIM.amount,
               REVIEW.amount);
    } else if (CLAIM.asset[0] && strcmp(CLAIM.asset, REVIEW.asset) != 0) {
      MISMATCH = true;
      snprintf(MISMATCH_WHY, sizeof MISMATCH_WHY, "The laptop showed %s, the bytes say %s.", CLAIM.asset, REVIEW.asset);
    } else if (allowance && !amounts_equal(CLAIM.day, REVIEW.day)) {
      MISMATCH = true;
      snprintf(MISMATCH_WHY, sizeof MISMATCH_WHY, "The laptop showed %s a day, the bytes say %s.", CLAIM.day, REVIEW.day);
    }
  }
  set_screen(OA_SCR_REVIEW);
  send_review();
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
  kv_zero(idx, sizeof idx);
  kv_zero(w, sizeof w);
  return ok;
}

/* The laptop asks for other keys: not while these are locked, or there may be some that can't be read. */
static bool may_replace(bool words) {
  if (busy()) send_error("", "busy: another request is on the screen");
  else if (SCREEN == OA_SCR_BOOT) send_error("", "busy: still starting");
  else if (LOCKED) send_error("", IS_LOCKED);
  else if (TROUBLE == KV_SILENT) send_error("", "this Orak's memory doesn't answer, so it can't keep keys");
  else if (TROUBLE && !(words && TROUBLE == KV_DAMAGED)) send_error("", "there may be keys on this Orak that it can't read, so it makes no new ones");
  else return true;
  return false;
}
static void begin_candidate(bool is_new) {
  derive_from_entropy(C_ENT, C_ED_SECRET, C_ED_PUB, C_XI, FX_OF(C_FX));
  address_of(C_ED_PUB, C_ADDR);
  if (!C_PQ_PK) C_PQ_PK = (uint8_t *)malloc(OA_MLDSA_PK);
  CAND = true;
  CAND_IS_NEW = is_new;
  C_FP[0] = 0;
  if (!C_PQ_PK || !start_job(JOB_CAND_PK)) {
    forget_candidate();
    send_error("", "out of memory for the new key");
    return;
  }
  set_screen(is_new ? OA_SCR_WORDS : OA_SCR_RESTORE);
}

/* ---- typing the 24 words here */
bool oa_enter_words(void) {
  if (busy() || LOCKED || (TROUBLE && TROUBLE != KV_DAMAGED) || SCREEN == OA_SCR_BOOT) return false;
  wi_start(&IN);
  set_screen(OA_SCR_ENTRY);
  return true;
}
/* Three of the words, from the person's own copy: before a PIN that can erase the only other one. */
static void check_words(void) {
  uint32_t ask = 0;
  for (int n = 0; n < 3;) {
    uint8_t r;
    H->rng(&r, 1);
    if (r >= 240 || ask >> r % 24 & 1) continue; /* 240: every word as likely as the next */
    ask |= 1u << r % 24;
    n++;
  }
  wi_check(&IN, ask);
  set_screen(OA_SCR_ENTRY);
}
static void words_checked(void) {
  uint16_t want[24];
  kv_keys k;
  bool ok = kv_read(&k) && k.n == 32;
  if (ok) bip39_from_entropy(k.b, 32, want);
  for (int i = 0; ok && i < 24; i++) ok = !(IN.asked >> i & 1) || IN.word[i] == want[i];
  kv_zero(&k, sizeof k);
  kv_zero(want, sizeof want);
  wi_wipe(&IN);
  if (ok && kv_mark_words()) {
    pin_start(&PIN, PIN_NEW);
    set_screen(OA_SCR_PIN);
    return;
  }
  snprintf(NOTE, sizeof NOTE, ok ? "Orak's memory didn't answer." : "Not your words. Look at your written copy.");
  set_screen(OA_SCR_PIN_MENU);
}
static void entry_did(int what) {
  if (what == WI_LEAVE && IN.asked) {
    wi_wipe(&IN);
    set_screen(OA_SCR_PIN_MENU);
    return;
  }
  if (what == WI_FULL && IN.asked) {
    words_checked();
    return;
  }
  if (what == WI_LEAVE) {
    wi_wipe(&IN);
    H->send("{\"t\":\"error\",\"error\":\"cancelled on the device\"}");
    set_screen(resting());
    return;
  }
  if (what == WI_FULL) {
    if (bip39_to_entropy(IN.word, WI_WORDS, C_ENT) == 32) {
      wi_wipe(&IN);
      SHOW_WORDS = false;
      CAND_TYPED = true;
      begin_candidate(false);
      return;
    }
    kv_zero(C_ENT, 32);
    wi_wrong(&IN);
  }
  if (what != WI_NOTHING) redraw();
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
  if (!may_replace(true)) return;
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
  kv_zero(words, 400);
  free(words);
  if (!ok) {
    send_error("", "those aren't 24 valid backup words (word list or checksum)");
    return;
  }
  SHOW_WORDS = CAND_TYPED = false;
  begin_candidate(false);
}

static void handle_new_keys(void) {
  if (!may_replace(false)) return;
  H->rng(C_ENT, 32);
  bip39_from_entropy(C_ENT, 32, WORDS);
  SHOW_WORDS = true;
  CAND_TYPED = false;
  begin_candidate(true);
}

void oa_line(const char *line) {
  char t[24];
  if (!whole(line)) {
    H->send("{\"t\":\"damaged\"}");
    return;
  }
  if (!jget(line, "t", t, sizeof t)) return; /* not for us (boot noise, blank lines) */
  if (!strcmp(t, "hello")) send_hello();
  else if (!strcmp(t, "keys")) send_keys();
  else if (!strcmp(t, "sign")) handle_sign(line);
#if OA_FALCON
  else if (!strcmp(t, "falcon")) handle_falcon();
#endif
  else if (!strcmp(t, "restore")) handle_restore(line);
  else if (!strcmp(t, "new_keys")) handle_new_keys();
  else if (!strcmp(t, "lock")) oa_lock();
  else if (!strcmp(t, "screen")) {
    snprintf(OUT, sizeof OUT, "{\"t\":\"screen\",\"screen\":\"%s\"}", NAMES[SCREEN]);
    H->send(OUT);
  } else if (!strcmp(t, "again")) {
    if (OUT[0]) H->send(OUT);
  } else if (!strcmp(t, "touch")) {
    /* handled by the board glue in QEMU builds; a real device ignores it */
  } else send_error("", "unknown request");
}

/* ------------------------------------------------------------------ approve / reject */
static void ask_vault(int did) { /* a whole PIN is in, or two that match */
  if (!start_job(did == PIN_ASK ? JOB_TRY : JOB_SET_PIN)) pin_answer(&PIN, KV_FLASH);
}
void oa_approve(void) {
  if (SCREEN == OA_SCR_PIN && pin_held(&PIN) == PIN_ASK) {
    ask_vault(PIN_ASK);
    redraw();
    return;
  }
  if (SCREEN == OA_SCR_REVIEW) {
    if (MISMATCH) return; /* only Reject is offered */
    if (!PQ_SIG) PQ_SIG = (uint8_t *)malloc(OA_MLDSA_SIG);
    if (!start_job(JOB_SIGN)) {
      refuse("busy: could not start the signing job");
      return;
    }
    set_screen(OA_SCR_SIGNING);
  } else if ((SCREEN == OA_SCR_RESTORE || SCREEN == OA_SCR_WORDS) && CAND && C_FP[0]) {
    kv_keys k = {OA_KEYS_WORDS, 32, {0}};
    memcpy(k.b, C_ENT, 32);
    bool kept = kv_save(&k, CAND_TYPED);
    kv_zero(&k, sizeof k);
    if (!kept) {
      forget_candidate();
      send_error("", "the Orak's memory refused the keys: nothing was changed");
      set_screen(resting());
      return;
    }
    memcpy(ED_SECRET, C_ED_SECRET, 32);
    memcpy(ED_PUB, C_ED_PUB, 32);
    memcpy(XI, C_XI, 32);
    forget_falcon();
#if OA_FALCON
    memcpy(FX, C_FX, 32);
#endif
    if (!PQ_PK) PQ_PK = (uint8_t *)malloc(OA_MLDSA_PK);
    if (PQ_PK) memcpy(PQ_PK, C_PQ_PK, OA_MLDSA_PK);
    memcpy(ADDR, C_ADDR, sizeof ADDR);
    memcpy(FP, C_FP, sizeof FP);
    HAVE_KEYS = PQ_PK != NULL;
    TROUBLE = HAVE_KEYS ? KV_FINE : OA_SHUT;
    forget_candidate();
    snprintf(OUT, sizeof OUT, "{\"t\":\"%s\",\"address\":\"%s\",\"pq_fp\":\"%s\"}",
             CAND_IS_NEW ? "new_keys" : "restored", ADDR, FP);
    H->send(OUT);
    set_screen(resting());
  }
}

void oa_reject(void) {
  if (SCREEN == OA_SCR_REVIEW) {
    snprintf(OUT, sizeof OUT, "{\"t\":\"rejected\",\"id\":\"%s\",\"reason\":\"%s\"}", REQ_ID,
             MISMATCH ? "owner rejected: the laptop showed something else" : "owner rejected");
    H->send(OUT);
    set_screen(OA_SCR_REJECTED);
  } else if (SCREEN == OA_SCR_RESTORE || SCREEN == OA_SCR_WORDS) {
    forget_candidate();
    H->send("{\"t\":\"error\",\"error\":\"cancelled on the device\"}");
    set_screen(resting());
  }
}

void oa_dismiss(void) {
  if (SCREEN == OA_SCR_SIGNED || SCREEN == OA_SCR_REJECTED || SCREEN == OA_SCR_REFUSED) set_screen(resting());
}

/* ------------------------------------------------------------------ the PIN */
bool oa_pin_menu(void) {
  if (SCREEN != OA_SCR_HOME) return false;
  NOTE[0] = 0;
  set_screen(OA_SCR_PIN_MENU);
  return true;
}
void oa_pin_done(void) {
  if (SCREEN == OA_SCR_PIN_MENU) set_screen(resting());
}
static void ask_pin(int step) {
  if (SCREEN != OA_SCR_PIN_MENU) return;
  NOTE[0] = 0;
  pin_start(&PIN, step);
  set_screen(OA_SCR_PIN);
}
void oa_pin_set(void) {
  if (SCREEN != OA_SCR_PIN_MENU || kv_has_pin()) return;
  NOTE[0] = 0;
  if (kv_words_checked()) ask_pin(PIN_NEW);
  else check_words();
}
void oa_pin_change(void) { if (kv_has_pin()) ask_pin(PIN_OLD); }
void oa_pin_remove(void) { if (kv_has_pin()) ask_pin(PIN_OFF); }

void oa_lock(void) {
  if (LOCKED || JOB != JOB_NONE || !HAVE_KEYS || !kv_has_pin() || (busy() && SCREEN != OA_SCR_PIN_MENU)) return;
  forget_keys();
  LOCKED = true;
  pin_start(&PIN, PIN_UNLOCK);
  H->send("{\"t\":\"locked\"}");
  set_screen(OA_SCR_PIN);
}

static void pin_leave(void) {
  kv_forget_try();
  kv_zero(&HELD, sizeof HELD);
  pin_wipe(&PIN);
  set_screen(OA_SCR_PIN_MENU);
}
void oa_pin_key(char k) {
  if (SCREEN != OA_SCR_PIN) return;
  int did = pin_key(&PIN, k);
  if (did == PIN_LEAVE) {
    pin_leave();
    return;
  }
  if (did == PIN_ASK || did == PIN_CHOSEN) ask_vault(did);
  if (did != PIN_NOTHING) redraw();
}

/* It went off during a check, or its voltage fell. Before the PIN can be typed it does the same work once on nothing: if the power
 * can't take that, it goes off here, where it doesn't cost a try. */
bool oa_power_dropped(void) { return DROPPED; }
bool oa_power_trying(void) { return JOB == JOB_REHEARSE; }
void oa_power_try(void) {
  if (SCREEN == OA_SCR_PIN_POWER && start_job(JOB_REHEARSE)) redraw();
}

static void tried(void) { /* the vault has answered */
  int step = PIN.step;
  if (TRY == KV_WIPED) {
    forget_keys();
    pin_wipe(&PIN);
    LOCKED = false;
    H->send("{\"t\":\"wiped\"}");
    set_screen(OA_SCR_WIPED);
    return;
  }
  if (TRY == KV_OK && JOB_RC != 0) { /* the PIN is right and the keys didn't come up: ten of these must not erase them */
    kv_opened();
    kv_forget_try();
    forget_keys();
    TRY = KV_FLASH;
  }
  if (TRY != KV_OK) {
    pin_answer(&PIN, TRY);
    set_screen(OA_SCR_PIN);
    return;
  }
  kv_opened();
  if (step == PIN_OLD) { /* HELD waits for the new one */
    pin_start(&PIN, PIN_NEW);
    set_screen(OA_SCR_PIN);
  } else if (step == PIN_OFF) {
    bool off = kv_remove_pin(&HELD);
    if (off) H->send("{\"t\":\"pin\",\"pin\":false}");
    else snprintf(NOTE, sizeof NOTE, "Orak's memory didn't answer. The PIN is still on.");
    pin_leave();
  } else {
    kv_forget_try();
    pin_wipe(&PIN);
    address_of(ED_PUB, ADDR);
    fingerprint(PQ_PK, FP);
    HAVE_KEYS = true;
    LOCKED = false;
    snprintf(OUT, sizeof OUT, "{\"t\":\"unlocked\",\"address\":\"%s\",\"pq_fp\":\"%s\"}", ADDR, FP);
    H->send(OUT);
    set_screen(OA_SCR_HOME);
  }
}
/* Nobody has touched it for a while, and there is a PIN: whatever was open is cancelled, and it locks. */
static void lock_if_idle(void) {
  if (JOB != JOB_NONE || !HAVE_KEYS || !kv_has_pin() || H->now_ms() - USED < IDLE_MS) return;
  if (SCREEN == OA_SCR_REVIEW || SCREEN == OA_SCR_RESTORE || SCREEN == OA_SCR_WORDS) oa_reject();
  else if (SCREEN == OA_SCR_ENTRY) entry_did(WI_LEAVE);
  else if (SCREEN == OA_SCR_PIN) pin_leave();
  oa_lock();
}

/* ------------------------------------------------------------------ poll */
void oa_poll(void) {
  lock_if_idle();
  if (JOB == JOB_NONE || !JOB_DONE) return;
  int kind = JOB;
  JOB = JOB_NONE;
  if (kind == JOB_TRY) tried();
  else if (kind == JOB_REHEARSE) {
    SHAKY = false;
    set_screen(resting());
  }
  else if (kind == JOB_SET_PIN) {
    if (JOB_RC) snprintf(NOTE, sizeof NOTE, "Orak's memory didn't answer. Nothing was changed.");
    else H->send("{\"t\":\"pin\",\"pin\":true}");
    pin_leave();
  } else if (kind == JOB_PK) {
    if (JOB_RC == 0) fingerprint(PQ_PK, FP);
    HAVE_KEYS = JOB_RC == 0;
    if (!HAVE_KEYS) TROUBLE = OA_SHUT;
    set_screen(resting());
  } else if (kind == JOB_CAND_PK) {
    if (JOB_RC == 0) fingerprint(C_PQ_PK, C_FP);
    else {
      forget_candidate();
      send_error("", "ML-DSA key generation failed");
      set_screen(resting());
    }
    redraw(); /* with the fingerprint */
#if OA_FALCON
  } else if (kind == JOB_FALCON_PK) {
    if (JOB_RC == 0) send_falcon();
    else {
      free(FALCON_PK);
      FALCON_PK = NULL;
      send_error("", "out of memory for the Falcon key");
    }
#endif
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
                     "\"sign_ms\":%u,",
                     REQ_ID, H->signer, payload, edsig, (unsigned)SIGN_MS);
    if (FALCON) n += snprintf(OUT + n, sizeof OUT - (size_t)n, "\"pq\":\"Falcon-512\",\"pq_sig\":\"");
    else n += snprintf(OUT + n, sizeof OUT - (size_t)n, "\"attempts\":%d,\"pq_sig\":\"", ATTEMPTS);
    n += (int)b64_enc(PQ_SIG, FALCON ? OA_FALCON_SIG : OA_MLDSA_SIG, OUT + n);
    snprintf(OUT + n, sizeof OUT - (size_t)n, "\"}");
    H->send(OUT);
    set_screen(OA_SCR_SIGNED);
  }
}

/* ------------------------------------------------------------------ init and reads */
void oa_init(const oa_hal *hal) {
  H = hal;
  kv_keys k;
  TROUBLE = kv_begin(H->vault) || kv_has_keys() ? KV_FINE : kv_trouble();
  PQ_PK = (uint8_t *)malloc(OA_MLDSA_PK);
  if (kv_has_pin() && PQ_PK) {
    LOCKED = true;
    pin_start(&PIN, PIN_UNLOCK);
    DROPPED = H->power_dropped && H->power_dropped();
    SHAKY = DROPPED || kv_cut_short();
    set_screen(resting());
    return;
  }
  if (kv_read(&k) && k.kind == OA_KEYS_WORDS && k.n == 32) {
    derive_from_entropy(k.b, ED_SECRET, ED_PUB, XI, FX_OF(FX));
    kv_zero(&k, sizeof k);
    address_of(ED_PUB, ADDR);
    if (PQ_PK && start_job(JOB_PK)) {
      set_screen(OA_SCR_BOOT);
      return;
    }
  }
  if (kv_has_keys()) TROUBLE = OA_SHUT;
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
const char *oa_refused_contract(void) { return REFUSED_CALLS; }
uint32_t oa_last_sign_ms(void) { return SIGN_MS; }
int oa_last_attempts(void) { return ATTEMPTS; }
bool oa_falcon(void) { return FALCON; }
const char *oa_words(int i) { return SHOW_WORDS && i >= 0 && i < 24 ? bip39_word(WORDS[i]) : ""; }
const wi_state *oa_entry(void) { return SCREEN == OA_SCR_ENTRY ? &IN : NULL; }
const pin_entry *oa_pin(void) { return SCREEN == OA_SCR_PIN ? &PIN : NULL; }
bool oa_has_pin(void) { return kv_has_pin(); }
const char *oa_pin_note(void) { return NOTE; }
int oa_trouble(void) { return TROUBLE; }
const char *oa_signer(void) { return H ? H->signer : ""; }
void oa_set_deterministic(bool on) { DETERMINISTIC = on; }

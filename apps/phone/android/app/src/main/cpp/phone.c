/* See phone.h. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "oa.c" /* the firmware's own, unchanged: what follows stands beside it and reaches its keys and its screen */
#include "phone.h"
#include <time.h>

#define SAID_MAX (32 * 1024)
static char SAID[SAID_MAX];
static size_t SAID_N;

static void say(const char *line) {
  size_t n = strlen(line);
  if (SAID_N + n + 2 > SAID_MAX) return; /* cannot happen: three lines a call at most, 6.4 KB each */
  memcpy(SAID + SAID_N, line, n);
  SAID_N += n;
  SAID[SAID_N++] = '\n';
}
static void dice(uint8_t *b, size_t n) { arc4random_buf(b, n); } /* the kernel's own, on Android and on a Mac */
static uint32_t clock_ms(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return (uint32_t)(t.tv_sec * 1000 + t.tv_nsec / 1000000);
}
static bool now_job(void (*fn)(void *), void *arg) { return fn(arg), true; } /* a phone has the stack, and signs in milliseconds */

/* The firmware's vault stays empty here: nothing is ever handed to it, and it could keep nothing. */
static bool blank_read(uint32_t at, void *to, size_t n) { return (void)at, memset(to, 0xff, n) != NULL; }
static bool no_write(uint32_t at, const void *from, size_t n) { return (void)at, (void)from, (void)n, false; }
static bool no_erase(uint32_t at) { return (void)at, false; }
static const kv_port EMPTY = {.read = blank_read, .write = no_write, .erase = no_erase, .rng = dice, .now_ms = clock_ms};
static const oa_hal PHONE = {say, dice, &EMPTY, 1, now_job, clock_ms, NULL, "software", "Android app (software, on your phone)", false, NULL, NULL};

void op_start(void) {
  oa_init(&PHONE);
  oa_poll();
}
void op_know(const uint8_t ed[OP_ED], const uint8_t pq[OP_PQ]) {
  if (!PQ_PK) return;
  memcpy(ED_PUB, ed, OP_ED);
  memcpy(PQ_PK, pq, OP_PQ);
  address_of(ED_PUB, ADDR);
  fingerprint(PQ_PK, FP);
  HAVE_KEYS = true;
  TROUBLE = KV_FINE;
  set_screen(resting());
}
void op_forget(void) {
  forget_keys();
  set_screen(resting());
}

/* A request for another network never gets as far as a screen with a key to hold. What can't be read at all goes on to the
 * firmware's own refusal. */
static bool other_network(const char *line) {
  static char b64[OA_MAX_PREIMAGE * 4 / 3 + 8];
  static uint8_t pre[OA_MAX_PREIMAGE];
  static sx_auth a;
  char id[sizeof REQ_ID], err[64], why[72];
  if (busy() || !HAVE_KEYS || !jget(line, "preimage", b64, sizeof b64)) return false;
  long n = b64_dec(b64, pre, sizeof pre);
  if (n <= 0 || !sx_parse_auth(pre, (size_t)n, &a, err, sizeof err) || !memcmp(a.network_id, SX_TESTNET_ID, 32)) return false;
  if (!jget(line, "id", id, sizeof id)) snprintf(id, sizeof id, "r");
  memcpy(REQ_ID, id, sizeof REQ_ID);
  snprintf(why, sizeof why, "%s: this app is for the testnet", sx_network_name(a.network_id));
  refuse(why);
  return true;
}
/* What this app's screen has a picture for. The firmware learns to read new calls; until the app can show one in full, it isn't offered
 * here for signing. The last two came with trusted friends. */
static const char *does(int action) {
  switch (action) {
  case SX_ACT_SEND: return "send";
  case SX_ACT_SETTING: return "setting";
  case SX_ACT_ROTATE: return "rotate";
  case SX_ACT_SWAP: return "swap";
  case SX_ACT_ALLOW: return "allow";
#ifdef SX_MAX_FRIENDS
  case SX_ACT_FRIENDS: return "friends";
  case SX_ACT_HELP: return "help";
#endif
  }
  return NULL;
}
void op_line(const char *line) {
  char t[24];
  if (!whole(line)) return oa_line(line); /* it says that it was damaged */
  if (!jget(line, "t", t, sizeof t)) return;
  bool sign = !strcmp(t, "sign");
  if (!sign && strcmp(t, "hello") && strcmp(t, "keys") && strcmp(t, "screen") && strcmp(t, "again")) return;
  if (sign && other_network(line)) return;
  size_t before = SAID_N;
  int was = SCREEN;
  oa_line(line);
  if (was != OA_SCR_REVIEW && SCREEN == OA_SCR_REVIEW && !does(REVIEW.action)) {
    SAID_N = before; /* the laptop hears one answer: no */
    refuse("this app can't show it yet");
  }
}
void op_holding(bool on) {
  if (SCREEN == OA_SCR_REVIEW) oa_holding(on);
}

static bool its(const char *id) { return SCREEN == OA_SCR_REVIEW && !strcmp(id, REQ_ID); }
int op_sign(const char *id, const uint8_t ent[OP_ENT]) {
  if (!its(id) || MISMATCH || !REVIEW.testnet || !HAVE_KEYS) return OP_NOT_THIS;
  uint8_t pub[OP_ED];
  derive_from_entropy(ent, ED_SECRET, pub, XI, NULL);
  bool same = !memcmp(pub, ED_PUB, OP_ED);
  if (same) oa_approve(); /* the job runs in here, from its first byte to its last */
  kv_zero(ED_SECRET, sizeof ED_SECRET);
  kv_zero(XI, sizeof XI);
  if (!same) return OP_OTHER_KEYS;
  oa_poll(); /* and says so */
  return SCREEN == OA_SCR_SIGNED ? OP_SIGNED : OP_FAILED;
}
bool op_reject(const char *id) {
  if (!its(id)) return false;
  oa_reject();
  return true;
}
void op_dismiss(void) { oa_dismiss(); }
int op_screen(void) { return SCREEN; }
const char *op_said(size_t *n) {
  *n = SAID_N;
  SAID_N = 0;
  return SAID;
}

/* ------------------------------------------------------------------ the request, for the app's own screen */
static char ASK[2048];
static size_t ASK_N;
static void put(const char *s) {
  size_t n = strlen(s);
  if (ASK_N + n < sizeof ASK) memcpy(ASK + ASK_N, s, n), ASK_N += n;
}
static void field(const char *name, const char *value) {
  char c[8];
  put(ASK_N > 1 ? ",\"" : "\"");
  put(name);
  put("\":\"");
  for (const unsigned char *p = (const unsigned char *)value; *p; p++) {
    if (*p < 0x20 || *p == '"' || *p == '\\' || *p == 0x7f) snprintf(c, sizeof c, "\\u%04x", *p);
    else c[0] = (char)*p, c[1] = 0;
    put(c);
  }
  put("\"");
}
static void flag(const char *name, bool on) {
  put(ASK_N > 1 ? ",\"" : "\"");
  put(name);
  put(on ? "\":true" : "\":false");
}
const char *op_ask(size_t *n) {
  ASK_N = 0;
  put("{");
  if (SCREEN == OA_SCR_REFUSED) {
    field("id", REQ_ID);
    field("refused", REFUSAL);
    field("contract", REFUSED_CALLS);
  } else if (SCREEN == OA_SCR_REVIEW || SCREEN == OA_SCR_SIGNING || SCREEN == OA_SCR_SIGNED || SCREEN == OA_SCR_REJECTED) {
    const sx_review *r = &REVIEW;
    char ledger[12];
    snprintf(ledger, sizeof ledger, "%u", (unsigned)r->exp_ledger);
    field("id", REQ_ID);
    field("does", does(r->action) ? does(r->action) : "");
    field("title", r->title);
    field("amount", r->amount);
    field("asset", r->asset);
    field("to", r->action == SX_ACT_SEND ? r->to_plain : r->to);
    field("memo", r->memo);
    field("get", r->get);
    field("get_asset", r->get_asset);
    field("day", r->day);
    field("agent", r->agent);
    field("detail", r->detail);
    field("from", r->from);
    field("network", r->network);
    field("ledger", ledger);
#ifdef SX_MAX_FRIENDS
    char who[SX_MAX_FRIENDS * (SX_STRKEY_LEN + 1) + 1] = "";
    for (int i = 0; i < r->nfriends; i++) strcat(strcat(who, i ? " " : ""), r->friends[i]);
    field("friends", who); /* all of them, whole */
    field("code", r->code);
    if (r->action == SX_ACT_HELP) field("account", r->contract);
#endif
    /* a name that comes with an address was compared with the bytes. One that comes alone is only what the caller calls itself */
    field(CLAIM.present ? "name" : "calls_itself", CLAIM.label);
    flag("mismatch", MISMATCH);
    if (MISMATCH) {
      field("why", MISMATCH_WHY);
      field("claimed", CLAIM.to);
    }
  }
  put("}");
  *n = ASK_N;
  return ASK;
}

/* ------------------------------------------------------------------ keys and words */
bool op_public_of(const uint8_t ent[OP_ENT], uint8_t ed[OP_ED], uint8_t pq[OP_PQ]) {
  uint8_t secret[32], xi[32], *sk = (uint8_t *)malloc(OA_MLDSA_SK);
  if (!sk) return false;
  derive_from_entropy(ent, secret, ed, xi, NULL);
  bool ok = orak_mldsa_keypair_internal(pq, sk, xi) == 0;
  kv_zero(secret, sizeof secret);
  kv_zero(xi, sizeof xi);
  kv_zero(sk, OA_MLDSA_SK);
  free(sk);
  return ok;
}
void op_words_of(const uint8_t ent[OP_ENT], uint16_t words[OP_WORDS]) { bip39_from_entropy(ent, OP_ENT, words); }
bool op_entropy_of(const uint16_t words[OP_WORDS], uint8_t ent[OP_ENT]) {
  for (int i = 0; i < OP_WORDS; i++)
    if (words[i] >= BIP39_WORDS) return false;
  return bip39_to_entropy(words, OP_WORDS, ent) == OP_ENT;
}
const char *op_word(int i) { return bip39_word(i); }
void op_wipe(void *p, size_t n) { kv_zero(p, n); }

/* See vault.h. Copyright (c) 2026 Nivesh Gajengi. MIT License.
 *
 * A sector:
 *   0x000  the record, written in one go
 *   0x100  marks, each one word: all ones is no, all zeros is yes, anything between is a write that a power cut stopped
 *   0x200  the tries, two words each: "tried", then what came of it: "opened", "wrong", or nothing when the power went
 */
#include "vault.h"
#include "bip39.h"
#include "hash.h"
#include <string.h>

#define MAGIC 0x314b564fu /* "OVK1" */
enum { F_PIN = 1, F_WORDS = 2, F_CLEAN = 4, F_OLD = 8 /* no keys in here: they are where older firmware locked them */ };
typedef struct {
  uint32_t magic, seq, flags;
  uint32_t wrong; /* tries that were open when this was written */
  uint32_t rounds;
  uint8_t kind, n, none[2];
  uint8_t salt[32];
  uint8_t box[KV_MAX]; /* the keys: as they are, or encrypted */
  uint8_t tag[32]; /* with a PIN: HMAC over everything from the rounds to here */
  uint8_t sum[32]; /* SHA-256 of everything above it: was it written to the end? */
} record;
typedef char record_fits[sizeof(record) <= 0x100 ? 1 : -1];
#define MARK_WORDS 0x100 /* the words were typed back */
#define MARK_CLEAN 0x104 /* nothing is left where older firmware kept its keys */
#define MARK_WHOLE 0x108 /* the record was read back whole. If it isn't any more, it is damaged: no power cut did that */
#define MARK_GOING 0x10c /* unless this says that it was being wiped */
#define LOG 0x200
#define SLOTS ((KV_SECTOR - LOG) / 8)
#define BLOCK 32 /* slots read at a time: each read stops both cores of the ESP32 for a moment */
typedef char whole_blocks[SLOTS % BLOCK ? -1 : 1];
#define SPARE (KV_TRIES + 2) /* fewer free slots than this, and the record moves to the other sector */
#define NO 0xffffffffu
#define ANSWERED 0x0000ffffu /* it was wrong. It counts as an open try all the same; torn, it can't become "opened" */

static const kv_port *P;
static int AT = -1; /* the sector in use */
static record R;    /* what it says: with a PIN there is no secret in it */
static bool WORDS, CLEAN, PROVED;
static bool HANGING, CUT; /* nothing came of the last try in the log; and that was so at this start */
static uint32_t WRONG; /* tries since the last one that opened */
static int NEXT_SLOT;  /* the first that was never used */
static int UNREAD;     /* slots that can't be read. They count as tries, but no wipe may come of them */
static int WHY;        /* kv_trouble() */
static uint32_t SINCE; /* when the last try ended, or this start */

void kv_zero(void *p, size_t n) {
  volatile uint8_t *b = (volatile uint8_t *)p;
  while (n--) *b++ = 0;
}
static bool same(const uint8_t *a, const uint8_t *b, size_t n) { /* takes as long whatever they are */
  uint8_t d = 0;
  while (n--) d |= *a++ ^ *b++;
  return d == 0;
}
static uint32_t base(int sector) { return (uint32_t)sector * KV_SECTOR; }

/* ------------------------------------------------------------------ flash */
static bool blank(int sector) {
  uint8_t b[256];
  for (uint32_t i = 0; i < KV_SECTOR; i += sizeof b) {
    if (!P->read(base(sector) + i, b, sizeof b)) return false;
    for (size_t k = 0; k < sizeof b; k++)
      if (b[k] != 0xff) return false;
  }
  return true;
}
/* Zeros first, then the erase: an erase that is cut short may leave a readable record with its tries gone. */
static bool scrub(int sector) {
  static const uint8_t Z[sizeof(record)];
  uint8_t b[sizeof(record)];
  if (blank(sector)) return true;
  if (!P->write(base(sector), Z, sizeof Z) || !P->read(base(sector), b, sizeof b) || memcmp(b, Z, sizeof b)) return false;
  return P->erase(base(sector)) && blank(sector);
}
static bool mark(uint32_t at) { /* read back: it counts only once it is really there */
  uint32_t v = 0;
  return P->write(at, &v, 4) && P->read(at, &v, 4) && v == 0;
}
static void sum_of(const record *r, uint8_t out[32]) { orak_sha256_once((const uint8_t *)r, offsetof(record, sum), out); }
static bool whole(const record *r) {
  uint8_t s[32];
  sum_of(r, s);
  return r->magic == MAGIC && same(s, r->sum, 32);
}
static bool load(int sector, record *r) { return P->read(base(sector), r, sizeof *r) && whole(r); }
static bool marked(int sector, uint32_t which) {
  uint32_t v;
  return P->read(base(sector) + which, &v, 4) && v == 0;
}
static void read_log(void) {
  uint32_t was = NO;
  int next = -1;
  for (int k = 0; k < 5; k++) { /* until it reads the same twice: this number can start a wipe */
    WRONG = R.wrong;
    NEXT_SLOT = UNREAD = 0;
    HANGING = false;
    for (int i = 0; i < SLOTS; i += BLOCK) {
      uint32_t b[BLOCK][2], at = base(AT) + LOG + (uint32_t)i * 8;
      bool all = P->read(at, b, sizeof b);
      for (int j = 0; j < BLOCK; j++) {
        uint32_t *s = b[j];
        if (!all && !P->read(at + (uint32_t)j * 8, s, 8)) s[0] = 0, s[1] = NO, UNREAD++; /* counts as tried */
        if (s[0] == NO) continue;
        NEXT_SLOT = i + j + 1;
        WRONG = s[1] == 0 ? 0 : WRONG + 1;
        HANGING = s[1] == NO;
      }
    }
    if (WRONG == was && NEXT_SLOT == next) return;
    was = WRONG, next = NEXT_SLOT;
  }
}
static void use(int sector) {
  AT = sector;
  WORDS = (R.flags & F_WORDS) || marked(sector, MARK_WORDS);
  CLEAN = (R.flags & F_CLEAN) || marked(sector, MARK_CLEAN);
  read_log();
}

/* ------------------------------------------------------------------ the PIN */
static void stretch(const char *pin, const uint8_t salt[32], uint32_t rounds, uint8_t key[64]) {
  gk_pbkdf2_sha512((const uint8_t *)pin, strlen(pin), salt, 32, rounds, key, 64);
}
static void tag_of(const uint8_t key[64], const record *r, uint8_t tag[32]) {
  uint8_t h[64];
  gk_hmac_sha512(key + 32, 32, (const uint8_t *)&r->rounds, offsetof(record, tag) - offsetof(record, rounds), h);
  memcpy(tag, h, 32);
  kv_zero(h, sizeof h);
}
static void cover(const uint8_t key[64], const uint8_t in[KV_MAX], uint8_t out[KV_MAX]) { /* the salt, so the pad, is new every time */
  uint8_t h[64], label[] = "Orak keys v1 #0";
  for (int i = 0; i < KV_MAX; i++) {
    if (i % 64 == 0) label[14] = (uint8_t)('0' + i / 64), gk_hmac_sha512(key, 32, label, 15, h);
    out[i] = in[i] ^ h[i % 64];
  }
  kv_zero(h, sizeof h);
}
static void fill(const kv_keys *k, const char *pin, uint32_t rounds) { /* into R: new keys, or the same ones locked anew */
  uint8_t key[64], all[KV_MAX] = {0};
  R.wrong = 0;
  R.rounds = pin ? rounds : 0;
  R.kind = k->kind, R.n = k->n;
  memcpy(all, k->b, k->n);
  P->rng(R.salt, sizeof R.salt);
  memcpy(R.box, all, KV_MAX);
  memset(R.tag, 0, sizeof R.tag);
  if (pin) {
    stretch(pin, R.salt, rounds, key);
    cover(key, all, R.box);
    tag_of(key, &R, R.tag);
    kv_zero(key, sizeof key);
  }
  kv_zero(all, sizeof all);
}
static bool open_box(const record *r, const char *pin, kv_keys *k) {
  uint8_t key[64], tag[32];
  stretch(pin, r->salt, r->rounds, key);
  tag_of(key, r, tag);
  bool right = same(tag, r->tag, 32) && r->n <= KV_MAX;
  if (right) k->kind = r->kind, k->n = r->n, cover(key, r->box, k->b);
  kv_zero(key, sizeof key);
  kv_zero(tag, sizeof tag);
  return right;
}
static bool same_keys(const kv_keys *a, const kv_keys *b) { return a->kind == b->kind && a->n == b->n && same(a->b, b->b, a->n); }

/* ------------------------------------------------------------------ a change */
/* Puts R into the other sector and leaves nothing in this one. The change happens when the new record is whole.
 * With a PIN at hand, the new record has to open again, from what the flash says, before the old one goes. */
static bool put(const char *pin, const kv_keys *keys) {
  int to = AT == 0 ? 1 : 0, from = AT;
  kv_keys k;
  record back;
  R.magic = MAGIC;
  R.seq++;
  sum_of(&R, R.sum);
  bool ok = scrub(to) && P->write(base(to), &R, sizeof R) && load(to, &back) && same((uint8_t *)&back, (uint8_t *)&R, sizeof R) &&
            (!pin || (open_box(&back, pin, &k) && same_keys(&k, keys)));
  kv_zero(&back, sizeof back);
  kv_zero(&k, sizeof k);
  if (!ok) {
    scrub(to);
    if (from < 0) return kv_zero(&R, sizeof R), false;
    load(from, &R);
    return false;
  }
  mark(base(to) + MARK_WHOLE); /* if the power goes before this, the next start does it */
  use(to);
  return scrub(1 - to);
}

/* ------------------------------------------------------------------ what the Orak asks for */
bool kv_has_keys(void) { return AT >= 0; }
bool kv_has_pin(void) { return AT >= 0 && (R.flags & F_PIN); }
bool kv_is_old(void) { return AT >= 0 && (R.flags & F_OLD); }
bool kv_words_checked(void) { return AT >= 0 && WORDS; }
static bool wipes(void) { return kv_has_pin() && WORDS; }
static bool spent(void) { return wipes() && WRONG >= KV_TRIES; }
int kv_trouble(void) { return WHY; }
int kv_tries_left(void) { return kv_has_pin() && !WORDS ? -1 : spent() ? 0 : KV_TRIES - (int)WRONG; }
uint32_t kv_wait_ms(void) {
  if (!kv_has_pin() || WORDS || WRONG < KV_FREE_TRIES) return 0;
  uint32_t k = WRONG - KV_FREE_TRIES, wait = k > 6 ? 3600000 : 30000u << k, been = P->now_ms() - SINCE;
  return been >= wait ? 0 : wait - been;
}
uint32_t kv_rounds(void) { return kv_has_pin() ? R.rounds : 0; }
void kv_forget_try(void) { PROVED = false; }
bool kv_cut_short(void) { return kv_has_pin() && CUT; }
void kv_rehearse(void) {
  static const uint8_t salt[32];
  uint8_t key[64];
  stretch("000000", salt, R.rounds ? R.rounds : KV_MIN_ROUNDS, key);
  kv_zero(key, sizeof key);
}

static bool clean_old(void) {
  if (CLEAN) return true;
  if (P->old_erase && !P->old_erase()) return false;
  return CLEAN = mark(base(AT) + MARK_CLEAN);
}
bool kv_wipe(void) {
  bool ok = !P->tidy || P->tidy();
  if (!ok) return false;
  /* the sector in use goes last: until then the next start still sees ten tries, and carries on */
  if (AT >= 0) ok = clean_old() && scrub(1 - AT) && (mark(base(AT) + MARK_GOING), scrub(AT));
  else ok = scrub(0) && scrub(1);
  if (!ok) return false;
  kv_zero(&R, sizeof R);
  AT = -1;
  WORDS = PROVED = false;
  CLEAN = true;
  WRONG = 0;
  NEXT_SLOT = 0;
  return true;
}

static void move_if_full(void) {
  if (SLOTS - NEXT_SLOT >= SPARE) return;
  R.flags = (R.flags & (F_PIN | F_OLD)) | (WORDS ? F_WORDS : 0) | (CLEAN ? F_CLEAN : 0);
  R.wrong = WRONG;
  put(NULL, NULL); /* if it fails there are spare slots, and the next try or start does it */
}

/* There was a whole record in this sector, and nobody was wiping it. The marks lie in another page of the flash than the record. */
static bool was_whole(int sector) {
  uint32_t m[2];
  return !P->read(base(sector) + MARK_WHOLE, m, sizeof m) || (m[0] != NO && m[1] == NO);
}
/* Its first word is still nearly right, too: that isn't what a cut write or a cut erase leaves. */
static bool damaged(int sector, const record *r) {
  uint32_t off = r->magic ^ MAGIC;
  int bits = 0;
  for (; off; off &= off - 1) bits++;
  return bits < 4 && was_whole(sector);
}
/* How many tries are open at least, by a record that can't be trusted: what its log says, on top of what the record brought along. Never
 * fewer than the free ones, so the next one has to wait. More than ten wait no longer than ten. */
static uint32_t at_least(int sector, uint32_t brought) {
  AT = sector;
  R.wrong = brought < KV_TRIES ? brought : KV_TRIES;
  read_log();
  uint32_t n = WRONG < KV_FREE_TRIES ? KV_FREE_TRIES : WRONG < KV_TRIES ? WRONG : KV_TRIES;
  AT = -1;
  WRONG = R.wrong = 0;
  return n;
}
static int newest(const record r[KV_SECTORS], bool a, bool b) { return a && b ? (int32_t)(r[1].seq - r[0].seq) > 0 : a ? 0 : b ? 1 : -1; }
bool kv_there(const kv_port *port) {
  record r[KV_SECTORS];
  P = port;
  bool a = load(0, &r[0]), b = load(1, &r[1]);
  int at = newest(r, a, b);
  bool there = at >= 0 && !(r[at].flags & F_OLD);
  kv_zero(r, sizeof r);
  return there;
}
static bool unsure(int why) { /* this start opens nothing and changes nothing */
  kv_zero(&R, sizeof R);
  AT = -1;
  WHY = why;
  return false;
}

bool kv_begin(const kv_port *port) {
  record r[KV_SECTORS];
  P = port;
  AT = -1;
  kv_zero(&R, sizeof R);
  WORDS = CLEAN = PROVED = HANGING = CUT = false;
  WRONG = 0;
  NEXT_SLOT = UNREAD = 0;
  WHY = KV_SILENT;
  SINCE = P->now_ms();
  bool ok = true, good[KV_SECTORS];
  for (int s = 0; s < KV_SECTORS; s++)
    /* a sector that seems torn is about to be cleared, so it is read again first: a bit read wrong must not cost the keys */
    for (int i = 0; i < 5; i++) {
      if (!P->read(base(s), &r[s], sizeof r[s])) return false; /* nor what can't be read */
      if ((good[s] = whole(&r[s])) || r[s].magic == NO) break;
    }
  int at = newest(r, good[0], good[1]);
  bool hurt = at < 0 && (damaged(0, &r[0]) || damaged(1, &r[1]));
  int lost = -1; /* a sector that counted tries, and doesn't say any more what for */
  uint32_t open = 0, seq = 0;
  for (int s = 0; at < 0 && P->old_locked && s < KV_SECTORS; s++)
    if (was_whole(s)) {
      uint32_t n = at_least(s, r[s].wrong);
      if (n > open) open = n, lost = s, seq = r[s].seq;
    }
  uint32_t marks[4];
  if (at >= 0 && P->read(base(at) + MARK_WORDS, marks, sizeof marks)) {
    R = r[at];
    use(at);
    CUT = HANGING;
  }
  kv_zero(r, sizeof r);
  /* The record itself can't say if the keys were in it: that may be the very bit that is wrong. Where they were before does. While they are
   * there, locked, nothing is lost but the count. */
  int locked = at < 0 && P->old_locked ? P->old_locked() : KV_NO_OLD;
  if (hurt && locked == KV_NO_OLD) return unsure(KV_DAMAGED);
  if (at != AT || (spent() && UNREAD)) return unsure(KV_SILENT);
  if (spent()) return kv_wipe();
  kv_keys keys;
  int bare = at < 0 && !locked && P->old_load ? P->old_load(&keys) : 0;
  if (bare < 0 || locked < 0) return unsure(KV_HIDDEN);
  ok = !P->tidy || P->tidy();
  if (at < 0) {
    CLEAN = !bare && !locked;
    if (locked && open) AT = lost, R.seq = seq; /* put() clears that sector last: a power cut in between must not make the count start anew */
    else ok = scrub(0) && scrub(1) && ok;
    if (bare) ok = kv_save(&keys, false) && ok;
    if (locked) { /* a record with no keys in it: a place to count the tries */
      /* after damage the count is a guess, and no wipe may come of one: it waits instead, as when the words were never checked */
      R.flags = F_PIN | F_OLD | (locked == KV_OLD_WORDS && !open ? F_WORDS : 0);
      R.wrong = open;
      ok = put(NULL, NULL) && ok;
      if (open && AT == lost) return unsure(KV_SILENT);
    }
    kv_zero(&keys, sizeof keys);
    return ok;
  }
  if (marks[2] != 0) mark(base(at) + MARK_WHOLE); /* older firmware had no such mark, or the power went before it */
  if (!scrub(1 - at)) return false;
  if (!kv_has_pin() && !clean_old()) return false; /* with a PIN, the old ones stay until the new copy has opened */
  move_if_full();
  return ok;
}

bool kv_save(const kv_keys *keys, bool words_checked) {
  if (keys->n > KV_MAX || kv_is_old()) return false;
  R.flags = (words_checked ? F_WORDS : 0) | (CLEAN ? F_CLEAN : 0);
  fill(keys, NULL, 0);
  PROVED = false;
  return put(NULL, NULL) && clean_old();
}
bool kv_mark_words(void) {
  if (AT < 0 || (kv_has_pin() && WRONG)) return false;
  return WORDS = WORDS || mark(base(AT) + MARK_WORDS);
}
bool kv_read(kv_keys *keys) {
  if (AT < 0 || kv_has_pin() || R.n > KV_MAX) return false;
  keys->kind = R.kind, keys->n = R.n;
  memcpy(keys->b, R.box, KV_MAX);
  return true;
}

int kv_try(const char *pin, kv_keys *keys) {
  PROVED = false;
  if (!kv_has_pin()) return KV_FLASH;
  if (spent()) return !UNREAD && kv_wipe() ? KV_WIPED : KV_FLASH;
  if (kv_wait_ms()) return KV_WAIT;
  /* the try goes into flash first */
  bool counted = false;
  for (int i = 0; i < 3 && !counted && NEXT_SLOT < SLOTS; i++) counted = mark(base(AT) + LOG + (uint32_t)NEXT_SLOT++ * 8);
  read_log(); /* what the next start would read; a slot that took only half a mark counts too */
  if (!counted) return KV_FLASH;
  CUT = false;
  SINCE = P->now_ms();
  if (kv_is_old() ? P->old_try(pin, keys) : open_box(&R, pin, keys)) {
    PROVED = true;
    return KV_OK;
  }
  SINCE = P->now_ms();
  if (spent()) return !UNREAD && kv_wipe() ? KV_WIPED : KV_FLASH;
  uint32_t wrong = ANSWERED;
  P->write(base(AT) + LOG + (uint32_t)(NEXT_SLOT - 1) * 8 + 4, &wrong, 4); /* only so that the next start can tell it from one that was cut short */
  move_if_full(); /* the open tries go along */
  return KV_WRONG;
}
bool kv_opened(void) {
  if (!kv_has_pin() || !PROVED || !NEXT_SLOT) return false;
  bool ok = mark(base(AT) + LOG + (uint32_t)(NEXT_SLOT - 1) * 8 + 4);
  read_log();
  if (ok && !kv_is_old()) ok = clean_old(); /* it has just opened, so the copy it came from can go */
  move_if_full();
  return ok;
}
bool kv_move_in(const kv_keys *keys, const char *pin, uint32_t rounds) {
  if (!kv_is_old() || !PROVED || !rounds || strlen(pin) != KV_PIN || keys->n > KV_MAX) return false;
  PROVED = false;
  R.flags = F_PIN | (WORDS ? F_WORDS : 0);
  fill(keys, pin, rounds);
  return put(pin, keys) && clean_old();
}

static bool change(const kv_keys *keys, const char *pin, uint32_t rounds) {
  if (AT < 0 || !CLEAN || keys->n > KV_MAX || (kv_has_pin() ? !PROVED : !WORDS)) return false;
  PROVED = false;
  R.flags = (pin ? F_PIN : 0) | (WORDS ? F_WORDS : 0) | F_CLEAN;
  fill(keys, pin, rounds);
  return put(pin, keys);
}
bool kv_set_pin(const kv_keys *keys, const char *pin, uint32_t rounds) {
  return rounds && strlen(pin) == KV_PIN && change(keys, pin, rounds);
}
bool kv_remove_pin(const kv_keys *keys) { return kv_has_pin() && change(keys, NULL, 0); }

uint32_t kv_rounds_for(uint32_t ms, uint32_t (*now_ms)(void)) {
  static const uint8_t salt[32];
  uint8_t key[64];
  for (uint32_t n = 500;; n *= 4) {
    uint32_t t = now_ms();
    stretch("000000", salt, n, key);
    t = now_ms() - t;
    if (!t && n >= 32000) return KV_MIN_ROUNDS; /* that clock stands still */
    if (t < 60) continue;
    uint64_t want = (uint64_t)n * ms / t / 1000 * 1000;
    return want < KV_MIN_ROUNDS ? KV_MIN_ROUNDS : want > 5000000 ? 5000000 : (uint32_t)want;
  }
}

/* See settings.h. Copyright (c) 2026 Nivesh Gajengi. MIT License.
 *
 * A page is 4 KB: a header of 32 bytes (state, number, version, CRC), 2 bits for each entry (3 free, 2 written, 0 erased), and 126
 * entries of 32 bytes: namespace, type, how many entries it spans, chunk, CRC, key[16], data[8]. A namespace is an entry of its own,
 * in namespace 0, whose value is its number. A blob is its data (0x42: size, CRC, then the bytes in the entries after it) and its
 * index (0x48: size, how many chunks, the first one's number). Text (0x21) is written like a blob's data. */
#include "settings.h"
#include "vault.h"
#include <stdlib.h>
#include <string.h>

#define PAGE 4096
#define ENTRIES 126
#define BLOB 0x42
#define INDEX 0x48
#define TEXT 0x21
enum { ERASED = 0, WRITTEN = 2, FREE = 3 }; /* and 1 on the way from free to erased */

static uint32_t u32(const uint8_t *b) { return (uint32_t)b[0] | (uint32_t)b[1] << 8 | (uint32_t)b[2] << 16 | (uint32_t)b[3] << 24; }
static uint32_t crc(uint32_t c, const uint8_t *b, size_t n) { /* CRC-32, as the ESP32's ROM has it: from here on over these */
  for (c = ~c; n--; b++)
    for (int k = (c ^= *b, 0); k < 8; k++) c = c & 1 ? c >> 1 ^ 0xedb88320u : c >> 1;
  return ~c;
}
static int state(const uint8_t *page, int i) { return page[32 + i / 4] >> i % 4 * 2 & 3; }
static const uint8_t *entry(const uint8_t *page, int i) { return page + 64 + i * 32; }
static bool all(const uint8_t *b, size_t n, uint8_t v) {
  while (n--)
    if (*b++ != v) return false;
  return true;
}
/* An item's first entry has a checksum of its own, and a blob's or a text's says what its bytes add up to. */
static bool head(const uint8_t *page, int i) {
  const uint8_t *e = entry(page, i);
  return crc(crc(0xffffffff, e, 4), e + 8, 24) == u32(e + 4) && e[2] && i + e[2] <= ENTRIES;
}
static int data_entries(const uint8_t *e) { return ((e[24] | e[25] << 8) + 31) / 32; }
static bool bytes(const uint8_t *page, int i) { /* they are there, and right. It doesn't ask e[2], how many entries it takes: that can be wrong, too */
  const uint8_t *e = entry(page, i);
  return (e[1] == BLOB || e[1] == TEXT) && i + 1 + data_entries(e) <= ENTRIES && crc(0xffffffff, e + 32, e[24] | (size_t)e[25] << 8) == u32(e + 28);
}
/* The item that starts at entry i, and in *n how many entries it takes. */
enum { NOTHING, WHOLE, GONE /* removed, or a power cut stopped its write or its removal */, UNFINISHED /* that write: only free entries can follow */, DAMAGED };
static int item(const uint8_t *page, int i, int *n) {
  const uint8_t *e = entry(page, i);
  int st = state(page, i), what = WHOLE;
  *n = 1;
  if (st == FREE) return NOTHING;
  if (st != WRITTEN) {
    /* What follows is its own, whatever its state says, if the checksum of the bytes is still right. But if the power went right after its
     * first entry, NVS gave the next ones to other items, and a value of one byte can fit one of those by chance. */
    if (head(page, i) && bytes(page, i) && !(i + 1 < ENTRIES && state(page, i + 1) == WRITTEN && head(page, i + 1))) *n = e[2];
    return GONE;
  }
  if (!head(page, i)) return DAMAGED;
  *n = e[2];
  for (int k = 1; k < *n; k++)
    if (state(page, i + k) == FREE) return UNFINISHED;
    else if (state(page, i + k) != WRITTEN) what = GONE;
  return what;
}
typedef struct { uint32_t is[8]; } spaces; /* numbers of namespaces. Ours has two if NVS lost sight of the first */
static void add(spaces *s, int n) { s->is[n / 32] |= 1u << n % 32; }
static bool in(const spaces *s, int n) { return s->is[n / 32] >> n % 32 & 1; }
static bool ours(const uint8_t *e, const spaces *mine, const char *name) { return in(mine, e[0]) && !strncmp((const char *)e + 8, name, 16); }

static bool header(const uint8_t *page) { /* one that NVS takes for a page in use: its checksum doesn't cover the state */
  uint32_t s = u32(page);
  return (s == 0xfffffffe || s == 0xfffffffc || s == 0xfffffff8) && page[8] >= 0xfe && crc(0xffffffff, page + 4, 24) == u32(page + 28);
}
/* A page that is in use and in order, or never was used. A header that a power cut stopped has nothing after it. */
static bool in_order(const uint8_t *page, bool *used) {
  *used = false;
  if (all(page + 32, PAGE - 32, 0xff)) return true;
  if (!header(page)) return false;
  *used = true;
  bool rest = false;
  for (int i = 0, n; i < ENTRIES; i += n) {
    int what = item(page, i, &n);
    if (what == DAMAGED || (rest && what != NOTHING)) return false;
    if (what == NOTHING || what == UNFINISHED) rest = true;
  }
  return true;
}

/* A page that is being freed was copied into the newest one. NVS takes that for cut short, erases the newest page and copies again. With
 * one wrong bit a full page looks like that too, and then the newest page's items are nowhere else. SIZE_MAX: nothing will be erased.
 * And before that it removes the last item of the newest page from the other pages, unless they are being freed. */
static size_t doomed(const st_port *p, uint8_t *page) {
  bool freeing = false, active = false;
  uint32_t last = 0;
  size_t newest = SIZE_MAX;
  for (uint32_t at = 0; at < p->size; at += PAGE) {
    if (!p->read(at, page, 32) || !header(page)) continue;
    freeing |= u32(page) == 0xfffffff8;
    if (newest == SIZE_MAX || u32(page + 4) >= last) newest = at, last = u32(page + 4), active = u32(page) == 0xfffffffe;
  }
  return freeing && active ? newest : SIZE_MAX;
}

int st_look(const st_port *p, const char *space, const char *name) {
  uint8_t *page = malloc(PAGE);
  spaces mine = {{0}}, known = {{1}}, fading = {{0}};
  bool sure = page != NULL, used;
  size_t lost = page ? doomed(p, page) : SIZE_MAX;
  bool beside = false, hidden = false; /* ours is on a page that isn't being freed; on a damaged one */
  uint8_t data = 0, index = 0; /* which of a blob's two versions are there: NVS writes the other one beside it before it removes one */
  uint8_t going = 0; /* and which are on the page that will be erased */
  int blobs = 0, indexes = 0;
  for (int pass = 0; page && pass < 2; pass++) /* first the number of our namespace, then what is in it */
    for (uint32_t at = 0; at < p->size; at += PAGE) {
      bool read = p->read(at, page, PAGE);
      if (!read || !in_order(page, &used)) {
        sure = false;
        for (int i = 0; read && pass && i < ENTRIES; i++) { /* NVS may take what is in here for the newer one, and remove the one that is whole */
          const uint8_t *e = entry(page, i);
          hidden |= state(page, i) == WRITTEN && (e[1] == BLOB || e[1] == INDEX) && ours(e, &mine, name);
        }
      } else
        for (int i = 0, n; used && i < ENTRIES; i += n) {
          const uint8_t *e = entry(page, i);
          if (item(page, i, &n) != WHOLE) continue;
          if (!pass) {
            if (e[0] || e[1] != 1) continue;
            add(&known, e[24]);
            if (!strncmp((const char *)e + 8, space, 16)) add(at == lost ? &fading : &mine, e[24]);
          } else if (at == lost) { /* only what is somewhere else, too, will stay */
            if (ours(e, &mine, name) || ours(e, &fading, name)) going |= e[e[1] == INDEX ? 29 : 3] & 0x80 ? 2 : 1;
            sure &= in(&known, e[0]) && !going;
          } else if (!in(&known, e[0]) || (in(&fading, e[0]) && !in(&mine, e[0]))) sure = false; /* whose is this? Its namespace has lost its name */
          else if (ours(e, &mine, name)) {
            beside |= u32(page) != 0xfffffff8;
            if (e[1] == INDEX) index |= e[29] & 0x80 ? 2 : 1, indexes++;
            else if (e[1] == BLOB) blobs++; /* also one that isn't whole: NVS may remove the whole one for it */
            if (e[1] == BLOB && bytes(page, i)) data |= e[3] & 0x80 ? 2 : 1;
            else sure &= e[1] == INDEX;
          }
        }
    }
  if (page) kv_zero(page, PAGE);
  free(page);
  /* Two of them: the power went while a new one was written over this one. NVS clears up at its start, and sometimes that leaves neither. */
  if (blobs > 1 || indexes > 1 || hidden || (going && beside) || (going & ~(data & index))) return ST_UNSURE; /* the last: only the one before it would stay */
  /* one half alone is a write that was cut short, or damage: it can't be told */
  return data & index ? ST_THERE : sure && !(data | index) ? ST_NONE : ST_UNSURE;
}

/* NVS never reads a page without a right header, and erases it before it uses it again. Is this the one it was erasing when the power went?
 * Then it had copied what it needs. One wrong bit isn't enough for that: such a page can hold another edition's only copy. */
static bool half_erased(uint8_t *page) {
  bool used, one = false;
  if (header(page)) return false;
  for (int b = 0; !one && b < 32 * 8; b++) {
    page[b / 8] ^= (uint8_t)(1 << b % 8);
    one = header(page) && in_order(page, &used);
    page[b / 8] ^= (uint8_t)(1 << b % 8);
  }
  return !one;
}

static bool overwrite(const st_port *p, uint32_t at, const uint8_t *page, int i) {
  static const uint8_t zero[32];
  const uint8_t *e = entry(page, i);
  return all(e, 32, 0) || all(e, 32, 0xff) || p->write(at + 64 + (uint32_t)i * 32, zero, 32);
}
bool st_clear(const st_port *p, const char *space, const char *name) {
  uint8_t *page = malloc(PAGE);
  spaces mine = {{0}}, theirs = {{0}};
  bool ok = page != NULL;
  for (int pass = 0; ok && pass < 2; pass++)
    for (uint32_t at = 0; ok && at < p->size; at += PAGE) {
      ok = p->read(at, page, PAGE);
      bool used = ok && header(page), rest = ok && pass && half_erased(page);
      for (int i = 0; ok && i < ENTRIES; i++) {
        const uint8_t *e = entry(page, i);
        int st = state(page, i), its = 0; /* so many entries after it are its own: their checksum says so */
        bool named = head(page, i);
        if (named && bytes(page, i)) its = data_entries(e);
        if (!pass) {
          if (named && st == WRITTEN && !e[0] && e[1] == 1) add(strncmp((const char *)e + 8, space, 16) ? &theirs : &mine, e[24]);
        } else if (rest) {
          ok = overwrite(p, at, page, i);
        } else if (named && (strncmp((const char *)e + 8, name, 16) || (in(&theirs, e[0]) && !in(&mine, e[0])))) {
          i += its; /* certainly somebody else's: it stays, in use or not */
        } else if (used ? st < WRITTEN : st != WRITTEN) {
          /* NVS has thrown it away. It's ours, or a power cut has damaged its name, and nobody can tell any more whose it was. The name goes last. */
          for (int k = its; ok && k >= 0; k--) ok = overwrite(p, at, page, i + k);
          i += its;
        } else if (named && e[1] == BLOB && ours(e, &mine, name)) {
          /* It isn't thrown away: NVS didn't start, or never reads this page. Without a right checksum its own are those up to the next item's name */
          for (int k = 1; ok && (k <= its || (k < e[2] && !head(page, i + k))); k++) ok = overwrite(p, at, page, i + k);
        }
      }
    }
  if (page) kv_zero(page, PAGE);
  free(page);
  return ok;
}

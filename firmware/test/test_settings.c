/* The look at older firmware's settings (src/core/settings.c) on a page that ESP-IDF's own NVS wrote: the firmware from before the
 * vault, in Espressif QEMU, with the words of SEP-0005's published test phrase. Then with every one of its bits wrong, and with every
 * page that can't be read. What a real NVS makes of the same damage is pin.qemu.ts's part.
 *   make -C firmware/test settings        Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "../orak_stellar/src/core/settings.c"
#include <stdio.h>

static const uint8_t REAL[192] = { /* and 0xff to the end of the page */
  0xfe, 0xff, 0xff, 0xff, 0x00, 0x00, 0x00, 0x00, 0xfe, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff,
  0xff, 0xff, 0xff, 0xff, 0x84, 0x2d, 0xba, 0xb9, 0xaa, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff,
  0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x00, 0x01, 0x01, 0xff, 0xe3, 0x3e, 0xcf, 0x3b,
  0x6f, 0x72, 0x61, 0x6b, 0x2d, 0x78, 0x6c, 0x6d, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff,
  0x01, 0x42, 0x02, 0x00, 0x26, 0x71, 0xe3, 0xf3, 0x65, 0x6e, 0x74, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x20, 0x00, 0xff, 0xff, 0x00, 0x22, 0xa0, 0xa7, 0x15, 0x0d, 0xf9, 0xe3, 0xab, 0x10, 0xf3, 0xf8, 0xf1, 0x42, 0x8d, 0x72, 0x3a, 0x65, 0x39, 0x66,
  0x2e, 0x18, 0x1e, 0xc8, 0x78, 0x13, 0x55, 0x39, 0x6c, 0xec, 0x5f, 0xc2, 0xce, 0x08, 0xd7, 0x60, 0x01, 0x48, 0x01, 0xff, 0xc7, 0xd1, 0x0d, 0xf7,
  0x65, 0x6e, 0x74, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x20, 0x00, 0x00, 0x00, 0x01, 0x00, 0xff, 0xff,
};
enum { SPACE = 64, DATA = 96, BYTES = 128, IDX = 160, STATES = 32 }; /* its four entries: "orak-xlm", then "ent" */
#define SIZE (5 * PAGE)
static uint8_t F[SIZE], WAS[SIZE];
static long DEAD = -1;
static int CHECKS, FAILED;
#define CHECK(c, ...) do { CHECKS++; if (!(c)) { FAILED++; printf("FAIL "); printf(__VA_ARGS__); printf("\n"); if (FAILED > 20) exit(1); } } while (0)
void kv_zero(void *p, size_t n) { memset(p, 0, n); }
static bool f_read(uint32_t at, void *to, size_t n) {
  if (DEAD >= at && DEAD < (long)(at + n)) return false;
  return memcpy(to, F + at, n) != NULL;
}
static int WRITES = -1; /* so many more, and then the power goes */
static bool f_write(uint32_t at, const void *b, size_t n) {
  if (!WRITES) return false;
  if (WRITES > 0) WRITES--;
  for (size_t i = 0; i < n; i++) F[at + i] &= ((const uint8_t *)b)[i];
  return true;
}
static const st_port P = {f_read, f_write, SIZE};
static int look(void) {
  memcpy(WAS, F, SIZE);
  int r = st_look(&P, "orak-xlm", "ent");
  CHECK(!memcmp(WAS, F, SIZE), "a look changes nothing");
  return r;
}
static void phone(int page) { /* the real page, at this place */
  memset(F, 0xff, SIZE);
  memcpy(F + page * PAGE, REAL, sizeof REAL);
}
static void set_state(uint8_t *page, int i, int s) { page[STATES + i / 4] = (uint8_t)((page[STATES + i / 4] & ~(3 << i % 4 * 2)) | s << i % 4 * 2); }
static void seal(uint8_t *e) { /* its own checksum again */
  uint32_t c = crc(crc(0xffffffff, e, 4), e + 8, 24);
  for (int i = 0; i < 4; i++) e[4 + i] = (uint8_t)(c >> 8 * i);
}

enum { OTHER = SPACE + 6 * 32 };
static void two_wallets(void) { /* ours and another edition's, numbers 2 and 3, on one page */
  static const char *const names[] = {"orak-app", "orak-xlm", "orak-sol"};
  phone(0);
  for (int i = 0; i < 3; i++) {
    uint8_t *e = F + SPACE + i * 32;
    memcpy(e, REAL + SPACE, 32), memcpy(e + 8, names[i], 8), e[24] = (uint8_t)(i + 1), seal(e), set_state(F, i, WRITTEN);
  }
  for (int its = 0; its < 2; its++) {
    uint8_t *e = F + SPACE + (3 + its * 3) * 32;
    memcpy(e, REAL + DATA, 96), e[0] = e[64] = (uint8_t)(2 + its);
    if (its) for (int i = 0; i < 32; i++) e[32 + i] ^= 0x5a;
    uint32_t c = crc(0xffffffff, e + 32, 32);
    for (int i = 0; i < 4; i++) e[28 + i] = (uint8_t)(c >> 8 * i);
    seal(e), seal(e + 64);
    for (int i = 0; i < 3; i++) set_state(F, 3 + its * 3 + i, WRITTEN);
  }
}

int main(void) {
  uint8_t ent[32];
  memcpy(ent, REAL + BYTES, 32);

  for (int p = 0; p < 5; p++) {
    phone(p);
    CHECK(look() == ST_THERE, "page %d: the wallet is there", p);
  }
  memset(F, 0xff, SIZE);
  CHECK(look() == ST_NONE, "a new phone has none");
  phone(0);
  memset(F + SPACE, 0xff, 128), memset(F + STATES, 0xff, 32);
  CHECK(look() == ST_NONE, "a page that was only just begun has none");
  F[20] = 0x5a;
  CHECK(look() == ST_NONE, "nor one whose first write was cut short");
  phone(0);
  memset(F + DATA, 0xff, 96), memset(F + STATES, 0xff, 32), set_state(F, 0, WRITTEN);
  CHECK(look() == ST_NONE, "our namespace with nothing in it has none");
  phone(0);
  memcpy(F + SPACE + 8, "orak-sol", 8), seal(F + SPACE);
  CHECK(look() == ST_NONE, "another edition's wallet isn't ours");
  printf("ok   what is there, and what isn't\n");

  /* one wrong bit anywhere: it may still be found, or nobody knows. It is never "there is none" */
  int found = 0, unsure = 0;
  for (int bit = 0; bit < (int)sizeof REAL * 8; bit++) {
    phone(0);
    F[bit / 8] ^= (uint8_t)(1 << bit % 8);
    int r = look();
    CHECK(r != ST_NONE, "byte %d, bit %d wrong: it says there is none", bit / 8, bit % 8);
    r == ST_THERE ? found++ : unsure++;
  }
  printf("ok   one wrong bit in each of %d places: found %d times, unsure %d times, never \"none\"\n", (int)sizeof REAL * 8, found, unsure);
  for (int n = 0; n < 20000; n++) { /* and a page of nonsense beside it, or in its place */
    static uint32_t r = 1;
    phone(n % 2);
    for (int i = 0; i < 1 + n % 40; i++) r ^= r << 13, r ^= r >> 17, r ^= r << 5, F[r % 4096] ^= (uint8_t)(1 << (r >> 13) % 8);
    CHECK(look() != ST_NONE, "nonsense %d: it says there is none", n);
  }
  for (int p = 0; p < 5; p++) {
    phone(0);
    DEAD = p * PAGE + 100;
    CHECK(look() == (p ? ST_THERE : ST_UNSURE), "page %d can't be read", p);
    memset(F, 0xff, SIZE);
    CHECK(look() == ST_UNSURE, "page %d can't be read, and nothing is in the others", p);
    CHECK(!st_clear(&P, "orak-xlm", "ent"), "nor cleared");
    DEAD = -1;
  }
  printf("ok   pages that can't be read\n");

  /* power cuts of the older firmware */
  phone(0), set_state(F, 2, FREE), set_state(F, 3, FREE), memset(F + BYTES, 0xff, 64);
  CHECK(look() == ST_NONE, "a write that stopped before its bytes were in was never a wallet");
  phone(0), set_state(F, 3, FREE), memset(F + IDX, 0xff, 32);
  CHECK(look() == ST_UNSURE, "bytes without their index: nobody knows");
  phone(0), set_state(F, 1, ERASED), set_state(F, 2, ERASED), set_state(F, 3, ERASED);
  CHECK(look() == ST_NONE, "a wallet that was removed isn't there");
  phone(0), set_state(F, 1, ERASED), set_state(F, 3, ERASED);
  CHECK(look() == ST_NONE, "nor one whose removal was cut short");
  phone(0), set_state(F, 1, 1), set_state(F, 3, ERASED);
  CHECK(look() == ST_NONE, "at any moment of it");
  for (int st = 0; st < 3; st++) { /* another item, removed or half removed or not finished, and then the wallet */
    phone(0);
    memmove(F + DATA + 64, F + DATA, 96);
    F[DATA] = 9, memcpy(F + DATA + 8, "else", 4), seal(F + DATA); /* its bytes look like nothing NVS writes */
    set_state(F, 1, st == 2 ? WRITTEN : st), set_state(F, 2, st == 2 ? ERASED : WRITTEN);
    for (int i = 3; i < 6; i++) set_state(F, i, WRITTEN);
    CHECK(look() == ST_THERE, "a wallet after an item that was cut short (%d) is there", st);
    set_state(F, 2, FREE), set_state(F, 1, WRITTEN);
    CHECK(look() != ST_NONE, "nothing can follow a free entry (%d)", st);
  }

  /* a page that is being freed: NVS erases the newest one and copies again */
  phone(0), F[0] = 0xf8;
  memcpy(F + PAGE, REAL, sizeof REAL), F[PAGE + 4] = 1; /* the copy, on page number 1 */
  for (int i = 0, c = (int)crc(0xffffffff, F + PAGE + 4, 24); i < 4; i++) F[PAGE + 28 + i] = (uint8_t)((uint32_t)c >> 8 * i);
  CHECK(look() == ST_THERE, "a wallet that is being moved to another page is there");
  memset(F + PAGE + STATES, 0xff, 32), memset(F + PAGE + SPACE, 0xff, 128);
  CHECK(look() == ST_THERE, "also before its copy is");
  phone(0), F[0] = 0xf8;
  memcpy(F + PAGE, F, PAGE), memcpy(F + PAGE, REAL, 4), F[PAGE + 4] = 1;
  for (int i = 0, c = (int)crc(0xffffffff, F + PAGE + 4, 24); i < 4; i++) F[PAGE + 28 + i] = (uint8_t)((uint32_t)c >> 8 * i);
  for (int i = 1; i < 4; i++) set_state(F, i, ERASED);
  CHECK(look() == ST_UNSURE, "a wallet only on the page that NVS is about to erase: don't start it");
  F[0] = 0xfc;
  CHECK(look() == ST_THERE, "without that it is there");
  F[0] = 0xf8, F[SPACE + 9] ^= 4;
  CHECK(look() == ST_UNSURE, "nor when the page that is being freed is damaged as well");
  F[SPACE + 9] ^= 4;
  for (int i = 1; i < 4; i++) set_state(F + PAGE, i, ERASED);
  CHECK(look() == ST_NONE, "and with none on either there is none");
  phone(1), F[PAGE + 4] = 1; /* and its namespace's name is only there, too */
  memcpy(F, F + PAGE, 32), F[4] = 0, F[0] = 0xf8;
  for (int k = 0; k < 2; k++)
    for (uint32_t i = 0, c = crc(0xffffffff, F + k * PAGE + 4, 24); i < 4; i++) F[k * PAGE + 28 + i] = (uint8_t)(c >> 8 * i);
  CHECK(look() == ST_UNSURE, "a wallet and its namespace only on that page");
  phone(2), F[2 * PAGE] = 0xfc, F[2 * PAGE + 4] = 1; /* the wallet on a full page, while the name of its namespace is only on the newest */
  memcpy(F, F + 2 * PAGE, PAGE), memcpy(F + PAGE, F + 2 * PAGE, PAGE), F[4] = 0, F[0] = 0xf8, F[PAGE + 4] = 2, F[PAGE] = 0xfe;
  for (int i = 0; i < 4; i++) set_state(F, i, ERASED), set_state(F + PAGE, i, i ? ERASED : WRITTEN), i ? (void)0 : set_state(F + 2 * PAGE, i, ERASED);
  for (int k = 0; k < 3; k++)
    for (uint32_t i = 0, c = crc(0xffffffff, F + k * PAGE + 4, 24); i < 4; i++) F[k * PAGE + 28 + i] = (uint8_t)(c >> 8 * i);
  CHECK(look() == ST_UNSURE, "a wallet whose namespace is about to lose its name");
  F[0] = 0xfc;
  CHECK(look() == ST_THERE, "without that it is there");
  phone(0), F[0] = 0xfc; /* a new wallet was just written, and the power went before the old one was removed: NVS removes that first */
  memcpy(F + PAGE, REAL, sizeof REAL), F[PAGE + 4] = 2;
  memcpy(F + 2 * PAGE, REAL, 32), F[2 * PAGE + 4] = 1, F[2 * PAGE] = 0xfc, F[2 * PAGE + STATES] = 0xfc, memset(F + 2 * PAGE + SPACE, 0, 32);
  for (int k = 0; k < 3; k++)
    for (uint32_t i = 0, c = crc(0xffffffff, F + k * PAGE + 4, 24); i < 4; i++) F[k * PAGE + 28 + i] = (uint8_t)(c >> 8 * i);
  CHECK(look() == ST_UNSURE, "two copies: which one NVS keeps, or if it does, nobody knows");
  F[2 * PAGE] = 0xf8;
  CHECK(look() == ST_UNSURE, "least of all when it is about to remove the older one and to erase the page of the newer");
  printf("ok   a page that is being freed\n");
  /* the same cut, a moment earlier: the new one's bytes are in, their index isn't. If they are the last thing on the page in use, NVS takes
   * the old one's bytes for their double, and then has neither. It does that without any damage. */
  phone(0);
  memcpy(F + DATA + 96, F + DATA, 64), F[DATA + 96 + 3] = 0x80, seal(F + DATA + 96);
  set_state(F, 4, WRITTEN), set_state(F, 5, WRITTEN);
  CHECK(look() == ST_UNSURE, "a new wallet half written after the old one");
  phone(0), F[0] = 0xfc; /* or on the next page, where one wrong bit in the new one's bytes makes NVS drop them and remove the old one's index */
  memcpy(F + PAGE, REAL, sizeof REAL), F[PAGE + 4] = 1, F[PAGE + DATA + 3] = 0x80, seal(F + PAGE + DATA), F[PAGE + IDX + 29] = 0x80, seal(F + PAGE + IDX);
  memset(F + PAGE + SPACE, 0, 32), set_state(F + PAGE, 0, ERASED);
  for (int k = 0; k < 2; k++)
    for (uint32_t i = 0, c = crc(0xffffffff, F + k * PAGE + 4, 24); i < 4; i++) F[k * PAGE + 28 + i] = (uint8_t)(c >> 8 * i);
  CHECK(look() == ST_UNSURE, "an old and a new one, on two pages");
  F[0] = 0xf8; /* one wrong bit more, and NVS erases the new one's page and keeps the old one */
  CHECK(look() == ST_UNSURE, "and least of all where only the old one would stay");
  F[0] = 0xfc;
  F[PAGE + DATA + 5] ^= 0x80;
  CHECK(look() == ST_UNSURE, "also when the new one's page is damaged");
  memset(F + PAGE + DATA, 0, 96), set_state(F + PAGE, 1, ERASED), set_state(F + PAGE, 2, ERASED), set_state(F + PAGE, 3, WRITTEN);
  CHECK(look() == ST_THERE, "damage in what isn't ours doesn't shut anybody out");
  printf("ok   a wallet that was being replaced\n");

  /* The power goes right after an item's first entry, before its state is written. NVS marks that one entry as erased and gives the next
   * ones to other items, so what it says about them isn't true any more. */
  enum { DEAD_ONE = SPACE + 4 * 32, NEXT = DEAD_ONE + 32 };
  for (int its = 0; its < 3; its++) {
    phone(0);
    memcpy(F + NEXT, F + DATA, 96); /* somebody else's, and its index */
    for (int i = 0; i < 2; i++) memcpy(F + NEXT + i * 64 + 8, "els", 3), seal(F + NEXT + i * 64);
    for (int i = 5; i < 8; i++) set_state(F, i, its == 2 ? ERASED : WRITTEN); /* also one that was removed since: its own bytes are found by it */
    memcpy(F + DEAD_ONE, F + DATA, 32), set_state(F, 4, ERASED);
    if (its) memset(F + DEAD_ONE + 28, 0x5a, 4), seal(F + DEAD_ONE); /* our wallet's, whose bytes never came */
    else { /* a byte with the value 1: the next item starts with that, too, as the number of its namespace */
      const uint8_t one = 1;
      uint32_t c = crc(0xffffffff, &one, 1);
      F[DEAD_ONE + 2] = 2, memcpy(F + DEAD_ONE + 8, "one", 4), F[DEAD_ONE + 24] = 1;
      for (int i = 0; i < 4; i++) F[DEAD_ONE + 28 + i] = (uint8_t)(c >> 8 * i);
      seal(F + DEAD_ONE);
      CHECK(F[NEXT] == one, "the test's namespace has the number 1");
    }
    CHECK(look() == ST_THERE, "a first entry alone (%d) doesn't hide the wallet", its);
    memcpy(WAS, F, SIZE);
    CHECK(st_clear(&P, "orak-xlm", "ent"), "it clears");
    CHECK(!memcmp(F + NEXT, WAS + NEXT, SIZE - NEXT), "and leaves alone what is after a first entry alone (%d)", its);
    for (int i = 0; i < 32; i++) CHECK(!F[BYTES + i], "the wallet's own bytes are gone");
  }
  printf("ok   an item that is only its first entry\n");

  /* A new one was being written over the wallet, the power went, and at the next start it went again just as NVS marked that one as erased:
   * one bit of the two is enough for "written". NVS would remove the whole one for it. */
  phone(0);
  memcpy(F + SPACE + 4 * 32, F + DATA, 32), F[SPACE + 4 * 32 + 3] = 0x80, seal(F + SPACE + 4 * 32), memset(F + SPACE + 5 * 32, 0x5a, 16);
  set_state(F, 4, WRITTEN);
  CHECK(look() == ST_THERE, "a new one that isn't whole yet doesn't hide the wallet");
  set_state(F, 5, WRITTEN);
  CHECK(look() == ST_UNSURE, "one that looks written, but isn't whole, does: NVS would remove both");
  printf("ok   a new wallet that only looks written\n");

  /* The page before this one, copied and then half erased: erasing turns zeros into ones, a bit here and a bit there. Its name for us can still
   * read "orak-xlm", and its number another edition's. NVS never reads that page, but a clearing does, and that edition's wallet is in use. */
  for (int t = 0; t < 6000; t++) {
    static uint32_t seed = 1;
    two_wallets();
    memcpy(F + PAGE, F, PAGE);
    if (t < 256) F[PAGE] |= 1, F[PAGE + SPACE + 32 + t / 8] |= (uint8_t)(1 << t % 8); /* each bit of our name's entry, alone */
    else
      for (int at = PAGE, few = 2 + t % 60; at < 2 * PAGE; at++)
        for (int b = 0; b < 8; b++) {
          seed ^= seed << 13, seed ^= seed >> 17, seed ^= seed << 5;
          if (!(seed % (uint32_t)few)) F[at] |= (uint8_t)(1 << b);
        }
    if (header(F + PAGE)) continue; /* then NVS does read it */
    memcpy(WAS, F, SIZE);
    CHECK(st_clear(&P, "orak-xlm", "ent"), "it clears");
    CHECK(!memcmp(F + OTHER, WAS + OTHER, 96), "half-erased page %d: the other edition's wallet is whole", t);
    CHECK(all(F + SPACE + 4 * 32, 32, 0) && all(F + PAGE + SPACE + 4 * 32, 32, 0), "half-erased page %d: ours is gone from both", t);
  }
  printf("ok   a half-erased page can't pass another edition's number off as ours\n");

  /* One wrong bit in the states or in the other edition's three entries. NVS may drop that wallet for it, but its bytes aren't ours to clear. */
  for (int removed = 0; removed < 2; removed++)
    for (int bit = STATES * 8; bit < (OTHER + 96) * 8; bit++) {
      if (bit >= (STATES + 4) * 8 && bit < OTHER * 8) continue;
      two_wallets();
      for (int i = 3; removed && i < 6; i++) set_state(F, i, ERASED);
      F[bit / 8] ^= (uint8_t)(1 << bit % 8);
      memcpy(WAS, F, SIZE);
      CHECK(st_clear(&P, "orak-xlm", "ent"), "it clears");
      CHECK(!memcmp(F + OTHER, WAS + OTHER, 96), "bit %d wrong: the other edition's bytes are still there", bit);
      CHECK(!removed || all(F + SPACE + 4 * 32, 32, 0), "bit %d wrong: ours are gone", bit);
    }
  printf("ok   one wrong bit doesn't make another edition's wallet ours\n");

  /* A removed wallet, not cleared yet, with one wrong bit in how many entries it takes. The checksum of its bytes is still right, and
   * NVS has given the entries after it to somebody else. */
  for (int bit = 0; bit < 8; bit++) {
    phone(0);
    for (int i = 1; i < 4; i++) set_state(F, i, ERASED);
    for (int i = 4; i < 124; i += 3) { /* the rest of the page is somebody else's */
      memcpy(F + SPACE + i * 32, REAL + DATA, 96);
      for (int k = 0; k < 3; k += 2) memcpy(F + SPACE + (i + k) * 32 + 8, "els", 3), seal(F + SPACE + (i + k) * 32);
      for (int k = 0; k < 3; k++) set_state(F, i + k, WRITTEN);
    }
    F[DATA + 2] ^= 1 << bit;
    memcpy(WAS, F, SIZE);
    CHECK(st_clear(&P, "orak-xlm", "ent"), "it clears");
    CHECK(!memcmp(F + SPACE + 4 * 32, WAS + SPACE + 4 * 32, SIZE - SPACE - 4 * 32), "with %d instead of 2 entries it leaves the next ones alone", F[DATA + 2]);
    CHECK(all(F + BYTES, 32, 0), "with %d instead of 2 entries the wallet's own bytes are gone", F[DATA + 2]);
  }
  /* at the end of the page: nothing is read or written after it (the sanitizers see that) */
  for (int span = 0; span < 256; span++)
    for (int i = 123; i < 126; i++) {
      phone(0);
      set_state(F, 1, ERASED), memcpy(F + SPACE + i * 32, REAL + DATA, 32), set_state(F, i, ERASED);
      F[SPACE + i * 32 + 2] = (uint8_t)span;
      memcpy(F + PAGE, REAL, sizeof REAL), memcpy(F + PAGE + SPACE + 8, "orak-sol", 8), F[PAGE + SPACE + 24] = 2, seal(F + PAGE + SPACE);
      F[PAGE + DATA] = 2, seal(F + PAGE + DATA), F[PAGE + IDX] = 2, seal(F + PAGE + IDX), memcpy(WAS, F, SIZE);
      CHECK(st_clear(&P, "orak-xlm", "ent"), "it clears");
      CHECK(!memcmp(F + PAGE, WAS + PAGE, PAGE), "%d entries from entry %d: it wrote to the next page", span, i);
    }
  printf("ok   a wrong number of entries\n");

  /* Two copies, and before them the first entries alone of two writes that were cut short. The power goes after each write. */
  for (int cut = 0; cut < 8; cut++) {
    phone(0);
    memcpy(F + SPACE + 6 * 32, REAL + DATA, 64), memcpy(F + SPACE + 5 * 32, REAL + DATA, 32), memcpy(F + SPACE + 2 * 32, REAL + DATA, 64), F[SPACE + 5 * 32 + 28] ^= 1, F[DATA + 28] ^= 1;
    memcpy(F + SPACE + 4 * 32, REAL + IDX, 32), seal(F + DATA), seal(F + SPACE + 5 * 32);
    for (int i = 1; i < 8; i++) set_state(F, i, ERASED);
    WRITES = cut;
    bool done = st_clear(&P, "orak-xlm", "ent");
    WRITES = -1;
    CHECK(done == (cut >= 7), "%d writes are enough: %d", cut, done);
    CHECK(st_clear(&P, "orak-xlm", "ent"), "the next start clears the rest");
    for (int i = 0; i + 32 <= SIZE; i++) if (F[i] == ent[0] && !memcmp(F + i, ent, 32)) CHECK(0, "the power went after %d writes: the wallet is still at %d", cut, i);
  }
  printf("ok   a power cut while it clears\n");

  /* clearing: its bytes go wherever they are, and nothing else does */
  for (int how = 0; how < 12; how++) {
    phone(0);
    memcpy(F + 2 * PAGE, REAL, sizeof REAL); /* another edition's, the same name in another namespace: number 2 */
    memcpy(F + 2 * PAGE + SPACE + 8, "orak-sol", 8), F[2 * PAGE + SPACE + 24] = 2, seal(F + 2 * PAGE + SPACE);
    F[2 * PAGE + DATA] = 2, seal(F + 2 * PAGE + DATA), F[2 * PAGE + IDX] = 2, seal(F + 2 * PAGE + IDX);
    if (how == 1) for (int i = 1; i < 4; i++) set_state(F, i, ERASED); /* as NVS leaves it */
    if (how == 2) memcpy(F + 3 * PAGE, F, PAGE), F[3 * PAGE + 5] ^= 1; /* an older copy in a page that NVS can't read any more */
    if (how == 3) F[4] ^= 1, memcpy(F + PAGE, REAL, 96), memset(F + PAGE + STATES, 0xff, 32), set_state(F + PAGE, 0, WRITTEN); /* and where its namespace is in another page */
    if (how == 4) memcpy(F + 3 * PAGE, F, PAGE), memset(F + 3 * PAGE, 0xff, SPACE); /* and in one whose erasing a power cut stopped: its states are blank already */
    if (how == 5) memcpy(F + 3 * PAGE, F, PAGE), memset(F + 3 * PAGE, 0xff, BYTES); /* a bit later: its name, too, and only its bytes are left */
    if (how == 6) F[2 * PAGE] |= 1; /* one wrong bit, and the other edition's page looks as if it was never used */
    if (how == 7) F[2 * PAGE + 20] ^= 1; /* or can't be read any more. NVS erases it one day, not we */
    if (how == 8) set_state(F, 1, ERASED), set_state(F, 2, ERASED), F[DATA + 8] ^= 1, F[DATA + 24] ^= 4; /* an old copy whose name and length are damaged */
    if (how == 9) memcpy(F + 3 * PAGE, F, PAGE), F[3 * PAGE + 5] ^= 1, F[3 * PAGE + DATA + 8] ^= 2; /* the same on a page with two wrong bits: half erased */
    if (how == 10) memcpy(F + 3 * PAGE, F, PAGE), F[3 * PAGE + 5] ^= 1, F[3 * PAGE + DATA + 8] ^= 2, F[3 * PAGE + STATES] = 0x02; /* and removed before */
    if (how == 11) memcpy(F + 3 * PAGE, F, PAGE), F[3 * PAGE + 5] ^= 1, F[3 * PAGE + DATA + 8] ^= 2, F[3 * PAGE + STATES] = 0xfe; /* or its states blank already */
    memcpy(WAS, F, SIZE);
    CHECK(st_clear(&P, "orak-xlm", "ent"), "it clears");
    int others = 0;
    for (int i = 0; i < SIZE; i++) {
      bool its = i % PAGE >= BYTES && i % PAGE < BYTES + 32 && i / PAGE != 2;
      if ((how == 4 || how == 5 || how > 8) && i / PAGE == 3 && i % PAGE >= SPACE) its = true; /* nobody reads this page any more */
      if ((how == 1 || how == 8) && i >= DATA && i < BYTES + 64) its = true; /* thrown away, name and all */
      if (F[i] != WAS[i] && !its) others++;
    }
    CHECK(!others, "%d bytes of something else changed", others);
    for (int i = 0; i + 8 <= SIZE; i++) CHECK(i / PAGE == 2 || memcmp(F + i, ent + 8, 8), "a piece of it is still at %d", i);
    CHECK(!memcmp(F + 2 * PAGE + BYTES, ent, 32), "the other edition's wallet is whole");
  }
  printf("ok   clearing it\n\n%s: %d checks\n", FAILED ? "FAIL" : "PASS", CHECKS);
  return FAILED != 0;
}

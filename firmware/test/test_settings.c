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
static bool f_write(uint32_t at, const void *b, size_t n) {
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

  /* clearing: its bytes go wherever they are, and nothing else does */
  for (int how = 0; how < 4; how++) {
    phone(0);
    memcpy(F + 2 * PAGE, REAL, sizeof REAL); /* another edition's, the same name in another namespace: number 2 */
    memcpy(F + 2 * PAGE + SPACE + 8, "orak-sol", 8), F[2 * PAGE + SPACE + 24] = 2, seal(F + 2 * PAGE + SPACE);
    F[2 * PAGE + DATA] = 2, seal(F + 2 * PAGE + DATA), F[2 * PAGE + IDX] = 2, seal(F + 2 * PAGE + IDX);
    if (how == 1) for (int i = 1; i < 4; i++) set_state(F, i, ERASED); /* as NVS leaves it */
    if (how == 2) memcpy(F + 3 * PAGE, F, PAGE), F[3 * PAGE + 5] ^= 1; /* an older copy in a page that NVS can't read any more */
    if (how == 3) F[4] ^= 1, memcpy(F + PAGE, REAL, 96), memset(F + PAGE + STATES, 0xff, 32), set_state(F + PAGE, 0, WRITTEN); /* and where its namespace is in another page */
    memcpy(WAS, F, SIZE);
    CHECK(st_clear(&P, "orak-xlm", "ent"), "it clears");
    int others = 0;
    for (int i = 0; i < SIZE; i++) {
      bool its = i % PAGE >= BYTES && i % PAGE < BYTES + 32 && i / PAGE != 2;
      if (F[i] != WAS[i] && !its) others++;
    }
    CHECK(!others, "%d bytes of something else changed", others);
    for (int i = 0; i + 8 <= SIZE; i++) CHECK(i / PAGE == 2 || memcmp(F + i, ent + 8, 8), "a piece of it is still at %d", i);
    CHECK(!memcmp(F + 2 * PAGE + BYTES, ent, 32), "the other edition's wallet is whole");
  }
  printf("ok   clearing it\n\n%s: %d checks\n", FAILED ? "FAIL" : "PASS", CHECKS);
  return FAILED != 0;
}

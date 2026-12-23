/* The look at older firmware's settings (src/core/settings.c) against ESP-IDF 5.5.4's own NVS, on flash in memory: 3,000 phones, up to
 * twelve sessions each, with random writes and removals by other firmware, Wi-Fi and us, and power cuts in the middle of a write. Then
 * the same phones with one wrong bit: whenever the look says that NVS may start, NVS must still have the wallet afterwards, the same one, byte for byte.
 *   firmware/test/nvs/run.sh phones [how many] [seed]     Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "flash.h"
extern "C" void kv_zero(void *p, size_t n) { memset(p, 0, n); }
static bool KEPT;
static int look() { return st_look(&P, "orak-xlm", "ent"); }
static bool STARTED; // NVS did, the last time it was asked
static uint8_t GOT[32]; // and the wallet it gave, or zeros
static bool nvs_says() { // on a copy: a start of NVS changes the flash
  uint8_t keep[sizeof F], out[32]; memcpy(keep, F, sizeof F);
  long c = CUT; CUT = -1;
  Flash f; nvs::Storage s(&f); uint8_t ns; size_t n = 0;
  STARTED = s.init(0, 5) == ESP_OK;
  memset(GOT, 0, sizeof GOT);
  bool there = STARTED && s.createOrOpenNamespace("orak-xlm", false, ns) == ESP_OK && s.readItem(ns, nvs::ItemType::BLOB, "ent", out, 32) == ESP_OK;
  if (there) memcpy(GOT, out, sizeof GOT);
  if (!STARTED) KEPT = look() != ST_NONE; // our nvs_flash_init (board_vault.h) then lets nobody erase it
  memcpy(F, keep, sizeof F); CUT = c;
  return there;
}
// one session of a phone: opens NVS, does some of what Orak Solana, Wi-Fi and we do, and maybe loses power
static void session(bool with_wallet, int work, bool cut) {
  CUT = cut ? (long)(rnd() % 60) : -1; STEP = 0;
  Flash f;
  try {
    nvs::Storage s(&f);
    if (s.init(0, 5) != ESP_OK) return;
    uint8_t a, b, c;
    if (s.createOrOpenNamespace("gorak", true, a) != ESP_OK || s.createOrOpenNamespace("nvs.net80211", true, b) != ESP_OK) return;
    if (with_wallet && s.createOrOpenNamespace("orak-xlm", true, c) != ESP_OK) return;
    for (int i = 0; i < work; i++) {
      char key[16]; uint8_t v[600]; for (auto &x : v) x = (uint8_t)rnd();
      snprintf(key, sizeof key, "k%u", rnd() % 24);
      switch (rnd() % 8) {
        case 0: s.eraseItem(a, nvs::ItemType::ANY, key); break;
        case 1: s.writeItem(b, nvs::ItemType::BLOB, key, v, 1 + rnd() % 600); break;
        case 2: { for (int k = 0; k < 20; k++) v[k] = 'a' + v[k] % 26; v[20] = 0; s.writeItem(a, nvs::ItemType::SZ, key, v, 21); break; }
        case 3: { uint32_t x = rnd(); s.writeItem(b, nvs::ItemType::U32, key, &x, 4); break; }
        case 4: if (with_wallet) { uint8_t e[32]; for (auto &x : e) x = (uint8_t)rnd(); s.writeItem(c, nvs::ItemType::BLOB, "ent", e, 32); break; } [[fallthrough]];
        default: s.writeItem(a, nvs::ItemType::BLOB, key, v, 1 + rnd() % 96);
      }
    }
  } catch (Off) {}
  CUT = -1;
}
// One wrong bit in a phone that has a wallet: every bit of each page's state, which no checksum covers, and `more` bits anywhere.
static long DAMAGED, LOST, OLDER, ASKED, SHUT;
static void damage(int more) {
  if (!nvs_says()) return;
  uint8_t wallet[32]; memcpy(wallet, GOT, sizeof wallet);
  for (int i = 0; i < 5 * 32 + more; i++) {
    int at = i < 160 ? i / 32 * 4096 + i / 8 % 4 : (int)(rnd() % sizeof F), bit = i % 8;
    F[at] ^= 1 << bit;
    int says = look();
    // sure: NVS starts, and the app moves the wallet out right then. Or NVS gives up, and the wallet stays where it is
    bool has = says == ST_THERE && nvs_says(), older = has && memcmp(GOT, wallet, sizeof wallet); // another one: NVS brought back an earlier copy
    bool lost = says == ST_NONE || older || (says == ST_THERE && !has && (STARTED || !KEPT));
    DAMAGED++, OLDER += older, ASKED += says == ST_UNSURE, SHUT += says == ST_THERE && !STARTED;
    if (lost && ++LOST <= 5) printf("LOST: byte %d of page %d, bit %d: the look says %s\n", at % 4096, at / 4096, bit, says == ST_NONE ? "none" : older ? "there, and NVS has an older one" : "there");
    F[at] ^= 1 << bit;
  }
}
int main(int argc, char **argv) {
  int phones = argc > 1 ? atoi(argv[1]) : 3000;
  if (argc > 2) seed = (uint32_t)atoi(argv[2]);
  if (phones < 8 || !seed) return puts("phones: 8 or more; seed: not 0"), 1;
  long n[2][2][3] = {}, pages[6] = {};
  for (int phone = 0; phone < phones; phone++) {
    memset(F, 0xff, sizeof F);
    for (int day = 0; day < 1 + phone % 12; day++) {
      bool cut = rnd() % 3 == 0;
      session(phone % 2, 1 + rnd() % 40, cut);
      n[cut][nvs_says()][look()]++;
      if (phone % 8 == 7) damage(40);
      int used = 0;
      for (int p = 0; p < 5; p++) {
        bool blank = true;
        for (int i = 0; i < 4096; i++) blank &= F[p * 4096 + i] == 0xff;
        used += !blank;
      }
      pages[used]++;
    }
  }
  for (int cut = 0; cut < 2; cut++)
    for (int has = 0; has < 2; has++)
      printf("%-18s NVS %-14s the look says: none %4ld, there %4ld, unsure %4ld\n", cut ? "after a power cut:" : "after a clean stop:", has ? "has a wallet," : "has none,", n[cut][has][ST_NONE], n[cut][has][ST_THERE], n[cut][has][ST_UNSURE]);
  printf("pages in use, 1 to 5: %ld %ld %ld %ld %ld\n", pages[1], pages[2], pages[3], pages[4], pages[5]);
  printf("one wrong bit in a phone with a wallet: %ld times, not sure %ld times, NVS itself doesn't start %ld times, the wallet lost %ld times, %ld of them an older one in its place\n", DAMAGED, ASKED, SHUT, LOST, OLDER);
  bool ok = !LOST && !n[0][1][ST_NONE] && !n[1][1][ST_NONE] /* never "none" over a wallet */ && !n[0][0][ST_THERE] && !n[1][0][ST_THERE] /* nor "there", and then NVS loses it */;
  /* After a clean stop "can't tell" is only what an earlier cut left on a page: less than 1 in 500. In a short run that would be luck, so run.sh counts its four together. */
  long clean = n[0][0][ST_NONE] + n[0][1][ST_THERE], unsure = n[0][0][ST_UNSURE] + n[0][1][ST_UNSURE];
  printf("clean stops %ld, can't tell %ld\n", clean, unsure);
  ok &= clean < 10000 || unsure * 500 < clean;
  puts(ok ? "PASS" : "FAIL");
  return !ok;
}

/* The whole update on ESP-IDF 5.5.4's own NVS, on made-up phones. The firmware from before the vault saves its wallet, and a new one over it;
 * Orak Solana, Orak Base, Wi-Fi and the radio keep theirs in the same place; and the power goes now and then. Then come the starts of
 * this firmware, as board_vault.h does them: a look, NVS, the wallet into the vault, and its old copies cleared, with the plug pulled at any
 * step. In the end the wallet has to be in the vault, or still where it was; what is cleared must be nowhere in the flash; and everything
 * else must read back byte for byte. Then the wallet is wiped, as after ten wrong PINs, with the plug pulled again. The first idea for this is
 * the Orak Solana and Orak Base session's, for their editions.
 *   firmware/test/nvs/run.sh update [phones] [seed]     Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "flash.h"
#include <esp_rom_crc.h>
#include <map>
#include <memory>
#include <string>
#include <vector>
extern "C" {
#include "../../orak_stellar/src/core/vault.h"
}
typedef std::string bytes;
static const char SPACE[] = "orak-xlm", ENT[] = "ent";
static uint8_t V[KV_SECTORS * KV_SECTOR]; // the vault
static Flash FL;
static std::unique_ptr<nvs::Storage> S; // while NVS is up
static uint8_t NS;                      // our namespace, as Preferences opened it

/* ------------------------------------------------------------------ the board: board_vault.h, line by line */
static bool v_read(uint32_t at, void *to, size_t n) { memcpy(to, V + at, n); return true; }
static bool v_write(uint32_t at, const void *s, size_t n) {
  const uint8_t *b = (const uint8_t *)s;
  if (dies()) { Some not_yet; for (size_t i = 0; i < n; i++) V[at + i] &= b[i] | not_yet(); throw Off(); }
  for (size_t i = 0; i < n; i++) V[at + i] &= b[i];
  if (dies()) throw Off();
  return true;
}
static bool v_erase(uint32_t at) {
  if (dies()) { Some gone; for (int i = 0; i < KV_SECTOR; i++) V[at + i] |= gone(); throw Off(); }
  memset(V + at, 0xff, KV_SECTOR);
  if (dies()) throw Off();
  return true;
}
static void v_rng(uint8_t *b, size_t n) { while (n--) *b++ = (uint8_t)(rnd() >> 7); }
static uint32_t v_now() { static uint32_t now; return now += 100; }
static bool v_tidy() { return true; }
static int OLD;
static bool NVS_OFF;
static bool is_key(const char *k) { nvs::ItemType t; return S && S->findKey(NS, k, &t) == ESP_OK; }
static int v_old_load(kv_keys *k) {
  if (OLD == ST_NONE) return 0;
  k->kind = 1, k->n = 32;
  size_t n;
  return OLD == ST_THERE && is_key(ENT) && S->getItemDataSize(NS, nvs::ItemType::BLOB, ENT, n) == ESP_OK && n == 32 && S->readItem(NS, nvs::ItemType::BLOB, ENT, k->b, 32) == ESP_OK ? 1 : -1;
}
static bool v_old_erase() { return !NVS_OFF && !(is_key(ENT) && S->eraseItem(NS, nvs::ItemType::ANY, ENT) != ESP_OK) && st_clear(&P, SPACE, ENT); }
static const kv_port VAULT = {v_read, v_write, v_erase, v_rng, v_now, v_tidy, v_old_load, nullptr, nullptr, v_old_erase};
static bool nvs_up() {
  S.reset(new (std::nothrow) nvs::Storage(&FL));
  if (S->init(0, 5) != ESP_OK) S.reset(); // the wrapped nvs_flash_init() then lets nobody erase it
  return S != nullptr;
}
static bool put(const char *space, const char *k, const bytes &v) { // as Preferences does; one byte alone is a number to it
  uint8_t ns;
  if (!S || S->createOrOpenNamespace(space, true, ns) != ESP_OK) return false;
  return S->writeItem(ns, nvs::ItemType::BLOB, k, v.data(), v.size()) == ESP_OK;
}
static std::map<bytes, bytes> LATER; // what this firmware itself wrote after a start
static int TROUBLE; // as oa.c asks for it
static bool begin(long cut, bool wipe = false) { // one start of this firmware, with the wipe after ten wrong PINs. false: the power went
  CUT = cut, STEP = 0;
  bool on = true;
  try {
    OLD = st_look(&P, SPACE, ENT);
    NVS_OFF = OLD == ST_UNSURE && !kv_there(&VAULT);
    if (!NVS_OFF && nvs_up() && S->createOrOpenNamespace(SPACE, true, NS) != ESP_OK) S.reset();
    TROUBLE = kv_begin(&VAULT) || kv_has_keys() ? KV_FINE : kv_trouble();
    if (wipe && kv_has_keys()) kv_wipe(); // if it is stopped, the next start still sees ten tries, and carries on
    LATER.clear();
    if (cut < 0 && S) // and NVS goes on, over what st_clear() did beside it
      for (int i = 0; i < 2; i++) {
        bytes v(1 + rnd() % 40, 0); for (auto &x : v) x = (char)rnd();
        if (put(SPACE, i ? "tcal" : "kpmap", v)) LATER[bytes(SPACE) + (i ? "/tcal" : "/kpmap")] = v;
      }
  } catch (Off) { on = false; }
  S.reset(), CUT = -1;
  return on;
}

/* ------------------------------------------------------------------ the firmware before it */
static const struct { const char *space, *name; int size; } THEIRS[] = {
  {"gorak", "solkey", 56}, {"gorak", "key", 56}, {"gorak", "botkey", 40}, {"gorak", "backup_v1", 48}, {"gorak", "backup_ok", 32}, {"gorak", "kwords", 1}, {"gorak", "trot", 1},
  {"nvs.net80211", "sta.ssid", 36}, {"nvs.net80211", "sta.pswd", 65}, {"nvs.net80211", "sta.apinfo", 700}, {"nvs.net80211", "opmode", 0}, {"phy", "cal_data", 1904}, {"phy", "cal_mac", 6}};
static std::vector<bytes> WALLETS; // every one of ours that this phone ever had, the last write last
static bytes WRITING;              // what the last power cut stopped
static bytes HAD;                  // the wallet that this firmware itself used last, not what the next start of NVS makes of it
static void older(int work, bool cut) {
  CUT = cut ? (long)(rnd() % (work * 10)) : -1, STEP = 0;
  try {
    if (nvs_up()) {
      kv_keys k;
      OLD = ST_THERE, WRITING = "";
      if (S->createOrOpenNamespace(SPACE, true, NS) == ESP_OK) HAD = v_old_load(&k) == 1 ? bytes((char *)k.b, 32) : "";
      for (; work; work--) {
        bytes v;
        if (rnd() % 4 == 0) {
          v.resize(32); for (auto &x : v) x = (char)rnd();
          WRITING = bytes(SPACE) + "/" + ENT, WALLETS.push_back(v);
          if (!put(SPACE, ENT, v)) break; // it can be stored all the same, and the old one removed at the next start: either is right
          HAD = v;
        } else {
          auto &t = THEIRS[rnd() % (sizeof THEIRS / sizeof *THEIRS)];
          WRITING = bytes(t.space) + "/" + t.name;
          v.resize(t.size ? t.size : 1); for (auto &x : v) x = (char)rnd();
          if (v.size() == 1) v[0] = (char)(1 + rnd() % 4); // a flag or a direction, which looks like the number of a namespace
          uint8_t ns;
          if (t.size) put(t.space, t.name, v);
          else if (S->createOrOpenNamespace(t.space, true, ns) == ESP_OK) S->writeItem(ns, nvs::ItemType::U8, t.name, v.data(), 1);
        }
        WRITING = "";
      }
    }
  } catch (Off) {}
  S.reset(), CUT = -1;
}

/* ------------------------------------------------------------------ what is there */
static std::map<bytes, bytes> everything(bytes *wallet) { // that a start of NVS gives out. On a copy: it changes the flash
  static uint8_t keep[sizeof F];
  memcpy(keep, F, sizeof F);
  std::map<bytes, bytes> all;
  wallet->clear();
  if (nvs_up()) {
    std::vector<nvs_entry_info_t> list;
    nvs_opaque_iterator_t it = {};
    it.type = NVS_TYPE_ANY;
    for (bool more = S->findEntry(&it, nullptr); more; more = S->nextEntry(&it)) list.push_back(it.entry_info);
    for (auto &e : list) {
      uint8_t ns;
      size_t n = 1;
      bytes v(2000, 0);
      nvs::ItemType t = e.type == NVS_TYPE_BLOB ? nvs::ItemType::BLOB : (nvs::ItemType)e.type;
      if (S->createOrOpenNamespace(e.namespace_name, false, ns) != ESP_OK) continue;
      if (t == nvs::ItemType::BLOB && S->getItemDataSize(ns, t, e.key, n) != ESP_OK) continue;
      if (S->readItem(ns, t, e.key, &v[0], n) != ESP_OK) continue;
      bytes name = bytes(e.namespace_name) + "/" + e.key;
      if (name == bytes(SPACE) + "/" + ENT) *wallet = v.substr(0, n);
      else all[name] = v.substr(0, n);
    }
  }
  S.reset();
  memcpy(F, keep, sizeof F);
  return all;
}
static bool holds(const uint8_t *f, size_t n, const bytes &w) {
  for (const uint8_t *p = f; (p = (const uint8_t *)memchr(p, w[0], f + n - p)) && p + w.size() <= f + n; p++)
    if (!memcmp(p, w.data(), w.size())) return true;
  return false;
}
static bool in_flash(const bytes &w) { return holds(F, sizeof F, w); }
/* A piece of it, on an entry of its own: a write or an erase that was stopped has left some of its zeros and no others (24 or more: by chance that
 * is one in 16 million), or NVS wrote over it and three bits in four still are its. */
static bool piece(const uint8_t *e, const bytes &w) {
  uint64_t a[4], b[4], others = 0;
  memcpy(a, e, 32), memcpy(b, w.data(), 32);
  int zeros = 0, other = 0;
  for (int i = 0; i < 4; i++) others |= ~a[i] & b[i], zeros += __builtin_popcountll(~a[i]), other += __builtin_popcountll(a[i] ^ b[i]);
  return (!others && zeros >= 24) || other <= 64;
}
static bool in_vault(const bytes &w) { // the same for the vault's own flash, where it can begin at any byte
  for (size_t at = 0; at + 32 <= sizeof V; at++) if (piece(V + at, w)) return true;
  return false;
}
static bool left(const bytes &w) { // anything of it, anywhere
  for (size_t at = 0; at < sizeof F; at += 32) if (piece(F + at, w)) return true;
  return in_flash(w);
}

static bool whole(const bytes &w) { // it stands there in good order, written and not removed, whatever is around it
  for (size_t at = 0; w.size() && at < sizeof F; at += 4096)
    for (int i = 0; i < 125; i++) {
      const uint8_t *e = F + at + 64 + i * 32;
      if ((F[at + 32 + i / 4] >> i % 4 * 2 & 3) == 2 && (F[at + 32 + (i + 1) / 4] >> (i + 1) % 4 * 2 & 3) == 2 && e[1] == 0x42 && !strncmp((const char *)e + 8, ENT, 16) && !memcmp(e + 32, w.data(), 32)) return true;
    }
  return false;
}
static long UPDATES, CUTS, MOVED, HAD_NONE, HIDDEN, HELD, PIECES, IN_VAULT, GIVEN_UP, DROPPED, SETTLED, SEEN, OVER, WIPES, STUCK, BAD;
static bool stands(const char *k, const bytes &v) { // all its bytes are there, whatever its state says. Only NVS writes the states, and we the bytes
  for (size_t at = 0; at < sizeof F; at += 4096)
    for (int i = 0; i < 125; i++) {
      const uint8_t *e = F + at + 64 + i * 32;
      if (e[1] == 0x42 && !strncmp((const char *)e + 8, k, 16) && (e[24] | e[25] << 8) == (int)v.size() && i + 1 + (v.size() + 31) / 32 <= 126 && !memcmp(e + 32, v.data(), v.size())) return true;
    }
  return false;
}
static std::map<bytes, long> WHY;
static void fault(const bytes &what) { BAD++, WHY[what]++; }
static bytes crc_of(const uint8_t *b, size_t n) {
  uint32_t c = esp_rom_crc32_le(0xffffffff, b, n);
  return bytes((char *)&c, 4);
}
static void watch(uint32_t at, size_t n) { // a clearing may overwrite our wallets, and what NVS has thrown away. Nothing that is in use
  const uint8_t *page = F + at / 4096 * 4096;
  uint32_t state = page[0] | page[1] << 8 | page[2] << 16 | (uint32_t)page[3] << 24;
  if ((state != 0xfffffffe && state != 0xfffffffc && state != 0xfffffff8) || memcmp(page + 28, crc_of(page + 4, 24).data(), 4)) return; // NVS never reads such a page
  SEEN++;
  int i = (int)(at % 4096 - 64) / 32;
  if (at % 4096 < 64 || (at - 64) % 32 || n != 32) fault("a clearing wrote beside an entry");
  else if ((page[32 + i / 4] >> i % 4 * 2 & 3) == 2) {
    for (auto &w : WALLETS) if (!memcmp(F + at, w.data(), 32)) return;
    OVER++, fault("a clearing wrote over an entry in use");
  }
}
static long over; // before this update
static void rest(const std::map<bytes, bytes> &before, int cuts) { // everything else still reads back byte for byte
  bytes now;
  auto after = everything(&now);
  if (WRITING.size()) after.erase(WRITING);
  for (auto &x : LATER) if (after[x.first] != x.second) {
    if (stands(x.first.c_str() + sizeof SPACE, x.second)) DROPPED++; // NVS wrote it over entries that it took for free and that weren't
    else fault("what it wrote itself is gone");
  }
  after.erase(bytes(SPACE) + "/tcal"), after.erase(bytes(SPACE) + "/kpmap");
  if (after == before) return;
  bytes what = "something appeared";
  for (auto &x : before) if (after[x.first] != x.second) { what = x.first; break; }
  if (cuts && OVER == over) SETTLED++; // NVS did that itself, in a start that lost power: no write of ours was over an entry in use
  else fault(what + " is lost or changed");
}
static void wipe(int cuts, const std::map<bytes, bytes> &before) { // the same phone after ten wrong PINs, with the power going in the middle
  uint32_t keep = seed;
  seed ^= 0x5a17;
  WIPES++;
  for (auto &w : WALLETS) IN_VAULT += in_vault(w);
  for (int i = 0; i < cuts; i++) CUTS += !begin((long)(rnd() % 400), true);
  begin(-1, true), begin(-1);
  kv_keys k;
  if (kv_read(&k)) fault("a wiped wallet opens");
  if (TROUBLE == KV_HIDDEN) STUCK++;
  else if (TROUBLE != KV_FINE) fault("the vault is damaged after a wipe");
  for (auto &w : WALLETS) if (left(w) || in_vault(w)) { fault("a wiped wallet, or a piece of it, is still in the flash"); break; }
  rest(before, cuts);
  seed = keep;
}
static void update(int cuts, long at) { // so many starts that lose power, the first one at this step (-1: anywhere), and then two whole ones
  static uint8_t before_f[sizeof F];
  bytes wallet;
  bool there = whole(HAD);
  GIVEN_UP += HAD.size() && !there && WRITING.empty(); // as with a setting below: the next start of NVS loses it, whoever starts
  bool clean = WRITING.empty(), mid = WRITING == bytes(SPACE) + "/" + ENT; // mid: a new wallet was being written over the old one, and either is right
  auto before = everything(&wallet);
  if (!clean) before.erase(WRITING); // after a second cut NVS may settle on its old or its new value, also without us
  memcpy(before_f, F, sizeof F), memset(V, 0xff, sizeof V);
  UPDATES++, over = OVER;
  for (int i = 0; i < cuts; i++) CUTS += !begin(!i && at >= 0 ? at : (long)(rnd() % (rnd() % 2 ? 60 : 400)));
  begin(-1), begin(-1); // the second one clears what a cut left over
  kv_keys k;
  bool in = kv_read(&k);
  bytes got((char *)k.b, in ? 32 : 0);
  bool ours = in && (got == HAD || (mid && got == WALLETS.back()));
  if (in && !ours) fault("another wallet is in the vault");
  else if (in) {
    MOVED++;
    for (auto &w : WALLETS) if (left(w)) { fault(w == got ? "its old copy, or a piece of it, is still in the flash" : "an earlier wallet, or a piece of it, is still in the flash"); break; }
  } else if (TROUBLE == KV_HIDDEN) { // "can't read its settings"
    HIDDEN++;
    if (there && !whole(HAD)) fault("it can't read its settings, and the wallet isn't there any more");
  } else if (TROUBLE != KV_FINE) fault(TROUBLE == KV_DAMAGED ? "the vault says that it is damaged" : "the vault says that the memory doesn't answer");
  else if (there || wallet.size()) fault("it takes itself for a new phone");
  else HAD_NONE++;
  rest(before, cuts);
  if (in) wipe(cuts, before);
  memcpy(F, before_f, sizeof F);
}
int main(int argc, char **argv) {
  int phones = argc > 1 ? atoi(argv[1]) : 3000;
  if (argc > 2) seed = (uint32_t)atoi(argv[2]);
  if (phones < 8 || !seed) return puts("phones: 8 or more; seed: not 0"), 1;
  WATCH = watch;
  for (int phone = 0; phone < phones; phone++) {
    memset(F, 0xff, sizeof F), WALLETS.clear(), WRITING = HAD = "";
    int busy = phone % 3 ? 6 : 40; // so many settings that NVS has to free pages
    for (int days = 1 + rnd() % 8; days; days--) older(1 + rnd() % busy, rnd() % 2);
    bytes w; everything(&w), HELD += w.size() && in_flash(w); // the search does find them
    for (auto &x : WALLETS) PIECES += left(x) && !in_flash(x); // and pieces, too
    for (int cuts = 0; cuts < 4; cuts++) update(cuts, -1);
    if (phone % 32 == 5) for (long at = 0; at < 240; at++) update(1 + at % 2, at); // every step of the first start, one after the other
  }
  printf("%ld updates with %ld power cuts in them: %ld wallets moved, %ld phones had none, %ld times it can't read its settings. After %ld of them a wipe: then %ld times. Lost or left over: %ld times. ESP-IDF's store itself had lost %ld wallets before, and %ld settings after a cut in its own start\n", UPDATES, CUTS, MOVED, HAD_NONE, HIDDEN, WIPES, STUCK, BAD, GIVEN_UP, DROPPED + SETTLED);
  for (auto &x : WHY) printf("FAIL %6ld times: %s\n", x.second, x.first.c_str());
  bool ok = !BAD && HELD && PIECES && IN_VAULT && SEEN && CUTS && MOVED && HAD_NONE && WIPES;
  printf("%ld entries overwritten while clearing, %ld of them in use by somebody else\n", SEEN, OVER);
  printf("before the updates %ld phones had a whole wallet in the flash, and there were %ld pieces of one; before a wipe the vault held one %ld times\n", HELD, PIECES, IN_VAULT);
  puts(ok ? "PASS" : "FAIL");
  return !ok;
}

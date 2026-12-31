/* BIP39 backup words, SHA-512 / HMAC / PBKDF2 and SLIP-0010 ed25519: see bip39.h.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "bip39.h"
#include "hash.h"
#include "bip39_words.h"
#include <string.h>

/* ------------------------------------------------------------------ SHA-512 (FIPS 180-4) */
static const uint64_t K512[80] = {
  0x428a2f98d728ae22ULL, 0x7137449123ef65cdULL, 0xb5c0fbcfec4d3b2fULL, 0xe9b5dba58189dbbcULL, 0x3956c25bf348b538ULL,
  0x59f111f1b605d019ULL, 0x923f82a4af194f9bULL, 0xab1c5ed5da6d8118ULL, 0xd807aa98a3030242ULL, 0x12835b0145706fbeULL,
  0x243185be4ee4b28cULL, 0x550c7dc3d5ffb4e2ULL, 0x72be5d74f27b896fULL, 0x80deb1fe3b1696b1ULL, 0x9bdc06a725c71235ULL,
  0xc19bf174cf692694ULL, 0xe49b69c19ef14ad2ULL, 0xefbe4786384f25e3ULL, 0x0fc19dc68b8cd5b5ULL, 0x240ca1cc77ac9c65ULL,
  0x2de92c6f592b0275ULL, 0x4a7484aa6ea6e483ULL, 0x5cb0a9dcbd41fbd4ULL, 0x76f988da831153b5ULL, 0x983e5152ee66dfabULL,
  0xa831c66d2db43210ULL, 0xb00327c898fb213fULL, 0xbf597fc7beef0ee4ULL, 0xc6e00bf33da88fc2ULL, 0xd5a79147930aa725ULL,
  0x06ca6351e003826fULL, 0x142929670a0e6e70ULL, 0x27b70a8546d22ffcULL, 0x2e1b21385c26c926ULL, 0x4d2c6dfc5ac42aedULL,
  0x53380d139d95b3dfULL, 0x650a73548baf63deULL, 0x766a0abb3c77b2a8ULL, 0x81c2c92e47edaee6ULL, 0x92722c851482353bULL,
  0xa2bfe8a14cf10364ULL, 0xa81a664bbc423001ULL, 0xc24b8b70d0f89791ULL, 0xc76c51a30654be30ULL, 0xd192e819d6ef5218ULL,
  0xd69906245565a910ULL, 0xf40e35855771202aULL, 0x106aa07032bbd1b8ULL, 0x19a4c116b8d2d0c8ULL, 0x1e376c085141ab53ULL,
  0x2748774cdf8eeb99ULL, 0x34b0bcb5e19b48a8ULL, 0x391c0cb3c5c95a63ULL, 0x4ed8aa4ae3418acbULL, 0x5b9cca4f7763e373ULL,
  0x682e6ff3d6b2b8a3ULL, 0x748f82ee5defb2fcULL, 0x78a5636f43172f60ULL, 0x84c87814a1f0ab72ULL, 0x8cc702081a6439ecULL,
  0x90befffa23631e28ULL, 0xa4506cebde82bde9ULL, 0xbef9a3f7b2c67915ULL, 0xc67178f2e372532bULL, 0xca273eceea26619cULL,
  0xd186b8c721c0c207ULL, 0xeada7dd6cde0eb1eULL, 0xf57d4f7fee6ed178ULL, 0x06f067aa72176fbaULL, 0x0a637dc5a2c898a6ULL,
  0x113f9804bef90daeULL, 0x1b710b35131c471bULL, 0x28db77f523047d84ULL, 0x32caab7b40c72493ULL, 0x3c9ebe0a15c9bebcULL,
  0x431d67c49c100d4cULL, 0x4cc5d4becb3e42b6ULL, 0x597f299cfc657e2aULL, 0x5fcb6fab3ad6faecULL, 0x6c44198c4a475817ULL};

#define ROR(x, n) (((x) >> (n)) | ((x) << (64 - (n))))
static void block(uint64_t h[8], const uint8_t *p) {
  uint64_t w[80], a, b, c, d, e, f, g, k;
  for (int i = 0; i < 16; i++) {
    w[i] = 0;
    for (int j = 0; j < 8; j++) w[i] = w[i] << 8 | p[i * 8 + j];
  }
  for (int i = 16; i < 80; i++) {
    uint64_t s0 = ROR(w[i - 15], 1) ^ ROR(w[i - 15], 8) ^ (w[i - 15] >> 7);
    uint64_t s1 = ROR(w[i - 2], 19) ^ ROR(w[i - 2], 61) ^ (w[i - 2] >> 6);
    w[i] = w[i - 16] + s0 + w[i - 7] + s1;
  }
  a = h[0]; b = h[1]; c = h[2]; d = h[3]; e = h[4]; f = h[5]; g = h[6]; k = h[7];
  for (int i = 0; i < 80; i++) {
    uint64_t S1 = ROR(e, 14) ^ ROR(e, 18) ^ ROR(e, 41);
    uint64_t ch = (e & f) ^ (~e & g);
    uint64_t t1 = k + S1 + ch + K512[i] + w[i];
    uint64_t S0 = ROR(a, 28) ^ ROR(a, 34) ^ ROR(a, 39);
    uint64_t mj = (a & b) ^ (a & c) ^ (b & c);
    uint64_t t2 = S0 + mj;
    k = g; g = f; f = e; e = d + t1; d = c; c = b; b = a; a = t1 + t2;
  }
  h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += k;
  orak_gone(w, sizeof w);
}

void gk_sha512_init(gk_sha512 *c) {
  static const uint64_t IV[8] = {0x6a09e667f3bcc908ULL, 0xbb67ae8584caa73bULL, 0x3c6ef372fe94f82bULL, 0xa54ff53a5f1d36f1ULL,
                                 0x510e527fade682d1ULL, 0x9b05688c2b3e6c1fULL, 0x1f83d9abfb41bd6bULL, 0x5be0cd19137e2179ULL};
  memcpy(c->h, IV, sizeof IV);
  c->len = 0;
  c->n = 0;
}
void gk_sha512_update(gk_sha512 *c, const uint8_t *d, size_t n) {
  c->len += n;
  while (n) {
    size_t take = 128 - c->n < n ? 128 - c->n : n;
    memcpy(c->buf + c->n, d, take);
    c->n += take;
    d += take;
    n -= take;
    if (c->n == 128) { block(c->h, c->buf); c->n = 0; }
  }
}
void gk_sha512_final(gk_sha512 *c, uint8_t out[64]) {
  uint64_t bits = c->len * 8;
  uint8_t pad = 0x80;
  gk_sha512_update(c, &pad, 1);
  uint8_t z = 0;
  while (c->n != 112) gk_sha512_update(c, &z, 1);
  uint8_t L[16] = {0};
  for (int i = 0; i < 8; i++) L[15 - i] = (uint8_t)(bits >> (8 * i));
  gk_sha512_update(c, L, 16);
  for (int i = 0; i < 8; i++)
    for (int j = 0; j < 8; j++) out[i * 8 + j] = (uint8_t)(c->h[i] >> (56 - 8 * j));
  orak_gone(c, sizeof *c);
}
void gk_sha512_once(const uint8_t *d, size_t n, uint8_t out[64]) {
  gk_sha512 c;
  gk_sha512_init(&c);
  gk_sha512_update(&c, d, n);
  gk_sha512_final(&c, out);
}

/* HMAC with the inner and outer states kept, so PBKDF2's 2048 rounds hash 2 blocks each, not 4 */
typedef struct { gk_sha512 in, out; } hmac_key;
static void hmac_setup(hmac_key *k, const uint8_t *key, size_t klen) {
  uint8_t kb[128] = {0}, pad[128];
  if (klen > 128) gk_sha512_once(key, klen, kb);
  else memcpy(kb, key, klen);
  for (int i = 0; i < 128; i++) pad[i] = kb[i] ^ 0x36;
  gk_sha512_init(&k->in);
  gk_sha512_update(&k->in, pad, 128);
  for (int i = 0; i < 128; i++) pad[i] = kb[i] ^ 0x5c;
  gk_sha512_init(&k->out);
  gk_sha512_update(&k->out, pad, 128);
  orak_gone(kb, sizeof kb);
  orak_gone(pad, sizeof pad);
}
static void hmac_run(const hmac_key *k, const uint8_t *a, size_t an, const uint8_t *b, size_t bn, uint8_t out[64]) {
  gk_sha512 c = k->in;
  uint8_t ih[64];
  gk_sha512_update(&c, a, an);
  if (bn) gk_sha512_update(&c, b, bn);
  gk_sha512_final(&c, ih);
  c = k->out;
  gk_sha512_update(&c, ih, 64);
  gk_sha512_final(&c, out);
  orak_gone(ih, sizeof ih);
}
void gk_hmac_sha512(const uint8_t *key, size_t klen, const uint8_t *msg, size_t mlen, uint8_t out[64]) {
  hmac_key k;
  hmac_setup(&k, key, klen);
  hmac_run(&k, msg, mlen, NULL, 0, out);
  orak_gone(&k, sizeof k);
}
void gk_pbkdf2_sha512(const uint8_t *pw, size_t pwlen, const uint8_t *salt, size_t slen, uint32_t iter, uint8_t *out, size_t outlen) {
  hmac_key k;
  uint8_t u[64], t[64];
  static const uint8_t one[4] = {0, 0, 0, 1};
  hmac_setup(&k, pw, pwlen);
  hmac_run(&k, salt, slen, one, 4, u);
  memcpy(t, u, 64);
  for (uint32_t i = 1; i < iter; i++) {
    hmac_run(&k, u, 64, NULL, 0, u);
    for (int j = 0; j < 64; j++) t[j] ^= u[j];
  }
  memcpy(out, t, outlen > 64 ? 64 : outlen);
  orak_gone(&k, sizeof k);
  orak_gone(u, sizeof u);
  orak_gone(t, sizeof t);
}

/* ------------------------------------------------------------------ BIP39 */
const char *bip39_word(int i) { return i >= 0 && i < BIP39_WORDS ? BIP39_EN[i] : ""; }
int bip39_find(const char *w) {
  int lo = 0, hi = BIP39_WORDS - 1; /* the list is sorted */
  while (lo <= hi) {
    int mid = (lo + hi) / 2, c = strcmp(BIP39_EN[mid], w);
    if (!c) return mid;
    if (c < 0) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}
int bip39_prefix(const char *prefix, int *out, int cap) {
  size_t n = strlen(prefix);
  int got = 0;
  for (int i = 0; i < BIP39_WORDS; i++)
    if (!strncmp(BIP39_EN[i], prefix, n)) {
      if (got < cap) out[got] = i;
      got++;
    }
  return got;
}
static int bit(const uint8_t *b, int i) { return b[i >> 3] >> (7 - (i & 7)) & 1; }
int bip39_from_entropy(const uint8_t *ent, size_t n, uint16_t *idx) {
  if (n < 16 || n > 32 || n % 4) return 0;
  uint8_t buf[33], h[32];
  memcpy(buf, ent, n);
  orak_sha256_once(ent, n, h);
  buf[n] = h[0]; /* the checksum is the first n/4 bits of the hash: at most 8 */
  int words = (int)(n * 8 + n / 4) / 11;
  for (int w = 0; w < words; w++) {
    int v = 0;
    for (int b = 0; b < 11; b++) v = v << 1 | bit(buf, w * 11 + b);
    idx[w] = (uint16_t)v;
  }
  orak_gone(buf, sizeof buf);
  orak_gone(h, sizeof h);
  return words;
}
size_t bip39_to_entropy(const uint16_t *idx, int nwords, uint8_t *ent) {
  if (nwords < 12 || nwords > 24 || nwords % 3) return 0;
  uint8_t buf[33] = {0}, h[32];
  for (int w = 0; w < nwords; w++) {
    if (idx[w] >= BIP39_WORDS) return 0;
    for (int b = 0; b < 11; b++)
      if (idx[w] >> (10 - b) & 1) { int i = w * 11 + b; buf[i >> 3] |= (uint8_t)(0x80 >> (i & 7)); }
  }
  size_t n = (size_t)nwords * 11 * 32 / 33 / 8; /* 12 → 16 bytes ... 24 → 32 */
  int cs = (int)n / 4;
  orak_sha256_once(buf, n, h);
  bool ok = (h[0] >> (8 - cs)) == (buf[n] >> (8 - cs));
  if (ok) memcpy(ent, buf, n);
  orak_gone(buf, sizeof buf);
  orak_gone(h, sizeof h);
  return ok ? n : 0;
}
void bip39_seed(const uint16_t *idx, int nwords, const char *passphrase, uint8_t seed[64]) {
  char m[24 * 9]; /* the longest English word is 8 letters */
  size_t o = 0;
  for (int w = 0; w < nwords; w++) {
    const char *s = bip39_word(idx[w]);
    if (w) m[o++] = ' ';
    size_t l = strlen(s);
    memcpy(m + o, s, l);
    o += l;
  }
  char salt[8 + 128];
  size_t pl = passphrase ? strlen(passphrase) : 0;
  if (pl > 128) pl = 128;
  memcpy(salt, "mnemonic", 8);
  if (pl) memcpy(salt + 8, passphrase, pl);
  gk_pbkdf2_sha512((const uint8_t *)m, o, (const uint8_t *)salt, 8 + pl, 2048, seed, 64);
  orak_gone(m, sizeof m);
  orak_gone(salt, sizeof salt);
}

/* ------------------------------------------------------------------ SLIP-0010 ed25519 */
bool slip10_ed25519(const uint8_t *seed, size_t n, const uint32_t *path, int depth, uint8_t key[32], uint8_t chain[32]) {
  uint8_t I[64], d[37];
  gk_hmac_sha512((const uint8_t *)"ed25519 seed", 12, seed, n, I);
  bool ok = true;
  for (int i = 0; i < depth && ok; i++) {
    if (!(path[i] & BIP32_H)) { ok = false; break; }
    d[0] = 0;
    memcpy(d + 1, I, 32);
    d[33] = (uint8_t)(path[i] >> 24); d[34] = (uint8_t)(path[i] >> 16); d[35] = (uint8_t)(path[i] >> 8); d[36] = (uint8_t)path[i];
    gk_hmac_sha512(I + 32, 32, d, 37, I);
  }
  if (ok) { memcpy(key, I, 32); memcpy(chain, I + 32, 32); }
  orak_gone(I, sizeof I);
  orak_gone(d, sizeof d);
  return ok;
}
void bip39_solana_key_n(const uint8_t seed[64], uint32_t account, uint8_t key[32]) {
  const uint32_t P[4] = {44 | BIP32_H, 501 | BIP32_H, account | BIP32_H, 0 | BIP32_H};
  uint8_t chain[32];
  slip10_ed25519(seed, 64, P, 4, key, chain);
  orak_gone(chain, sizeof chain);
}
void bip39_solana_key(const uint8_t seed[64], uint8_t key[32]) { bip39_solana_key_n(seed, 0, key); }

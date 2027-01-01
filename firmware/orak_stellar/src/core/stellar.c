/* Orak Stellar chain core: see stellar.h. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "stellar.h"
#include "hash.h"
#include <stdio.h>
#include <string.h>

/* ------------------------------------------------------------------ constants */
const uint8_t SX_TESTNET_ID[32] = {0xce, 0xe0, 0x30, 0x2d, 0x59, 0x84, 0x4d, 0x32, 0xbd, 0xca, 0x91, 0x5c, 0x82, 0x03, 0xdd, 0x44,
                                   0xb3, 0x3f, 0xbb, 0x7e, 0xdc, 0x19, 0x05, 0x1e, 0xa3, 0x7a, 0xbe, 0xdf, 0x28, 0xec, 0xd4, 0x72};
const uint8_t SX_PUBNET_ID[32] = {0x7a, 0xc3, 0x39, 0x97, 0x54, 0x4e, 0x31, 0x75, 0xd2, 0x66, 0xbd, 0x02, 0x24, 0x39, 0xb2, 0x2c,
                                  0xdb, 0x16, 0x50, 0x8c, 0x01, 0x16, 0x3f, 0x26, 0xe5, 0xcb, 0x2a, 0x3e, 0x10, 0x45, 0xa9, 0x79};

typedef struct {
  const uint8_t *net;
  uint8_t id[32];
  const char *code;
} known_asset;
/* Stellar Asset Contract ids: `stellar contract id asset --asset <a> --network <n>` (stellar-cli 30.1.0, Dec 17 2026). */
static const known_asset ASSETS[] = {
    /* testnet XLM: CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC */
    {SX_TESTNET_ID, {0xd7, 0x92, 0x8b, 0x72, 0xc2, 0x70, 0x3c, 0xcf, 0xea, 0xf7, 0xeb, 0x9f, 0xf4, 0xef, 0x4d, 0x50,
                     0x4a, 0x55, 0xa8, 0xb9, 0x79, 0xfc, 0x9b, 0x45, 0x0e, 0xa2, 0xc8, 0x42, 0xb4, 0xd1, 0xce, 0x61}, "XLM"},
    /* testnet USDC (Circle, GBBD47IF…LFLA5): CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA */
    {SX_TESTNET_ID, {0x50, 0x45, 0xcd, 0x5e, 0xc0, 0x72, 0x9a, 0x76, 0x8f, 0xd5, 0xad, 0x02, 0x50, 0x58, 0x52, 0xdf,
                     0x4f, 0x02, 0x8d, 0xce, 0x83, 0x0e, 0x5a, 0xc5, 0x22, 0x09, 0xba, 0x48, 0x48, 0x3b, 0x2f, 0x01}, "USDC"},
    /* mainnet XLM: CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA */
    {SX_PUBNET_ID, {0x25, 0xb4, 0xfc, 0xd8, 0x59, 0xae, 0xc2, 0xfa, 0x63, 0x48, 0x43, 0x8c, 0x48, 0x9b, 0x3c, 0x3c,
                    0x10, 0xc9, 0x8b, 0x6d, 0x21, 0xbe, 0x4f, 0xd3, 0xcb, 0x30, 0xcb, 0x68, 0x95, 0x3e, 0xf9, 0x77}, "XLM"},
};

/* Soroswap's router on testnet: CCJUD55AG6W5HAI5LRVNKAE5WDP5XGZBUDS5WNTIVDU7O264UZZE7BRD
 * (https://github.com/soroswap/core/blob/main/public/testnet.contracts.json, Dec 22 2026). */
static const uint8_t SOROSWAP_TESTNET[32] = {0x93, 0x41, 0xf7, 0xa0, 0x37, 0xad, 0xd3, 0x81, 0x1d, 0x5c, 0x6a, 0xd5, 0x00, 0x9d, 0xb0, 0xdf,
                                             0xdb, 0x9b, 0x21, 0xa0, 0xe5, 0xdb, 0x36, 0x68, 0xa8, 0xe9, 0xf7, 0x6b, 0xdc, 0xa6, 0x72, 0x4f};

const char *sx_network_name(const uint8_t id[32]) {
  if (!memcmp(id, SX_TESTNET_ID, 32)) return "Testnet";
  if (!memcmp(id, SX_PUBNET_ID, 32)) return "Mainnet";
  return "Unknown network";
}

const char *sx_known_asset(const uint8_t network_id[32], const uint8_t contract[32]) {
  for (size_t i = 0; i < sizeof ASSETS / sizeof ASSETS[0]; i++)
    if (!memcmp(ASSETS[i].net, network_id, 32) && !memcmp(ASSETS[i].id, contract, 32)) return ASSETS[i].code;
  return NULL;
}

/* ------------------------------------------------------------------ StrKey */
static uint16_t crc16_xmodem(const uint8_t *d, size_t n) {
  uint16_t crc = 0;
  for (size_t i = 0; i < n; i++) {
    crc ^= (uint16_t)d[i] << 8;
    for (int b = 0; b < 8; b++) crc = (crc & 0x8000) ? (uint16_t)((crc << 1) ^ 0x1021) : (uint16_t)(crc << 1);
  }
  return crc;
}
static const char B32[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

static void b32(const uint8_t *in, size_t n, char *out) {
  uint32_t buf = 0;
  int bits = 0;
  size_t o = 0;
  for (size_t i = 0; i < n; i++) {
    buf = (buf << 8) | in[i];
    bits += 8;
    while (bits >= 5) {
      out[o++] = B32[(buf >> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out[o++] = B32[(buf << (5 - bits)) & 31];
  out[o] = 0;
}

void sx_strkey(const sx_addr *a, char *out) {
  uint8_t raw[1 + 40 + 2];
  size_t n;
  if (a->kind == SX_ADDR_MUXED) {
    raw[0] = 12 << 3; /* M */
    memcpy(raw + 1, a->key, 32);
    for (int i = 0; i < 8; i++) raw[33 + i] = (uint8_t)(a->mux_id >> (56 - 8 * i));
    n = 41;
  } else if (a->kind == SX_ADDR_ACCOUNT || a->kind == SX_ADDR_CONTRACT) {
    raw[0] = a->kind == SX_ADDR_ACCOUNT ? (6 << 3) : (2 << 3); /* G : C */
    memcpy(raw + 1, a->key, 32);
    n = 33;
  } else {
    strcpy(out, "(not an account or contract)");
    return;
  }
  uint16_t c = crc16_xmodem(raw, n);
  raw[n] = (uint8_t)(c & 0xff);
  raw[n + 1] = (uint8_t)(c >> 8);
  b32(raw, n + 2, out);
}

bool sx_strkey_decode(const char *s, sx_addr *a) {
  if (strlen(s) != SX_STRKEY_LEN) return false;
  uint8_t raw[35];
  uint32_t buf = 0;
  int bits = 0;
  size_t o = 0;
  for (size_t i = 0; i < SX_STRKEY_LEN; i++) {
    const char *p = strchr(B32, s[i]);
    if (!p || !s[i]) return false;
    buf = (buf << 5) | (uint32_t)(p - B32);
    bits += 5;
    if (bits >= 8) {
      if (o >= sizeof raw) return false;
      raw[o++] = (uint8_t)(buf >> (bits - 8));
      bits -= 8;
    }
  }
  if (o != 35) return false;
  uint16_t c = crc16_xmodem(raw, 33);
  if (raw[33] != (c & 0xff) || raw[34] != (c >> 8)) return false;
  if (raw[0] == (6 << 3)) a->kind = SX_ADDR_ACCOUNT;
  else if (raw[0] == (2 << 3)) a->kind = SX_ADDR_CONTRACT;
  else return false;
  memcpy(a->key, raw + 1, 32);
  a->mux_id = 0;
  return true;
}

void sx_short(const sx_addr *a, char *out) {
  char s[72];
  sx_strkey(a, s);
  size_t n = strlen(s);
  if (n < 12) {
    strcpy(out, s);
    return;
  }
  memcpy(out, s, 4);
  memcpy(out + 4, "\xe2\x80\xa6", 3); /* … */
  memcpy(out + 7, s + n - 4, 4);
  out[11] = 0;
}

/* ------------------------------------------------------------------ XDR reader */
typedef struct {
  const uint8_t *p;
  size_t n, at;
  bool bad;
  char *err;
  size_t errcap;
} rd;

static void fail(rd *r, const char *why) {
  if (!r->bad && r->err && r->errcap) snprintf(r->err, r->errcap, "%s at byte %u", why, (unsigned)r->at);
  r->bad = true;
}
static const uint8_t *take(rd *r, size_t k) {
  if (r->bad || r->n - r->at < k) {
    fail(r, "short preimage");
    return NULL;
  }
  const uint8_t *q = r->p + r->at;
  r->at += k;
  return q;
}
static uint32_t u32(rd *r) {
  const uint8_t *q = take(r, 4);
  return q ? ((uint32_t)q[0] << 24 | (uint32_t)q[1] << 16 | (uint32_t)q[2] << 8 | q[3]) : 0;
}
static uint64_t u64(rd *r) {
  uint64_t hi = u32(r);
  return hi << 32 | u32(r);
}
/* var opaque / string: length, bytes, zero padding to 4 */
static const uint8_t *opaque(rd *r, uint32_t *len, uint32_t max) {
  uint32_t l = u32(r);
  if (r->bad) return NULL;
  if (l > max) {
    fail(r, "field too long");
    return NULL;
  }
  const uint8_t *q = take(r, l);
  uint32_t pad = (4 - (l & 3)) & 3;
  const uint8_t *z = take(r, pad);
  for (uint32_t i = 0; z && i < pad; i++)
    if (z[i]) fail(r, "non-zero XDR padding");
  *len = l;
  return q;
}

static void sc_address(rd *r, sx_addr *a) {
  memset(a, 0, sizeof *a);
  uint32_t t = u32(r);
  const uint8_t *k;
  switch (t) {
    case 0: /* SC_ADDRESS_TYPE_ACCOUNT: PublicKey */
      if (u32(r) != 0) { fail(r, "unknown public key type"); return; }
      a->kind = SX_ADDR_ACCOUNT;
      if ((k = take(r, 32))) memcpy(a->key, k, 32);
      break;
    case 1: /* CONTRACT */
      a->kind = SX_ADDR_CONTRACT;
      if ((k = take(r, 32))) memcpy(a->key, k, 32);
      break;
    case 2: /* MUXED_ACCOUNT: id, then ed25519 */
      a->kind = SX_ADDR_MUXED;
      a->mux_id = u64(r);
      if ((k = take(r, 32))) memcpy(a->key, k, 32);
      break;
    case 3: /* CLAIMABLE_BALANCE: ClaimableBalanceID (type 0 + hash) */
      if (u32(r) != 0) { fail(r, "unknown claimable balance id"); return; }
      a->kind = SX_ADDR_OTHER;
      take(r, 32);
      break;
    case 4: /* LIQUIDITY_POOL */
      a->kind = SX_ADDR_OTHER;
      take(r, 32);
      break;
    case 5: /* MUXED_CONTRACT (Protocol 30): id, then the contract id */
      a->kind = SX_ADDR_CONTRACT;
      a->mux_id = u64(r);
      if ((k = take(r, 32))) memcpy(a->key, k, 32);
      break;
    default:
      fail(r, "unknown address type");
  }
}

#define SX_MAX_DEPTH 8
static void sc_val(rd *r, sx_val *v, int depth);

static void sc_map_entries(rd *r, uint32_t n, int depth) {
  sx_val k, v;
  for (uint32_t i = 0; i < n && !r->bad; i++) {
    sc_val(r, &k, depth + 1);
    sc_val(r, &v, depth + 1);
  }
}

static void sc_val(rd *r, sx_val *v, int depth) {
  memset(v, 0, sizeof *v);
  if (depth > SX_MAX_DEPTH) {
    fail(r, "value nested too deep");
    return;
  }
  v->type = (int)u32(r);
  const uint8_t *q;
  switch (v->type) {
    case SX_BOOL: v->u = u32(r); break;
    case SX_VOID: break;
    case SX_ERROR: u32(r); u32(r); break;
    case SX_U32: case SX_I32: v->u = u32(r); break;
    case SX_U64: case SX_I64: case SX_TIMEPOINT: case SX_DURATION: v->u = u64(r); break;
    case SX_U128: case SX_I128: v->hi = u64(r); v->lo = u64(r); break;
    case SX_U256: case SX_I256: take(r, 32); break;
    case SX_BYTES: v->data = opaque(r, &v->len, 65536); break;
    case SX_STRING: v->data = opaque(r, &v->len, 65536); break;
    case SX_SYMBOL: v->data = opaque(r, &v->len, 32); break;
    case SX_VEC:
      v->present = u32(r) != 0;
      if (v->present) {
        v->len = u32(r);
        v->data = r->p + r->at;
        sx_val item;
        for (uint32_t i = 0; i < v->len && !r->bad; i++) sc_val(r, &item, depth + 1);
      }
      break;
    case SX_MAP:
      v->present = u32(r) != 0;
      if (v->present) {
        v->len = u32(r);
        v->data = r->p + r->at;
        sc_map_entries(r, v->len, depth);
      }
      break;
    case SX_ADDRESS: sc_address(r, &v->addr); break;
    case 19: /* CONTRACT_INSTANCE: executable, then an optional map */
      if (u32(r) == 0) take(r, 32);
      if (u32(r)) sc_map_entries(r, u32(r), depth);
      break;
    case 20: break;            /* LEDGER_KEY_CONTRACT_INSTANCE */
    case 21: u64(r); break;    /* LEDGER_KEY_NONCE */
    case 22: v->data = opaque(r, &v->len, 65536); break; /* EXECUTABLE_TAG (Protocol 30): a string */
    default: fail(r, "unknown value type");
  }
  (void)q;
}

/* A map's entry by symbol key (re-reads the map's bytes). */
static bool map_find(const sx_val *m, const char *key, sx_val *out) {
  if (m->type != SX_MAP || !m->present) return false;
  rd r = {m->data, (size_t)-1 / 2, 0, false, NULL, 0};
  sx_val k;
  for (uint32_t i = 0; i < m->len; i++) {
    sc_val(&r, &k, 1);
    sc_val(&r, out, 1);
    if (r.bad) return false;
    if (k.type == SX_SYMBOL && k.len == strlen(key) && !memcmp(k.data, key, k.len)) return true;
  }
  return false;
}

/* A list's item, the same way. */
static bool vec_at(const sx_val *v, uint32_t i, sx_val *out) {
  if (v->type != SX_VEC || !v->present || i >= v->len) return false;
  rd r = {v->data, (size_t)-1 / 2, 0, false, NULL, 0};
  for (uint32_t k = 0; k <= i; k++) sc_val(&r, out, 1);
  return !r.bad;
}

static void asset_preimage(rd *r) {
  uint32_t t = u32(r);
  if (t == 0) return;                      /* native */
  if (t == 1) take(r, 4);                  /* alphanum4 code */
  else if (t == 2) take(r, 12);            /* alphanum12 code */
  else { fail(r, "unknown asset type"); return; }
  if (u32(r) != 0) fail(r, "unknown issuer key type");
  take(r, 32);
}

static void invocation(rd *r, sx_auth *a, int depth) {
  if (depth > 3) {
    fail(r, "calls nested too deep");
    return;
  }
  uint32_t kind = u32(r);
  sx_inv *slot = a->ninv < SX_MAX_INV ? &a->inv[a->ninv] : NULL;
  sx_inv scratch;
  sx_inv *iv = slot ? slot : &scratch;
  memset(iv, 0, sizeof *iv);
  iv->depth = depth;
  if (depth == 0) a->kind = (int)kind;
  if (kind == 0) { /* CONTRACT_FN */
    sc_address(r, &iv->contract);
    uint32_t len;
    const uint8_t *fn = opaque(r, &len, 32);
    if (fn) {
      /* the letters a function's name may have: anything else must neither look like another name nor reach the screen */
      for (uint32_t i = 0; i < len; i++)
        iv->fn[i] = (fn[i] >= 'a' && fn[i] <= 'z') || (fn[i] >= 'A' && fn[i] <= 'Z') || (fn[i] >= '0' && fn[i] <= '9') || fn[i] == '_' ? (char)fn[i] : '?';
      iv->fn[len] = 0;
    }
    uint32_t nargs = u32(r);
    iv->nargs = (int)nargs;
    sx_val tmp;
    for (uint32_t i = 0; i < nargs && !r->bad; i++) sc_val(r, i < SX_MAX_ARGS ? &iv->args[i] : &tmp, 0);
  } else if (kind == 1 || kind == 2) { /* CREATE_CONTRACT(_V2) */
    uint32_t pre = u32(r);
    if (pre == 0) { sx_addr who; sc_address(r, &who); take(r, 32); }
    else if (pre == 1) asset_preimage(r);
    else fail(r, "unknown contract id preimage");
    uint32_t ex = u32(r);
    if (ex == 0) take(r, 32);
    else if (ex != 1) fail(r, "unknown executable");
    strcpy(iv->fn, "create contract");
    if (kind == 2) {
      uint32_t nargs = u32(r);
      sx_val tmp;
      for (uint32_t i = 0; i < nargs && !r->bad; i++) sc_val(r, &tmp, 0);
    }
  } else {
    fail(r, "unknown authorized function");
    return;
  }
  a->ninv++;
  uint32_t nsub = u32(r);
  for (uint32_t i = 0; i < nsub && !r->bad; i++) invocation(r, a, depth + 1);
}

bool sx_parse_auth(const uint8_t *p, size_t n, sx_auth *out, char *err, size_t errcap) {
  memset(out, 0, sizeof *out);
  rd r = {p, n, 0, false, err, errcap};
  uint32_t type = u32(&r);
  if (type != 9 && type != 10) { /* ENVELOPE_TYPE_SOROBAN_AUTHORIZATION(_WITH_ADDRESS) */
    fail(&r, "not a Soroban authorization");
    return false;
  }
  const uint8_t *id = take(&r, 32);
  if (id) memcpy(out->network_id, id, 32);
  out->nonce = (int64_t)u64(&r);
  out->exp_ledger = u32(&r);
  if (type == 10) {
    out->has_address = true;
    sc_address(&r, &out->address);
  }
  invocation(&r, out, 0);
  if (!r.bad && r.at != n) fail(&r, "trailing bytes");
  return !r.bad;
}

/* ------------------------------------------------------------------ amounts */
/* 128-bit two's complement to decimal with 7 implied decimals, trimmed. */
void sx_amount_str(uint64_t hi, uint64_t lo, char *out, size_t cap) {
  bool neg = (hi >> 63) != 0;
  if (neg) { /* negate */
    hi = ~hi;
    lo = ~lo;
    if (++lo == 0) hi++;
  }
  char digits[48];
  int nd = 0;
  while (hi || lo) {
    /* divide (hi:lo) by 10 */
    uint64_t rhi = hi / 10, rem = hi % 10;
    uint64_t q = 0, x = lo;
    /* long division of (rem:lo) by 10, bit by bit */
    for (int b = 63; b >= 0; b--) {
      rem = (rem << 1) | ((x >> b) & 1);
      q <<= 1;
      if (rem >= 10) { rem -= 10; q |= 1; }
    }
    digits[nd++] = (char)('0' + rem);
    hi = rhi;
    lo = q;
  }
  while (nd < 8) digits[nd++] = '0';
  char s[56];
  size_t o = 0;
  if (neg) s[o++] = '-';
  for (int i = nd - 1; i >= 7; i--) s[o++] = digits[i];
  s[o++] = '.';
  for (int i = 6; i >= 0; i--) s[o++] = digits[i];
  while (s[o - 1] == '0') o--;
  if (s[o - 1] == '.') o--;
  s[o] = 0;
  snprintf(out, cap, "%s", s);
}

/* ------------------------------------------------------------------ review */
static bool sym_eq(const char *fn, const char *s) { return strcmp(fn, s) == 0; }

static void fingerprint(const uint8_t *d, uint32_t n, char out[12]) {
  uint8_t h[32];
  orak_sha256_once(d, n, h);
  snprintf(out, 12, "#%02x%02x%02x%02x", h[0], h[1], h[2], h[3]);
}

static bool same_addr(const sx_addr *a, const sx_addr *b) { return a->kind == b->kind && a->mux_id == b->mux_id && !memcmp(a->key, b->key, 32); }

/* swap_exact_tokens_for_tokens(in, at least this much out, [token, token], account, deadline) on Soroswap's router, and inside it the one
 * payment it makes: exactly `in`, from the same account. Both tokens known. Anything else isn't read as a swap. */
static bool read_swap(const sx_auth *a, sx_review *r) {
  const sx_inv *iv = &a->inv[0], *pay = &a->inv[1];
  const sx_val *A = iv->args, *B = pay->args;
  sx_val in, out;
  if (memcmp(a->network_id, SX_TESTNET_ID, 32) || iv->contract.kind != SX_ADDR_CONTRACT || memcmp(iv->contract.key, SOROSWAP_TESTNET, 32) ||
      !sym_eq(iv->fn, "swap_exact_tokens_for_tokens") || iv->nargs != 5 || A[0].type != SX_I128 || A[1].type != SX_I128 ||
      A[2].type != SX_VEC || A[2].len != 2 || A[3].type != SX_ADDRESS)
    return false;
  if (!vec_at(&A[2], 0, &in) || !vec_at(&A[2], 1, &out) || in.type != SX_ADDRESS || out.type != SX_ADDRESS) return false;
  const char *from = in.addr.kind == SX_ADDR_CONTRACT ? sx_known_asset(a->network_id, in.addr.key) : NULL;
  const char *to = out.addr.kind == SX_ADDR_CONTRACT ? sx_known_asset(a->network_id, out.addr.key) : NULL;
  if (!from || !to || (a->has_address && !same_addr(&a->address, &A[3].addr))) return false;
  if (a->ninv != 2 || pay->depth != 1 || !same_addr(&pay->contract, &in.addr) || !sym_eq(pay->fn, "transfer") || pay->nargs != 3 ||
      B[0].type != SX_ADDRESS || !same_addr(&B[0].addr, &A[3].addr) || B[2].type != SX_I128 || B[2].hi != A[0].hi || B[2].lo != A[0].lo ||
      A[0].hi >> 63 || A[1].hi >> 63)
    return false;
  r->action = SX_ACT_SWAP;
  snprintf(r->asset, sizeof r->asset, "%s", from);
  sx_amount_str(A[0].hi, A[0].lo, r->amount, sizeof r->amount);
  snprintf(r->get_asset, sizeof r->get_asset, "%s", to);
  sx_amount_str(A[1].hi, A[1].lo, r->get, sizeof r->get);
  sx_strkey(&A[3].addr, r->from);
  snprintf(r->title, sizeof r->title, "Swap %s %s", r->amount, from);
  snprintf(r->detail, sizeof r->detail, "For at least %s %s, on Soroswap.", r->get, to);
  return true;
}

/* set_agent({key, per_day, per_payment, recipients, token}) on the account's own contract. Who gets the money is the part a hacked laptop
 * would change, so the whole address is shown; with more of them than fit, nothing is signed. */
static void read_allowance(const sx_auth *a, sx_review *r) {
  const sx_val *p = &a->inv[0].args[0];
  sx_val key, day, pay, who, token, to;
  strcpy(r->title, "Set the agent allowance");
  if (!map_find(p, "key", &key) || key.type != SX_BYTES || key.len != 32 || !map_find(p, "per_day", &day) || day.type != SX_I128 || day.hi >> 63 ||
      !map_find(p, "per_payment", &pay) || pay.type != SX_I128 || pay.hi >> 63 || !map_find(p, "recipients", &who) || who.type != SX_VEC ||
      !map_find(p, "token", &token) || token.type != SX_ADDRESS || p->len != 5) {
    strcpy(r->wont, "an allowance it can't read");
    return;
  }
  if (who.len != 1 || !vec_at(&who, 0, &to) || to.type != SX_ADDRESS) {
    snprintf(r->wont, sizeof r->wont, "this allowance pays %u addresses, the screen shows one", (unsigned)who.len);
    return;
  }
  const char *code = token.addr.kind == SX_ADDR_CONTRACT ? sx_known_asset(a->network_id, token.addr.key) : NULL;
  if (!code) {
    strcpy(r->wont, "an allowance in a token it doesn't know");
    return;
  }
  if (a->ninv != 1) {
    strcpy(r->wont, "an allowance with something else in it");
    return;
  }
  if (a->has_address && !same_addr(&a->address, &a->inv[0].contract)) {
    strcpy(r->wont, "an allowance on another account");
    return;
  }
  r->action = SX_ACT_ALLOW;
  snprintf(r->asset, sizeof r->asset, "%s", code);
  sx_amount_str(pay.hi, pay.lo, r->amount, sizeof r->amount);
  sx_amount_str(day.hi, day.lo, r->day, sizeof r->day);
  sx_strkey(&to.addr, r->to);
  snprintf(r->to_plain, sizeof r->to_plain, "%s", r->to);
  fingerprint(key.data, key.len, r->agent);
}

/* set_friends([address, ...], how many must agree) on the account's own contract. A hacked laptop would put people of its own in, and
 * enough of those get the account: so every address is shown whole, and a list that doesn't fit isn't signed. */
static void read_friends(const sx_auth *a, sx_review *r) {
  const sx_val *who = &a->inv[0].args[0];
  uint64_t need = a->inv[0].args[1].u;
  if (who->present && !who->len && !need) {
    strcpy(r->title, "Remove all friends");
    strcpy(r->detail, "Nobody else can lock this account or bring it back then.");
    return;
  }
  if (who->present && who->len > SX_MAX_FRIENDS) {
    snprintf(r->wont, sizeof r->wont, "a list of %u friends, the screen shows %d", (unsigned)who->len, SX_MAX_FRIENDS);
    return;
  }
  bool ok = who->present && who->len >= 2 && need >= 2 && need <= who->len;
  for (uint32_t i = 0; ok && i < who->len; i++) {
    sx_val f;
    ok = vec_at(who, i, &f) && f.type == SX_ADDRESS && (f.addr.kind == SX_ADDR_ACCOUNT || f.addr.kind == SX_ADDR_CONTRACT) && !f.addr.mux_id;
    if (ok) sx_strkey(&f.addr, r->friends[i]);
  }
  if (!ok) {
    strcpy(r->wont, "a list of friends it can't read");
    return;
  }
  r->action = SX_ACT_FRIENDS;
  r->nfriends = (int)who->len;
  snprintf(r->title, sizeof r->title, need == who->len ? "All %u friends" : "Any %u of %u friends", (unsigned)need, (unsigned)who->len);
  strcpy(r->detail, "together can replace this Orak. Each one can lock the account.");
}

/* An Orak's public keys: {ed, pq}, or {ed, falcon, pq} on an account that takes Falcon-512 too. falcon->len is 0 without one. */
static bool read_orak(const sx_val *m, sx_val *ed, sx_val *pq, sx_val *falcon) {
  bool third = map_find(m, "falcon", falcon);
  if (third && (falcon->type != SX_BYTES || falcon->len != 897)) return false;
  if (!third) falcon->len = 0;
  return map_find(m, "ed", ed) && ed->type == SX_BYTES && ed->len == 32 && map_find(m, "pq", pq) && pq->type == SX_BYTES &&
         pq->len == 1952 && m->len == (third ? 3 : 2);
}

/* friend_lock(me) and bring_back(me, round, slot, {ed, pq}) on somebody else's account, for the owner of this Orak as that one's friend. */
static bool read_help(const sx_auth *a, sx_review *r) {
  const sx_inv *iv = &a->inv[0];
  const sx_val *A = iv->args;
  bool lock = sym_eq(iv->fn, "friend_lock") && iv->nargs == 1, back = sym_eq(iv->fn, "bring_back") && iv->nargs == 4;
  if ((!lock && !back) || A[0].type != SX_ADDRESS) return false;
  sx_strkey(&A[0].addr, r->from);
  if (lock) {
    strcpy(r->title, "Lock a friend's account");
    strcpy(r->detail, "Its passkey and its agent stop, until its own Orak unlocks it.");
  } else {
    sx_val ed, pq, falcon;
    if (A[1].type != SX_U32 || A[2].type != SX_U32 || A[3].type != SX_MAP || !read_orak(&A[3], &ed, &pq, &falcon)) {
      strcpy(r->wont, "a new key it can't read");
      return true;
    }
    /* the hash that the vote counts for on chain: its first 60 bits, in the letters of an address */
    const uint8_t slot[4] = {(uint8_t)(A[2].u >> 24), (uint8_t)(A[2].u >> 16), (uint8_t)(A[2].u >> 8), (uint8_t)A[2].u};
    uint8_t h[32];
    char c[16];
    orak_sha256 s;
    orak_sha256_init(&s);
    orak_sha256_update(&s, slot, 4);
    orak_sha256_update(&s, ed.data, 32);
    orak_sha256_update(&s, pq.data, pq.len);
    if (falcon.len) orak_sha256_update(&s, falcon.data, falcon.len);
    orak_sha256_final(&s, h);
    b32(h, 8, c);
    snprintf(r->code, sizeof r->code, "%.4s-%.4s-%.4s", c, c + 4, c + 8);
    strcpy(r->title, "Bring a friend's account back");
    snprintf(r->detail, sizeof r->detail, "New Orak %s. Ask your friend for this code.", r->code);
  }
  r->action = SX_ACT_HELP;
  if (a->ninv != 1) strcpy(r->wont, "a friend's help with something else in it");
  else if (iv->contract.kind != SX_ADDR_CONTRACT || same_addr(&iv->contract, &A[0].addr)) strcpy(r->wont, "help for no other account");
  else if (a->has_address && !same_addr(&a->address, &A[0].addr)) strcpy(r->wont, "help in somebody else's name");
  return true;
}

/* What it can show in full is signed after a hold. Everything else gets a reason in `wont`, and is never offered: a call it doesn't know,
 * such as a token's approve, a new contract, or a second call inside one that it does know. */
void sx_review_build(const sx_auth *a, sx_review *r) {
  memset(r, 0, sizeof *r);
  snprintf(r->network, sizeof r->network, "%s", sx_network_name(a->network_id));
  r->testnet = !memcmp(a->network_id, SX_TESTNET_ID, 32);
  r->exp_ledger = a->exp_ledger;
  if (a->has_address) sx_strkey(&a->address, r->account);
  if (a->ninv == 0) {
    strcpy(r->wont, "there is nothing in it");
    return;
  }
  const sx_inv *iv = &a->inv[0];
  if (a->kind != 0) {
    strcpy(r->wont, "it makes a new contract");
    return;
  }
  sx_strkey(&iv->contract, r->contract);
  const sx_val *A = iv->args;

  if (sym_eq(iv->fn, "transfer") && iv->nargs == 3 && A[0].type == SX_ADDRESS && A[1].type == SX_ADDRESS &&
      A[2].type == SX_I128) {
    r->action = SX_ACT_SEND;
    const char *code = iv->contract.kind == SX_ADDR_CONTRACT ? sx_known_asset(a->network_id, iv->contract.key) : NULL;
    if (!code) { /* its name and its decimals would be a guess */
      strcpy(r->wont, "a payment in a token it doesn't know");
      return;
    }
    if (a->ninv != 1) {
      strcpy(r->wont, "a payment with something else in it");
      return;
    }
    snprintf(r->asset, sizeof r->asset, "%s", code);
    sx_amount_str(A[2].hi, A[2].lo, r->amount, sizeof r->amount);
    sx_strkey(&A[1].addr, r->to);
    sx_addr plain = A[1].addr;
    if (plain.kind == SX_ADDR_MUXED || plain.mux_id) /* one address with a number in it: the shop shows the two apart */
      snprintf(r->memo, sizeof r->memo, "%llu", (unsigned long long)plain.mux_id);
    if (plain.kind == SX_ADDR_MUXED) plain.kind = SX_ADDR_ACCOUNT;
    sx_strkey(&plain, r->to_plain);
    sx_strkey(&A[0].addr, r->from);
    snprintf(r->title, sizeof r->title, "Send %s %s", r->amount, code);
    return;
  }

  if (read_swap(a, r)) return;
  if (read_help(a, r)) return;

  /* the Orak account's own settings: set_agent has its own reasons, the others share two */
  r->action = SX_ACT_SETTING;
  sx_strkey(&iv->contract, r->from);
  if (sym_eq(iv->fn, "propose_rotation") && iv->nargs == 2 && A[0].type == SX_U32 && A[1].type == SX_MAP) {
    sx_val ed, pq, falcon;
    if (!read_orak(&A[1], &ed, &pq, &falcon)) {
      strcpy(r->wont, "a new key it can't read");
      return;
    }
    r->action = SX_ACT_ROTATE;
    snprintf(r->title, sizeof r->title, "Replace Orak key %u", (unsigned)A[0].u);
    char fp[12], edk[16];
    fingerprint(pq.data, pq.len, fp);
    sx_addr g = {SX_ADDR_ACCOUNT, {0}, 0};
    memcpy(g.key, ed.data, 32);
    sx_short(&g, edk);
    if (falcon.len) {
      char ffp[12];
      fingerprint(falcon.data, falcon.len, ffp);
      snprintf(r->detail, sizeof r->detail, "New key %s, ML-DSA %s, Falcon %s. Lands after the timelock.", edk, fp, ffp);
    } else {
      snprintf(r->detail, sizeof r->detail, "New key %s, ML-DSA %s. Lands after the timelock.", edk, fp);
    }
  } else if (sym_eq(iv->fn, "cancel_rotation") && iv->nargs == 0) {
    strcpy(r->title, "Cancel the key rotation");
    strcpy(r->detail, "Keeps the current Orak keys.");
  } else if (sym_eq(iv->fn, "set_friends") && iv->nargs == 2 && A[0].type == SX_VEC && A[1].type == SX_U32) {
    read_friends(a, r);
    if (r->wont[0]) return;
  } else if (sym_eq(iv->fn, "unlock") && iv->nargs == 0) {
    strcpy(r->title, "Unlock the account");
    strcpy(r->detail, "The passkey and the agent may pay again.");
  } else if (sym_eq(iv->fn, "set_daily_limit") && iv->nargs == 1 && A[0].type == SX_I128) {
    char amt[40];
    sx_amount_str(A[0].hi, A[0].lo, amt, sizeof amt);
    strcpy(r->title, "Change the daily limit");
    snprintf(r->detail, sizeof r->detail, "Passkey may spend up to %s a day.", amt);
  } else if (sym_eq(iv->fn, "set_agent") && iv->nargs == 1) {
    if (A[0].type == SX_VOID) {
      strcpy(r->title, "Turn the agent off");
      strcpy(r->detail, "It can pay nothing after this.");
    } else {
      read_allowance(a, r);
      return;
    }
  } else if (sym_eq(iv->fn, "set_passkey") && iv->nargs == 1 && A[0].type == SX_VOID) {
    strcpy(r->title, "Remove the passkey");
  } else if (sym_eq(iv->fn, "set_passkey") && iv->nargs == 1 && A[0].type == SX_BYTES && A[0].len == 65) {
    char fp[12];
    fingerprint(A[0].data, A[0].len, fp);
    strcpy(r->title, "Set a new passkey");
    snprintf(r->detail, sizeof r->detail, "New passkey %s. It may spend up to the daily limit.", fp);
  } else {
    snprintf(r->wont, sizeof r->wont, "it calls %s", iv->fn);
    return;
  }
  if (a->ninv != 1) strcpy(r->wont, "an account change with something else in it");
  else if (a->has_address && !same_addr(&a->address, &iv->contract)) strcpy(r->wont, "a change on another account");
}

/* Orak Stellar's chain core: StrKey addresses, the Soroban authorization preimage (XDR) the device hashes and signs,
 * and the plain-language review drawn from those bytes. Pure C, no allocation, host-testable (firmware/test).
 *
 * The laptop sends the device the whole HashIdPreimage (ENVELOPE_TYPE_SOROBAN_AUTHORIZATION), never a hash. The
 * device decodes every byte of it, shows what it says, and signs sha256(preimage) only after the hold: so what is on
 * the screen is exactly what the signature commits to.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/* ---- StrKey (SEP-23) */
#define SX_STRKEY_LEN 56 /* G... and C... */
enum { SX_ADDR_ACCOUNT = 0, SX_ADDR_CONTRACT = 1, SX_ADDR_MUXED = 2, SX_ADDR_OTHER = 3 };
typedef struct {
  uint8_t kind;
  uint8_t key[32];
  uint64_t mux_id;
} sx_addr;
/* "G..." / "C..." / "M..." into out (at least 70 bytes). */
void sx_strkey(const sx_addr *a, char *out);
/* Decodes a G or C StrKey (checks version byte, length and CRC). */
bool sx_strkey_decode(const char *s, sx_addr *a);
/* "GABC…WXYZ" (4 + 4), for one-line spots. out at least 16 bytes. */
void sx_short(const sx_addr *a, char *out);

/* ---- SCVal (the subset Soroban calls carry; containers are counted and skipped) */
enum {
  SX_BOOL = 0, SX_VOID = 1, SX_ERROR = 2, SX_U32 = 3, SX_I32 = 4, SX_U64 = 5, SX_I64 = 6, SX_TIMEPOINT = 7,
  SX_DURATION = 8, SX_U128 = 9, SX_I128 = 10, SX_U256 = 11, SX_I256 = 12, SX_BYTES = 13, SX_STRING = 14,
  SX_SYMBOL = 15, SX_VEC = 16, SX_MAP = 17, SX_ADDRESS = 18
};
typedef struct {
  int type;
  uint64_t u;          /* u32/u64/timepoint/duration, i32/i64 as two's complement, bool */
  uint64_t hi, lo;     /* i128/u128 */
  sx_addr addr;
  const uint8_t *data; /* bytes/string/symbol: points into the preimage */
  uint32_t len;        /* bytes/string/symbol length, or vec/map item count */
  bool present;        /* vec/map: false for a missing (void) container */
} sx_val;

#define SX_MAX_INV 4
#define SX_MAX_ARGS 6
typedef struct {
  sx_addr contract;
  char fn[33];
  int nargs;            /* as many as the call has; only the first SX_MAX_ARGS are kept */
  sx_val args[SX_MAX_ARGS];
  int depth;            /* 0 = root */
} sx_inv;

typedef struct {
  uint8_t network_id[32];
  int64_t nonce;
  uint32_t exp_ledger;
  int ninv;             /* the root first, then sub-invocations depth-first */
  sx_inv inv[SX_MAX_INV];
  int kind;             /* the root's function kind: 0 contract fn, 1/2 create contract */
  bool has_address;     /* ENVELOPE_TYPE_SOROBAN_AUTHORIZATION_WITH_ADDRESS (CAP-71, address credentials V2) */
  sx_addr address;      /* the account the signature authorizes, when the preimage binds it */
} sx_auth;

/* Parses a HashIdPreimage that must be ENVELOPE_TYPE_SOROBAN_AUTHORIZATION (9) or, from Protocol 30's address
 * credentials V2, ENVELOPE_TYPE_SOROBAN_AUTHORIZATION_WITH_ADDRESS (10), and nothing else (every byte consumed).
 * false and err filled on anything it can't read in full; the device refuses to sign then. */
bool sx_parse_auth(const uint8_t *p, size_t n, sx_auth *out, char *err, size_t errcap);

/* ---- networks and known assets */
extern const uint8_t SX_TESTNET_ID[32]; /* sha256("Test SDF Network ; September 2015") */
extern const uint8_t SX_PUBNET_ID[32];  /* sha256("Public Global Stellar Network ; September 2015") */
const char *sx_network_name(const uint8_t id[32]); /* "Testnet", "Mainnet" or "Unknown network" */
/* A Stellar Asset Contract the device knows (on the preimage's network): its code, or NULL. */
const char *sx_known_asset(const uint8_t network_id[32], const uint8_t contract[32]);

/* ---- the review: what the screen shows */
enum { SX_ACT_SEND = 0, SX_ACT_SETTING = 1, SX_ACT_ROTATE = 2, SX_ACT_SWAP = 5, SX_ACT_ALLOW = 6, SX_ACT_FRIENDS = 7, SX_ACT_HELP = 8 };
#define SX_MAX_FRIENDS 5
typedef struct {
  int action;
  char title[40];        /* "Send 12.5 XLM", "Replace Orak key 0" */
  char amount[40];       /* "12.5000000" style trimmed: "12.5" (empty when not a send) */
  char asset[16];        /* "XLM" or "USDC": a payment in any other token isn't offered */
  char to[70];           /* the full destination StrKey */
  char to_plain[70];     /* the same without the number that an M address carries */
  char memo[24];         /* that number: the shop's memo. Empty when there is none */
  char get[40];          /* a swap: at least this much comes back... */
  char get_asset[16];    /* ...of this */
  char day[40];          /* an allowance: `amount` is the most for one payment, this is the most for a day, `to` is the only one it may pay */
  char agent[12];        /* and the fingerprint of the key that may */
  int nfriends;          /* the account's friends: all of their addresses, and `title` says how many must agree */
  char friends[SX_MAX_FRIENDS][SX_STRKEY_LEN + 1];
  char code[16];         /* what a friend says yes to: the new Orak's code, the same one that both pages show. `contract` is whose account */
  char wont[72];         /* something this screen can't show in full, so it isn't offered for signing: why */
  char from[70];         /* the account the call moves money from, or whose settings it changes */
  char account[70];      /* the authorizing account, when the preimage binds it (type 10), else empty */
  char contract[70];     /* the called contract: on the screen when it isn't signed */
  char detail[96];       /* one more line: the setting's value, the new key's fingerprint */
  char network[20];
  bool testnet;
  uint32_t exp_ledger;
} sx_review;
void sx_review_build(const sx_auth *a, sx_review *r);

/* Amount in 7-decimal stroops to "12.5" (trailing zeros trimmed). */
void sx_amount_str(uint64_t hi, uint64_t lo, char *out, size_t cap);

#ifdef __cplusplus
}
#endif

/*
 * Orak Stellar day-1 gate: host vector generator.
 * Copyright (c) 2026 Nivesh Gajengi. MIT licence.
 *
 * Builds mldsa-native with firmware-spike/mldsa_spike/orak_mldsa_config.h (the
 * device's configuration) and writes, for one parameter set:
 *   pk.bin, pk_wrong.bin       keys from seed xi = 00..1f and from ff..e0
 *   msg.bin, ctx.bin           a 32-byte payload and the context "orak-stellar/v1"
 *   sig_empty.bin              hedged signature, empty context
 *   sig_ctx.bin                hedged signature, context ctx.bin
 *   sig_det_empty.bin          deterministic signature (rnd = 0), empty context;
 *                              the ESP32 sketch prints its SHA-256 to cross-check
 * Each signature is checked with mldsa-native's own verify before it is written.
 *
 * Usage: gen_vectors <out-dir>
 */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/random.h> /* getentropy */

#include "mldsa_native.h"

#define LVL MLD_CONFIG_PARAMETER_SET
#define PKB MLDSA_PUBLICKEYBYTES(LVL)
#define SKB MLDSA_SECRETKEYBYTES(LVL)
#define SIGB MLDSA_BYTES(LVL)

volatile uint16_t orak_mldsa_last_attempt;

static const char *outdir;

static void die(const char *what, int rc)
{
  fprintf(stderr, "gen_vectors ML-DSA-%d: %s failed (rc=%d)\n", LVL, what, rc);
  exit(1);
}

static void put(const char *name, const uint8_t *b, size_t n)
{
  char path[1024];
  FILE *f;
  snprintf(path, sizeof path, "%s/%s", outdir, name);
  f = fopen(path, "wb");
  if (!f || fwrite(b, 1, n, f) != n || fclose(f) != 0)
  {
    fprintf(stderr, "gen_vectors: cannot write %s\n", path);
    exit(1);
  }
}

int main(int argc, char **argv)
{
  static uint8_t pk[PKB], sk[SKB], pk2[PKB], sk2[SKB], sig[SIGB];
  uint8_t xi[MLDSA_SEEDBYTES], xi2[MLDSA_SEEDBYTES];
  static const char msgs[] = "ORAK-STELLAR-GATE-PAYLOAD-HASH-1";
  const uint8_t *msg = (const uint8_t *)msgs; /* 32 bytes, like a Soroban auth payload hash */
  const uint8_t ctx[] = "orak-stellar/v1";
  const size_t ctxlen = sizeof ctx - 1;
  int i, rc;

  if (argc != 2)
  {
    fprintf(stderr, "usage: %s <out-dir>\n", argv[0]);
    return 2;
  }
  outdir = argv[1];

  for (i = 0; i < MLDSA_SEEDBYTES; i++)
  {
    xi[i] = (uint8_t)i;
    xi2[i] = (uint8_t)(0xff - i);
  }
  if ((rc = orak_mldsa_keypair_internal(pk, sk, xi)) != 0) die("keypair_internal", rc);
  if ((rc = orak_mldsa_keypair_internal(pk2, sk2, xi2)) != 0) die("keypair_internal (wrong key)", rc);
  put("pk.bin", pk, PKB);
  put("pk_wrong.bin", pk2, PKB);
  put("msg.bin", msg, 32);
  put("ctx.bin", ctx, ctxlen);

  {
    struct { const char *name; const uint8_t *c; size_t cl; int det; } v[3] = {
        {"sig_empty.bin", NULL, 0, 0},
        {"sig_ctx.bin", ctx, ctxlen, 0},
        {"sig_det_empty.bin", NULL, 0, 1},
    };
    for (i = 0; i < 3; i++)
    {
      uint8_t pre[MLD_DOMAIN_SEPARATION_MAX_BYTES];
      uint8_t rnd[MLDSA_RNDBYTES];
      size_t prelen = orak_mldsa_prepare_domain_separation_prefix(
          pre, NULL, 0, v[i].c, v[i].cl, MLD_PREHASH_NONE);
      if (prelen == 0) die("prepare_domain_separation_prefix", 0);
      if (v[i].det)
        memset(rnd, 0, sizeof rnd);
      else if (getentropy(rnd, sizeof rnd) != 0)
        die("getentropy", -1);
      rc = orak_mldsa_signature_internal(sig, msg, 32, pre, prelen, rnd, sk, 0);
      if (rc != 0) die("signature_internal", rc);
      rc = orak_mldsa_verify(sig, msg, 32, v[i].c, v[i].cl, pk);
      if (rc != 0) die("self-verify", rc);
      put(v[i].name, sig, SIGB);
      printf("ML-DSA-%d %-18s ok (attempt %u)\n", LVL, v[i].name,
             (unsigned)orak_mldsa_last_attempt);
    }
  }
  return 0;
}

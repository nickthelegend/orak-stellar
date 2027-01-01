/* Falcon-512 on the Orak, the second quantum-safe signature it can make: smaller than ML-DSA-65's (666 bytes against 3,309).
 *
 * The signer is Thomas Pornin's c-fn-dsa (../fndsa, public domain), integers only, in its original Falcon mode (Round 3):
 * that is what can be checked on Stellar today. NIST's own version, FIPS 206, isn't published; keys may change with it.
 * What is signed: "orak-stellar/falcon-512/v1" || the 32-byte payload. The key is made from its seed for each signature,
 * and wiped after it, as the ML-DSA key is. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#pragma once
#include <stdbool.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define OK_FALCON_PK 897
#define OK_FALCON_SIG 666
#define OK_FALCON_RND 40
#define OK_FALCON_DOMAIN "orak-stellar/falcon-512/v1"

/* Both need about 32 KB from the heap while they run, and 3 KB of stack. false: no memory, or the signature didn't check. */
bool ok_falcon_public(const uint8_t seed[32], uint8_t pk[OK_FALCON_PK]);
bool ok_falcon_sign(const uint8_t seed[32], const uint8_t payload[32], const uint8_t rnd[OK_FALCON_RND], uint8_t sig[OK_FALCON_SIG]);

#ifdef __cplusplus
}
#endif

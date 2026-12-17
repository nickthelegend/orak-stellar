/*
 * Orak Stellar: mldsa-native build configuration.
 * Copyright (c) 2026 Nivesh Gajengi. MIT licence.
 *
 * One file for both the host test (spikes/host) and the ESP32 sketch, so the
 * host vectors that Soroban checks come from the same configuration the device
 * runs. It replaces mldsa-native's default mldsa_native_config.h; every option
 * not set here keeps its upstream default.
 *
 * ORAK_MLDSA_LEVEL picks the parameter set: 65 (default) or 44.
 */
#ifndef ORAK_MLDSA_CONFIG_H
#define ORAK_MLDSA_CONFIG_H

#ifndef ORAK_MLDSA_LEVEL
#define ORAK_MLDSA_LEVEL 65
#endif

#if ORAK_MLDSA_LEVEL == 44
#define MLD_CONFIG_PARAMETER_SET 44
#elif ORAK_MLDSA_LEVEL == 65
#define MLD_CONFIG_PARAMETER_SET 65
#else
#error "ORAK_MLDSA_LEVEL must be 44 or 65"
#endif

/* Public symbols are orak_mldsa_keypair_internal, orak_mldsa_signature_internal, ... */
#define MLD_CONFIG_NAMESPACE_PREFIX orak_mldsa

/* Unions for the big buffers: upstream's MLD_TOTAL_ALLOC_65_SIGN goes from
 * 68,032 to 11,872 bytes. */
#define MLD_CONFIG_REDUCE_RAM

/* Keygen only from the 32-byte seed xi (FIPS 204 Algorithm 6, the seed the
 * backup words make). Signing is the hedged variant built by the caller:
 * rnd comes from the platform RNG and goes to signature_internal, which is what
 * upstream's randomized signature() does. Turning the randomized API off is what
 * lets us use the observe-only FINISH hook below. */
#define MLD_CONFIG_NO_RANDOMIZED_API

/* Observe-only: records which rejection-sampling attempt succeeded, so the
 * timing sketch can report attempts next to milliseconds. */
#define MLD_CONFIG_SIGN_HOOK_FINISH
#if !defined(__ASSEMBLER__)
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
extern volatile uint16_t orak_mldsa_last_attempt;
#ifdef __cplusplus
}
#endif
static inline void mld_sign_hook_finish(uint16_t attempt)
{
  orak_mldsa_last_attempt = attempt;
}
#endif /* !__ASSEMBLER__ */

#endif /* ORAK_MLDSA_CONFIG_H */

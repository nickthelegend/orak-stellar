/* Orak Stellar's device logic, in plain C so the host tests drive the same code the firmware runs: the USB serial
 * protocol (one JSON object per line), the keys, the review and the hold-to-sign flow. The board glue
 * (orak_stellar.ino) supplies the HAL: serial out, the screens, the RNG, flash and the "big job" runner.
 *
 * Protocol (laptop -> Orak), one line each:
 *   {"t":"hello"}
 *   {"t":"keys"}                                   both public keys
 *   {"t":"sign","id":"r1","preimage":"<base64 HashIdPreimage XDR>",
 *    "claim_to":"G...","claim_amount":"12.5","claim_label":"Alice"}   (claim_* optional: what the laptop says)
 *                                                  an allowance has claim_day too: the most in a day
 *                                                  "pq":"falcon-512" asks for Falcon-512 instead of ML-DSA-65
 *   {"t":"falcon"}                                 the Falcon-512 public key (hello says "falcon":true when it can)
 *   {"t":"new_keys"}                               make fresh words on the device (shown on its screen only)
 *   {"t":"restore"}                                asks for the 24 backup words, typed on the Orak itself
 *   {"t":"lock"}                                   forgets the opened keys until the PIN is typed (nothing without a PIN)
 *   {"t":"touch","x":160,"y":440,"ms":1500}        QEMU builds only: a finger on the virtual panel
 *   {"t":"screen"}                                 which screen is up
 *   {"t":"again"}                                  the last answer once more: it arrived damaged
 *   any line may end with ,"crc":"<8 hex>"}: the CRC-32 of what stands before it. A damaged one gets {"t":"damaged"}, and a "sign"
 *   that comes again while it is on the screen gets its review again. The board ends its own answers that way too.
 * Orak -> laptop: {"t":"hello",...} {"t":"keys",...} {"t":"signed",...} {"t":"rejected",...} {"t":"refused",...}
 *   {"t":"restored",...} {"t":"error","error":"..."} {"t":"screen","screen":"review"}
 *   unasked: {"t":"at","screen":"review"} when another screen comes up, {"t":"hold","on":true} while somebody holds to sign
 *   {"t":"pin","pin":true} {"t":"locked"} {"t":"unlocked",...} {"t":"wiped"}, and {"t":"wires","joined":"P2-P5"} in the keypad setup only.
 * The PIN is typed on the Orak only: it never crosses this link, and no request gets around it.
 * The backup words never leave the device: no command returns them, and the board takes none from the laptop. Only the
 * QEMU and test builds do ({"t":"restore","words":"w1 ... w24"}), for test keys.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "../core/stellar.h"
#include "pin.h"
#include "words_in.h"

#ifdef __cplusplus
extern "C" {
#endif

#define OA_FW_VERSION "0.1.0"
#define OA_CONTEXT "orak-stellar/v1"
#define OA_MLDSA_PK 1952
#define OA_MLDSA_SK 4032
#define OA_MLDSA_SIG 3309
/* Falcon-512, the other quantum-safe signature (../core/falcon.h). The Android app builds without it for now. */
#ifndef OA_FALCON
#define OA_FALCON 1
#endif
#define OA_FALCON_SIG 666
#define OA_MAX_PREIMAGE 4096
#define OA_LINE_MAX 8192

enum { OA_SCR_BOOT, OA_SCR_HOME, OA_SCR_REVIEW, OA_SCR_SIGNING, OA_SCR_SIGNED, OA_SCR_REJECTED, OA_SCR_REFUSED,
       OA_SCR_RESTORE, OA_SCR_WORDS, OA_SCR_NOKEYS, OA_SCR_ENTRY, OA_SCR_PIN, OA_SCR_PIN_MENU, OA_SCR_WIPED, OA_SCR_PIN_POWER };
#define OA_KEYS_WORDS 1 /* what the vault holds here: the 32 bytes that 24 backup words stand for */

typedef struct {
  char to[72];
  char amount[40];
  char label[40];
  char asset[16];
  char day[40]; /* set: it says an allowance, not a payment */
  bool present;
} oa_claim;

typedef struct {
  /* a line to the laptop (no newline; the HAL adds it) */
  void (*send)(const char *line);
  /* fills buf with true random bytes */
  void (*rng)(uint8_t *buf, size_t n);
  /* where the keys live */
  const kv_port *vault;
  uint32_t pin_ms; /* how long checking a PIN should take on this chip */
  /* runs job(arg) as the one "big job" (its own task, its own stack); done() is called from the UI loop after */
  bool (*big_job)(void (*job)(void *), void *arg);
  uint32_t (*now_ms)(void);
  /* screens (ui.c on the device; the host tests record them) */
  void (*screen)(int which);
  const char *signer; /* "qemu" (Espressif QEMU, not the device), "device" or "host-test" */
  const char *board;
  bool words_from_laptop; /* test builds only: take backup words over the link */
  void (*crash_test)(void); /* QEMU builds only: called while the opened keys are on the stack. NULL everywhere else */
  bool (*power_dropped)(void); /* the chip says it started again because its voltage fell too low. NULL: it can't tell */
} oa_hal;

void oa_init(const oa_hal *hal);
/* For a HAL whose lines go over a cable: send the first n bytes of the line, then the tail, which is its checksum and brace. */
#define OA_TAIL 24
size_t oa_tail(const char *line, char tail[OA_TAIL]);
/* one complete line from the laptop */
void oa_line(const char *line);
/* the UI loop calls this often: finishes a big job, runs timeouts */
void oa_poll(void);

/* ---- what the screens read */
int oa_screen(void);
bool oa_has_keys(void);
const char *oa_address(void);         /* the ed25519 key as a G... StrKey */
const char *oa_pq_fingerprint(void);  /* "#a1b2c3d4": the first 4 bytes of sha256(ML-DSA public key) */
const sx_review *oa_review(void);
const oa_claim *oa_claim_now(void);
bool oa_mismatch(void);               /* the laptop's claim disagrees with the bytes */
const char *oa_mismatch_why(void);
const char *oa_refusal(void);
const char *oa_refused_contract(void); /* what it would have called, or nothing */
uint32_t oa_last_sign_ms(void);
int oa_last_attempts(void);
bool oa_falcon(void);                 /* the request on the screen asks for Falcon-512, not ML-DSA-65 */
const char *oa_words(int i);          /* only while the words screen is up */
const char *oa_signer(void);
const wi_state *oa_entry(void);       /* only while words are being typed */

const pin_entry *oa_pin(void);        /* only while a PIN is being typed */
bool oa_has_pin(void);
const char *oa_pin_note(void);        /* what went wrong with the last change, or nothing */
/* Why "no keys" isn't the whole truth: one of the vault's reasons (../core/vault.h), or keys that are there and didn't come up. No
 * new keys are made then. Only words typed on a KV_DAMAGED Orak take the place of what is there. 0: there are none, for certain. */
#define OA_SHUT 10
int oa_trouble(void);

/* ---- what the screens do */
bool oa_pin_menu(void);      /* from home */
void oa_pin_done(void);      /* and back there */
void oa_pin_set(void);       /* asks for three of the 24 words first, unless they were typed here before */
void oa_pin_change(void);
void oa_pin_remove(void);
void oa_pin_key(char k);
bool oa_power_dropped(void); /* OA_SCR_PIN_POWER: the voltage fell. false: it only went off during a check */
bool oa_power_trying(void);  /* and it is trying out now whether the power holds */
void oa_power_try(void);
void oa_lock(void);
void oa_holding(bool on); /* somebody holds the button on the screen, or let go */
void oa_approve(void);  /* the hold completed on the review (or restore) screen */
void oa_reject(void);   /* Reject tapped */
void oa_dismiss(void);  /* back to home */
bool oa_enter_words(void);   /* start typing the 24 backup words */
void oa_entry_key(char k);   /* '0'..'9', '*', '#' */
void oa_entry_take(int i);   /* the i-th match was tapped */
void oa_entry_edit(int i);   /* word i of the list was tapped */

/* test hook: deterministic ML-DSA (rnd = 0) for the host vector tests only */
void oa_set_deterministic(bool on);

#ifdef __cplusplus
}
#endif

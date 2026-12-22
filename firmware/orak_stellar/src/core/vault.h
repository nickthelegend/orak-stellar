/* Where an Orak keeps its keys, and the PIN that locks them.
 *
 * The keys live in one of two 4 KB flash sectors of their own. A change is written to the other sector, read back, opened
 * again, and only then is the old one overwritten with zeros and erased. So a power cut at any moment leaves one whole copy,
 * and the next start clears what is left of the other before anything can be typed.
 *
 * With a PIN the keys are encrypted: PBKDF2-HMAC-SHA512(PIN, salt, rounds) gives a key to encrypt with and a key to check
 * with. Nothing about the account is readable without it. Every try is marked in flash and read back BEFORE it is checked,
 * so pulling the plug never gives a free one.
 *
 * What wrong tries lead to depends on the backup words:
 *   - the person has typed them back from their own copy: the tenth wrong try in a row overwrites and erases the keys. A
 *     wipe that a power cut stops is finished at the next start. The words bring the keys back.
 *   - they haven't, or there are none: it never wipes. After the third wrong try each next one has to wait, from 30 seconds
 *     up to an hour, and the wait begins again at every start.
 * A first PIN can only be set once the words are checked. So the second kind only comes from older firmware.
 *
 * What it can't do: whoever reads the flash chip out can guess a six-digit PIN on their own computer, without this
 * counter. Nothing here burns eFuses or turns on flash encryption.
 *
 * Plain C, with the flash behind a port: the board gives it a partition, the browser a page of its storage, and the tests
 * a flash whose power can be cut inside any write or erase. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif

#define KV_SECTOR 4096
#define KV_SECTORS 2
#define KV_MAX 96         /* bytes of keys */
#define KV_PIN 6          /* digits */
#define KV_TRIES 10       /* wrong ones in a row before the wipe */
#define KV_FREE_TRIES 3   /* without checked words: this many before the waiting starts */
#define KV_MIN_ROUNDS 10000

typedef struct {
  uint8_t kind; /* what they are: the edition's own number. The vault only keeps it, and the PIN's check covers it */
  uint8_t n;    /* how many bytes, up to KV_MAX */
  uint8_t b[KV_MAX];
} kv_keys;

enum { KV_NO_OLD, KV_OLD_NO_WORDS /* there are old keys, their words never checked */, KV_OLD_WORDS /* and checked */ };
typedef struct {
  /* flash as it is: a write only turns 1s into 0s, an erase turns a whole sector back into 1s. false: it didn't work */
  bool (*read)(uint32_t at, void *to, size_t n);
  bool (*write)(uint32_t at, const void *from, size_t n);
  bool (*erase)(uint32_t at);
  void (*rng)(uint8_t *to, size_t n);
  uint32_t (*now_ms)(void);
  /* The rest may be NULL. Clears anything else that could hold a piece of the keys, such as a crash dump: at every start,
   * and before a wipe. */
  bool (*tidy)(void);
  /* Keys that firmware from before the vault left somewhere else, not locked. They move in at the start. 1: here they are. 0: there
   * are none, for certain. -1: it can't tell, and then a start without keys of its own opens nothing and changes nothing. */
  int (*old_load)(kv_keys *keys);
  /* Or keys there that are locked with a PIN of their own. They can only move in once that PIN is typed; until then the
   * vault counts the tries and limits them, as for its own. If that count is damaged, the tries go on where it says at least, and never
   * without a wait; those wrong tries never wipe. -1: it can't tell, as above. */
  int (*old_locked)(void);
  bool (*old_try)(const char *pin, kv_keys *keys); /* true: this PIN opens them. It must change nothing */
  bool (*old_erase)(void); /* of either kind: really gone from the flash, not only marked as deleted */
} kv_port;

enum { KV_OK, KV_WRONG, KV_WIPED /* that was the last try */, KV_WAIT /* too early: neither counted nor checked */,
       KV_FLASH /* the flash refused: nothing was checked */ };

/* At every start, before anything else: finishes what a power cut stopped, and brings in keys from older firmware.
 * false: the flash didn't do as it was told. What can't be read is never cleared, and never taken for "there is none": no keys then
 * means that nobody knows, and kv_trouble() says why. */
bool kv_begin(const kv_port *port);
enum { KV_FINE, KV_SILENT /* the flash doesn't answer, or has no place for the vault */, KV_HIDDEN /* older firmware's keys may be there, and can't be read */,
       KV_DAMAGED /* a record that was whole once. Only new keys clear it: kv_save() with words that a person typed */ };
int kv_trouble(void);
/* Are there keys in the vault, whole? Not if it only counts the tries for older firmware's. Changes nothing, and may be asked before kv_begin(). */
bool kv_there(const kv_port *port);
bool kv_has_keys(void);
bool kv_has_pin(void);
bool kv_words_checked(void);
int kv_tries_left(void);     /* before the wipe; -1: this one never wipes */
uint32_t kv_wait_ms(void);   /* before the next try is taken */
uint32_t kv_rounds(void);

/* New keys take the old ones' place, and have no PIN yet. Not over a wallet that older firmware locked: kv_wipe() clears that one first, so that
 * the two never lie side by side, and damage to the new one can't bring back the old one. */
bool kv_save(const kv_keys *keys, bool words_checked);
/* The words were just typed back. With a PIN, only while no wrong try is open: from now on ten of them wipe. */
bool kv_mark_words(void);
/* Keys without a PIN. */
bool kv_read(kv_keys *keys);
/* One try: counted first, then checked. KV_OK fills `keys`. Slow on purpose: `rounds` of PBKDF2. */
int kv_try(const char *pin, kv_keys *keys);
/* The keys are up and working: only now do the tries start again. */
bool kv_opened(void);
/* The keys are still where older firmware locked them. After a right kv_try(), kv_move_in() takes the place of kv_opened():
 * it locks them in the vault with the same PIN, opens that copy again, and only then erases the old one. If the power goes
 * before the end, the old copy goes when the new one is next opened. */
bool kv_is_old(void);
bool kv_move_in(const kv_keys *keys, const char *pin, uint32_t rounds);
/* Sets, changes or removes the PIN. Where there is one, a right kv_try() has to come first, and is used up by this. */
bool kv_set_pin(const kv_keys *keys, const char *pin, uint32_t rounds);
bool kv_remove_pin(const kv_keys *keys);
void kv_forget_try(void); /* a right try that led to nothing */
/* The power went during the last try, before this start. It stays counted, whatever was typed. */
bool kv_cut_short(void);
/* As much work as a try, on nothing: whoever has a weak battery finds out here, where it doesn't cost one. */
void kv_rehearse(void);
bool kv_wipe(void);

/* How many rounds take `ms` on this chip: times a short run. */
uint32_t kv_rounds_for(uint32_t ms, uint32_t (*now_ms)(void));
/* Overwrites a secret. A compiler may not skip it. */
void kv_zero(void *p, size_t n);
#ifdef __cplusplus
}
#endif

/* The PIN being typed on the Orak, and what it is for. Plain C: ui_pin.c draws this state, oa.c asks the vault
 * (../core/vault.h) what the finished PIN is worth. The state is secret: pin_wipe() it as soon as it isn't needed.
 * Six digits, and the sixth one sends them, as on Orak Solana. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#pragma once
#include "../core/vault.h"
#ifdef __cplusplus
extern "C" {
#endif

enum { PIN_NONE, PIN_UNLOCK, PIN_OLD /* today's, before a change */, PIN_OFF /* today's, before it goes */, PIN_NEW, PIN_AGAIN };
typedef struct {
  int step;
  char typed[KV_PIN + 1], first[KV_PIN + 1];
  bool working;  /* the vault has it: no key counts until it answers */
  bool hold;     /* six digits are in and few tries are left: it takes a hold before this one is checked */
  char says[56]; /* what went wrong, or nothing */
} pin_entry;

#define PIN_FEW 3 /* from this many tries left, each one takes that hold */

/* what a key did */
enum { PIN_NOTHING, PIN_CHANGED, PIN_ASK /* today's PIN is in: ask the vault */, PIN_CHOSEN /* a new one, twice the same */,
       PIN_LEAVE /* back out */ };

void pin_start(pin_entry *p, int step);
void pin_wipe(pin_entry *p);
int pin_key(pin_entry *p, char k);         /* '0'..'9'; '*' takes a digit back, or leaves */
int pin_held(pin_entry *p);                /* the hold is done */
void pin_answer(pin_entry *p, int answer); /* of kv_try(), when it wasn't KV_OK: type it again */
#ifdef __cplusplus
}
#endif

/* The keypad without the board: an electrical model of the phone's 3x4 keypad on its PCF8574, scanned by the board's own
 * code (keypad.c, copied from Orak Solana) and turned into keys by pad.c. The screens are stand-ins that write down what
 * they are told; the real ones are pressed in packages/sdk/test (WebAssembly build).
 *   make -C firmware/test keypad
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#include "../orak_stellar/src/app/pad.h"
#include "../orak_stellar/src/app/ui.h"
#include <stdio.h>
#include <string.h>

static int PASSED, FAILED;
static void ok(bool c, const char *what) {
  c ? PASSED++ : FAILED++;
  printf("%s  %s\n", c ? "ok  " : "FAIL", what);
}

/* Rows and columns as Keypad setup learned them on the HW-951 (Nov 25 2026). A pressed key joins its row and column, and
 * driving one pin low pulls down every pin joined to it, directly or through other keys. */
static const int ROW[4] = {1, 6, 5, 3}, COL[3] = {2, 0, 4};
static uint16_t DOWN; /* bit k = GK_KP_CHARS[k] */
static bool GONE;     /* the expander doesn't answer */
static int find(const int *par, int x) { while (par[x] != x) x = par[x]; return x; }
static int drive(void *ud, int a) {
  (void)ud;
  if (GONE) return -1;
  int par[8], port = 0xFF;
  for (int i = 0; i < 8; i++) par[i] = i;
  for (int k = 0; k < GK_KP_KEYS; k++)
    if (DOWN >> k & 1) par[find(par, ROW[k / 3])] = find(par, COL[k % 3]);
  for (int b = 0; b < 8; b++) if (find(par, b) == find(par, a)) port &= ~(1 << b);
  return port;
}
static uint8_t pair(int k) {
  int r = ROW[k / 3], c = COL[k % 3];
  return (uint8_t)(r < c ? r * 8 + c : c * 8 + r);
}
static int bit(char c) { return (int)((const char *)memchr(GK_KP_CHARS, c, GK_KP_KEYS) - GK_KP_CHARS); }

/* what the screens were told: "#+" down, "#-" up */
static char TOLD[256];
static int DRAWS;
bool ui_key(char k, bool down) {
  size_t n = strlen(TOLD);
  if (n + 3 < sizeof TOLD) TOLD[n] = k, TOLD[n + 1] = down ? '+' : '-', TOLD[n + 2] = 0;
  return true;
}
void ui_redraw(void) { DRAWS++; }
static uint8_t SAVED[GK_KP_KEYS];
static int SAVES;
static void save(const uint8_t map[GK_KP_KEYS]) { memcpy(SAVED, map, sizeof SAVED); SAVES++; }

static uint32_t T = 5000;
static void scans(int n) { while (n--) pad_scan(gk_kp_scan(drive, NULL), T += GK_KP_STABLE_MS); }
static void press(const char *keys, int n) {
  DOWN = 0;
  for (; *keys; keys++) DOWN |= (uint16_t)(1u << bit(*keys));
  scans(n);
}
static bool told(const char *want) {
  bool same = !strcmp(TOLD, want);
  if (!same) printf("      told \"%s\", wanted \"%s\"\n", TOLD, want);
  TOLD[0] = 0;
  return same;
}

int main(void) {
  uint8_t map[GK_KP_KEYS];
  bool each = true;
  for (int k = 0; k < GK_KP_KEYS; k++) {
    DOWN = (uint16_t)(1u << k);
    map[k] = pair(k);
    if (gk_kp_single(gk_kp_scan(drive, NULL)) != pair(k)) each = false;
  }
  ok(each, "each of the 12 keys alone reads as its own pair of wires");

  /* first boot: no saved map, and key 1 is already down */
  DOWN = 1;
  pad_init(NULL, true, save);
  ok(pad_learning() && DRAWS == 1, "no saved map: the setup starts by itself");
  scans(4);
  ok(pad_learning()->idx == 0 && pad_learning()->phase == GK_KPL_RELEASE, "a key held at boot isn't taken as key 1");
  press("", 4);
  for (int k = 0; k < GK_KP_KEYS; k++) {
    if (k == 3) {
      press("1", 4);
      ok(pad_learning()->same_as == 0 && pad_learning()->idx == 3, "key 1 pressed for key 4: the same as key 1, asked again");
      press("", 4);
    }
    if (k == 6) {
      press("78", 4);
      ok(pad_learning()->several && pad_learning()->idx == 6, "two keys pressed for one: nothing learned");
      press("", 4);
    }
    const char one[2] = {GK_KP_CHARS[k], 0};
    press(one, 4);
    press("", 4);
  }
  ok(pad_learning() && pad_learning()->phase == GK_KPL_DONE && SAVES == 1 && !memcmp(SAVED, map, sizeof map), "all 12 learned, the right wires, saved once");
  ok(told(""), "the setup presses nothing on the screens behind it");
  press("#", 2);
  pad_leave();
  scans(6);
  ok(!pad_learning() && told(""), "a key still down when the setup closes does nothing");
  press("", 2);

  /* every boot after that */
  DOWN = 0;
  pad_init(SAVED, false, save);
  scans(1);
  ok(!pad_learning(), "a saved map: no setup");
  press("5", 1);
  press("", 3);
  ok(told(""), "one scan alone is a bounce, not a key");
  press("5", 3);
  press("", 3);
  ok(told("5+5-"), "a press is one key down and one key up");
  press("#", 80);
  ok(told("#+"), "# held for 1.6 s goes down once and stays down");
  press("", 2);
  ok(told("#-"), "and up when it is let go");
  press("#", 10);
  press("#*", 3);
  ok(told("#+#-"), "a second key lets go of #");
  press("", 3);
  press("79*", 10); /* 7, 9 and * close a square: the wires of # read joined too */
  uint64_t l = gk_kp_scan(drive, NULL);
  ok((l >> map[bit('#')] & 1) && told(""), "three keys that make a ghost # press nothing");
  press("", 3);
  press("#", 10);
  GONE = true;
  scans(3);
  ok(told("#+#-"), "an expander that stops answering lets go of #");
  GONE = false;
  DOWN = 0;
  scans(3);

  /* started with a key held: setup again, and Later keeps the old map */
  DOWN = 1u << bit('9');
  pad_init(SAVED, true, save);
  ok(pad_learning(), "a key held at boot asks for the setup again");
  pad_leave();
  scans(5);
  press("", 2);
  press("9", 3);
  ok(told("9+") && SAVES == 1, "Later: the old map still works");
  press("", 3);

  uint8_t bad[GK_KP_KEYS];
  memset(bad, 9, sizeof bad);
  pad_init(bad, false, save);
  ok(pad_learning(), "a damaged map isn't used: setup runs");
  for (int k = 0; k < GK_KP_KEYS; k++) pad_skip();
  ok(pad_learning()->phase == GK_KPL_DONE && SAVES == 1, "all skipped: a map with no keys isn't saved");

  printf("%d passed, %d failed\n", PASSED, FAILED);
  return FAILED != 0;
}

/* Orak Stellar's screens (LVGL + the Orak shell). Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#pragma once
#include <stdbool.h>
#ifdef __cplusplus
extern "C" {
#endif
/* where the firmware is running: every screen names it unless it is the board itself */
enum { UI_ON_DEVICE = 0, UI_ON_QEMU = 1, UI_ON_WEB = 2 };
void ui_init(int where);
void ui_show(int screen);
void ui_tick(void);
void ui_redraw(void);
/* A key of the phone's keypad going down or up ('0'..'9', '*', '#'). `#` holds the button on the screen exactly as a finger
 * does: the ring fills for 1.2 s, and letting go cancels it. `*` goes back, which rejects what is being asked. False when
 * the key means nothing on this screen. */
bool ui_key(char k, bool down);
#ifdef __cplusplus
}
#endif

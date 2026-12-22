/* The PIN's screens: unlocking, choosing, its menu, and what a wipe leaves. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#pragma once
#include <stdbool.h>
#ifdef __cplusplus
extern "C" {
#endif
bool ui_pin_draw(int screen);        /* false: not one of these */
bool ui_pin_key(int screen, char k); /* false: it means nothing here */
#ifdef __cplusplus
}
#endif

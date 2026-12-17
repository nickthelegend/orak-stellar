/* Orak Stellar's screens (LVGL + the Orak shell). Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#pragma once
#include <stdbool.h>
#ifdef __cplusplus
extern "C" {
#endif
void ui_init(bool qemu);
void ui_show(int screen);
void ui_tick(void);
#ifdef __cplusplus
}
#endif

/* LVGL configuration for the browser build: the shared Orak config (../lv_conf.h) as the Mac simulators use it (LVGL's
 * own allocator), minus SDL, and an assert that traps instead of looping forever.
 * Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#ifndef ORAK_WEB_LV_CONF_H
#define ORAK_WEB_LV_CONF_H
#define ORAK_SIM 1
#include "../lv_conf.h"
#undef LV_USE_SDL
#define LV_USE_SDL 0
#define LV_ASSERT_HANDLER __builtin_trap();
#endif

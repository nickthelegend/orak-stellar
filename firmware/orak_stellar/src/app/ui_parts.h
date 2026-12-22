/* What ui.c shares with ui_pin.c. Copyright (c) 2026 Nivesh Gajengi. MIT License. */
#pragma once
#include "../ui/orak_ui.h"
void ui_status(void); /* the status bar: it names where this firmware runs */
/* a box that sends `key` when it is tapped (0: it doesn't) */
lv_obj_t *ui_key_box(int x, int y, int w, int h, uint32_t bg, int radius, char key);

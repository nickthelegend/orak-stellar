#!/usr/bin/env bash
# Put Orak's LVGL config (firmware/lv_conf.h, the same file as orak-shell/lv_conf.h) where LVGL's Arduino build looks
# for it: next to the lvgl folder in arduino-cli's user libraries directory. Leaves an existing identical copy alone and
# stops if a different lv_conf.h is already there. Copyright (c) 2026 Nivesh Gajengi. MIT License.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
src="$here/../lv_conf.h"
libs="$(arduino-cli config get directories.user)/libraries"
[ -d "$libs/lvgl" ] || { echo "Setup required: arduino-cli lib install lvgl@9.2.2 LovyanGFX@1.3.0" >&2; exit 1; }
dst="$libs/lv_conf.h"
if [ -f "$dst" ]; then
  cmp -s "$src" "$dst" && exit 0
  echo "Setup required: $dst is a different lv_conf.h. Move it aside, then rerun $0" >&2; exit 1
fi
cp "$src" "$dst" && echo "installed Orak's lv_conf.h -> $dst"

#!/usr/bin/env bash
# Build Orak Stellar's firmware with arduino-cli (esp32 core 3.3.10, huge_app).
#   firmware/tools/build.sh qemu     Espressif QEMU image (virtual RGB panel, serial touch): firmware/build/qemu
#   firmware/tools/build.sh device   the HW-951 (ST7796 + XPT2046):                        firmware/build/device
# QEMU's flash answers quad reads one byte off, so its image reads with two lines. Before that, NVS erased itself there at every start.
# Needs the lvgl 9.2 and LovyanGFX libraries; install-lv-conf.sh puts Orak's lv_conf.h (firmware/lv_conf.h) next to them.
# Builds and the arduino cache stay under firmware/build (on the SSD). Copyright (c) 2026 Nivesh Gajengi. MIT.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
fw="$here/../orak_stellar"
kind="${1:-qemu}"
case "$kind" in qemu) q=1 mode=dio;; device) q=0 mode=qio;; *) echo "usage: build.sh qemu|device" >&2; exit 2;; esac
[ -f "$fw/vendor/mldsa/mldsa_native.c" ] || "$here/sync-mldsa.sh"
"$here/install-lv-conf.sh"
bp="$here/../build/$kind"
export ARDUINO_BUILD_CACHE_PATH="$here/../build/cache"
flags="-DORAK_QEMU=$q -DORAK_MLDSA_LEVEL=65 -DORAK_NVS_WRAPPED"
arduino-cli compile --fqbn "esp32:esp32:esp32:PartitionScheme=huge_app,FlashMode=$mode" --build-path "$bp" \
  --build-property "compiler.c.extra_flags=$flags" \
  --build-property "compiler.cpp.extra_flags=$flags" \
  --build-property "compiler.c.elf.extra_flags=-Wl,--wrap=nvs_flash_init" \
  --jobs 2 "$fw" 2>&1 | grep -v '^$'
ls -l "$bp/orak_stellar.ino.merged.bin"

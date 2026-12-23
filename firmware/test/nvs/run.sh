#!/bin/bash
# Compiles ESP-IDF 5.5.4's own NVS (Apache-2.0, fetched from Espressif's repository) for this computer and runs phones.cpp on it: run.sh [phones] [seed].
# It needs the network the first time, so it isn't part of "make -C firmware/test". Copyright (c) 2026 Nivesh Gajengi. MIT License.
set -euo pipefail
cd "$(dirname "$0")"
OUT=../build/nvs
# the tag v5.5.4
IDF=https://raw.githubusercontent.com/espressif/esp-idf/735507283d5b2f9fb363a1901172dbd9e847945d/components/nvs_flash
mkdir -p $OUT/src
for f in src/{nvs.hpp,compressed_enum_table.hpp,intrusive_list.h,partition.hpp,nvs_platform.hpp,nvs_memory_management.hpp} \
         src/nvs_{item_hash_list,page,pagemanager,storage,types}.{cpp,hpp} private_include/nvs_{constants,internal}.h include/{nvs.h,nvs_flash.h,nvs_handle.hpp}; do
  [ -s "$OUT/src/${f##*/}" ] || curl -sSf --retry 3 -o "$OUT/src/${f##*/}" "$IDF/$f"
done
cc -O1 -g -Wall -c ../../orak_stellar/src/core/settings.c -o $OUT/settings.o
# NO_DEBUG_STORAGE: without it NVS checks itself after every write on a computer, and gives up on a damaged phone. The ESP32's doesn't.
c++ -std=c++20 -O2 -DNO_DEBUG_STORAGE -w -I stub -I $OUT/src -o $OUT/phones phones.cpp $OUT/src/*.cpp $OUT/settings.o
$OUT/phones "$@"

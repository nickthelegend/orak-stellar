#!/bin/bash
# Compiles ESP-IDF 5.5.4's own NVS (Apache-2.0, fetched from Espressif's repository) for this computer and runs phones.cpp and
# update.cpp on it, each with four seeds side by side. Or only one: run.sh phones|update [how many] [seed]. Under the address and the undefined-behaviour sanitizer.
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
SAN=-fsanitize=address,undefined
for f in settings vault hash bip39; do cc -O1 -g -Wall -fexceptions $SAN -c ../../orak_stellar/src/core/$f.c -o $OUT/$f.o; done
# NO_DEBUG_STORAGE: without it NVS checks itself after every write on a computer, and gives up on a damaged phone. The ESP32's doesn't.
nvs() { local out=$1; shift; c++ -std=c++20 -O2 $SAN -DNO_DEBUG_STORAGE -w -I stub -I $OUT/src -o $OUT/$out $out.cpp $OUT/src/*.cpp "${@/#/$OUT/}"; }
nvs phones settings.o
nvs update settings.o vault.o hash.o bip39.o
export ASAN_OPTIONS=quarantine_size_mb=8 # eight of them run side by side
if [ $# -gt 0 ]; then exec $OUT/"$@"; fi
jobs=()
for seed in 7 8 9 10; do
  for test in phones update; do
    $OUT/$test 750 $seed > $OUT/$test-$seed.log 2>&1 & jobs+=($!)
  done
done
bad=0
for j in "${jobs[@]}"; do wait $j || bad=1; done
for test in phones update; do for seed in 7 8 9 10; do echo "== $test 750 $seed"; cat $OUT/$test-$seed.log; done; done
awk '/^one wrong bit/ { bits += $10; sub(/.*the wallet lost /, ""); lost += $1 }
  /^clean stops/ { clean += $3; unsure += $NF }
  /updates with/ { updates += $1; cuts += $4; sub(/.*Lost or left over: /, ""); left += $1 }
  END { printf "together: %d wrong bits, the wallet lost %d times; after %d clean stops it could not tell %d times (less than 1 in 500 is right)\n", bits, lost, clean, unsure
    printf "%d updates with %d power cuts, lost or left over %d times\n", updates, cuts, left
    exit !(clean && unsure * 500 < clean) }' $OUT/phones-*.log $OUT/update-*.log || bad=1
if [ $bad = 0 ]; then echo PASS; else echo FAIL; exit 1; fi

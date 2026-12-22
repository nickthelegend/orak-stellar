#!/usr/bin/env bash
# Orak Stellar day-1 gate: compile the ML-DSA spike for the HW-951 (ESP32-WROOM-32)
# and write the stack/RAM/flash report.
#   firmware-spike/build.sh [65|44] [stack-bytes] [wifi 0|1]
# Builds and arduino-cli's cache stay under firmware-spike/build/ (on the SSD).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
level="${1:-65}"; stack="${2:-}"; wifi="${3:-0}"
case "$level" in 44|65) ;; *) echo "level must be 44 or 65" >&2; exit 2;; esac
"$here/sync-mldsa.sh"
bp="$here/build/ml-dsa-$level$([ "$wifi" = 1 ] && echo -wifi || true)"
export ARDUINO_BUILD_CACHE_PATH="$here/build/cache"
flags="-DORAK_MLDSA_LEVEL=$level -DORAK_GATE_WIFI=$wifi -DORAK_GATE_RUNS=${ORAK_GATE_RUNS:-50} -fstack-usage -fcallgraph-info=su"
[ -n "$stack" ] && flags="$flags -DORAK_SIGN_STACK=$stack"
arduino-cli compile --fqbn esp32:esp32:esp32 --build-path "$bp" \
  --build-property "compiler.c.extra_flags=$flags" \
  --build-property "compiler.cpp.extra_flags=$flags" \
  "$here/mldsa_spike" 2>&1 | grep -v '^$'
mkdir -p "$here/reports"
out="$here/reports/ml-dsa-$level$([ "$wifi" = 1 ] && echo -wifi || true).txt"
python3 -I "$here/stack_report.py" "$bp" "$level" > "$out"
cat "$out"

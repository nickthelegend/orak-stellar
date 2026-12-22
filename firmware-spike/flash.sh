#!/usr/bin/env bash
# One command for the board: build, flash the HW-951, capture the GATE run,
# check the device's signature with Soroban.
#   firmware-spike/flash.sh [65|44] [port] [wifi 0|1]
# port defaults to the only /dev/cu.usbserial* / /dev/cu.wchusbserial* /
# /dev/cu.SLAB_USBtoUART* present. wifi=1 brings Wi-Fi up (station mode, no
# network needed) before signing, so the heap lines include the Wi-Fi driver.
# Writes reports/device-ml-dsa-<level>[-wifi].log and
# spikes/vectors/device/ml-dsa-<level>/, then runs the ignored Soroban test.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
level="${1:-65}"; port="${2:-}"; wifi="${3:-0}"
if [ -z "$port" ]; then
  ports=( $(ls /dev/cu.usbserial* /dev/cu.wchusbserial* /dev/cu.SLAB_USBtoUART* 2>/dev/null || true) )
  if [ "${#ports[@]}" -ne 1 ]; then
    echo "Setup required: plug in the HW-951 and pass its port (found: ${ports[*]:-none})" >&2; exit 1
  fi
  port="${ports[0]}"
fi
suffix="$([ "$wifi" = 1 ] && echo -wifi || true)"
"$here/build.sh" "$level" "" "$wifi" > /dev/null
bp="$here/build/ml-dsa-$level$suffix"
export ARDUINO_BUILD_CACHE_PATH="$here/build/cache"
arduino-cli upload --fqbn esp32:esp32:esp32 -p "$port" --input-dir "$bp" "$here/mldsa_spike"
log="$here/reports/device-ml-dsa-$level$suffix.log"
mkdir -p "$here/reports"; : > "$log"
sleep 700 | arduino-cli monitor -p "$port" -c baudrate=115200 --quiet > "$log" 2>&1 & # it stops when its input ends
mp=$!
trap 'kill $mp 2>/dev/null || true' EXIT
echo "capturing $port -> $log (press EN on the board if nothing starts within 10 s)"
for _ in $(seq 1 600); do
  sleep 1
  grep -q "GATE DONE\|GATE FAIL\|Guru Meditation\|abort()" "$log" && break
done
kill $mp 2>/dev/null || true; wait $mp 2>/dev/null || true
out="$here/../spikes/vectors/device/ml-dsa-$level"
python3 -I "$here/gate_log.py" "$log" "$out"
ORAK_DEVICE_LEVEL="$level" ORAK_DEVICE_VECTORS="$out" "$here/../spikes/verify/run.sh" --ignored device_signature_accepted

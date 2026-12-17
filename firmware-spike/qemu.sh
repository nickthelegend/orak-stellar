#!/usr/bin/env bash
# Run the ESP32 spike image in Espressif QEMU with -icount shift=0, so the
# virtual clock advances 1 ns per guest instruction: a "us=" figure in the log
# is thousands of guest instructions. QEMU is not cycle-accurate; this gives
# instruction counts, not ESP32 cycles (the "cycles=" field under QEMU is that
# virtual time x 240 MHz, not a real cycle count).
#   firmware-spike/qemu.sh [65|44]      (build.sh <level> first)
# Gets QEMU esp_develop_9.2.2_20261109 (Espressif's release, 4.3 MB) into
# build/qemu on first use. Needs Homebrew pixman, libgcrypt, sdl2-compat.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
level="${1:-65}"
qd="$here/build/qemu"
Q="$qd/qemu/bin/qemu-system-xtensa"
if [ ! -x "$Q" ]; then
  mkdir -p "$qd"
  url="https://github.com/espressif/qemu/releases/download/esp-develop-9.2.2-20261109/qemu-xtensa-softmmu-esp_develop_9.2.2_20261109-aarch64-apple-darwin.tar.xz"
  curl -sSL -o "$qd/qemu.tar.xz" "$url"
  echo "35d0b68908c90697f997543e0c604d4462b46abff7c4bcb07ba513dcc300c792  $qd/qemu.tar.xz" | shasum -a 256 -c -
  tar xf "$qd/qemu.tar.xz" -C "$qd" && rm "$qd/qemu.tar.xz"
fi
img="$here/build/ml-dsa-$level/mldsa_spike.ino.merged.bin"
[ -f "$img" ] || { echo "Setup required: firmware-spike/build.sh $level" >&2; exit 1; }
log="$here/reports/qemu-ml-dsa-$level.log"
mkdir -p "$here/reports"; rm -f "$log"
"$Q" -nographic -machine esp32 -m 4M -icount shift=0 \
  -drive file="$img",if=mtd,format=raw -nic none -serial file:"$log" -monitor none &
qp=$!
trap 'kill $qp 2>/dev/null || true' EXIT
for _ in $(seq 1 300); do
  sleep 2
  grep -q "GATE DONE\|GATE FAIL\|Guru Meditation\|abort()" "$log" 2>/dev/null && break
done
kill $qp 2>/dev/null || true; wait $qp 2>/dev/null || true
python3 -I "$here/gate_log.py" "$log" "$here/../spikes/vectors/qemu/ml-dsa-$level"

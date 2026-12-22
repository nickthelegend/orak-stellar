#!/usr/bin/env bash
# Fetch Espressif QEMU esp_develop_9.2.2_20261109 (4 MB, sha256-checked) into firmware-spike/build/qemu, where the
# SDK, the demos and `pnpm bridge:qemu` look for it. Same release and checksum as firmware-spike/qemu.sh.
# At run time it needs, on macOS arm64: brew install pixman libgcrypt sdl2-compat
#                       on Linux x86-64: apt install libpixman-1-0 libgcrypt20 libsdl2-2.0-0 libslirp0
# Copyright (c) 2026 Nivesh Gajengi. MIT License.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
qd="$here/../../firmware-spike/build/qemu"
Q="$qd/qemu/bin/qemu-system-xtensa"
[ -x "$Q" ] && { echo "Espressif QEMU already at $Q"; exit 0; }
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) for=aarch64-apple-darwin sum=35d0b68908c90697f997543e0c604d4462b46abff7c4bcb07ba513dcc300c792 ;;
  Linux-x86_64) for=x86_64-linux-gnu sum=fbc3bffa9fa71192847969a627a584aabe2e86d85bed4902a096ff06c2b8a815 ;;
  *) echo "Setup required: get Espressif QEMU for your platform from https://github.com/espressif/qemu/releases/tag/esp-develop-9.2.2-20261109 and unpack it so $Q exists" >&2; exit 1 ;;
esac
mkdir -p "$qd"
curl -fsSL -o "$qd/qemu.tar.xz" "https://github.com/espressif/qemu/releases/download/esp-develop-9.2.2-20261109/qemu-xtensa-softmmu-esp_develop_9.2.2_20261109-$for.tar.xz"
check="shasum -a 256"; command -v shasum > /dev/null || check=sha256sum
echo "$sum  $qd/qemu.tar.xz" | $check -c -
tar xf "$qd/qemu.tar.xz" -C "$qd" && rm "$qd/qemu.tar.xz"
echo "Espressif QEMU -> $Q"

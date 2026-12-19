#!/usr/bin/env bash
# Fetch Espressif QEMU esp_develop_9.2.2_20261109 (4.3 MB, sha256-checked) into firmware-spike/build/qemu, where the
# SDK, the demos and `pnpm bridge:qemu` look for it. Same release and checksum as firmware-spike/qemu.sh.
# Only the macOS arm64 build is pinned here. Needs Homebrew pixman, libgcrypt and sdl2-compat at run time.
# Copyright (c) 2026 Nivesh Gajengi. MIT License.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
qd="$here/../../firmware-spike/build/qemu"
Q="$qd/qemu/bin/qemu-system-xtensa"
[ -x "$Q" ] && { echo "Espressif QEMU already at $Q"; exit 0; }
[ "$(uname -s)-$(uname -m)" = "Darwin-arm64" ] || {
  echo "Setup required: get Espressif QEMU for your platform from https://github.com/espressif/qemu/releases/tag/esp-develop-9.2.2-20261109 and unpack it so $Q exists" >&2; exit 1; }
mkdir -p "$qd"
url="https://github.com/espressif/qemu/releases/download/esp-develop-9.2.2-20261109/qemu-xtensa-softmmu-esp_develop_9.2.2_20261109-aarch64-apple-darwin.tar.xz"
curl -sSL -o "$qd/qemu.tar.xz" "$url"
echo "35d0b68908c90697f997543e0c604d4462b46abff7c4bcb07ba513dcc300c792  $qd/qemu.tar.xz" | shasum -a 256 -c -
tar xf "$qd/qemu.tar.xz" -C "$qd" && rm "$qd/qemu.tar.xz"
echo "Espressif QEMU -> $Q"

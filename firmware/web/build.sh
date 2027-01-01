#!/usr/bin/env bash
# Build the browser Orak: the firmware's device logic and screens as WebAssembly, no emscripten.
#   firmware/web/build.sh            -> apps/web/public/orak/orak.wasm (+ orak.wasm.json: sha256, compiler, inputs)
#   firmware/web/build.sh out.wasm   -> somewhere else (CI rebuilds it and runs the same tests on its own copy)
# Needs a clang with the wasm32 target (macOS: brew install llvm, Apple's own has no wasm32; Ubuntu: apt install clang)
# and wasm-ld (brew or apt install lld; the copy inside a rustup toolchain works too), the mldsa-native submodule, and LVGL 9.2.2: LVGL_DIR, the Arduino library, or a
# shallow clone of the v9.2.2 tag from github.com/lvgl/lvgl into firmware/build/lvgl.
# The committed orak.wasm is what the site serves, so nobody needs any of this to try it.
# Copyright (c) 2026 Nivesh Gajengi. MIT License.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
fw="$repo/firmware/orak_stellar"
out="${1:-$repo/apps/web/public/orak/orak.wasm}"
obj="$repo/firmware/build/web"

CC_WASM=""
for c in "${WASM_CLANG:-}" clang /opt/homebrew/opt/llvm/bin/clang /opt/homebrew/opt/llvm@20/bin/clang /usr/local/opt/llvm/bin/clang clang-20 clang-19 clang-18; do
  [ -n "$c" ] && command -v "$c" >/dev/null 2>&1 && "$c" --print-targets 2>/dev/null | grep -q wasm32 && { CC_WASM="$c"; break; }
done
LD_WASM=""
rust_bin="$(rustc --print sysroot 2>/dev/null || true)/lib/rustlib/$(rustc -vV 2>/dev/null | sed -n 's/^host: //p')/bin/gcc-ld/wasm-ld"
for l in "${WASM_LD:-}" wasm-ld /opt/homebrew/opt/lld/bin/wasm-ld wasm-ld-20 wasm-ld-19 wasm-ld-18 "$rust_bin"; do
  [ -n "$l" ] && "$l" --version >/dev/null 2>&1 && { LD_WASM="$l"; break; } # it must run, not just exist
done
[ -n "$CC_WASM" ] || { echo "Setup required: a clang with the wasm32 target (brew install llvm, or apt install clang), or WASM_CLANG=" >&2; exit 1; }
[ -n "$LD_WASM" ] || { echo "Setup required: wasm-ld (brew install lld, apt install lld, or the one Rust ships), or WASM_LD=" >&2; exit 1; }

[ -f "$fw/vendor/mldsa/mldsa_native.c" ] || "$repo/firmware/tools/sync-mldsa.sh"
lvgl="${LVGL_DIR:-}"
[ -n "$lvgl" ] || { [ -f "$HOME/Documents/Arduino/libraries/lvgl/lvgl.h" ] && lvgl="$HOME/Documents/Arduino/libraries/lvgl"; } || true
if [ -z "$lvgl" ]; then
  lvgl="$repo/firmware/build/lvgl"
  [ -f "$lvgl/lvgl.h" ] || git clone --quiet --depth 1 --branch v9.2.2 https://github.com/lvgl/lvgl.git "$lvgl"
fi
grep -q 'LVGL_VERSION_MINOR 2' "$lvgl/lv_version.h" && grep -q 'LVGL_VERSION_PATCH 2' "$lvgl/lv_version.h" || {
  echo "Setup required: LVGL 9.2.2 (found another version in $lvgl)" >&2; exit 1; }

mkdir -p "$obj/lv" "$obj/fw" "$(dirname "$out")"
# reproducible: no absolute paths end up in the binary
flags=(--target=wasm32 -Os -mbulk-memory -ffreestanding -fvisibility=hidden -ffunction-sections -fdata-sections
  "-ffile-prefix-map=$repo=." "-ffile-prefix-map=$lvgl=lvgl"
  -isystem "$here/libc" -I "$here" -I "$lvgl" -I "$fw" -DLV_CONF_INCLUDE_SIMPLE -DORAK_MLDSA_LEVEL=65 -DNDEBUG)

compile() { # <compiler flags...> -- src obj ; skips when the object is newer
  local src="$1" o="$2"; shift 2
  [ "$o" -nt "$src" ] && [ "$o" -nt "$here/lv_conf.h" ] && [ "$o" -nt "$here/build.sh" ] && return 0
  "$CC_WASM" "${flags[@]}" "$@" -c "$src" -o "$o"
}
n=0
while IFS= read -r f; do
  rel="${f#"$lvgl"/src/}"
  compile "$f" "$obj/lv/$(echo "$rel" | tr '/' '_').o" -std=gnu11 -w
  n=$((n + 1))
done < <(find "$lvgl/src" -name '*.c' ! -path '*/drivers/*' ! -path '*/libs/thorvg/*' ! -path '*/draw/nxp/*' ! -path '*/draw/renesas/*' \
  ! -path '*/draw/sdl/*' ! -path '*/draw/vg_lite/*' ! -path '*/draw/opengles/*' ! -path '*/libs/freetype/*' ! -path '*/libs/ffmpeg/*' | LC_ALL=C sort)
for f in src/app/oa.c src/app/words_in.c src/app/pin.c src/app/ui.c src/app/ui_pin.c src/app/pad.c src/app/keypad.c src/core/stellar.c src/core/keys.c src/core/falcon.c src/core/bip39.c src/core/hash.c src/core/vault.c src/ui/orak_ui.c mldsa_unit.c \
  src/fonts/gk_mono_12.c src/fonts/gk_mono_14.c src/fonts/gk_sans_14.c src/fonts/gk_sans_16.c src/fonts/gk_sans_20.c \
  src/fonts/gk_sans_28.c src/fonts/gk_display_44.c; do
  o="$obj/fw/$(echo "$f" | tr '/' '_').o"; rm -f "$o"
  opt=(); [ "$f" = mldsa_unit.c ] && opt=(-O2)
  compile "$fw/$f" "$o" -std=gnu11 -Wall -Wno-unused-function ${opt[@]+"${opt[@]}"}
done
for f in "$fw"/src/fndsa/*.c; do # Falcon-512's signer
  o="$obj/fw/fndsa_$(basename "$f").o"; rm -f "$o"
  compile "$f" "$o" -std=gnu11 -O2
done
for f in "$fw"/src/core/ed.cpp "$fw"/src/ed25519/{Ed25519,Curve25519,BigNumberUtil,SHA512,Hash,Crypto}.cpp "$here/cxx.cpp"; do
  o="$obj/fw/$(basename "$f").o"; rm -f "$o"
  compile "$f" "$o" -std=c++11 -O2 -fno-exceptions -fno-rtti -fno-threadsafe-statics
done
for f in orak_web.c; do rm -f "$obj/fw/$f.o"; compile "$here/$f" "$obj/fw/$f.o" -std=gnu11 -Wall; done
rm -f "$obj/fw/libc.c.o"; compile "$here/libc.c" "$obj/fw/libc.c.o" -std=gnu11 -Wall -fno-builtin

"$LD_WASM" --no-entry --gc-sections --strip-all --export-memory -z stack-size=262144 --stack-first \
  --initial-memory=4194304 --max-memory=8388608 -o "$out" "$obj"/fw/*.o "$obj"/lv/*.o
sha="$( (shasum -a 256 "$out" 2>/dev/null || sha256sum "$out") | cut -d' ' -f1)"
echo "built $out ($(wc -c < "$out" | tr -d ' ') bytes, $n LVGL files, sha256 $sha)"
if [ $# -eq 0 ]; then
  printf '{\n  "file": "orak.wasm",\n  "sha256": "%s",\n  "bytes": %s,\n  "compiler": "%s",\n  "lvgl": "9.2.2",\n  "mldsaNative": "%s",\n  "from": ["firmware/orak_stellar/src", "firmware/web"]\n}\n' \
    "$sha" "$(wc -c < "$out" | tr -d ' ')" "$("$CC_WASM" --version | head -1)" "$(git -C "$repo" rev-parse --short HEAD:third_party/mldsa-native)" > "$out.json"
fi

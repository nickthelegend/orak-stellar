# The Orak's firmware

| Folder | What |
|---|---|
| `orak_stellar` | The firmware: `src/core` (keys, words, the vault, Stellar's bytes), `src/app` (what it does and shows), `src/ui` (the shared Orak shell, a synced copy: don't edit it here) |
| `web` | The same logic as WebAssembly, for the Orak on the site |
| `test` | The same logic on this computer, with its tests |
| `tools` | Builds the ESP32 images and fetches Espressif QEMU |

## What is built, and how to get it back

Nothing in these folders is in git, and all of it can be deleted. Each row brings one back.

| Folder | What needs it | How to get it back |
|---|---|---|
| `firmware/build/qemu` | `pnpm demo`, `pnpm bridge:qemu`, every `test:*:qemu` | `firmware/tools/build.sh qemu` |
| `firmware/build/device` | `pnpm phone flash` (it builds this itself when it's missing) | `firmware/tools/build.sh device` |
| `firmware/build/web` | nothing; the site uses the committed `apps/web/public/orak` | `pnpm build:wasm` |
| `firmware-spike/build/qemu` | everything with QEMU | `firmware/tools/get-qemu.sh`, 4 MB, checked against its SHA-256 |
| `firmware-spike/build/ml-dsa-65` | `pnpm phone time` (it builds this itself) | `ORAK_GATE_RUNS=500 firmware-spike/build.sh 65` |
| `firmware/orak_stellar/vendor`, `firmware/test/build` | the builds and `pnpm test:firmware` (they make it) | `git submodule update --init`, then run them |
| `.demo` | the recorded demos' own Oraks and keys | **can't be rebuilt.** `pnpm demo:setup` makes new accounts, with new addresses |

The ESP32 builds need `arduino-cli`, then `arduino-cli core install esp32:esp32@3.3.10` and
`arduino-cli lib install lvgl@9.2.2 LovyanGFX@1.3.0`.

**Without installing any of that:** GitHub builds the same images. Every push that touches the firmware runs "Firmware images", and keeps the
files for a week:

```sh
gh workflow run firmware.yml                          # only when the last run is older than that
gh run download -n esp32-images -D .                  # puts them into the folders above
```

`-D .` in the repository's own folder is right: the archive has the same paths.

# The Orak's firmware

| Folder | What |
|---|---|
| `orak_stellar` | The firmware: `src/core` (keys, words, the vault, Stellar's bytes), `src/app` (what it does and shows), `src/ui` (the shared Orak shell, a synced copy: don't edit it here) |
| `web` | The same logic as WebAssembly, for the Orak on the site |
| `test` | The same logic on this computer, with its tests |
| `tools` | Builds the ESP32 images and fetches Espressif QEMU |

## Using the PIN and the vault in another Orak

Copy `src/core/vault.{c,h}` (the store) and `src/app/pin.{c,h}` (the steps) as they are: neither knows Stellar. Then give the vault a `kv_port`, as
`board_vault.h` does for the board and `web/orak_web.c` for the browser. Four things are each edition's own:

| What | In `vault.h` | Notes |
|---|---|---|
| Length byte | `kv_keys.n` | How many bytes the keys take, up to 96. Nothing assumes Stellar's 32 |
| Kind byte | `kv_keys.kind` | What those bytes are, a number of your own. The PIN's check covers it, so it can't be changed in flash |
| "May wipe" flag | `words_checked` in `kv_save()`, later `kv_mark_words()` | Only true once the person has typed words back from their own copy. Without it ten wrong tries never erase: from the fourth on they wait |
| Old keys | `old_load` (1: here they are, 0: there are none for certain, -1: can't tell), `old_erase`; for keys with a PIN of their own also `old_locked` (it too says -1 for "can't tell"), `old_try`, then `kv_move_in()` in place of `kv_opened()` | Keys that earlier firmware kept elsewhere move in. The old copy is erased only after the new one has been opened again |

And three that an owner sees, all in `pin.c` and `oa.c`: `kv_cut_short()` is true when the last try never got its answer; `kv_rehearse()` does the work of
a try on nothing, before a PIN is taken after such a start or after a brown-out (`power_dropped` in `oa_hal`); and from `PIN_FEW` tries left each one
takes a hold (`pin_held()`).

**Never take "can't read it" for "there is none".** `src/core/settings.{c,h}` looks at an older wallet in NVS on the raw pages. It has to run before NVS starts,
because `nvs_flash_init()` erases a page whose header is damaged, reading a damaged blob erases it, and the Arduino core erases the whole partition when
NVS says that it has no free page. The core starts NVS before `setup()`, so `board_vault.h` takes the place of `nvs_flash_init()` with a linker flag that
`tools/build.sh` sets. Without the flag the firmware doesn't compile. When `kv_trouble()` isn't `KV_FINE`, show why and offer no new keys.

`partitions.csv` gives the vault two sectors where the Arduino core's `huge_app` layout has room that nothing used, and no crash-dump partition. Check that
your older firmware used nothing at 0x310000. Copy the tests too: `test/test_vault.c`, `test/test_settings.c`, and in `packages/sdk/test` `pin.test.ts`, `holds.test.ts`, `unsure.test.ts` and `pin.qemu.ts`.

## Frozen, and known

The firmware is frozen for the submission since December 23, 2026. Only a fault that can lose a wallet, leak a key or sign without a press opens it again.
It was opened once for something else, on December 30: the calls of [trusted friends](../SECURITY.md#friends-who-can-bring-it-back), which the Orak refused as unknown until then. The browser build has them.
And once more on December 31: the phone opened its keypad setup at every start until all twelve keys were learned. Now it opens only for a key held while it starts, and
touch does everything without it. The same day a photo of its real screen showed wrong colours (gold was green): LVGL and the panel want the two bytes of a colour
in a different order. No emulator could show that, because QEMU draws on a panel of its own. Changed in the same version; nobody has compared the new colours by eye yet.

**Which phone image knows friends: every released one, from v0.1.0 on.** Images from before December 30 refuse the calls as unknown. One with the new screens ran in Espressif QEMU on December 30 ([words, PIN, USB and the phone day's checks](https://github.com/nickthelegend/orak-stellar/actions/runs/52739610464), all green). The calls of friends were not tried on it, nor on a real phone.

Known, and left as it is:

- **Another edition's old wallet on the same phone.** Each edition looks for its own old wallet before the settings store starts, and lets it start once that one is
  safe. If the store's memory is damaged, the start can still erase what another edition kept there. Orak Stellar never erases it itself.
- **An old wallet that was just being replaced when the power went** can count as "can't be read", also when ESP-IDF's store would have kept one of the two. The
  Orak then says "Orak can't read its settings" and changes nothing. It makes no new keys and doesn't take 24 words either.
  [PHONE-DAY.md](../docs/PHONE-DAY.md#orak-cant-read-its-settings) says what to do then. Starting the old firmware once more settles it, but that start can lose the
  wallet: in 835 of 34,487 simulated phones whose last session ended with a power cut. So the copy comes first.
- **A page that was just being erased when the power went** can say the same, on a phone that never had a wallet. Random bits are left there. ESP-IDF's
  store ignores such a page until it needs the space, but nobody can tell what was in it. The simulated phones have that about once in 1,000 clean stops,
  and their power goes far more often than a real phone's. `firmware/test/nvs/run.sh` fails from 1 in 500. No wallet was lost in any of them.
- **A power cut during the wipe after ten wrong PINs** can leave that message too, 6 times in 29,664. Nothing of the keys is left then, in the old place or the new one.
- **After damage to the count of tries** of a wallet that older firmware locked (sister editions only), wrong PINs wait instead of erasing, until the right one was typed and the
  words were typed back again.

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

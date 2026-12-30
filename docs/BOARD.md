# Put Orak on an HW-951

**Stellar testnet · test money · no audit.** A real Orak signed its first payment on Stellar testnet on December 30: [`e6aaf79b…`](https://stellar.expert/explorer/testnet/tx/e6aaf79b123856a0317f2b79d7dd380ce3efe78d8124389d8fa929e808c87d09). It was put on that phone with esptool. This installer was tested in Espressif QEMU, not on a real board. The display and keypad pinout comes from our earlier board bring-up.

## What to buy

- HW-951 with an **ESP32-WROOM-32**, 4 MB SPI flash, no PSRAM. Check the module marking and the display controllers before ordering. The target is the original ESP32.
- The board's **3.5-inch, 320 × 480 ST7796 SPI panel** with **XPT2046 resistive touch**. A capacitive variant, a different display controller or an ESP32-S3 board needs different firmware.
- A USB data cable for the board's USB-to-serial connector. A charging cable without data wires won't work.
- Optional hardware for buttons is a 12-key **3-column × 4-row passive matrix** with seven lines, a **3.3 V PCF8574 or PCF8574A** I²C breakout, a matching four-wire CN1 lead and jumpers. Check the connector and keypad pin labels. Ribbon pin order varies.

The HW-951 with its screen works in touch mode without an expander, keypad or case. The firmware offers key setup, recovery word entry, PIN entry, payment review, rejection and hold-to-sign on glass. A WROOM module by itself has no screen for those steps.

## Install on a spare board

1. **Installing erases the entire 4 MB**, including every wallet, file, PIN and calibration. Check recovery words for every edition offline. If you need to keep the data, stop. The page makes no backup.
2. Open the site's `/flash` in desktop Chrome or Edge over HTTPS or localhost. From this checkout, run `pnpm start` and open [the installer](http://localhost:7457/flash). Close serial monitors. Choose HW-951 and **Connect and read**. Select the board's USB adapter.
3. The chip reads its flash. Any existing data could be a wallet. Check the board again, type `ERASE` and choose **Erase and install**. Leave the page open and USB connected while it verifies and restarts.
4. Tap the tip of each calibration arrow on the screen. The panel is turned 180° for the flip-phone enclosure. Orak saves calibration before answering hello. Check the version shown in the browser, then connect to set up the device.

If connection fails, try a data cable directly on the computer. If needed, hold BOOT while connecting, tap EN and release BOOT when reading starts. After cancelling a read, reset with EN or reconnect USB to exit download mode. If writing stops, repeat the full install. A partial write may already have lost data. If you missed the hello, finish calibration and open `/start`.

## Panel wiring

The panel is already wired on the target board. These are ESP32 GPIO numbers from [board_display.h](../firmware/orak_stellar/board_display.h).

| Signal | GPIO | Use |
|---|---:|---|
| SCLK | 14 | Shared SPI2 clock |
| MOSI | 13 | Display and touch data in |
| MISO | 12 | Display and touch data out |
| TFT DC | 2 | Data or command |
| TFT CS | 15 | ST7796 select |
| TFT BL | 27 | Backlight PWM |
| Touch CS | 33 | XPT2046 select |

SPI mode 0, 40 MHz panel writes, 16 MHz reads and 500 kHz touch. The display driver assigns no reset or busy pin. Touch is polled. It ignores IRQ on GPIO36.

## Optional keypad wiring

Power down before wiring. Match signals by label, with common ground and 3.3 V pull-ups. Keep 5 V off the GPIO lines.

| HW-951 CN1 | Expander |
|---|---|
| 3V3 | VCC |
| GND | GND |
| GPIO21 | SDA |
| GPIO22 | SCL |

[board_keypad.h](../firmware/orak_stellar/board_keypad.h) uses 100 kHz I²C and takes the first response at 0x20–0x27 or 0x38–0x3F. Our PCF8574 answered at 0x20. Use this measured wiring as a starting point.

| Matrix line | Keys | Expander pin |
|---|---|---|
| Top row | 1 2 3 | P1 |
| Second row | 4 5 6 | P6 |
| Third row | 7 8 9 | P5 |
| Bottom row | * 0 # | P3 |
| Left column | 1 4 7 * | P2 |
| Middle column | 2 5 8 0 | P0 |
| Right column | 3 6 9 # | P4 |

P7 stays free. With the keypad unplugged, a continuity meter can identify each row and column by the pair joined when a key is pressed. [Keypad setup](../firmware/orak_stellar/src/app/pad.c) learns the pairs in order from 1 through 9, then *, 0 and #. Release between presses. The phone never asks for this by itself: hold a key while it starts to open the setup, also to learn the keys again. "Later" leaves it, and touch keeps doing everything. With no expander, GPIO21 and GPIO22 return to inputs.

## Build and verify

From a checkout with submodules, install the [firmware toolchain](../firmware/README.md) and run `firmware/tools/build.sh device`. To refresh the site, run `node scripts/board-image.mjs --site` and review both the binary and [its compiled-in digest](../apps/web/src/flash/image.json). The script checks each region of the merged image including the blank storage. The [release workflow](../.github/workflows/release.yml) builds its own kit twice. Manual runs produce artifacts. Tag pushes matching `v*` attach files to a GitHub release. Check each kit against its own `SHA256SUMS`. The app embeds its build time.

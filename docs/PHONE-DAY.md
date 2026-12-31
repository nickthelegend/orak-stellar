# The day the real phone is plugged in

On December 30 UTC the board [signed a payment and ran the timing test](../demos/results/phone.json). The full hardware check is still pending. Allow about 35 minutes for the steps below.

**Before you start:** a USB-C cable that carries data, this repo with dependencies, the [firmware tools](../README.md#run-the-rest), and nothing else on USB that looks like an ESP32. **Write down the 24 words of every
wallet on the phone before you update it.** Nothing here should need them, and only they help if the phone itself loses something.

**The order counts: the words, the copy, the update.** `pnpm phone` checks for a backup or makes one for other editions before writing. Don't start the old firmware "once
more" before the copy is made: if the phone last lost power while it saved a wallet, that start can lose the wallet, and the copy can't.

**There is no copy of an older Orak Stellar.** Its keys may lie open in it, so `pnpm phone save` reads the phone and keeps no file. Then only the 24 words help.

## 1. Run this

```sh
pnpm phone
```

It does everything in order, waits for you, and says what to press. If it stops, it says why. Run the same command again after fixing it.

| It does | You do |
|---|---|
| **Saves** the previous edition (except Orak Stellar) to `~/orak-backup` (10 min, or 1 when an earlier copy still fits) | Nothing |
| **Measures** 500 ML-DSA-65 signatures on the phone's chip (5 min) | Nothing. The screen may stay dark |
| **Flashes** Orak Stellar (3 min) | Type `yes`, if the phone keeps files where the keys go |
| **Checks** the phone, with no network (5 min) | Tap the tip of each arrow, if it shows them. Then hold or reject four times as it asks, on its screen |
| **Pays** 1 test XLM from a new testnet account (2 min) | Hold "Hold to sign" on its screen, once. With a new phone, hold "I wrote them" first |

**The screen does everything; the keypad is optional.** The phone never asks for its keys by itself. Hold a key while it starts, and it learns them, one after the
other ([wiring](BOARD.md#optional-keypad-wiring)). `pnpm phone check --keypad` then checks `#` and `*` too. "Later" on that screen leaves it.

It reads and writes in pieces of 128 KB, starts the chip again before each, checks each against the chip's own MD5, and does a piece again when the cable
loses a byte. The times are estimates.

The [script](../demos/src/phone.ts#L141-L185) requires a saved copy before timing, flashing or restoring. If the phone already runs Orak Stellar, the copy can be from an earlier edition. If none exists, these steps stop. Confirm the copy belongs to this phone before proceeding.

### What happens to what the phone has stored

| On the phone now | What the update does to it |
|---|---|
| Orak Solana, with a wallet | On a compatible layout, the update leaves the wallet in place and in the copy. [Damaged settings can still cause loss at startup](../firmware/README.md#frozen-and-known). Orak Stellar starts without keys beside it. `pnpm phone back` brings Orak Solana back as it was |
| Orak for X Layer, with a wallet | The wallet and its PIN stay on the phone, and in the copy. That edition has an area for files (`spiffs`, 896 KB) where Orak Stellar keeps its keys. **8 KB of it are cleared, after your yes**, and only when the copy holds what is there now. `pnpm phone back` brings all of it back |
| Orak Stellar from before the PIN, with keys | The same keys and address. At its first start they move to a new place in the flash, and the old copy is overwritten |
| Orak Stellar with a PIN | Keys, PIN and setup stay |
| A crash dump that any earlier firmware left | Erased at the first start: it can hold a piece of a key |
| Unrecognized data at the key location on a compatible layout without a known overlapping partition | It stops before writing anything, and says so |

**If it can't read the old settings, it doesn't take the phone for a new one.** It looks at them before anything else runs, says "Orak can't read
its settings", makes no keys, and changes nothing. That can happen when the phone last lost power while it saved something.
[What to do then](#orak-cant-read-its-settings).

On compatible layouts the script writes firmware and preserves storage except for the overlap above. **An unfamiliar settings layout can trigger a full image write and erase all data.** Check the [layout rules](../packages/sdk/src/flash.ts) before proceeding. If the cable is pulled halfway, run the same command again.
Tested on the ESP32 image in Espressif QEMU, with the power pulled again and again during the first starts ([TESTING.md](../TESTING.md#the-pin-dec-22-2026)).

**Older firmware can't read the new place.** Put an Orak Stellar from before the PIN back on, and it shows no keys; type the 24 words.

## 2. Look at these

The script checks the signatures. Only you can see these:

- The picture is upright, sharp, and nothing is cut off.
- A tap lands where your finger is.
- Letting go of "Hold to sign" early signs nothing.
- The address on the phone's screen is the one in the terminal.
- It never restarts by itself, also not while it sits there. **Not checked on the real phone yet.** The script watches the cable for it, stops, and
  prints what the chip said. Leave it on for ten minutes with the lights on, then press a key: it should ask for the PIN if it has one, and otherwise
  still be where it was.

## 3. The signing time

It's the line `Signing: … ms half the time, … ms or less 99 times in 100`. It is saved in `demos/results/phone.json`, with the
stack and memory used and the two transactions. To measure it again: `pnpm phone time`, then `pnpm phone flash`.

Then run this. It puts the numbers in the cost table and on the site:

```sh
pnpm phone:results
```

Done so far, on December 30: one payment, signed on the phone and held by hand, both signatures in 351 ms ([record](../demos/results/phone.json)). And the ML-DSA-65 signature alone, 500 times: 105 ms half the time, 562.1 ms at the 99th percentile, 870.1 ms at worst ([log](../demos/results/phone-sign-500.txt)). Left: `pnpm phone check`.

## 4. Go back to the old firmware

```sh
pnpm phone back
```

This restores the saved snapshot, including its wallet and PIN. Later changes are lost. It compares all 32 pieces of the flash with the copy by the chip's own checksums,
writes the ones that differ, and compares them all again. This erases the keys Orak Stellar had, so write its 24 words down first if its test money matters.

**Whoever has the copy in `~/orak-backup` has the old wallet**: Orak for X Layer keeps its key in the open. Never share that file and never commit it.

## If something goes wrong

| You see | Do this |
|---|---|
| "Plug the phone into this computer" and it is plugged in | Try another cable. Many only charge |
| "The phone didn't answer" | Hold BOOT, tap RST, let go of BOOT, run the command again |
| "Nothing from the phone yet" or a dark screen | Press RST once |
| "Orak's memory doesn't answer" on its screen | The layout does not match. Check the backup and layout before retrying. A full image write can erase the wallet |
| "Orak can't read its settings" | Nothing was changed. Press RST once. If it stays, [see below](#orak-cant-read-its-settings) |
| "Orak can't open its keys" | They are still there. Press RST once |
| "The keys here are damaged" | Nothing was changed. Press `#` and type the 24 words: only then are the damaged ones replaced |
| "It is locked" | Type the PIN on the phone. After ten wrong ones, the 24 words |
| "The phone went off during a PIN check" or "Power dropped" | Another cable or port first, then press `#`. It tests its power before it takes the PIN |
| "3 tries left" and nothing happens after six digits | Hold `#` until the ring is full, or `*` to take digits back |
| Taps land in the wrong place | The arrows were tapped badly once, and an update keeps that. With a matching backup from before calibration, `pnpm phone back` then `pnpm phone flash` can restore the calibration prompt. This erases the keys, so have the 24 words |
| Anything else | `pnpm phone back`. Use this only with the correct saved copy and a working boot loader. It overwrites current data |

### "Orak can't read its settings"

If the phone ran an older Orak Stellar there is no copy to put back: go on [without the old settings](#going-on-without-the-old-settings), with its 24 words.
If it ran another Orak:

1. Check that the 24 words are written down and that `~/orak-backup` has the copy.
2. `pnpm phone back` puts back the old firmware and everything it had. Let it start once: that settles what the power cut left open.
3. See whether the old firmware shows the wallet's address. If it does, run `pnpm phone save`, then `pnpm phone flash`.
4. If it shows no wallet, the 24 words bring it back. The copy from step 1 still has everything as it was.

After ten wrong PINs the Orak erases its keys. If power fails during erasure, the same message can stay. Have the backup words ready before going on without the old settings.

### Going on without the old settings

Only with the 24 words of every wallet that was on the phone at hand, and after `pnpm phone save`. This erases the old settings, **the other Orak's wallet
too** if it is there, and only the copy still has them. Then the phone starts as a new one:

```sh
esptool --chip esp32 erase-region 0x9000 0x5000
```

One step at a time: `pnpm phone save`, `time`, `flash`, `check`, `pay`, `back`.

## What was tested without the phone

`check` and `pay` ran on the same firmware in Espressif QEMU (`pnpm phone check --qemu`, `pnpm phone pay --qemu`). `save`, `time`, `flash` and
`back` ran with the real esptool against QEMU's copy of the ESP32's boot loader, through a cable that loses bytes: `pnpm test:cable:qemu` for the reading and
writing, and `pnpm test:phone:qemu` for the whole way there and back on a made-up phone that runs Orak for X Layer and has a wallet. The USB cable, the screen, the touch and the keypad are what this day is for.

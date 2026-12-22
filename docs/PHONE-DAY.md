# The day the real phone is plugged in

Orak Stellar has not run on the real phone yet. This is how it will, in about 15 minutes.

**Before you start:** a USB-C cable that carries data, this repo, and nothing else on USB that looks like an ESP32.

## 1. Run this

```sh
pnpm phone
```

It does everything in order, waits for you, and says what to press. If it stops, it says why. Run the same command again after fixing it.

| It does | You do |
|---|---|
| **Saves** everything on the phone to `~/orak-backup` (1 min) | Nothing |
| **Measures** 500 ML-DSA-65 signatures on the phone's chip (3 min) | Nothing. The screen may stay dark |
| **Flashes** Orak Stellar (1 min) | Nothing |
| **Checks** the phone, with no network (5 min) | Tap the tip of each arrow, press each key it names, then hold or reject four times as it asks |
| **Pays** 1 test XLM from a new testnet account (2 min) | Hold `#` once |

It never writes to the phone before it has a full copy of what was there.

## 2. Look at these

The script checks the signatures. Only you can see these:

- The picture is upright, sharp, and nothing is cut off.
- A tap lands where your finger is.
- Letting go of `#` early signs nothing.
- The address on the phone's screen is the one in the terminal.

## 3. The signing time

It's the line `Signing: … ms half the time, … ms or less 99 times in 100`. It is saved in `demos/results/phone.json`, with the
stack and memory used and the two transactions. To measure it again: `pnpm phone time`, then `pnpm phone flash`.

Then run this. It puts the numbers in the cost table and on the site in place of BLOCKED:

```sh
pnpm phone:results
```

The README, TESTING, JUDGES, SECURITY and the Docs page still say BLOCKED in words. Ask Claude: "The phone ran. Update the docs from demos/results/phone.json."

## 4. Go back to the old firmware

```sh
pnpm phone back
```

The phone is then exactly as it was: Orak Solana, its wallet, its PIN. Its copy in `~/orak-backup` holds that wallet, sealed. Keep it
private and never commit it.

## If something goes wrong

| You see | Do this |
|---|---|
| "Plug the phone into this computer" and it is plugged in | Try another cable. Many only charge |
| "The phone didn't answer" | Hold BOOT, tap RST, let go of BOOT, run the command again |
| "Nothing from the phone yet" or a dark screen | Press RST once |
| Taps land in the wrong place | `pnpm phone flash`, then `pnpm phone check`: the setup starts again |
| Anything else | `pnpm phone back`. The copy always works, even if the phone's own firmware doesn't start |

One step at a time: `pnpm phone save`, `time`, `flash`, `check`, `pay`, `back`.

## What was tested without the phone

`check` and `pay` ran on the same firmware in Espressif QEMU (`pnpm phone check --qemu`, `pnpm phone pay --qemu`). `save`, `time`, `flash` and
`back` ran against QEMU's copy of the ESP32's boot loader. The USB cable, the screen, the touch and the keypad are what this day is for.

# Testing

| Suite | Command | Count | Runs against |
|---|---|---:|---|
| Account contract | `pnpm test:contract` | 26 passed | soroban-sdk 30 test host (native), real ML-DSA-65 / ed25519 / P-256 host functions |
| Firmware logic + SDK | `pnpm test:firmware` | 34 passed | the firmware's C/C++ (oa.c, stellar.c, keys.c, bip39.c, ui.c, ed25519, mldsa-native), once as a native build with ASan/UBSan and once as the browser's WebAssembly |
| The phone's keypad | `make -C firmware/test keypad` (part of `pnpm test:firmware`) | 20 passed | the board's own scan, map and debounce code, on an electrical model of the 3x4 matrix behind its PCF8574; not the real keypad |
| Every page in Chrome | `pnpm test:browser` | 24 page checks + 6 without WebGL + 8 phone checks | the built app from `pnpm start`: 12 routes at 1440 and 390 px; no overflow, console errors or controls under 44 px, one h1 each. Then the flip phone: a hold on its screen, `#` on its keypad and on the computer's keyboard, `*` to reject, letting go early, folding shut, and the same without WebGL |
| Browser story on testnet (demo 9) | `pnpm test:browser:testnet` | PASS, 14 transactions + 2 attacks stopped on the Orak, 177 s (Dec 22) | live testnet from an empty browser; each hash checked on Horizon |
| Testnet demos 1-7 | `pnpm demo` | 7 of 7 PASS, 31 transactions | Stellar testnet RPC + Horizon; Orak signatures from the firmware in Espressif QEMU |
| Recorded runs vs Horizon | `pnpm verify` | 45 of 45 match | Horizon testnet, no keys |
| Web app with the QEMU Orak | `pnpm bridge:qemu`, driven by Playwright (Dec 17 and 19) | 3 sends landed, for example `9ea9f6e3…` | testnet, Orak firmware in Espressif QEMU |

CI has no graphics card, so there the page checks run against the still picture of the phone, with the same screen and keys laid over it. The 3D
phone itself is only tested on a computer that can draw it.

CI (`.github/workflows/ci.yml`) runs the contract tests and build, the firmware tests on a WebAssembly file it rebuilds from source, type
checks, the web build and the page checks. The testnet suites are run by hand: they depend on friendbot.

No test that touches a chain uses a mocked client or a stub RPC. The contract tests use the Soroban test host; every
other chain step goes to testnet.

## Contract tests (contracts/orak-account/src/test.rs)

Accepted: the Orak's hybrid approval; an end-to-end Orak transfer; passkey payments under the daily limit; an agent
paying an allowlisted merchant within caps; a 2-of-3 treasury end to end with two devices; passkey proposes a rotation,
the Orak cancels, the timelock finishes it.

Refused: ed25519 alone (missing PQ); a stolen ed25519 with a forged ML-DSA signature; the wrong ed25519 key; the wrong
context; signatures over another payload; a signature for one amount used for another; a replayed authorization;
over the daily limit; a forged passkey assertion; passkey changing settings or moving other tokens; agent off the
allowlist; agent over its caps; agent touching other tokens or settings; an agent signature under the Orak domain;
an unknown slot or empty proof; below the treasury threshold; settings without an Orak; bad constructor configs.
Plus `cost_of_one_orak_approval` (3,396,915 CPU instructions on the native host).

## SDK and firmware-on-host tests (packages/sdk/test/device-core.test.ts)

Keys: SEP-0005's published account 0 (`GC3MMSXB…YCYZBTPJQ`); the same ed25519 and ML-DSA-65 keys as independent
BIP39 / SLIP-0010 / FIPS 204 code (@scure, @noble); restoring twice from the same words gives the same keys; words
with a bad checksum are refused; new words never leave the device (no reply carries them).
Signing: decodes a transfer and signs with both keys for Protocol 30 auth preimages type 9 and type 10; ML-DSA-65
byte for byte equal to noble's deterministic FIPS 204. Review: a swapped destination shows WON'T SIGN (a hold does
nothing, Reject answers); an understated amount is a mismatch too; unknown tokens are named, not guessed; a key
rotation on the account shows the new key's fingerprint; bytes it can't read in full are refused. Letting go early, or sliding
off the button, signs nothing, and a finger that slid off must lift before it can hold again. The keypad: `#` held for 1.2 s signs and a
short press doesn't; a `#` already down when the request arrives signs nothing; `*` rejects; `#` can't get past WON'T SIGN; digits mean
nothing to a request. Most tests run twice, on the native build and on the browser's WebAssembly.

## Keypad tests (firmware/test/test_keypad.c)

Each key reads as its own pair of wires. Setup on first boot: a key held at boot isn't taken as key 1, the same key twice and two keys at once
are asked again, the map is saved once. After that: one scan alone is a bounce; `#` goes down once and stays down; a second key, a ghost made
by three others, or an expander that stops answering lets go of `#`; a damaged map isn't used.

## Fresh-clone run (Dec 19 2026)

From a clean `git clone`: `pnpm verify` 31 of 31 match,
`pnpm test:contract` 26 passed, `pnpm test:firmware` 13 passed, the contract Wasm rebuilt byte for byte
(sha256 `09e85ed0…3fd0967c`), `pnpm demo:setup` and `pnpm demo 4` PASS on new testnet accounts (QEMU Orak), and a
1.25 XLM send through the web app and `pnpm bridge:qemu` landed:
[`0bea7c85…`](https://stellar.expert/explorer/testnet/tx/0bea7c8586500a75008a99fcca8b952538896e1f8ae75bd8c4aebbf30b00c98a)
(Orak firmware in Espressif QEMU, not the device).

## Testnet demos

Each run writes `demos/results/<id>.json`: every step, the signer that produced it, the transaction, the Horizon check,
and the simulation error for refusals (the account's own error code, e.g. `Error(Contract, #5) OverDailyLimit`).
Transactions the account must refuse are submitted on purpose with a hand-built footprint, so the refusal is a FAILED
transaction on chain rather than only a simulation.

Known limits of the recorded runs:

- **Espressif QEMU or a browser, not the device.** The board is not plugged in; flashing, on-device sign time, stack and heap, and
  a physical hold are BLOCKED (`firmware-spike/flash.sh` measures them once it is).
- QEMU does not keep the ESP32's NVS across restarts. Virtual Oraks are restored from their backup cards (gitignored)
  on each boot, and the runner stops if a known Orak comes back with different keys. The first treasury
  (`CDQ4K7XH…OOTJY`) was retired for this reason.
- Demo 4's review screen capture predates the "QEMU - not the device" label on the review screen (its other screens and
  its records are labelled). The agent caps are per UTC day, so demo 4 is re-run the next day.
- Refused transactions show the instruction budget the runner declared (about 13.2 M), not what the host used.
- QEMU sign times (38-85 ms) are wall-clock time of the emulator on a Mac, not ESP32 time.

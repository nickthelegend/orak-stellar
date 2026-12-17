# For judges

## One command

```sh
pnpm install && pnpm verify
```

`pnpm verify` reads all 31 recorded testnet transactions in `demos/results/*.json` and fetches each one from Horizon
testnet. It checks that every transaction recorded as landed is `successful: true` and every transaction recorded as
refused failed on chain. No keys, no accounts, about a minute. Expected last line: `31 transactions match Horizon, 0 do not.`

## What to look at, in order

1. **Demo 1, hacked laptop.** Two refusals on chain: the Orak's real ed25519 key alone
   (`Error(Contract, #1) PqSignatureMissing`), and the same key with a made-up ML-DSA-65 signature. Then the Orak's
   hybrid approval lands. Links in the README table.
2. **Demo 2, address swap.** `demos/shots/2-swapped-review.png`: the Orak's own screen shows the attacker's address in
   red and offers only Reject. No transaction exists for that one, by design.
3. **The contract:** `contracts/orak-account/src/lib.rs`, `__check_auth`. 26 tests: `pnpm test:contract`.
4. **The firmware:** `firmware/orak_stellar/src/core/stellar.c` (the XDR reader) and `src/app/oa.c` (keys, the signing job).
   `pnpm test:firmware` runs that C code on the host against independent implementations.
5. **The web app:** `pnpm web:build && pnpm bridge`, open http://127.0.0.1:7457. Without an Orak on USB it says
   "Plug in your Orak" and the bridge refuses to sign. `pnpm bridge:qemu` (after `pnpm --filter orak-stellar-demos setup`)
   lets you approve with the firmware in Espressif QEMU; the screen and every label say it is QEMU.

## What is not done

- **The physical board is BLOCKED** (not plugged in): no flashing, no on-device sign time, no physical hold yet.
  Every Orak signature came from the same firmware in Espressif QEMU, and is labelled that way.
- Restoring words is typed on the laptop and sent over USB, not on the Orak's screen.
- Testnet only, unaudited.

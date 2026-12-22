# Security notes

Orak Stellar is unaudited hackathon software. **Testnet only.**

## What the design protects

- **A compromised laptop can't move funds above the passkey limit.** The account needs an ed25519 *and* an ML-DSA-65
  signature from an Orak slot for anything but limited passkey and agent payments. The keys never leave the Orak.
- **What you see is what you sign.** The Orak parses the Soroban authorization preimage (network id, nonce, expiry,
  address, contract, function, arguments) itself and shows destination and amount from the bytes. If the laptop's claim
  differs, the screen turns red and only Reject is offered (demo 2).
- **Harvest-now-forge-later.** If ed25519 falls to a quantum computer, a forged ed25519 signature is still refused,
  because ML-DSA-65 is required too (demo 1, contract tests).
- **Domain separation.** Orak ed25519 signs `"orak-stellar/v1" || payload`, ML-DSA-65 signs the payload with the FIPS 204
  context `"orak-stellar/v1"`, the agent signs `"orak-agent/v1" || payload`. A signature from one role never passes as
  another (tested). Soroban's nonce and expiry stop replays (tested).
- **Limits on chain, not in the app.** The passkey daily limit and the agent's allowlist and caps are enforced in
  `__check_auth`; they apply only to SAC `transfer` calls, never to settings.

## The browser Orak is not a safe place for keys

The Orak on `/try` and in the web app is the firmware's logic as WebAssembly, for trying the product on testnet.

- Its 24 words, and the key that pays its fees, are kept in the browser's `localStorage`. Any script running on the page could
  read them. The "Steal the ed25519 key" attack on `/try/attack` really does read the key from there.
- So it shows the account's rules (one stolen key is not enough) and the Orak's review screen. It does **not** show protection
  from a hacked laptop, because it runs on the laptop. Only a separate device gives that.
- The page is served with a Content-Security-Policy: its own scripts only, and connections only to Stellar's testnet RPC, Horizon and
  friendbot. "Start over" deletes the keys.
- Accounts it opens are testnet only. The network id is part of what both keys sign.

## Limits and honest caveats

- **PQ covers settlement authorization only.** Stellar transaction envelopes and the fee-paying G-account are still
  ed25519. A quantum attacker could forge the fee payer's envelope, but not authorize the account's transfers.
- **Side channels.** mldsa-native and the ed25519 code are not hardened against power or EM analysis on the ESP32,
  and the ESP32-WROOM-32 has no secure element. The firmware keeps only the 32-byte ML-DSA seed resident, expands the
  key inside the signing job and wipes it after. Secure boot is not enabled in this build either.
- **Seed design.** 24 BIP39 words → BIP39 seed. ed25519 = SEP-0005 (SLIP-0010 m/44'/148'/0'). ML-DSA-65 seed =
  `HMAC-SHA512("Orak ML-DSA-65 seed v1", seed)[0..32]` → FIPS 204 KeyGen. One backup restores both keys; the ML-DSA
  derivation is our own (no standard exists yet), so other wallets can restore the ed25519 key but not the ML-DSA key.
- **Backup words stay on the Orak.** New words are made there and shown only on its screen; no message sends them out (tested).
  To restore, they are typed on the Orak itself. The laptop can ask for them, but the board refuses words sent to it, and while they are
  typed it answers every other request with "busy". What was typed is wiped from memory when it is done with. Only the QEMU and
  test builds take words over the line, for test keys.
- **No PIN, no flash encryption.** This edition has no PIN (Orak Solana does), and the 32 bytes behind the words sit unencrypted in the
  ESP32's flash. Whoever holds the phone can sign with it, or copy its flash over USB. Treat a lost Orak as a stolen one: replace it
  with the passkey or another Orak, or move the money with the restored words.
- **Testnet CPU limits.** One ML-DSA-65 verify costs about 2.77 M of the 100 M per-transaction instruction budget; a
  2-of-3 approval used 8.3 M in total. A transaction that authorizes many accounts at once could hit the limit.
- **Recovery.** A passkey can propose replacing an Orak; it lands only after the timelock, and any current Orak can
  cancel it. A stolen passkey plus an absent owner for the whole timelock would lose the slot.
- **The bridge** listens on 127.0.0.1 only (the Docker file publishes it on 127.0.0.1 too) and refuses cross-origin requests from other sites. It holds the fee payer
  key (testnet) but no key that can authorize the account.
- **Sliding off the button.** Moving the finger off "Hold to sign" used to finish the hold. It now cancels it (`ui.c`), and a
  test covers it.
- **The device is BLOCKED.** No signature has yet come from the physical board; everything ran in Espressif QEMU or a browser.

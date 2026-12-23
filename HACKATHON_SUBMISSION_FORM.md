# Submission form draft: Stellar Hacks: Full Orbit

Deadline: Dec 29 2026 20:00 UTC. Fields marked **Nick** need Nick (accounts, links, video, final yes to publish).

| Field | Answer |
|---|---|
| Project name | Orak Stellar |
| One-liner | A post-quantum hardware signer for Stellar smart accounts: every large payment needs ed25519 and ML-DSA-65 from a device that reads the transaction bytes itself. |
| Repository | https://github.com/nickthelegend/orak-stellar is **private**. **Nick**: make it public before submitting |
| Demo video | **Nick**: not recorded yet |
| Live testnet contracts | Vault `CDJF7OEFJEEGAOO5GI4VXJAJYSRYR7WAHVK57TFTUGTOQBH6HWODEPBG`, treasury `CBSKEKYREASNBQ4XDEZTVNPQTWQX6S4EIHSRCSEVE7VDYCVYPPRXS7EN` |
| Team | **Nick** |

## Description

Post-quantum vaults on Stellar keep the PQ key in a browser or a CLI, on the same internet-connected laptop an attacker
would own. Orak Stellar puts both keys in a $15 ESP32 handheld. The account is a Soroban contract whose `__check_auth`
requires an ed25519 signature and an ML-DSA-65 signature (Protocol 30's `ml_dsa_65_verify`, context
`"orak-stellar/v1"`) over the same authorization payload. The Orak parses the Soroban authorization preimage itself,
shows destination and amount, and signs only while you hold its button; if the laptop's claim differs from the bytes,
it shows WON'T SIGN.

The same account carries the rules people need day to day, all enforced on chain. They are our own, in our own contract, not Stellar's: a
passkey daily limit for small payments, an AI-agent allowance (allowlist, per-payment and per-day caps), 2-of-3 treasuries, restore from 24 words
and a timelocked key swap the old Orak can cancel. It also pays a shop's SEP-7 payment link: opened, pasted or scanned, checked against the shop's own
domain, and paid in USDC through Soroswap when that is what the shop wants. An agent with an allowance buys pages from Stellar's own x402 demo
service, which isn't ours, until the contract refuses the third: its code has no limit. Claude chooses its calls (Haiku 5.5, live on December 23); without an API key a script does, and says so. Eight demos ran on testnet with 45 Horizon-checked transactions,
including 12 refusals put on chain on purpose. An Orak approval costs about 4.6 M instructions and 0.0018 XLM.

Anyone can try it with `pnpm start`: the same firmware runs in the browser as WebAssembly, opens an account
on testnet, signs a real payment while you hold its button, lets you attack that account five ways, and replaces a lost Orak.
That browser Orak is software and is labelled so.

## How it was built

soroban-sdk 30 contract (26 tests); ESP32 firmware (arduino-cli, ESP32 core 3.3.10, mldsa-native FIPS 204, LVGL
Orak v3 look), also compiled to WebAssembly with clang (85 tests over both builds); TypeScript SDK (@stellar/stellar-sdk 17.5, noble); local bridge; React web app.

## Honest status

The board is not plugged in yet, so flashing, on-device timing and a physical hold are BLOCKED (`pnpm phone` does them all when it is). Every Orak signature
came from the same firmware in Espressif QEMU or in a browser, and the records, screens and site say so. This edition talks over USB only.
The passkey in the recorded demos 1 to 7 is a software key. The Orak's PIN slows down somebody who holds the phone, not somebody who copies its flash.

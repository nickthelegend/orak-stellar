# Submission form draft: Stellar Hacks: Full Orbit

Deadline: Jan 1 2027 17:00 UTC.

| Field | Answer |
|---|---|
| Project name | Orak Stellar |
| One-liner | The post-quantum hardware wallet for Stellar: every large payment is signed twice on the phone, with ed25519 and ML-DSA-65 (FIPS 204), and Stellar checks both. |
| Repository | https://github.com/nickthelegend/orak-stellar |
| Demo video | https://orak-stellar-film.vercel.app (5 min) |
| Live testnet contracts | Vault `CDJF7OEFJEEGAOO5GI4VXJAJYSRYR7WAHVK57TFTUGTOQBH6HWODEPBG`, treasury `CBSKEKYREASNBQ4XDEZTVNPQTWQX6S4EIHSRCSEVE7VDYCVYPPRXS7EN` |

## Description

**A real Orak signed its first payment on December 30:** [`e6aaf79b…`](https://stellar.expert/explorer/testnet/tx/e6aaf79b123856a0317f2b79d7dd380ce3efe78d8124389d8fa929e808c87d09). The one online is the same firmware running in the browser, and it is labelled as software.

A large enough quantum computer could work out the key behind an ed25519 signature, the kind Stellar accounts use today. An Orak account asks for a
second one, ML-DSA-65, NIST's FIPS 204, which is built to survive that. We played the quantum computer ourselves on testnet, with a copy of our own
key: its signature was genuine, and Stellar refused the payment because the second was missing (https://stellar.expert/explorer/testnet/tx/5da55ac8b416ece165eb131e4d3173e7d8f67475289be69f53583657b289ebd5).

The Orak rings when a payment wants to leave, and you pick up. Both keys live in the Orak, an ESP32 flip phone, and not on the laptop an attacker would own. The account is a Soroban contract whose `__check_auth`
requires an ed25519 signature and an ML-DSA-65 signature (Protocol 30's `ml_dsa_65_verify`, context
`"orak-stellar/v1"`) over the same authorization payload. The Orak parses the Soroban authorization preimage itself,
shows destination and amount, and signs only while you hold its button; if the laptop's claim differs from the bytes,
it shows WON'T SIGN.

The same account carries the rules people need day to day, all enforced on chain. They are our own, in our own contract, not Stellar's: a
passkey daily limit for small payments, an AI-agent allowance (allowlist, per-payment and per-day caps), 2-of-3 treasuries, restore from 24 words
and a timelocked key swap the old Orak can cancel. Friends you pick can lock the account, and enough of them together bring it back with a new Orak after the same wait. They can never spend, but enough of them could take the account if you don't look during that wait, so you pick how long it is. It also pays a shop's SEP-7 payment link: opened, pasted or scanned, checked against the shop's own
domain, and paid in USDC through Soroswap when that is what the shop wants. A passkey alone pays small amounts up to the daily limit, your own phone can
ring as the Orak (software, through a relay that can't read what it passes on), and an old account's XLM moves in behind both keys. An agent with an allowance buys pages from Stellar's own x402 demo
service, which isn't ours, until the contract refuses the third: its code has no limit. Claude chooses its calls (Haiku 5.5, live on December 23); without an API key a script does, and says so. The setup, seven demos with the firmware in the emulator, one in the browser and one with friends made 63 Horizon-checked transactions,
including 14 refusals put on chain on purpose. An Orak approval costs about 4.6 M instructions and 0.0018 XLM.

Anyone can try it with `pnpm start`: the same firmware runs in the browser as WebAssembly, opens an account
on testnet, signs a real payment while you hold its button, lets you attack that account five ways, and replaces a lost Orak.

## How it was built

soroban-sdk 30 contract (50 contract tests, and 6 more for Falcon-512); ESP32 firmware (arduino-cli, ESP32 core 3.3.10, mldsa-native FIPS 204, LVGL
Orak v3 look), also compiled to WebAssembly with clang; TypeScript SDK (@stellar/stellar-sdk 17.5, noble; 400 tests of the device's logic and the SDK); 11 tests of the agent; local bridge; React web app (346 checks of the pages in Chrome).

## Honest status

The real phone has signed one payment, held by hand, in 351 ms. Its chip also made 500 ML-DSA-65 signatures with a test key: 105 ms half the time, 562 ms or less 99 times in 100, 870 ms at worst. The page's own USB connection was tested with the ESP32 firmware in Espressif QEMU. Every other Orak signature
came from the same firmware in Espressif QEMU or as WebAssembly, and the records, screens and site say so. The Orak itself talks over USB only; "Use your phone" runs the same firmware as software in a phone's browser.
The passkey in the recorded demos 1 to 7 is a software key. The Orak's PIN slows down somebody who holds the phone, not somebody who copies its flash.

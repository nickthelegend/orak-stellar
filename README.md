# Orak Stellar

**A post-quantum hardware signer for Stellar smart accounts.** Built for Stellar Hacks: Full Orbit. Testnet only.

A Stellar account here is a Soroban contract. Its `__check_auth` lets a large payment out only with **two signatures
from the Orak**: ed25519 and the post-quantum **ML-DSA-65** (FIPS 204), over the same authorization payload, with the
context `"orak-stellar/v1"`. The Orak decodes the Soroban authorization bytes itself, shows what it read, and signs only
while you hold its button. Small payments can go with a passkey under a daily limit; an AI agent can pay allowlisted
addresses within caps; a treasury can need 2 of 3 Oraks; a lost Orak is restored from 24 words or replaced under a
timelock. All of that is enforced on chain, and every rule ran on testnet.

> **Honest status.** The firmware builds for the HW-951 board (ESP32-WROOM-32, 3.5" ST7796 touch), but the board is
> **not plugged in: flashing, on-device timing and a physical hold-to-sign are BLOCKED.** Every Orak signature below came
> from the same firmware running in **Espressif QEMU, not the device**, and every record, screen and page says so.

## What is in the repo

| Path | What |
|---|---|
| `contracts/orak-account` | The account contract (soroban-sdk 30, Protocol 30 `ml_dsa_65_verify`), 26 tests |
| `firmware/orak_stellar` | Orak Stellar firmware: XDR review, hold-to-sign, ed25519 + ML-DSA-65 as a big job, BIP39 words, Orak v3 shell look |
| `firmware/test` | The firmware's device logic built for the host (ASan/UBSan) for tests |
| `packages/sdk` | Orak link (USB serial, QEMU TCP, host harness), Soroban auth signing, refused-on-chain submits, Horizon checks |
| `packages/bridge` | Local HTTP bridge: USB Orak only ("Plug in your Orak" otherwise), or `--qemu`, labelled |
| `apps/web` | Web app: landing, connect, account (overview, send, approvals), cost table, device screens, docs |
| `demos` | The eight testnet demos and their recorded results (`demos/results`) and Orak screens (`demos/shots`) |
| `spikes`, `firmware-spike` | The go/no-go gate: ML-DSA on the ESP32 and in Soroban ([spikes/GATE.md](spikes/GATE.md)) |

## Screenshots

| Landing | Clear signing (demo 2) |
|---|---|
| ![Landing: a hacked laptop can't move your money](docs/media/landing.jpg) | ![The Orak's swapped-address refusal next to the honest payment, decoded from the bytes](docs/media/clear-signing.jpg) |
| **Approvals (recorded testnet runs)** | **Send** |
| ![Approvals queue with real testnet hashes](docs/media/approvals.jpg) | ![Send form with the Orak's review screen](docs/media/send.jpg) |
| **Device screens** | **Phone** |
| ![Every Orak screen from the QEMU runs](docs/media/device-screens.jpg) | ![Landing at 390 px](docs/media/landing-phone.jpg) |

The device screens are the firmware's real frame buffers from Espressif QEMU, not the board. Object art is 3D renders
([docs/ART.md](docs/ART.md)). The app shots were taken without the bridge running, so they show its offline state.

## Testnet deployment

| What | Address |
|---|---|
| Personal vault (1 Orak + passkey + agent allowance, 50 XLM/day passkey limit, 120 s timelock) | [`CDJF7OEF…DEPBG`](https://stellar.expert/explorer/testnet/contract/CDJF7OEFJEEGAOO5GI4VXJAJYSRYR7WAHVK57TFTUGTOQBH6HWODEPBG) |
| Treasury (2 of 3 Oraks) | [`CBSKEKYR…YPPRXS7EN`](https://stellar.expert/explorer/testnet/contract/CBSKEKYREASNBQ4XDEZTVNPQTWQX6S4EIHSRCSEVE7VDYCVYPPRXS7EN) |
| Rotation test account (demo 5, latest run) | [`CB7Y5JCO…CB6D564Q`](https://stellar.expert/explorer/testnet/contract/CB7Y5JCOQP2NQWF4ICLEEL42NWT4XEGIKX4CNI7GQWO7C4VNCB6D564Q) |
| Account Wasm | 20,646 bytes, sha256 `09e85ed0…3fd0967c` |
| XLM (SAC) | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |

A first treasury (`CDQ4K7XH…OOTJY`) was retired: Espressif QEMU does not keep the ESP32's NVS across restarts, so its
virtual Oraks came back with new keys. Virtual Oraks are now restored from their backup cards on every boot, and the
demo runner stops if a known Orak comes back with different keys.

## The demos, live on testnet

| # | Demo | Result |
|---|---|---|
| 1 | Hacked laptop: the stolen ed25519 key alone, and with a forged ML-DSA signature, is refused on chain | PASS |
| 2 | Address swap: malware changes the destination; the Orak shows the attacker's address and won't sign | PASS |
| 3 | Daily limit: passkey alone for small payments, refused over the limit, the Orak for large | PASS |
| 4 | Agent allowance: allowlist and per-payment / per-day caps on chain, escalation to the Orak | PASS |
| 5 | Lost Orak: restore from 24 words on a fresh device; replace a key under a timelock the old Orak can cancel | PASS |
| 6 | Treasury: 2 of 3 Oraks; one alone is refused with BelowThreshold | PASS |
| 7 | SEP-7 merchant request (`web+stellar:pay`) paid with the Orak | PASS |
| 8 | Cost table: [demos/results/COSTS.md](demos/results/COSTS.md) | built from the runs |

Every transaction (Horizon-checked; "refused on chain" means the account's `__check_auth` said no and the tx FAILED):

| Demo | Step | Signer | Result | Tx |
|---|---|---|---|---|
| 0 | upload the account contract | Fee payer (G-account) | landed | [`679c77cc62…`](https://stellar.expert/explorer/testnet/tx/679c77cc629a8b34c16adc73dd9f64607b8217cb85116dd865b768335f0a77b7) |
| 0 | deploy the personal vault (1 Orak + passkey) | Fee payer (G-account) | landed | [`6bca3f8a53…`](https://stellar.expert/explorer/testnet/tx/6bca3f8a539c6aee9445f47c35558a585d3d65a36bb21946327eb0778db97b61) |
| 0 | fund the vault with 2000 testnet XLM | Fee payer (G-account) | landed | [`08dd721384…`](https://stellar.expert/explorer/testnet/tx/08dd7213849d4e31bfb49a39dc5847f0b70198b5d1d19417a0d3f9dbb61fbea5) |
| 0 | set the agent allowance (5 XLM a payment, 12 a day, merchant only) | Orak firmware, Espressif QEMU (not the device) | landed | [`01a8205e23…`](https://stellar.expert/explorer/testnet/tx/01a8205e23646466fdff5029cd2beddabdb519b54c8c92fa378c80105a6a361a) |
| 0 | deploy the treasury (2-of-3 Oraks) (second treasury, Oraks restored from cards) | Fee payer (G-account) | landed | [`98b1e0521b…`](https://stellar.expert/explorer/testnet/tx/98b1e0521b280eb73d08daee5fc127ffa5af5b6d8e042919adc87a13f66ca3de) |
| 0 | fund the treasury with 1000 testnet XLM (second treasury, Oraks restored from cards) | Fee payer (G-account) | landed | [`c17966a173…`](https://stellar.expert/explorer/testnet/tx/c17966a173d8a92937f6b1ca23dd0f67497bf7570c5e7e677f3b1bbcec9e111a) |
| 1 | attacker signs 500 XLM to itself with the Orak's real ed25519 key, no ML-DSA signature | Attacker script | **refused on chain** | [`31d7e05575…`](https://stellar.expert/explorer/testnet/tx/31d7e0557579a681b702b8f65b31b0c5812181c1ced5abaa0f5b6553fdd7da3d) |
| 1 | attacker adds a made-up ML-DSA-65 signature | Attacker script | **refused on chain** | [`9a945adca3…`](https://stellar.expert/explorer/testnet/tx/9a945adca3e9703c7d384afa70bc26fd5cf69eb523b11b8753644da3506b2461) |
| 1 | the owner sends 25 XLM to Alice, approved on the Orak | Orak firmware, Espressif QEMU (not the device) | landed | [`8d1a882549…`](https://stellar.expert/explorer/testnet/tx/8d1a882549a1eddfa60647f0b737d81b812c0e3b359f460c33ceca39622728c5) |
| 2 | laptop shows 20 XLM to Alice; malware swapped the destination to the attacker. The Orak shows the attacker's address and WON'T SIGN; Reject | Orak firmware, Espressif QEMU (not the device) | refused on the Orak (no tx) | - |
| 2 | the same payment with the real destination: the screen matches, hold to sign | Orak firmware, Espressif QEMU (not the device) | landed | [`5f64ec29d9…`](https://stellar.expert/explorer/testnet/tx/5f64ec29d903390aef96dd1840b96311d9ee7547656c9d7f47a09b7bdfa22f67) |
| 3 | passkey alone: 20 XLM to the merchant (daily limit 50, 20 used today) | Passkey (software P-256, WebAuthn format) | landed | [`b1747e0e96…`](https://stellar.expert/explorer/testnet/tx/b1747e0e964c168c91842f86e9b141252d0639f2baa65973a26db285f5ca932d) |
| 3 | passkey alone: 40 XLM, over what is left of today's limit | Passkey (software P-256, WebAuthn format) | **refused on chain** | [`878a5e9085…`](https://stellar.expert/explorer/testnet/tx/878a5e90858629bbf98ce618cc057a05ad85a5df63e18eaa70cf010e3203358c) |
| 3 | the same 40 XLM, approved on the Orak (no limit for the hybrid key) | Orak firmware, Espressif QEMU (not the device) | landed | [`1124c533b3…`](https://stellar.expert/explorer/testnet/tx/1124c533b37a30dc131cc082c059d27c9cc649b580471221756a5a3dfe357bcd) |
| 4 | agent pays the merchant 4 XLM (caps: 5 a payment, 12 a day; 4 used today) | Agent key (software) | landed | [`2add331d1a…`](https://stellar.expert/explorer/testnet/tx/2add331d1a7db05a9b964af87e6a1d9f5017483bc7c86c7cc79769e54b97c57f) |
| 4 | agent tries 6 XLM to the merchant, over its per-payment cap | Agent key (software) | **refused on chain** | [`9909a31e76…`](https://stellar.expert/explorer/testnet/tx/9909a31e769669a9d7047582d8224a4e689d1748afe40145b98f8cf2b6b41ea6) |
| 4 | agent tries 1 XLM to Alice, who is not on its allowlist | Agent key (software) | **refused on chain** | [`d7fb6ef610…`](https://stellar.expert/explorer/testnet/tx/d7fb6ef610a4065dfd71b8b87194d3e064fcb90e836324afb84b5afea7d9abae) |
| 4 | agent pays the merchant 4 XLM (4 left of today's cap) | Agent key (software) | landed | [`d59f7380df…`](https://stellar.expert/explorer/testnet/tx/d59f7380df289eed9f5e54cd523aff4f06ccda45daf2801b08157bf850a4a1dc) |
| 4 | agent tries 1 more XLM: today's cap is used up | Agent key (software) | **refused on chain** | [`2edd3ca037…`](https://stellar.expert/explorer/testnet/tx/2edd3ca03744f294711c073e5ab3e3fa56d7b8be457d6d0cede19cb1eb207f33) |
| 4 | the agent asks its human: 6 XLM to the merchant, approved on the Orak | Orak firmware, Espressif QEMU (not the device) | landed | [`2cc7df93e5…`](https://stellar.expert/explorer/testnet/tx/2cc7df93e584c2cd7d5845d377e2741a28a057f11c9bc1c05c6503f221551551) |
| 5 | a fresh Orak restored from the 24 words signs 10 XLM to Alice (same keys, no change on chain) | Orak firmware, Espressif QEMU (not the device) | landed | [`f99fd1e4cc…`](https://stellar.expert/explorer/testnet/tx/f99fd1e4cc281d44610b906bae605908d92800b631f4e1df902db9d01624fb57) |
| 5 | deploy a rotation test account (Orak R + passkey, 120 s timelock) | Fee payer (G-account) | landed | [`74246ca8ff…`](https://stellar.expert/explorer/testnet/tx/74246ca8ffbd3fac5e20b7372e7a8ae3b37847983b2e22f7d43d8b3c461d8608) |
| 5 | fund it with 50 XLM | Fee payer (G-account) | landed | [`ae8a26035b…`](https://stellar.expert/explorer/testnet/tx/ae8a26035bb99fc650cc3bc1ac89fda21c4b70fa7337c777d262e4cf2e09350a) |
| 5 | a stolen passkey proposes swapping in the thief's Orak (allowed: it only starts the timelock) | Passkey (software P-256, WebAuthn format) | landed | [`bd75482684…`](https://stellar.expert/explorer/testnet/tx/bd754826849ea399c7f5f3a8c6b5d499069b71a8daff5654795a335ed8992c3a) |
| 5 | the owner's Orak cancels the rotation | Orak firmware, Espressif QEMU (not the device) | landed | [`e3f4c78d57…`](https://stellar.expert/explorer/testnet/tx/e3f4c78d57d4f8895e9f42473f5b06f0a7f894179227a636916002e1b393f2ec) |
| 5 | the owner's passkey proposes the new Orak (ML-DSA #cec9b5a7) | Passkey (software P-256, WebAuthn format) | landed | [`f71aa321ea…`](https://stellar.expert/explorer/testnet/tx/f71aa321ea72788f8b1fe25e3333267999a98618c5e7f1221ad05506ad90f870) |
| 5 | finish_rotation right away | Fee payer (G-account) | refused on the Orak (no tx) | - |
| 5 | finish_rotation after the timelock | Fee payer (G-account) | landed | [`627ebbc0c3…`](https://stellar.expert/explorer/testnet/tx/627ebbc0c33cc6ec8e889691549b14e294c29ba95b6ee5d83d4cb732605f6bec) |
| 5 | the new Orak signs 5 XLM to Alice | Orak firmware, Espressif QEMU (not the device) | landed | [`b74d213e68…`](https://stellar.expert/explorer/testnet/tx/b74d213e685c2e8e8b9bc46f94ee3528f35d24381f8410009c43fc7922b6c592) |
| 5 | the replaced Orak's signature is refused | Orak firmware, Espressif QEMU (not the device) | **refused on chain** | [`58ff5e812d…`](https://stellar.expert/explorer/testnet/tx/58ff5e812d9dcfb19f94dde5fba33a6d70e1508f2c44d2a301087e3a25dab81b) |
| 6 | one Orak (T1) approves 100 XLM to Alice | Orak firmware, Espressif QEMU (not the device) | **refused on chain** | [`70bfe00b03…`](https://stellar.expert/explorer/testnet/tx/70bfe00b032287f1d8e0fd544e04d81273be5f7a54cc16013d3ccd73532bb9b2) |
| 6 | T1 and T3 approve the same payment (two virtual Oraks, two QEMU processes) | Orak firmware, Espressif QEMU (not the device) | landed | [`f52f904a58…`](https://stellar.expert/explorer/testnet/tx/f52f904a585f63d973332a3e09459e188a57945b44045d2dd0d604025777f56b) |
| 7 | pay the merchant's SEP-7 request: 7.5 XLM, "Order 1042: two coffees" | Orak firmware, Espressif QEMU (not the device) | landed | [`c4ef739bdf…`](https://stellar.expert/explorer/testnet/tx/c4ef739bdf80eef738337c08713c48959a18559a6c34f0746b7aa82f72c3299c) |

Through the web app (`pnpm bridge:qemu`, Playwright filling Send and holding the button; the hold is injected into
the QEMU Orak as a finger): 1.5 XLM to Alice [`9ea9f6e3…`](https://stellar.expert/explorer/testnet/tx/9ea9f6e3ba8ab86b30f8ad68c45b88106dd1f344eda0987af8bf40ee1991e7bb)
and [`23b5202c…`](https://stellar.expert/explorer/testnet/tx/23b5202c4b924bc3c4281a33eabca4f278d7342c939d27f362532884c8f4752d),
both signed by the Orak firmware in Espressif QEMU (not the device). Without `--qemu` and without a USB Orak the bridge
answered `409 Plug in your Orak`.

Check them all yourself with one command: `pnpm verify` (see [JUDGES.md](JUDGES.md)).

## Costs (median, accepted transactions)

| Approval | Instructions | Fee |
|---|---:|---:|
| Orak (ed25519 + ML-DSA-65), XLM transfer | 4,603,948 | 0.0018 XLM |
| Two Oraks (2-of-3) | 8,297,694 | 0.0027 XLM |
| Passkey under the daily limit | 4,393,249 | 0.0014 XLM |
| Agent within caps | 1,979,731 | 0.0013 XLM |
| One ML-DSA-65 verify in Wasm (gate) | 2,772,270 | |
| Sign on the ESP32 | **BLOCKED** (board not plugged in); Espressif QEMU: 14.7 M guest instructions p50 | |

## Run it

Tested on macOS arm64. What each step needs:

| Steps | Needs |
|---|---|
| `pnpm verify`, the web app, the bridge | Node 22+, pnpm 10 |
| `pnpm test:contract`, `pnpm build:contract` | Rust stable with the `wasm32v1-none` target, [stellar CLI](https://developers.stellar.org/docs/tools/cli) 30 |
| `pnpm test:firmware` | a C/C++ compiler with ASan (Xcode command-line tools), the mldsa-native submodule |
| `pnpm build:firmware` | `arduino-cli`, then `arduino-cli core install esp32:esp32@3.3.10` and `arduino-cli lib install lvgl@9.2.2 LovyanGFX@1.3.0` (the build installs Orak's `firmware/lv_conf.h` next to them) |
| demos and `pnpm bridge:qemu` | Espressif QEMU (`firmware/tools/get-qemu.sh`, macOS arm64; needs `brew install pixman libgcrypt sdl2-compat`), testnet friendbot |

```sh
git clone --recurse-submodules <repo-url> && cd orak-stellar   # in an existing clone: git submodule update --init
pnpm install
pnpm verify                               # every recorded tx against Horizon, no keys or toolchains needed
pnpm test:contract                        # 26 contract tests
pnpm test:firmware                        # firmware logic on the host + 13 SDK tests
pnpm build:contract                       # the account Wasm the demos deploy (sha256 09e85ed0...3fd0967c)
pnpm build:firmware                       # the QEMU image (arduino-cli, ESP32 core 3.3.10)
firmware/tools/get-qemu.sh                # Espressif QEMU, once
pnpm demo:setup                           # testnet accounts, contracts, virtual Oraks (friendbot)
pnpm demo                                 # demos 1-7 (or `pnpm demo 4`); pnpm --filter orak-stellar-demos table for demo 8
pnpm web:build && pnpm bridge             # http://127.0.0.1:7457, USB Orak only
pnpm bridge:qemu                          # or the firmware in Espressif QEMU, labelled as such
```

Secrets (fee payer, demo keys, backup cards of the virtual Oraks) live only in the gitignored `.demo/`.

More: [TESTING.md](TESTING.md), [SECURITY.md](SECURITY.md), [JUDGES.md](JUDGES.md),
[HACKATHON_SUBMISSION_FORM.md](HACKATHON_SUBMISSION_FORM.md).

## What's real vs BLOCKED

| Part | State |
|---|---|
| Account contract: hybrid ed25519 + ML-DSA-65 auth, passkey limit, agent allowance, 2-of-3, timelocked rotation | **Real**, on testnet (31 recorded txs, `pnpm verify`) and in 26 contract tests |
| Orak firmware: XDR review, WON'T SIGN on a swapped address, hold-to-sign, BIP39 restore | **Real firmware, run in Espressif QEMU**; every signature and screen is labelled QEMU |
| Web app + bridge | **Real**: `pnpm bridge:qemu` signs and lands testnet sends; `pnpm bridge` without a USB Orak answers `409 Plug in your Orak` |
| The HW-951 board: flashing, on-device sign time, a physical hold | **BLOCKED**: the board is not plugged in |
| Passkey | software P-256 in WebAuthn format in the demos, not a hardware authenticator |

## What was reused (and what is new)

Reused from Orak Solana and the Orak v3 shell (commit `f5b0e8c`, listed so judges can separate it): BIP39 and SHA-2
code, the ed25519 implementation, Geist fonts, the HW-951 panel driver and the Orak v3 device look. mldsa-native
(FIPS 204) is a pinned third-party submodule. New for Stellar Hacks (Dec 14-29): the account contract, the Stellar
XDR/auth-preimage reader and review screens, the ML-DSA-65 big-job signing path and seed design, the SDK, bridge,
web app, the testnet demos and the gate measurements.

## License

MIT, Copyright (c) 2026 Nivesh Gajengi. mldsa-native (third_party) keeps its own licence.

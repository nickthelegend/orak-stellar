# Fresh-clone judge round (Dec 19 2026)

A judge's run of Orak Stellar from a clean `git clone` into a scratch folder, following the README word for word, with
no `.demo/` secrets copied. macOS arm64, Node 26.5, pnpm 10.30, Rust stable, stellar CLI 30.1, arduino-cli with the
ESP32 core 3.3.10. **The HW-951 board is not plugged in; nothing was flashed. Every Orak signature below came from the
firmware in Espressif QEMU and is labelled that way.**

## README steps

| Step | First run (README as it was) | After fixes (final clean clone at 53a864d) |
|---|---|---|
| `git clone` | the README never said to fetch the mldsa-native submodule | README: `git clone --recurse-submodules` / `git submodule update --init` (the GitHub fetch of mldsa-native took ~10 min) |
| `pnpm install` | pass | pass |
| `pnpm verify` | pass: 31 transactions match Horizon | pass |
| `pnpm test:contract` | pass, 26/26 (one first attempt was killed by SIGTERM mid-compile on this shared Mac; the rerun passed) | not re-run (no contract change) |
| `pnpm test:firmware` | **FAIL**: `Setup required: firmware/tools/sync-mldsa.sh` (vendor/mldsa is gitignored and nothing ran the sync) | pass: syncs mldsa-native itself, 13/13 |
| `pnpm build:contract` | not in the README, but `demos setup` needs its Wasm | listed; rebuilt Wasm is byte for byte the README's (sha256 `09e85ed0…3fd0967c`) |
| `pnpm build:firmware` | needed an `lv_conf.h` from the separate orak-shell repo in the Arduino libraries folder; undocumented | pass: `firmware/lv_conf.h` ships in the repo and is installed by the build; 625 KB image |
| Espressif QEMU | only fetched by `firmware-spike/qemu.sh`, which then demands the spike image; undocumented | `firmware/tools/get-qemu.sh` (pinned, sha256-checked) |
| `pnpm --filter orak-stellar-demos setup` | **FAIL**: `ERROR Unknown option: 'recursive'` (pnpm ran its built-in `setup` command, not the script) | `pnpm demo:setup`: PASS on new friendbot accounts; vault `CDMKKFGM…YB5B`, treasury `CDT2SKAW…TJV3`, 4 virtual Oraks in QEMU |
| `pnpm demo 4` (agent allowance) | | PASS: 7 steps, 3 refusals on chain (OverAgentCap, NotAllowlisted, OverAgentCap), escalation signed by the QEMU Orak `d3dce244…d343` |
| `pnpm --filter orak-stellar-demos table` | | pass |
| `pnpm web:build && pnpm bridge` | pass: "Plug in your Orak", `/api/account` 503 Setup required | pass |
| `pnpm bridge:qemu` + web Send | | pass: 1.25 XLM sent from the web app, reviewed and hold-signed on the QEMU Orak, landed [`0bea7c85…`](https://stellar.expert/explorer/testnet/tx/0bea7c8586500a75008a99fcca8b952538896e1f8ae75bd8c4aebbf30b00c98a) |

Without QEMU, `pnpm demo:setup` stops with `Setup required: Espressif QEMU: run firmware/tools/get-qemu.sh once to fetch it`.

## Every route at 1440 and 390 px

`/`, `/start`, `/app`, `/app/send`, `/app/approvals`, `/costs`, `/device`, `/docs` and an unknown path, with the
bridge offline, with `pnpm bridge` (no USB Orak) and with `pnpm bridge:qemu`.

| Finding | Result |
|---|---|
| Overflow with the bridge offline or in USB mode | none |
| `/app` at 390 px with live data (`bridge:qemu`) | **was broken:** the vault card took the full contract ID's width and the page scrolled sideways to 544 px. Fixed |
| No Orak / no account | "Setup required" card naming `pnpm demo:setup`; the bridge's 503 shows in the console only |
| QEMU labels | the status pill ("QEMU Orak, not the device"), every recorded card, every device screen ("QEMU - not the device" in the firmware's own status bar) and the live review card ("Live, Espressif QEMU, not the device") |
| First `/api/account` read | ~12 s once on a slow RPC moment (skeleton shown), then 1.7–2.7 s |
| Unknown path | FIG. 404 page |

**Demo 4's review screenshot:** the committed `demos/shots/4-agent-escalation-review.png` already shows the firmware's
red "QEMU - not the device" label. Demo 4 was re-run from the clean clone and its new review screenshot carries the
same label. The committed screenshot was kept, because it belongs to the recorded run in `demos/results` (vault
`CDJF…EPBG`); the re-run used new accounts.

## On-chain references

- `pnpm verify`: all 31 recorded transactions match Horizon (landed ones `successful: true`, refusals failed).
- The two web-app sends in the README (`9ea9f6e3…`, `23b5202c…`): `successful: true`.
- Vault `CDJF7OEF…DEPBG`, treasury `CBSKEKYR…S7EN` and the rotation account `CB7Y5JCO…564Q`: instances live on Soroban RPC.
- The fresh-clone run's transactions (setup, demo 4, web send) are on Horizon too (refusals failed, as they should).

## Fixes (commits in this repo)

| Commit | Fix |
|---|---|
| 130183a | Firmware tests: sync mldsa-native into the sketch when it is missing |
| d29bd99 | Firmware build: ship Orak's `lv_conf.h` and install it next to LVGL |
| a7a918d | `firmware/tools/get-qemu.sh` fetches Espressif QEMU on its own; the SDK's Setup required message names it |
| 8401c15 | `pnpm demo:setup`; the documented setup command never ran (pnpm's built-in `setup`) |
| b64ae40 | README and Docs page: prerequisites and every Run it step |
| 53a864d | Web: keep the live vault card inside a 390 px screen |
| 8c132a5 | README What's real vs BLOCKED table; TESTING notes this run |

## Still BLOCKED

- **The physical HW-951 board** (not plugged in): flashing, on-device sign time, stack/heap, a physical hold. Needs
  the board on USB, not a credential. Not attempted in this round.
- `get-qemu.sh` pins only the macOS arm64 QEMU build; other platforms get a "Setup required" message with the release link.
- The demos' passkey is software P-256 in WebAuthn format.

## Score (honest, Full Orbit rubric)

| Line | Score | Why |
|---|---|---|
| Working product (30) | 6.5 / 10 | Everything the README promises now runs from a clean clone, including a live web send through the QEMU Orak; but the "hardware signer" has never run on hardware, and the toolchain list is long (Rust, stellar CLI, arduino-cli + ESP32 core + LVGL, QEMU) |
| Innovation (25) | 8 / 10 | Hybrid ed25519 + ML-DSA-65 in `__check_auth` with on-device XDR clear-signing is new on Stellar |
| Market (25) | 5.5 / 10 | Post-quantum custody is a real but early need; no device in hand, testnet only |
| Code (20) | 7.5 / 10 | Contract with 26 tests, firmware logic tested on the host under ASan/UBSan against independent implementations, every chain claim Horizon-verifiable |

Weighted: about **6.8 / 10**.

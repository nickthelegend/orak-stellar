# Orak Stellar: day-1 feasibility gate (Dec 17 2026)

**Question:** can the HW-951 (ESP32-WROOM-32, no PSRAM) make FIPS 204 ML-DSA-65 signatures that Soroban's
`env.crypto().ml_dsa_65_verify(pk, msg, sig, context)` (soroban-sdk 30.0.0, pure ML-DSA) accepts?

## Verdict: **GO with ML-DSA-65**

**What the evidence shows:**
- Soroban accepts the signatures. That covers the host build and the ESP32 firmware image running in Espressif QEMU.
- Soroban rejects the bad cases: a flipped bit, the wrong context and the wrong key.
- The signing path needs about 14 KB of stack and 7–9 KB of heap buffers, and adds no static RAM.
- That fits on the board if signing runs as one "big job" under the firmware's existing `hal_big_lock`, never alongside an HTTPS session.

**ML-DSA-44 isn't needed.** It works too (all the same tests pass), but it saves only about 2 KB of stack.

**Not measured on silicon.** The board wasn't connected. The timing numbers are QEMU instruction counts, not ESP32
cycles. `firmware-spike/flash.sh` measures all of this on the board in one command (see "Still open").

## Numbers

| | ML-DSA-65 | ML-DSA-44 | Source |
|---|---|---|---|
| Soroban accepts host signatures (empty and non-empty context, hedged and deterministic) | yes | yes | `spikes/verify`, 22/22 pass |
| Soroban rejects a flipped signature bit (3 places), a flipped message bit, the wrong context (3 cases) and the wrong key | yes, `(Crypto, InvalidInput)` | yes | same |
| Soroban accepts the **ESP32 firmware's own** hedged signature (QEMU run) | yes | yes | `qemu_firmware_signature_accepted_*` |
| Firmware keygen from xi and its deterministic signature equal the host's byte for byte (QEMU) | MATCH, MATCH | MATCH, MATCH | `reports/qemu-ml-dsa-*.log` |
| Keygen from xi equals RustCrypto `ml-dsa` 0.1.3 (the crate the Soroban host verifies with) | equal | equal | `keygen_from_seed_matches_rustcrypto` |
| Soroban CPU instructions, one verify, Wasm contract, 32-byte msg | **2,772,270** | 1,807,852 | `cost_of_one_verify_wasm_contract` |
| ↳ host-function part: decode pk + decode sig + verify | 1,505,271 + 47,691 + 985,144 | 849,110 + 37,888 + 686,690 | budget trackers |
| ↳ same call, natively registered contract | 2,549,430 | 1,585,012 | `cost_of_one_verify_native_contract` |
| Worst-case stack, Sign_internal (call graph, `-fstack-usage`) | **13,200 B** | 11,120 B | `firmware-spike/reports/ml-dsa-*.txt` |
| Worst-case stack, keygen from xi / verify | 10,224 / 12,320 B | 9,200 / 11,248 B | same |
| Stack high-water mark of the 20,480-byte signing task, includes `printf` and SHA-256 (QEMU) | **14,156 B** | 12,076 B | `GATE stack` line |
| Heap buffers held while signing: pk + sk + sig | 1,952 + 4,032 + 3,309 = 9,293 B | 6,292 B | sizes |
| Heap low-water mark drop for the whole job: 20 KB task stack, buffers, TCB (QEMU, no Wi-Fi) | 32,680 B | 29,984 B | free at boot 266,816 → lowest 234,136 (65) / 236,832 (44) |
| Static DRAM added by mldsa-native | **0 B** (its tables are in flash DROM) | 0 B | ELF symbols by address |
| Flash added by mldsa-native | ≈ 12.9 KB | ≈ 13.5 KB | same |
| Guest instructions per sign, 50 hedged signs (QEMU `-icount shift=0`), p50 / max | **14.7 M / 121 M** (27 attempts) | 9.1 M / 36.7 M (13 attempts) | `GATE sign_ms` (virtual µs = k instructions) |
| ↳ cost of one rejection-sampling attempt / fixed part (65) | ≈ 4.4 M / ≈ 1.1 M | | per-attempt means in the 65 log |
| ↳ attempts, mean of 50 (FIPS 204 expects 5.1 / 4.25) | 5.24 (4.98 in a second run) | 3.66 | `GATE attempts` |
| Keygen / verify, guest instructions | 3.87 M / 3.85 M | 2.26 M / 2.30 M | QEMU |
| **Sign time on the ESP32 at 240 MHz** | **Measured on December 30** on the real phone: p50 105 ms, 99th percentile 562 ms, 870 ms at worst ([log](../demos/results/phone-sign-500.txt)). The estimate here was: p50 ≈ 60–125 ms, about 0.4–1 s at the 1-in-100 tail | not measured | instructions ÷ 240 MHz × CPI 1–2 (CPI not measured) |

Tail, from FIPS 204's rejection rate: P(more than k attempts) ≈ (1 − 1/5.1)^k. The 99th percentile is about
21 attempts (≈ 94 M instructions) and the 99.9th about 32 (≈ 142 M). The hold-to-approve ring already takes 1.2 s.

## Does it fit beside the existing firmware?

Budget from `projects/gorak-solana/firmware/MEMORY.md`:
- DRAM: 327,680 B.
- Static: 101,104 B. Caveat: the same file's later sections report **118,224 B** for the Nov 28 clean build, about
  17 KB more than the brief's figure.
- Heap after the IDF tasks: ≈ 200–225 KB.
- Worst row: ≈ 187 KB, which leaves ≈ 13 KB spare at the low end (≈ 0 if every estimate is high).
- Every HTTPS session (≈ 40–48 KB) and link frame (≤ 45 KB; ≈ 62 KB with a Solana lookup-table read) already runs
  one at a time under `hal_big_lock`.

| How signing runs | Extra heap while it runs | Against what | Margin / deficit |
|---|---|---|---|
| **A. As a big job:** its own task with a 16 KB stack from the heap, deleted afterwards | ≈ 16,384 + TCB ≈ 400 + 9,293 ≈ **26 KB**, transient | the one-big-job slot, ≈ 44–62 KB | **fits, ≈ 18–36 KB margin** |
| **B. As a big job on the worker's existing 16 KB stack** | 9,293 B (7,341 if pk isn't kept) | the same slot | fits. Stack: 13,584 B (prefix + Sign_internal) of 16,384, ≈ 2.8 KB spare. Measure the high-water mark on the board |
| C. Alongside an HTTPS session (not a design we'd choose) | ≈ 26 KB | ≈ 13 KB spare in the worst row | **deficit ≈ 13 KB.** Closed by A or B |

**Why A or B is safe:**
- The Stellar edition has no lookup-table reads, so the Solana-only ≈ 62 KB row doesn't apply.
- **Static 118 KB:** at the 118 KB figure, every row has ≈ 17 KB less. A still fits, because signing swaps out an
  HTTPS session rather than adding to it.
- **Recommended:** keep only the 32-byte xi resident. Derive sk inside the job (keygen ≈ 3.9 M instructions,
  10.2 KB stack, smaller than sign's), sign, then wipe and free.

## How to reproduce
```sh
git submodule update --init third_party/mldsa-native        # mldsa-native dc29c50 (MIT option)
make -C spikes/host                                         # host vectors -> spikes/vectors (signatures are hedged: new bytes each run)
spikes/verify/run.sh                                        # stellar contract build + cargo test -j 2: 22 pass, 1 ignored (the board)
firmware-spike/build.sh 65 && firmware-spike/build.sh 44    # ESP32 compile + reports/ml-dsa-*.txt (stack, static, flash)
firmware-spike/qemu.sh 65 && firmware-spike/qemu.sh 44      # Espressif QEMU, writes reports/qemu-*.log and spikes/vectors/qemu/
firmware-spike/flash.sh 65 [port] [wifi]                    # THE BOARD: build, flash, capture, Soroban check (see below)
```
Builds stay on the SSD:
- `spikes/target`: `CARGO_TARGET_DIR`.
- `firmware-spike/build`: arduino-cli `--build-path` and `ARDUINO_BUILD_CACHE_PATH`.

**Toolchain:** arduino-cli 1.5.1, esp32 core 3.3.10, xtensa-esp-elf-gcc 14.2.0, `-Os`, default 240 MHz, rustc
1.94, stellar-cli 30.1.0, QEMU esp_develop_9.2.2_20261109 (sha256 checked by `qemu.sh`).

## What was built
- **Library:** `third_party/mldsa-native` @ `dc29c507` (v2.1.0-15, Apache-2.0 OR ISC OR MIT, used as MIT).
  - Config: `firmware-spike/mldsa_spike/orak_mldsa_config.h`, shared by the host build and the firmware.
  - It sets `MLD_CONFIG_REDUCE_RAM` and `MLD_CONFIG_NO_RANDOMIZED_API`.
  - Hedged signing is built by the caller: rnd from the RNG, FIPS 204 prefix `0 || |ctx| || ctx`, then
    `signature_internal`. This is the same as upstream's `signature()`.
  - An observe-only FINISH hook counts the rejection attempts.
- **Messages:** a 32-byte message, like a Soroban auth payload hash. The context is `orak-stellar/v1`. Keys come from
  xi = 00..1f; the wrong key from ff..e0.
- **Firmware RNG:** `bootloader_random_enable()` before `esp_fill_random`. With Wi-Fi up, RF noise does the same.

## Still open (needs the board, or later)
1. **The board run:** `firmware-spike/flash.sh 65` and then `flash.sh 65 "" 1`, which runs with Wi-Fi up. Each run:
   - replaces the "not measured" rows: real µs and cycles, p50/p99 over 50 signs, the high-water mark, heap with Wi-Fi;
   - runs the ignored `device_signature_accepted` test on the board's own signature.

   QEMU does not emulate Wi-Fi, so the Wi-Fi build has only been compiled.
2. **Testnet:** the cost numbers come from soroban-env-host 30.0.1's built-in cost model. On testnet, the network's
   own settings apply. Not checked: testnet's per-transaction CPU limit.
3. **Constant time:** mldsa-native is checked for constant time on its CI targets. Xtensa is not one of them, and
   `-Os` pulls in libgcc `__ashldi3`. A review for side channels on the ESP32 is not done.
4. **Seed from backup words:** how backup words become xi (e.g. a SLIP-0010-style derivation to 32 bytes) is a design
   step for the "lost device" demo. The gate only shows that the same xi gives the same key in mldsa-native and in
   RustCrypto.

# Spike: Falcon-512 on Orak (1 January 2027)

Can an Orak sign with Falcon-512, and does Stellar accept it? Yes, on testnet, with the chip code in Espressif QEMU.
**Not done: a real board, the 24 words, the screens, the apps.** Nothing in Orak's firmware or account uses this yet.

| | ed25519 + Falcon-512 (this spike) | ed25519 + ML-DSA-65 (Orak today) |
|---|---:|---:|
| Falcon / ML-DSA signature | 666 bytes | 3,309 bytes |
| Public key | 897 bytes | 1,952 bytes |
| A payment on testnet | 1,708 bytes | 4,408 bytes |
| Its fee | 0.00133 XLM | 0.00183 XLM |
| Its CPU instructions | 7.86 M | 4.60 M |
| Checked by | a contract (Wasm) | Stellar itself (Protocol 30) |
| Instructions to sign, in QEMU | 45 M, every time | 15 M median, 121 M worst of 50 |
| Memory to sign | 3 KB stack + 30 KB buffer | 14 KB stack + 9 KB buffers |
| The standard | Round-3 Falcon. FIPS 206 isn't published | FIPS 204, final |

Orak's account also checks limits and friends, so the two payments aren't the same work.
Transactions: [live.json](live.json) (Falcon), [COSTS.md](../../demos/results/COSTS.md) (`8d1a8825…`, ML-DSA).

- `account/`: needs both signatures over `orak-stellar/falcon-512/v1 || payload`. 6 tests, one with NIST's 100 vectors (`FALCON_KAT=<falcon512-KAT.rsp> cargo test`; without the file that test says it did not run).
- `../../firmware-spike/falcon_spike/`: the signer as an ESP32 image. Its key and signature equal the host's byte for byte; report: `firmware-spike/reports/qemu-falcon-512.log`.
- `live.mts`: the chip makes its own key and signs a 25 XLM payment. A thief with the real ed25519 key is refused on chain. A made-up Falcon signature and a real one for something else are refused in simulation, not sent.

Other people's code: the signer is Thomas Pornin's [c-fn-dsa](https://github.com/pornin/c-fn-dsa) at `3aa50485` (Unlicense), in its
original Falcon mode; the on-chain check is Soundness Labs' [falcon-512-core](https://github.com/SoundnessLabs/stellar-pq) at `0744bbd6` (MIT, audited by Veridise).
Keys and signatures will change when FIPS 206 is published, so an account must be able to replace its key.

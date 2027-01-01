# Orak Stellar
[![CI](https://github.com/nickthelegend/orak-stellar/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/nickthelegend/orak-stellar/actions/workflows/ci.yml) [![Firmware images](https://github.com/nickthelegend/orak-stellar/actions/workflows/firmware.yml/badge.svg?branch=main)](https://github.com/nickthelegend/orak-stellar/actions/workflows/firmware.yml) [![Android app](https://github.com/nickthelegend/orak-stellar/actions/workflows/android.yml/badge.svg?branch=main)](https://github.com/nickthelegend/orak-stellar/actions/workflows/android.yml) [![Security scan](https://github.com/nickthelegend/orak-stellar/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/nickthelegend/orak-stellar/actions/workflows/codeql.yml) [![682 tests](https://img.shields.io/badge/tests-682-blue)](#tests) ![Stellar testnet](https://img.shields.io/badge/Stellar-testnet-5055a5) [![MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

**The post-quantum hardware wallet. Every large payment from your account on Stellar is signed twice on a small flip phone of its own, while you hold its
button: with ed25519, and with ML-DSA-65 (FIPS 204), which is built to survive a quantum computer. Stellar checks both.**

Built for Stellar Hacks: Full Orbit. Testnet only, unaudited. **Online: [orak-stellar.vercel.app](https://orak-stellar.vercel.app)** · **[Watch the film](https://orak-stellar-film.vercel.app)** (5 min, or [one minute](https://orak-stellar-film.vercel.app/launch))

**A real Orak signed its first payment on Stellar testnet on December 30:** [`e6aaf79b…`](https://stellar.expert/explorer/testnet/tx/e6aaf79b123856a0317f2b79d7dd380ce3efe78d8124389d8fa929e808c87d09). The [online demo](https://orak-stellar.vercel.app/try) is the phone's own program running in your browser, and it says so.

## For judges

| Question | Where to look |
|---|---|
| Try it | Open [the browser demo](https://orak-stellar.vercel.app/try) and press **Make my keys**. Allow about a minute for a payment with test XLM, with no wallet or money of your own. |
| Watch it | [Watch the five-minute film](https://orak-stellar-film.vercel.app). |
| What runs on Stellar | One account contract has [five recorded demo instances and a separate hardware account](#testnet-accounts) on testnet. Start with [the friends account](https://stellar.expert/explorer/testnet/contract/CD7RUOW7KQH7EKLALTAQUDWZBPBZCE67FYEZPVVA4BF362PQM5N5CWVV). |
| Working tests | [682 tests](#tests) cover the contract, firmware, SDK, apps, agent and relay. Run `pnpm test:contract && make -C firmware/test && pnpm test && pnpm --filter orak-stellar-phone test:app` with the listed tools ([CI](https://github.com/nickthelegend/orak-stellar/actions/workflows/ci.yml), [TESTING.md](TESTING.md)). |
| Proof | [Compare payments and refusals](#proof). Run `pnpm verify` to check every transaction in the numbered demo records against Horizon. |
| Innovation | A second, post-quantum signature that the [account itself](contracts/orak-account/src/lib.rs#L399-L427) asks for, made over bytes that the [phone reads on its own](firmware/orak_stellar/src/app/oa.c), and a phone that rings when money wants to leave. The same firmware also [signs with Falcon-512](#the-same-orak-signs-with-falcon-512-too) (666 bytes against 3,309), in the browser and the emulator, not yet on the real phone. |
| Who needs it | [Anybody with more on Stellar than they would leave on a laptop](#who-needs-it): small payments go by passkey, and the large ones ring on a device of their own. |
| Not real yet | [Testnet only, no audit](#whats-real-and-whats-not). The browser Orak holds test keys, and the real phone has signed one payment so far. |
| Built since December 14 | Every commit here is from [December 17, 2026](https://github.com/nickthelegend/orak-stellar/commit/d6698ea) or later. [Reused work](#built-during-the-hackathon) is listed: the board, case, drivers, shell and key libraries. |

![A payment of 10 XLM landed on testnet, with its two signatures drawn byte by byte: 64 bytes of ed25519 and 3,309 of ML-DSA-65](docs/media/try-landed.jpg)

## Who needs it

- **The date is set.** Stellar's foundation [expects](https://stellar.org/blog/foundation-news/introducing-the-quantum-preparedness-plan) every account to be able to add a quantum-safe signer by the end of 2027, and wallets to
  start in 2026, with contract accounts. Orak is such an account today, on testnet, and it answers the next question too: where that second key lives.
- **Who.** People and small teams who keep more on Stellar than one laptop should control. And people who give an AI agent a small budget, and want the large payments to ring on something they hold.
- **What they do today.** A browser wallet keeps the key on the same computer that opens every web page.
- **How it could earn.** By selling the finished device. The code is open, so anybody can also put it on a common ESP32 board of their own ([parts and wiring](docs/BOARD.md)). We haven't priced one yet.
- **Where it stands.** One device and one payment of ours on testnet, no audit, no secure chip. We know of nobody outside who uses it yet.

## Get it

Stellar testnet, test money, no audit. The [release kit](https://github.com/nickthelegend/orak-stellar/releases/tag/v0.1.1) has its own checksums. Check the site image against its own digest.

| What | Where | Status |
|---|---|---|
| Put Orak on your board | Open [the installer](https://orak-stellar.vercel.app/flash) in Chrome or Edge on a computer | HW-951 with 4 MB flash. **Erases everything**, including wallets from other editions. [Parts, wiring and setup](docs/BOARD.md). Tested in Node and [Chrome](https://github.com/nickthelegend/orak-stellar/actions/runs/52842943819) against Espressif QEMU. The installer is untried on hardware |
| Chrome extension | [Download the ZIP](apps/web/public/orak/orak-extension.zip) · [Load unpacked](https://orak-stellar.vercel.app/extension) | Manual install, outside the Chrome Web Store |
| Firmware | [Merged HW-951 image](apps/web/public/orak/orak-hw-951.bin) · [SHA-256](apps/web/src/flash/image.json) | Device build for an ESP32-WROOM-32 with 3.5″ resistive touch. The payment used the colour fix in [v0.1.1](docs/RELEASE-NOTES.md). Avoid v0.1.0. The corrected colours still need a visual check |
| SDK | `npm install orak-sdk @stellar/stellar-sdk` · [orak-sdk on npm](https://www.npmjs.com/package/orak-sdk) | Reads an Orak account, asks an Orak on USB, checks both signatures. Testnet only. Its USB example is untried with the real phone |
| Browser Orak | [Try it online](https://orak-stellar.vercel.app/try) · [Wasm](apps/web/public/orak/orak.wasm) | Software. Its keys are in your browser |

The [release workflow](.github/workflows/release.yml) builds twice and compares the downloads. Manual runs upload artifacts. A `v*` tag push also publishes the kit with [notes](docs/RELEASE-NOTES.md) and SHA-256 checksums.

## A quantum computer that has your key

A large enough quantum computer could work out the private key behind an ed25519 signature, the kind Stellar accounts use today. So we played one: our own test, on testnet, with
a copy of our own key. Its signature was genuine, and [Stellar refused the payment](https://stellar.expert/explorer/testnet/tx/5da55ac8b416ece165eb131e4d3173e7d8f67475289be69f53583657b289ebd5), because the second signature was missing.

| | ed25519 | ML-DSA-65 |
|---|---|---|
| Size of a signature | 64 bytes | 3,309 bytes |
| What checks it on Stellar | `ed25519_verify` | `ml_dsa_65_verify`, since Protocol 30 |
| What the check uses of a transaction's instruction limit ([measured](spikes/GATE.md)) | | 2.8% |

An approval with both costs about 0.0018 XLM. Both keys are made from the 24 words on the Orak, and it reads the transaction's bytes itself before it signs.
The account's approvals are what is post-quantum: Stellar's own transaction envelope is still ed25519 ([what's real](#whats-real-and-whats-not)).

## Try it in 60 seconds

You need [Node 22](https://nodejs.org) and git. No keys, wallet, phone, Rust or other toolchain.

```sh
npm install -g pnpm@10
git clone https://github.com/nickthelegend/orak-stellar && cd orak-stellar
pnpm start        # installs, builds, prints http://localhost:7457; Ctrl-C stops everything
```

If npm answers `EACCES`, the folder for global packages belongs to the system, as it can with the installer from nodejs.org. Skip that line, and write
`npx -y pnpm@10` wherever this page says `pnpm`.

1. Open **http://localhost:7457/try**, press **Make my keys**, then hold **I wrote them** on the Orak. It opens your own
   account on testnet, funded by friendbot (about 15 seconds).
2. Press **Ask the Orak**. It opens and shows what it read; check the amount, and **hold** "Hold to sign" (or your keyboard's `#`). 10 XLM lands on
   testnet, about 30 seconds after you opened the page.
3. **Attack it**: steal today's key, forge the quantum-safe one, reuse an approval, swap the address, or lie to the Orak. Each one runs for
   real. Three end as failed transactions on testnet, with a link. The other two end on the Orak: one it refuses itself, and in the last you see the wrong address and reject it.
4. **Lose it**: replace the Orak from a passkey, behind a clock the old Orak can stop: a minute on an account to try it, a day or three days if you picked that when you opened it.
5. **Pick friends** there, and **Use test friends**. Then be Mia: lock the account, or say yes to a new Orak. You play all of them, alone, on testnet.

**Lose your Orak? The people you trust bring your account back.** You pick two to five people, and how many must agree. Any one of them can lock your passkey's and your agent's payments at once.
Enough of them together can bring in a new Orak, after a wait in which the old one can cancel. They never can spend, or change a setting. **But enough of them together can take the
account if you don't look during the wait.** You pick that wait when you open the account: a day, three days, or 60 seconds, which is only for trying it. The rules, and what a dishonest friend can do: [SECURITY.md](SECURITY.md#friends-who-can-bring-it-back).

Then three things for daily life:

- **A passkey for small payments.** After your first payment press **Add a passkey**, and hold once. From then on your passkey can send up to 50 XLM a
  day, and the contract refuses more. A passkey isn't post-quantum.
- **Your own phone rings.** Press **Use your phone** and scan the code: that phone makes the keys, rings when the laptop asks, and signs while you hold it. It is
  software in the phone's browser, not the hardware. Both need the internet, and a small relay of ours that can't read what it passes on.
- **Your old account moves in.** **Bring your old account** moves spendable XLM under the Orak account's rules. Other assets stay where they are, and the old key goes on working for them.

**Opening cost 0.52 test XLM on the morning of December 23, 2026, and over 1,000 the day before.** It pays for 120 days of storage, at a price that moves; you see it before
you press. On December 22, 2026 testnet held more than its storage target, and 1 KB for 30 days went from 10 to 190 XLM in hours. At 18:40 UTC the network
raised the target and it fell to 0.20. It can come back when testnet fills up again, so the app is ready for it. A plain transaction can offer 429.4967295 XLM at most, so a dearer one goes inside a fee bump
([fee-bump.ts](packages/sdk/src/fee-bump.ts)). If the faucet's first 10,000 XLM runs out, the app gets more from it, up to four times
([top-up.ts](packages/sdk/src/top-up.ts)). These helpers cover the demo's account opening and payments. [What works at which price](TESTING.md#at-500-1500-and-4000-xlm-per-kb).

**If even that isn't enough, or testnet is down**, the app still opens. `/try` says so and shows the shared demo vault: its balance when reads work, and recorded steps with explorer links for submitted transactions. The vault's keys aren't public, so nobody can sign for it there.

That Orak is the same firmware compiled to WebAssembly. It is **software, for trying it**: its keys sit in your browser, with
no hardware protecting them. The real phone has signed one payment so far (see [what's real](#whats-real-and-whats-not)).

## Proof

Horizon shows whether a transaction succeeded. Error names come from simulations and the contract. The older demos used the [earlier contract](#testnet-accounts). Code links show the current implementation.

| Claim | On testnet | Code |
|---|---|---|
| An agent pays a real service that isn't ours, Stellar's own [x402 demo](https://stellar.org/x402-demo), until the account cap stops it | paid [`4d90b536…`](https://stellar.expert/explorer/testnet/tx/4d90b536407d5ab8fef5f4e7881b851a372967fb7d5208a79438c5aeb0ce26b7) and [`ea77f80d…`](https://stellar.expert/explorer/testnet/tx/ea77f80d7cea14279a574275e2292bdc5d0897592bd943d3b184f0a13160e6d7), the third [`c858f927…`](https://stellar.expert/explorer/testnet/tx/c858f92722fba1b40d94fbc9af2d958f8c58968d88200d723ab01d2af23fc167) failed: `OverAgentCap` | [`x402.ts`](packages/agent/src/x402.ts), which leaves the allowance check to the account; [`lib.rs:509`](contracts/orak-account/src/lib.rs#L509-L521), which has |
| An Orak payment needs both signatures, ed25519 and ML-DSA-65 | [`2d5a69a5…`](https://stellar.expert/explorer/testnet/tx/2d5a69a54d7243a9a231b1a579d07453270809be80f9818c308536d359d5bef7) landed | [`lib.rs:415`](contracts/orak-account/src/lib.rs#L415-L425) |
| Today's key (ed25519), stolen, moves nothing alone | [`5da55ac8…`](https://stellar.expert/explorer/testnet/tx/5da55ac8b416ece165eb131e4d3173e7d8f67475289be69f53583657b289ebd5) failed: `PqSignatureMissing` | [`lib.rs:406`](contracts/orak-account/src/lib.rs#L406-L408) |
| A made-up post-quantum signature moves nothing | [`6d9016fb…`](https://stellar.expert/explorer/testnet/tx/6d9016fbf23034f6475f4e07d209bb44d425fbd6046e80657db2dd3fb5ff4a5b) failed | [`lib.rs:422`](contracts/orak-account/src/lib.rs#L422) |
| An approval for one payment can't be used for another | [`5057bbbb…`](https://stellar.expert/explorer/testnet/tx/5057bbbb24f9578ac176130e1c23bbc01bd96b1fc0ca4f3370472d1e4add0c12) failed | [`lib.rs:415`](contracts/orak-account/src/lib.rs#L415-L425): both signatures cover the exact payment |
| The Orak refuses a destination that differs from the address supplied for review | no transaction, by design: [the screen](demos/shots/9-browser-wont-sign.png) | [`oa.c:531`](firmware/orak_stellar/src/app/oa.c#L531-L549), [refusal](firmware/orak_stellar/src/app/oa.c#L750) |
| A lost Orak is replaced, and the old one stops working | swap [`7bd3def3…`](https://stellar.expert/explorer/testnet/tx/7bd3def311efc17b5732ecc12d313613a07a6366c143679482fa1d051ddbc48d) landed, old Orak [`56d997dc…`](https://stellar.expert/explorer/testnet/tx/56d997dcf4939cf1af4b35294ef30c21fd88eac5526204712dc4cea82fd96537) failed | [`lib.rs:346`](contracts/orak-account/src/lib.rs#L346-L389) |
| The old Orak can stop a swap it didn't want | [`d76a5c33…`](https://stellar.expert/explorer/testnet/tx/d76a5c3315567a523fac2f0a250349cfc6e6cb683b80b5e78dba0697b3f18da6) landed | [`lib.rs:360`](contracts/orak-account/src/lib.rs#L360-L369) |
| A passkey can spend only up to a daily limit | [`878a5e90…`](https://stellar.expert/explorer/testnet/tx/878a5e90858629bbf98ce618cc057a05ad85a5df63e18eaa70cf010e3203358c) failed: `OverDailyLimit` | [`lib.rs:487`](contracts/orak-account/src/lib.rs#L486-L490) |
| An AI agent can pay only its allowlist, within caps | [`9909a31e…`](https://stellar.expert/explorer/testnet/tx/9909a31e769669a9d7047582d8224a4e689d1748afe40145b98f8cf2b6b41ea6) failed: `OverAgentCap` | [`lib.rs:509`](contracts/orak-account/src/lib.rs#L509-L521) |
| A treasury needs 2 of 3 Oraks | one: [`70bfe00b…`](https://stellar.expert/explorer/testnet/tx/70bfe00b032287f1d8e0fd544e04d81273be5f7a54cc16013d3ccd73532bb9b2) failed, two: [`f52f904a…`](https://stellar.expert/explorer/testnet/tx/f52f904a585f63d973332a3e09459e188a57945b44045d2dd0d604025777f56b) landed | [`lib.rs:411`](contracts/orak-account/src/lib.rs#L411-L413) |
| A friend can lock an account and stop passkey payments | lock [`43af2dce…`](https://stellar.expert/explorer/testnet/tx/43af2dce434e36142d6ef4a329bd1461012c7bbd4ff64cea311c3612ea5f2024) landed, 5 XLM by passkey [`dde745af…`](https://stellar.expert/explorer/testnet/tx/dde745af1026e3d17f6bf442c87171db01dc111eee62e7c1dd1ed8d3bf9231aa) failed: `Locked` | [`friends.rs:179`](contracts/orak-account/src/friends.rs#L179-L187), [`lib.rs:477`](contracts/orak-account/src/lib.rs#L477) |
| Two of three friends bring it back with a new Orak, after a wait | [`bd6cac75…`](https://stellar.expert/explorer/testnet/tx/bd6cac75fb8e2d11bada27b71b8ea4d60ff0c30af445790192c2a5d5426ac6a8) and [`9e692f2e…`](https://stellar.expert/explorer/testnet/tx/9e692f2e42e397ecfd027dbcba2cfa8a806b6cb87a00047b299fc1d523fa1868) agreed, [`0e68a696…`](https://stellar.expert/explorer/testnet/tx/0e68a696b3779de0d886d6c7e120afbb9ea5e30f56bb6b484037fe7edfa30375) finished, the new Orak paid [`7d1e37b0…`](https://stellar.expert/explorer/testnet/tx/7d1e37b0b9f4475ea038ae28d5d7bcf38228262781c6e0c8ce43a5e8dd3c697b) | [`friends.rs:191`](contracts/orak-account/src/friends.rs#L191-L230) |
| The old Orak can stop the friends too | [`9067ef3c…`](https://stellar.expert/explorer/testnet/tx/9067ef3c687957acc1d9fdbabd861d3c7798ec94b05f3766a7fbf151ed68706c) landed | [`lib.rs:360`](contracts/orak-account/src/lib.rs#L360-L369) |
| An Orak payment cost about 0.0018 XLM and declared 4.6% of the instruction limit | median of 10 landed approvals | [COSTS.md](demos/results/COSTS.md) |

The [verifier](scripts/verify.mjs) checks 63 numbered demo transactions after four [server checks](scripts/servers.mjs). The records show 49 successes and 14 failures. The separate [phone record](demos/results/phone.json), x402 and other standalone links are outside that count. Testnet history can expire.

After an update, the Orak looks for an older wallet before ESP-IDF's storage starts. Tested with 547,000 single-bit faults against ESP-IDF's own
storage code, compiled for a computer: no wallet lost ([the test](firmware/test/nvs/phones.cpp), [what it found](TESTING.md#keys-that-cant-be-read-dec-23-2026)).

| The Orak won't sign a swapped address | A stolen key, refused on chain |
|---|---|
| ![The Orak shows the attacker's address in red and offers only Reject](docs/media/clear-signing.jpg) | ![Refused on chain: the ed25519 signature is genuine, the ML-DSA-65 one is missing](docs/media/attack-refused.jpg) |
| **Your account, live from testnet** | **The first page: pick up, and the Orak in it works** |
| ![An account's balance, with the Orak folded shut beside it](docs/media/account.jpg) | ![The landing page: The post-quantum hardware wallet, with the phone ringing on a table](docs/media/landing.jpg) |

## Tests

These 682 tests count each suite once. Browser scenarios, QEMU runs, storage stress checks and the optional relay timing run are separate in [TESTING.md](TESTING.md).

| Suite | Tests | Command | What it shows |
|---|---:|---|---|
| Account | 56 | `pnpm test:contract` | Signature rules, caps, recovery and friends, and 6 on Falcon-512 |
| Firmware and SDK | 400 | `pnpm test:firmware` | Signing, review, USB, app requests and the waits |
| Word entry and keypad | 18 + 20 | `make -C firmware/test words keypad` | Recovery input and key scans, also run by `test:firmware` |
| Agent | 11 | `pnpm --filter orak-stellar-agent test` | Tool calls with scripted replies |
| Relay | 10 | `pnpm --filter orak-stellar-relay test` | Room and message limits |
| Wallet module | 18 | `pnpm --filter orak-stellar-wallet test` | Page and extension handoffs |
| Extension | 102 | `pnpm --filter orak-stellar-extension test` | Request checks, firmware agreement, the relay and the cable |
| Installer | 5 | `pnpm --filter orak-stellar-web test` | Image integrity and the erase gate |
| Android | 42 | `pnpm --filter orak-stellar-phone test:app` | Native core, pairing and signing |

Use Node 22, installed dependencies, the [host tools and submodule](#run-the-rest), zsh and the [Android toolchain](apps/phone/README.md). The combined command builds the host before running the SDK tests.

On every main push, [CI](.github/workflows/ci.yml) tests the contract, firmware, SDK, agent, relay, wallet, extension, servers and Chrome pages, including Docker. [Firmware](.github/workflows/firmware.yml) and [Android](.github/workflows/android.yml) run on matching paths. Two more are started by hand: [a clean machine that follows only this README](https://github.com/nickthelegend/orak-stellar/actions/workflows/fresh-clone.yml), and [the whole browser story on testnet](https://github.com/nickthelegend/orak-stellar/actions/workflows/testnet.yml). What they found on December 31, and what was fixed, is in [TESTING.md](TESTING.md#on-github-december-31-2026).

On every push to main, and once a week, a [security scan](.github/workflows/codeql.yml) (GitHub's CodeQL) reads our TypeScript, Python, Rust, C and C++ and the workflows. It skips tests, the code of others (ML-DSA, ed25519, fonts), the shell all our Oraks share, and the app's Kotlin. A serious finding fails it until somebody has read it and [written down why it is fine](.github/scan/reviewed.json). It is a scanner, not an audit. Its first run led us to [secrets that stayed in memory](SECURITY.md#secrets-that-stayed-in-memory-dec-31-2026).

## Built during the hackathon

Stellar Hacks: Full Orbit scores work done since December 14, 2026. The dates below follow the repository history.

**Ours, from before December 14.** Reused hardware and software:

- The phone: its case, its ESP32 board with a 3.5" touch screen, and its 12 keys
- From Orak Solana, our signer for Solana (first commit November 24): BIP39 and SHA-2, the screen's driver, the keypad's driver, and the PIN pad's layout
- The Orak shell (November 28): how every Orak looks on its screen. One fix to it was made in this event: sliding off the hold button cancels the hold

**Not ours:**

- [mldsa-native](third_party), the post-quantum signature on the phone, a pinned submodule; Southern Storm's ed25519 for Arduino
  ([src/ed25519](firmware/orak_stellar/src/ed25519)); LVGL, LovyanGFX and the ESP32 Arduino core
- For Falcon-512: Thomas Pornin's [c-fn-dsa](https://github.com/pornin/c-fn-dsa) signs ([src/fndsa](firmware/orak_stellar/src/fndsa)), Soundness Labs' [falcon-512-core](https://github.com/SoundnessLabs/stellar-pq) checks
- Stellar's soroban-sdk and stellar-sdk, the noble and scure crypto libraries, React, three.js, and the Geist, Tektur, Fustat and Nova Mono fonts
- The generated illustrations were made with ChatGPT ([docs/ART.md](docs/ART.md))

**New, for Stellar:**

| When | What |
|---|---|
| December 17 | The account contract: two signatures, daily limit, agent allowance, 2 of 3, timed key swap. The signing app on the Orak: it reads Stellar's authorization bytes and signs with ed25519 and ML-DSA-65. The SDK, the local bridge, the first web app, and the demos on testnet |
| December 18 and 19 | The web app's design, and setup steps that work from a fresh clone |
| December 22 | That firmware running in a browser, so anybody can try it. The 3D phone. The keypad as signing keys, the 24 words typed on it, and the PIN. Fee bumps and top-ups for the week storage was dear. The script for the real phone |
| December 23 | Payment links from shops (SEP-7). An agent's allowance and a 2-of-3 treasury, set up in the app. An agent that pays Stellar's x402 demo service from that allowance. An Orak on USB straight from the web page. The site rebuilt around one table, where the Orak rings and you pick up. A phone that went off during a PIN check says so. Three faults in the firmware, looked for after a review of its sister, two of them found here and fixed ([SECURITY.md](SECURITY.md#faults-found-in-our-own-firmware-dec-23-2026)) |
| December 24 to 30 | A small payment with a passkey alone. The Orak on your own phone, with its relay, and a module that lets other apps ask an Orak through Stellar Wallets Kit. Moving an old account in. A call the Orak can't show in full is refused, where before it was still offered for signing |
| December 30 and 31 | Trusted friends, the Chrome extension, the board installer, the Android app, the first payment signed on the real phone, and a wait you pick when an account opens |

## What's real, and what's not

| Part | State |
|---|---|
| Account contract: two signatures, passkey limit, agent allowance, 2 of 3, timed key swap, friends | **Real**, on testnet, 50 contract tests |
| A payment with a passkey, under the daily limit | **Real**, on testnet: 5 XLM [landed](https://stellar.expert/explorer/testnet/tx/6dcf7980c230f52c209c7037a0b9e9545e81f2b663f061844a52a8ab4fb8b909), 46 more were [refused](https://stellar.expert/explorer/testnet/tx/a68733b769dfed9458ef6ab010f17fdf612a9a96f75b8ee72e1e1d263216a318). The [Chrome run](TESTING.md#passkey-phone-old-account-other-apps-in-chrome-dec-30-2026) used a virtual WebAuthn authenticator. A real finger or phone is still untested. Demo 9 used Chrome's virtual authenticator and demos 3, 5 and 10 used software P-256 keys. A passkey isn't post-quantum, and it can start the replacement of an Orak; the old Orak can cancel that during the wait |
| Trusted friends | **Real**, on testnet, since December 30 ([demo 10](demos/results/10-friends.json)). That account waits **60 seconds, to try it**. You pick yours when you open it, and it stays: on `/try` 60 seconds comes first, with a day and three days beside it; on `/start` and in the extension, where people open an account to keep, a day comes first. The friends were test keys that the page or a script made. A friend's page also takes an Orak account of their own, which locked an account on testnet, and Freighter, tried with a stand-in and not with the extension. **Phone images from before December 30 refuse friends calls;** every release, from v0.1.0 on, has the screens, still untried on the real phone ([firmware/README.md](firmware/README.md)). Names stay in your browser; the chain has the addresses, for everybody to see. **Accounts opened before December 30 can't get friends:** their contract can't be changed. They work as before |
| The Orak in your browser | **Real firmware logic, not hardware.** The device code compiled to WebAssembly ([firmware/web](firmware/web)), with [matching Wasm in two release builds](TESTING.md#release-kit-and-installer-dec-30-2026). Its keys are in the browser's storage, so any script on the page can read the flash. The [key theft demo](apps/web/src/orak/store.ts#L843-L856) requires an unprotected browser wallet. Test money only |
| The Orak on your own phone | **Software, not hardware**: the same firmware logic in that phone's browser, with its keys in the browser's storage. What laptop and phone say to each other is sealed; the relay between them can delay or drop it, not read or change it ([SECURITY.md](SECURITY.md#the-orak-on-your-own-phone)). Tested with two Chromes on one computer, not yet with a real iPhone or Android phone |
| The Orak app for Android | **Software, on your phone,** not a hardware wallet. The firmware's own C code in an app: keys sealed by Android's Keystore, your finger or the phone's lock for each signature, and it rings while closed, without Google's push service. A signed build ran the whole round on a virtual phone with Android 15, on testnet; it hasn't been on a real one ([download](https://github.com/nickthelegend/orak-stellar/releases/tag/app-v0.1.2), [apps/phone](apps/phone), [SECURITY.md](SECURITY.md#the-orak-app-for-android)) |
| The flip phone on the site | A **render**: "Software demo" stands beside it while this browser is the Orak, "Render" while a real one in your hand signs. Its case is a 3D model of the real Orak, made from photos ([model/build.py](model/build.py)); the table it lies on is drawn from that model with Blender ([model/scene.py](model/scene.py)). What its screen shows is live: the firmware's own picture, and a finger on it goes straight to the firmware, as do `#` (hold) and `*` (back or reject). The device page turns the same model and shows a photo of the real one. The photo shows another edition's firmware ([art notes](docs/ART.md)) |
| The phone's own keypad (PCF8574 on I2C) | **Built, tested on a computer, not on the phone.** Orak Solana's keypad driver, copied byte for byte ([keypad.c](firmware/orak_stellar/src/app/keypad.c)), and the glue that turns scans into keys ([pad.c](firmware/orak_stellar/src/app/pad.c)); 20 tests scan an electrical model of the keypad, wired as Orak Solana's setup measured it on the real one |
| Recorded demos 1 to 7 | **Real firmware image in Espressif QEMU**, not the device; every record says so, and every screen but one of demo 4's |
| The physical board (HW-951: ESP32, 3.5" touch) | **Real**, since December 30: the phone made its keys, and a person held its button for one payment of 1 XLM, [`e6aaf79b…`](https://stellar.expert/explorer/testnet/tx/e6aaf79b123856a0317f2b79d7dd380ce3efe78d8124389d8fa929e808c87d09) ([record](demos/results/phone.json)). With both signatures that took the chip 351 ms. The ML-DSA-65 signature alone, 500 times on the same chip with a test key: 105 ms half the time, 562.1 ms at the 99th percentile, 870.1 ms at worst ([log](demos/results/phone-sign-500.txt)). Stack and heap of the wallet itself are not measured yet |
| A PIN on the Orak | **Real**, and optional: six digits that encrypt its keys, ten wrong tries erase them, the 24 words bring them back ([vault.c](firmware/orak_stellar/src/core/vault.c)). It slows down somebody who holds the phone. **It doesn't stop somebody who copies the chip's flash and tries every PIN on a computer**: at the speed we measured on a laptop, all million take it 8 to 10 minutes ([SECURITY.md](SECURITY.md)). Tested with the power cut at every flash write, and in Espressif QEMU; not on the phone |
| How the phone connects | **USB only**, straight from the web page in Chrome or Edge on a computer ([web-serial.ts](packages/sdk/src/web-serial.ts)), or through the local bridge. The Web Serial tests used QEMU with lost bytes and disconnects. The physical payment used the [phone script](demos/src/phone.ts#L359-L388) over USB. The page and the Chrome extension both speak Web Serial; neither has been tried with the real phone yet. No Wi-Fi and no Bluetooth in this edition |
| Restoring an Orak from its 24 words | **Typed on the Orak**, with its 12 keys or on its screen: 5.5 presses a word on average, 9 at most ([words_in.c](firmware/orak_stellar/src/app/words_in.c), [test](firmware/test/test_words_in.c#L37-L48)). They never touch the laptop: the board refuses words sent to it. Tested in the browser build and in Espressif QEMU, not on the phone. The recorded demo 5 is older and sent its test words over the line |
| A shop's payment link (SEP-7) | **Real**: open, paste or scan a `web+stellar:pay` link. For signed links, the page checks the signature against the shop's domain, and the Orak shows the address, the amount and the memo it signs. If USDC is short, an XLM swap on Soroswap takes a separate approval. Paid live on testnet; the shop's web site was a stand-in, because no real shop's was at hand. Links that need a written memo, a callback or another token are refused, with the reason |
| An agent that pays over x402 | **Real**, on testnet: it bought pages from Stellar's own x402 demo service in USDC, with its own key, from an allowance set on the browser Orak. Its key is software, by design: all it can spend is the allowance. The Orak can't know that an address belongs to stellar.org, so that name is the laptop's word |
| Claude choosing what the agent does | **Real**, run live on Dec 23 with Claude Haiku 5.5: asked to read the paid page three times, it paid twice, and the contract refused the third ([TESTING.md](TESTING.md#claude-choosing-the-calls-dec-23-and-24-2026)). It needs `ANTHROPIC_API_KEY`; without it the page says "Setup required" and offers the same tools as a script, labelled as one |
| An allowance for an agent, in the app | **Real**: the Orak shows the amounts and the address and holds once; after that the agent's key pays alone, and the contract refuses what is over the limits. Its key is in the browser. The screen takes one address; the contract could take more |
| A treasury, in the app | **A real account on testnet that needs two of three Oraks.** All three run in the one browser, so it shows the rule and not the safety of three devices ([SECURITY.md](SECURITY.md#a-treasury-any-two-of-three-oraks)) |
| Calls the Orak doesn't know | **Refused**, with the reason and the contract's whole address on its screen: a token's `approve`, a new contract, a token it doesn't know, or a second call hidden in a payment ([SECURITY.md](SECURITY.md#what-the-design-protects)) |
| An Orak in other apps | A [module for Stellar Wallets Kit](packages/wallet). **Real**, on testnet: it [paid Stellar's x402 demo](https://stellar.expert/explorer/testnet/tx/c5209bf706514b544f9e98564533aad57acbfe439ac7baae310c7a4142e066ce). It signs payments and swaps in XLM and USDC, no other call and no change to the account. Not on npm |
| Moving an old account in | **Real**, on testnet, for XLM only: the old key approves one transfer, and the page says first what moves and what stays ([`ef6af312…`](https://stellar.expert/explorer/testnet/tx/ef6af312b62ea924c237f3023e6478fb044f18fc79c04e77326b593cf88cf449)). What stays, and every other asset, is still under the old key alone. The way through Freighter was tried against a stand-in that answers Freighter's messages, not yet with the extension itself |
| Post-quantum coverage | The Orak's approvals, which every large payment needs. “Large” is what the passkey's daily limit and the agent's allowance don't cover: those, and friends with ordinary wallets, use today's signatures. So do Stellar's transaction envelope and the account that pays the fee. The contract checks signatures; it can't see which device made them, or a finger |
| The Chrome extension | [`apps/extension`](apps/extension). **Real**, on testnet: a shop was paid through it, with an approval and with a whole transaction ([TESTING.md](TESTING.md#the-chrome-extension-dec-30-2026)). A download to load by hand; it isn't in the Chrome Web Store. Since December 31 it also takes an Orak on a USB cable, in Chrome's own port list: tested with the ESP32 firmware in Espressif QEMU, not yet with the real phone. It holds no key that can spend: the Orak signs, on your phone, on the cable or in the practice window. Sites need our module to find it |
| Docker files | **Built and tested on every push**, by [GitHub's runners](https://github.com/nickthelegend/orak-stellar/actions/workflows/ci.yml): `docker compose up --build`, then every page opened in Chrome from the container. It serves the site and the browser Orak. Never deployed, and not tried with a USB Orak, which this configuration does not expose |
| Audit, mainnet | None |

## How it works

Your account is a Soroban contract. Its `__check_auth` lets a large payment out only with two signatures from the Orak over
the same authorization: ed25519 and **ML-DSA-65** (FIPS 204, verified by Protocol 30's `ml_dsa_65_verify`). The laptop can
ask, but the Orak decodes the authorization bytes itself, shows what it read, and signs only while you hold its button.

Daily life gets its own rules, all checked by the contract. They are ours, not Stellar's: a passkey for small payments under a daily limit, an AI agent with
an allowlist and caps, treasuries that need 2 of 3 Oraks, and a lost Orak replaced behind a clock, by the passkey or by friends you picked. Its 24 words bring the same keys back, on a new Orak.

### The same Orak signs with Falcon-512 too

Stellar checks ML-DSA itself, and says it will [add Falcon](https://stellar.org/blog/foundation-news/introducing-the-quantum-preparedness-plan) once that standard is final. An Orak makes a key for
each from the same 24 words. One Orak paid 25 XLM from one account twice, and a thief with its real ed25519 key alone was [refused](https://stellar.expert/explorer/testnet/tx/e9b24ce71393a70eaa079aaf73389a615a5403f81d2579a2505b8e32a87e02ab):

| One payment on testnet | ed25519 + ML-DSA-65 | ed25519 + Falcon-512 |
|---|---:|---:|
| It landed | [`0c606417…`](https://stellar.expert/explorer/testnet/tx/0c60641706c6da5932871528a92e48a2c8a946a9e6b7a84f2f11c5e823dbbd5d) | [`4b06b256…`](https://stellar.expert/explorer/testnet/tx/4b06b25672a58f0ce0cb8164a91ad63dd3a0e4e74729b140e77f6a269eece80d) |
| Post-quantum signature | 3,309 bytes | 666 bytes |
| Whole transaction | 4,408 bytes | 1,764 bytes |
| Instructions | 4.6 million | 7.8 million |
| Checked by | Stellar itself | [our contract](contracts/orak-account/src/falcon.rs) |

**Try it:** at [/try](https://orak-stellar.vercel.app/try) pick **Falcon-512 too** before you press **Make my keys**, then choose the signature for each payment. `pnpm demo:falcon` makes the payments above again.

- **ML-DSA-65 stays the default.** Falcon's final standard isn't published yet, and its keys may have to change then. The choice is made when an account opens. Every other account runs the code it always had.
- **An account that takes both is as strong as the weaker one.** Somebody who can forge either of them still needs the ed25519 key too.
- **Not on the real phone yet.** The Orak above ran in Espressif QEMU, the one at /try runs in your browser. The installer's image, the Android app and the extension sign with ML-DSA-65.

| Path | What |
|---|---|
| `contracts/orak-account` | The account contract (soroban-sdk 30), 50 tests, and 6 more with its `falcon` feature |
| `firmware/orak_stellar` | The Orak's firmware: payment review, hold to sign, both keys, 24 words |
| `firmware/web` | The same firmware logic built as WebAssembly, for the browser Orak |
| `firmware/test` | The same logic built for this computer (ASan, UBSan), for tests |
| `packages/sdk` | Talks to an Orak (USB, QEMU, host, browser), builds and checks Soroban approvals. On npm as [`orak-sdk`](https://www.npmjs.com/package/orak-sdk): `npm install orak-sdk @stellar/stellar-sdk` |
| `packages/relay` | The relay between a laptop and a phone: it queues sealed messages in memory and writes none to disk |
| `packages/wallet` | The module for Stellar Wallets Kit, for apps that want to ask an Orak |
| `packages/agent` | The agent: its tools, the loop around Claude, and x402 payments from an Orak account |
| `packages/bridge` | The local server: the web app, and an Orak on USB when you ask it to look |
| `apps/web` | The web app, and its browser tests in `e2e` |
| `apps/phone` | The Android app: Kotlin, the firmware's C code, and one page drawn on the web app's table |
| `apps/extension` | The extension for Chrome: it carries a site's question to your Orak and the answer back |
| `demos` | The testnet demos, their recorded results and the Orak's screens |
| `spikes`, `firmware-spike` | The go/no-go gate: ML-DSA on the ESP32 and in Soroban ([spikes/GATE.md](spikes/GATE.md)), and the first [Falcon-512 experiment](spikes/falcon) |

## Costs (median of landed transactions)

[Demo 8](demos/src/table.ts) uses demos 0–7 and 9. Instructions are declared budgets after simulation. Fees are amounts charged. The last two rows are separate measurements.

| Approval | Instructions | Fee |
|---|---:|---:|
| Orak (ed25519 + ML-DSA-65), a payment | 4,603,948 | 0.0018 XLM |
| Two Oraks (2 of 3) | 8,297,694 | 0.0027 XLM |
| Passkey under the daily limit | 4,393,249 | 0.0014 XLM |
| Agent within its caps | 1,979,731 | 0.0013 XLM |
| Checking one ML-DSA-65 signature | 2,772,270 | |
| Signing on the ESP32 | 351 ms for both signatures on the real phone, one payment; in Espressif QEMU 14.7 M guest instructions (p50) | |

Opening an account costs far more than using it, because it pays for 120 days of storage up front, at a price that moves: 0.52 XLM
on the morning of Dec 23 2026, over 1,100 the afternoon before, until testnet raised its storage target. A payment stayed near 0.0025 XLM. A separate fee key pays both in the browser demo.
The five demo accounts are paid until June 20, 2027 or later ([`pnpm extend:storage`](demos/src/extend-storage.ts) shows it); the real phone's own account runs out earlier.

## Run the rest

```sh
pnpm verify                  # four server checks, then the numbered demo transactions against Horizon
pnpm test:contract           # 56 contract tests
pnpm test:firmware           # 400 tests in TypeScript: 220 of the firmware's logic, 17 of the friends' codes, 31 of the line to your phone, the rest of the SDK. In C: 18 of typing the words, 20 of the keypad, the PIN's store
pnpm test:flash:qemu         # the web installer against the ESP32 ROM and firmware
pnpm test:browser:flash      # the same through /flash in Chrome, plus unsupported browsers
pnpm test:words:qemu         # the 24 words typed on the ESP32 firmware, in Espressif QEMU
pnpm test:pin:qemu set locked crash ten   # its PIN there: power cuts, and a crash whose flash is searched for the keys
pnpm test:browser            # 24 routes at 6 widths in Chrome, then their special states: 346 checks. `pnpm start` has to be running
pnpm test:browser:testnet    # the whole browser story on testnet, 4 to 5 minutes
pnpm test:browser:pass       # a passkey pays alone, up to the daily limit, and is refused over it. After `pnpm web:build`
pnpm test:browser:friends    # friends lock an account and bring it back, twice, the second time from a browser that never saw it. After `pnpm web:build`
pnpm demo:friends            # demo 10 again, on a new account. `--record` writes it down
pnpm test:browser:phone      # a second browser becomes the Orak, and signs three payments. After `pnpm web:build`
pnpm test:browser:move       # two old accounts move in, one from a stand-in for Freighter. After `pnpm web:build`
pnpm test:browser:wallet     # another app's page asks for a payment, and for an approve that comes back unsigned. After `pnpm web:build`
pnpm test:browser:falcon     # one account pays with ML-DSA-65 and with Falcon-512, and both signatures are read back from testnet. After `pnpm web:build`
pnpm test:browser:amounts    # amounts with seven decimals beside the open phone, at 8 window sizes. After `pnpm web:build`
pnpm test:link:testnet       # a shop's link in USDC, paid by an account that has only XLM
pnpm test:x402:testnet       # an agent's key pays Stellar's x402 demo until the contract refuses
pnpm test:relay:public       # the relay on its server: two seats, a third refused, 50 rooms at once
pnpm test:wallet:testnet     # the Orak itself pays it, asked through the module for Stellar Wallets Kit
pnpm test:agent:testnet      # the same with Claude choosing: needs ANTHROPIC_API_KEY, at most 8 model turns. --script: no AI, no key
```

| For | You also need |
|---|---|
| `pnpm verify` | Node, pnpm and internet access |
| `pnpm test:contract`, `pnpm build:contract` | [Rust](https://rustup.rs) with `wasm32v1-none` (1.94.0 on macOS arm64 gives the deployed Wasm's exact hash); [Stellar CLI](https://developers.stellar.org/docs/tools/cli) 30 for the build |
| `pnpm test:firmware` | make, a C/C++ compiler with ASan and UBSan, and `git submodule update --init --depth 1` for mldsa-native |
| Web app browser suites | Google Chrome, or `PLAYWRIGHT_CHROME=/path` |
| `pnpm build:wasm` | clang and wasm-ld (LLVM 20 on macOS, or Ubuntu's `clang lld`) |
| `pnpm build:firmware` | `arduino-cli`, then `arduino-cli core install esp32:esp32@3.3.10` and `arduino-cli lib install lvgl@9.2.2 LovyanGFX@1.3.0` |
| `pnpm demo:setup`, `pnpm demo`, `pnpm bridge:qemu`, `pnpm test:words:qemu`, `pnpm test:pin:qemu`, `pnpm test:flash:qemu`, `pnpm test:browser:flash` | For demo setup, build the contract first. For all of these, Espressif QEMU: `firmware/tools/get-qemu.sh`, pinned for macOS arm64 (`brew install pixman libgcrypt sdl2-compat`) and Linux x86-64; and the image: `pnpm build:firmware`, or the `esp32-images` file of a "Firmware images" run on GitHub ([firmware/README.md](firmware/README.md)) |

`pnpm phone` puts the firmware on the real board, checks it and opens its account ([docs/PHONE-DAY.md](docs/PHONE-DAY.md)); `pnpm bridge` then serves the app for it over USB. The script needs a saved backup before flashing. The demos' keys live in the gitignored `.demo/`.

**Hosting it.** `vercel.json` builds the site as static files, and that is how it is online: the browser Orak reads testnet directly without a local server. A hosted copy
has no bridge, so no Claude: its agent runs as a script. Two forwards in `vercel.json` go to Stellar's paid page and to our relay, for "Use your phone". An Orak on USB connects from the page itself, in Chrome or Edge
on a computer. `docker compose up --build` runs the app and its bridge in one container, on this computer only. It hasn't been deployed.

## The recorded demos

| # | Demo | Orak |
|---|---|---|
| 1 | Hacked laptop: the stolen key alone, then with a forged second signature, refused on chain | QEMU |
| 2 | Address swap: the Orak shows the attacker's address and won't sign | QEMU |
| 3 | Daily limit: passkey for small payments, the Orak for large | QEMU |
| 4 | Agent allowance: allowlist and caps, then it asks its human | QEMU |
| 5 | Lost Orak: restored from 24 words, or replaced under a timelock | QEMU |
| 6 | Treasury: 2 of 3 Oraks | QEMU |
| 7 | A merchant's SEP-7 request paid with the Orak | QEMU |
| 8 | Cost table: [COSTS.md](demos/results/COSTS.md) | built from the runs |
| 9 | Open, pay, attack and replace, all in Chrome | browser |
| 10 | Trusted friends: lock, bring back, cancel, bring back again | the firmware as WebAssembly, in Node |

<details>
<summary>Numbered demo transactions and separate web app examples</summary>

"Refused on chain" marks a submitted transaction recorded as failed. See the [demo records](demos/results) for the simulation results.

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
| 5 | finish_rotation right away | Fee payer (G-account) | simulation refused it before submission (`TimelockActive`) | - |
| 5 | finish_rotation after the timelock | Fee payer (G-account) | landed | [`627ebbc0c3…`](https://stellar.expert/explorer/testnet/tx/627ebbc0c33cc6ec8e889691549b14e294c29ba95b6ee5d83d4cb732605f6bec) |
| 5 | the new Orak signs 5 XLM to Alice | Orak firmware, Espressif QEMU (not the device) | landed | [`b74d213e68…`](https://stellar.expert/explorer/testnet/tx/b74d213e685c2e8e8b9bc46f94ee3528f35d24381f8410009c43fc7922b6c592) |
| 5 | the replaced Orak's signature is refused | Orak firmware, Espressif QEMU (not the device) | **refused on chain** | [`58ff5e812d…`](https://stellar.expert/explorer/testnet/tx/58ff5e812d9dcfb19f94dde5fba33a6d70e1508f2c44d2a301087e3a25dab81b) |
| 6 | one Orak (T1) approves 100 XLM to Alice | Orak firmware, Espressif QEMU (not the device) | **refused on chain** | [`70bfe00b03…`](https://stellar.expert/explorer/testnet/tx/70bfe00b032287f1d8e0fd544e04d81273be5f7a54cc16013d3ccd73532bb9b2) |
| 6 | T1 and T3 approve the same payment (two virtual Oraks, two QEMU processes) | Orak firmware, Espressif QEMU (not the device) | landed | [`f52f904a58…`](https://stellar.expert/explorer/testnet/tx/f52f904a585f63d973332a3e09459e188a57945b44045d2dd0d604025777f56b) |
| 7 | pay the merchant's SEP-7 request: 7.5 XLM, "Order 1042: two coffees" | Orak firmware, Espressif QEMU (not the device) | landed | [`c4ef739bdf…`](https://stellar.expert/explorer/testnet/tx/c4ef739bdf80eef738337c08713c48959a18559a6c34f0746b7aa82f72c3299c) |
| 9 | Opened your account, with this Orak as its only signer | Fee payer (G-account) | landed | [`64b3b3a45e…`](https://stellar.expert/explorer/testnet/tx/64b3b3a45e6993b4e5a9df1f5cf657b40437eb60fb451b8766beb9e6282f2d2b) |
| 9 | friendbot funds it with 10,000 test XLM | Friendbot (G-account) | landed | [`a4bb0a7d86…`](https://stellar.expert/explorer/testnet/tx/a4bb0a7d86b5782f9b1de1e37c86b75f755b1087904c00d220ad76236c2e10f6) |
| 9 | Send 25 XLM to Alice | Orak Stellar firmware in a browser (WebAssembly, not the device) | landed | [`2d5a69a54d…`](https://stellar.expert/explorer/testnet/tx/2d5a69a54d7243a9a231b1a579d07453270809be80f9818c308536d359d5bef7) |
| 9 | Malware swaps Alice's address for its own | Orak Stellar firmware in a browser (WebAssembly, not the device) | refused on the Orak (no tx) | - |
| 9 | The attacker signs 5,000 XLM with your real ed25519 key | Attacker script (this page) | **refused on chain** | [`5da55ac8b4…`](https://stellar.expert/explorer/testnet/tx/5da55ac8b416ece165eb131e4d3173e7d8f67475289be69f53583657b289ebd5) |
| 9 | The attacker adds a made-up ML-DSA-65 signature | Attacker script (this page) | **refused on chain** | [`6d9016fbf2…`](https://stellar.expert/explorer/testnet/tx/6d9016fbf23034f6475f4e07d209bb44d425fbd6046e80657db2dd3fb5ff4a5b) |
| 9 | The attacker reuses your last approval for 5,000 XLM | Attacker script (this page) | **refused on chain** | [`5057bbbb24…`](https://stellar.expert/explorer/testnet/tx/5057bbbb24f9578ac176130e1c23bbc01bd96b1fc0ca4f3370472d1e4add0c12) |
| 9 | Malware pays itself and tells the Orak so | Orak Stellar firmware in a browser (WebAssembly, not the device) | refused on the Orak (no tx) | - |
| 9 | Set a recovery passkey | Orak Stellar firmware in a browser (WebAssembly, not the device) | landed | [`89a8e36d3c…`](https://stellar.expert/explorer/testnet/tx/89a8e36d3ccb621efeceada98c4e1e56f7d0ecce7d50349a3a9a74caab4ed908) |
| 9 | Ask for the key swap, with the passkey | Passkey (WebAuthn, Chrome virtual authenticator) | landed | [`8b3ea3f390…`](https://stellar.expert/explorer/testnet/tx/8b3ea3f390c9c180eac1f3a2d86cdccb7a7c72f89e9d0f222e12ade6a1ef6d00) |
| 9 | Cancel the key swap | Orak Stellar firmware in a browser (WebAssembly, not the device) | landed | [`d76a5c3315…`](https://stellar.expert/explorer/testnet/tx/d76a5c3315567a523fac2f0a250349cfc6e6cb683b80b5e78dba0697b3f18da6) |
| 9 | Ask for the key swap, with the passkey | Passkey (WebAuthn, Chrome virtual authenticator) | landed | [`948c98e43c…`](https://stellar.expert/explorer/testnet/tx/948c98e43c979b2a8e644cceb9295ee93d9269407b3c0a1518af4e7835d589e8) |
| 9 | The new Orak took the old one's place | Fee payer (G-account) | landed | [`7bd3def311…`](https://stellar.expert/explorer/testnet/tx/7bd3def311efc17b5732ecc12d313613a07a6366c143679482fa1d051ddbc48d) |
| 9 | The old Orak tries to send 5 XLM | Orak Stellar firmware in a browser (WebAssembly, not the device), the replaced one | **refused on chain** | [`56d997dcf4…`](https://stellar.expert/explorer/testnet/tx/56d997dcf4939cf1af4b35294ef30c21fd88eac5526204712dc4cea82fd96537) |
| 9 | Send 5 XLM to Alice | Orak Stellar firmware in a browser (WebAssembly, not the device) | landed | [`694a2543d5…`](https://stellar.expert/explorer/testnet/tx/694a2543d56ce04e7626d303a4085ff8950eabd869ab0b5e37249f7588110d35) |
| 9 | Send 10 XLM to Alice | Orak Stellar firmware in a browser (WebAssembly, not the device) | landed | [`b62fbee452…`](https://stellar.expert/explorer/testnet/tx/b62fbee452fe51c415a91bae366d88f5780532c46a6b5d07f4e8539a2fe788ff) |
| 10 | Upload the account contract with friends (sha256 2584ffcb6a63e939…) | Fee payer (G-account) | landed | [`55346b6d60…`](https://stellar.expert/explorer/testnet/tx/55346b6d604ef72a2ba3225e159c9834f839f4e8386808adec11929b6320e4c6) |
| 10 | Open an account with one Orak and a wait of 60 seconds | Fee payer (G-account) | landed | [`fa3ba157bd…`](https://stellar.expert/explorer/testnet/tx/fa3ba157bddc1401e0212adf83183ab6397a9fe1f6635bbe9c8aa570c935396d) |
| 10 | Set a passkey: 50 XLM a day | Orak Stellar firmware as WebAssembly (not the device) | landed | [`0e529fb590…`](https://stellar.expert/explorer/testnet/tx/0e529fb5901f65001f22b07d8c7e2ea66ac0af38672e44b28368f479f25a93a9) |
| 10 | Set three friends, any two of them may bring it back | Orak Stellar firmware as WebAssembly (not the device) | landed | [`cb4f98d9ef…`](https://stellar.expert/explorer/testnet/tx/cb4f98d9efcde33d09871a3422be327a3499251f55e4611cc0f959f41d6a8480) |
| 10 | The passkey pays 5 XLM | Software P-256 passkey, in WebAuthn's format | landed | [`553b394205…`](https://stellar.expert/explorer/testnet/tx/553b394205aaf70ba748b8fb4471e75723e938b4062a3516e1612944717769ce) |
| 10 | Somebody who isn't a friend tries to lock it | A stranger's Stellar key (a test key of this script) | refused in the simulation (no tx) | - |
| 10 | Mia locks the account | A friend's own Stellar key (a test key of this script) | landed | [`43af2dce43…`](https://stellar.expert/explorer/testnet/tx/43af2dce434e36142d6ef4a329bd1461012c7bbd4ff64cea311c3612ea5f2024) |
| 10 | The passkey tries 5 XLM while it is locked | Software P-256 passkey, in WebAuthn's format | **refused on chain** | [`dde745af10…`](https://stellar.expert/explorer/testnet/tx/dde745af1026e3d17f6bf442c87171db01dc111eee62e7c1dd1ed8d3bf9231aa) |
| 10 | The Orak pays 25 XLM all the same | Orak Stellar firmware as WebAssembly (not the device) | landed | [`ec3a990607…`](https://stellar.expert/explorer/testnet/tx/ec3a990607969c3ad17ecd7541bba74b2b255cec46d6c392a6aba2b97a59b02c) |
| 10 | Mia asks to bring it back with a new Orak | A friend's own Stellar key (a test key of this script) | landed | [`7e168aa1bc…`](https://stellar.expert/explorer/testnet/tx/7e168aa1bc8682e5448cdf79df0e9b735b44ad7ea29e7f9b861f23d7ae85a32c) |
| 10 | Mia asks twice | A friend's own Stellar key (a test key of this script) | refused in the simulation (no tx) | - |
| 10 | Sam agrees, and the wait begins | A friend's own Stellar key (a test key of this script) | landed | [`486bfd519a…`](https://stellar.expert/explorer/testnet/tx/486bfd519a748b4e3a075187c6e8ec81ef63fdd04a126d5b9de21e4508aaad95) |
| 10 | The old Orak cancels it | Orak Stellar firmware as WebAssembly (not the device) | landed | [`9067ef3c68…`](https://stellar.expert/explorer/testnet/tx/9067ef3c687957acc1d9fdbabd861d3c7798ec94b05f3766a7fbf151ed68706c) |
| 10 | Dad uses the round that was cancelled | A friend's own Stellar key (a test key of this script) | refused in the simulation (no tx) | - |
| 10 | Dad asks again | A friend's own Stellar key (a test key of this script) | landed | [`bd6cac75fb…`](https://stellar.expert/explorer/testnet/tx/bd6cac75fb8e2d11bada27b71b8ea4d60ff0c30af445790192c2a5d5426ac6a8) |
| 10 | Mia agrees again, and the wait begins | A friend's own Stellar key (a test key of this script) | landed | [`9e692f2e42…`](https://stellar.expert/explorer/testnet/tx/9e692f2e42e397ecfd027dbcba2cfa8a806b6cb87a00047b299fc1d523fa1868) |
| 10 | Somebody tries to finish at once | Fee payer (G-account) | refused in the simulation (no tx) | - |
| 10 | After 60 seconds the new Orak is in; anybody may finish it | Fee payer (G-account) | landed | [`0e68a696b3…`](https://stellar.expert/explorer/testnet/tx/0e68a696b3779de0d886d6c7e120afbb9ea5e30f56bb6b484037fe7edfa30375) |
| 10 | The old Orak tries 5 XLM | Orak Stellar firmware as WebAssembly (not the device) | **refused on chain** | [`d946325f28…`](https://stellar.expert/explorer/testnet/tx/d946325f28c6acca5dc22607685398c907a6a7e2b2c415ac79264dc4c8320ce8) |
| 10 | The new Orak unlocks the account | Orak Stellar firmware as WebAssembly (not the device) | landed | [`848bca0d59…`](https://stellar.expert/explorer/testnet/tx/848bca0d591f8ff0e45ae99ed646a634b065fd89071c272a54a82fcf879a6b86) |
| 10 | The new Orak pays 5 XLM | Orak Stellar firmware as WebAssembly (not the device) | landed | [`7d1e37b0b9…`](https://stellar.expert/explorer/testnet/tx/7d1e37b0b9f4475ea038ae28d5d7bcf38228262781c6e0c8ce43a5e8dd3c697b) |
| 10 | The passkey pays 5 XLM again | Software P-256 passkey, in WebAuthn's format | landed | [`40703b2dec…`](https://stellar.expert/explorer/testnet/tx/40703b2dec0601a2b5f429aa92dd9182f9b1d4df1c9e38ba00356e9cace1b0ac) |

Through the web app (`pnpm bridge:qemu`, Playwright filling Send and holding the button; the hold is injected into
the QEMU Orak as a finger): 1.5 XLM to Alice [`9ea9f6e3…`](https://stellar.expert/explorer/testnet/tx/9ea9f6e3ba8ab86b30f8ad68c45b88106dd1f344eda0987af8bf40ee1991e7bb)
and [`23b5202c…`](https://stellar.expert/explorer/testnet/tx/23b5202c4b924bc3c4281a33eabca4f278d7342c939d27f362532884c8f4752d),
both signed by the Orak firmware in Espressif QEMU (not the device). Without `--qemu` and without a USB Orak the bridge
answered `409 Plug in your Orak`.

</details>

### Testnet accounts

| On testnet | Address |
|---|---|
| Personal vault (50 XLM a day by passkey, 120 s timelock) | [`CDJF7OEF…DEPBG`](https://stellar.expert/explorer/testnet/contract/CDJF7OEFJEEGAOO5GI4VXJAJYSRYR7WAHVK57TFTUGTOQBH6HWODEPBG) |
| Treasury (2 of 3 Oraks) | [`CBSKEKYR…YPPRXS7EN`](https://stellar.expert/explorer/testnet/contract/CBSKEKYREASNBQ4XDEZTVNPQTWQX6S4EIHSRCSEVE7VDYCVYPPRXS7EN) |
| Key swap test account (demo 5) | [`CB7Y5JCO…CB6D564Q`](https://stellar.expert/explorer/testnet/contract/CB7Y5JCOQP2NQWF4ICLEEL42NWT4XEGIKX4CNI7GQWO7C4VNCB6D564Q) |
| Friends' account (demo 10; any 2 of 3, 60 s wait) | [`CD7RUOW7…N5CWVV`](https://stellar.expert/explorer/testnet/contract/CD7RUOW7KQH7EKLALTAQUDWZBPBZCE67FYEZPVVA4BF362PQM5N5CWVV) |
| Browser account (demo 9) | [`CAEVNKE5…DVB4A`](https://stellar.expert/explorer/testnet/contract/CAEVNKE527EBJXDVLT75RAVTCYIDBIRHVLHZU5VY4YNCV43X3PLDVB4A) |
| [Physical board](demos/results/phone.json) | [`CCTN4GW6…ULS3BA`](https://stellar.expert/explorer/testnet/contract/CCTN4GW6A76MZNE4JRX3PREOOZN3ALARKHEX4SJ4YYLBOKPX2TULS3BA) |
| Account Wasm, with friends | 27,251 bytes, sha256 `2584ffcb…0d4c0bbc`; `pnpm build:contract` gives the same file on macOS arm64 with Rust 1.94.0. Used by demo 10, the real phone's account and every new account since December 30 |
| Account Wasm, before that | 20,646 bytes, sha256 `09e85ed0…3fd0967c`; the same command gives it on commit `f1afe33` (on Linux: the same size, another hash). Demos 1 to 7 and 9 |

A first treasury (`CDQ4K7XH…OOTJY`) was retired: in those runs Espressif QEMU lost the ESP32's storage on restart, so its virtual Oraks came
back with new keys. They were then restored from their backup cards on every boot.

More: [JUDGES.md](JUDGES.md), [TESTING.md](TESTING.md), [SECURITY.md](SECURITY.md),
[HACKATHON_SUBMISSION_FORM.md](HACKATHON_SUBMISSION_FORM.md).

## Art

The illustrations were generated with ChatGPT, the phone is a 3D render, and one photo shows the real one ([docs/ART.md](docs/ART.md)). The device screens are the
firmware's own pixels.

## License

MIT, Copyright (c) 2026 Nivesh Gajengi. mldsa-native (third_party) keeps its own licence.

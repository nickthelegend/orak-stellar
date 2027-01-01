# Testing

The [682 tests](README.md#tests) count the contract, SDK, word entry, keypad, agent, relay, wallet, extension, installer and Android unit suites once each. Rows below also include subsets, historical runs, integration scenarios and individual stress checks. Do not add those again.

| Suite | Command | Count | Runs against |
|---|---|---:|---|
| Account contract | `pnpm test:contract` | 56 passed (Jan 1): 50, 24 of them on [friends](#trusted-friends-dec-30-2026), and 6 on [Falcon-512](#falcon-512-jan-1-2027); the same 50 pass in that build too | soroban-sdk 30 test host (native), real ML-DSA-65 / ed25519 / P-256 host functions |
| Firmware logic + SDK | `pnpm test:firmware` | 400 passed (Jan 1) | 12 on [Falcon-512](#falcon-512-jan-1-2027), 161 on the firmware's C/C++ (oa.c, words_in.c, stellar.c, keys.c, bip39.c, ui.c, ed25519, mldsa-native), 42 of them on what [friends](#trusted-friends-dec-30-2026) ask of an Orak; 17 on the new Orak's code and the friends' own transactions; 24 on its PIN, 16 on [what can end a hold](#holds-dec-23-2026) and 7 on keys that can't be read, as a native build with ASan/UBSan and as the browser's WebAssembly (the holds in the browser's only); 8 on what an install writes to a phone in use; 14 on the page's own USB connection; 32 on payment links (SEP-7: the standard's own example, and every way a link can be wrong); 20 on the network fee, top-ups and storage prices (real XDR, no chain); 31 on the line to your own phone, 25 on what another app may ask, 12 on an old account moving in, 5 on the daily limit, 5 on a busy server and 11 on the waits a new account can have. One more, ten minutes in real time, only runs when asked |
| The PIN's store | `make -C firmware/test vault` (part of `pnpm test:firmware`) | 1,116,697 checks passed | vault.c on a model of the flash chip, with the power cut at every single write and erase ([below](#the-pin-dec-22-2026)), and with damaged records and unreadable parts |
| Is there an older wallet? | `make -C firmware/test settings` (part of `pnpm test:firmware`) | 309,940 checks passed | settings.c on a page that ESP-IDF's own NVS wrote, with each of its 1,536 bits wrong in turn, and with pages that can't be read ([below](#keys-that-cant-be-read-dec-23-2026)) |
| The same against ESP-IDF's NVS | `firmware/test/nvs/run.sh`, by hand: it fetches Espressif's source | PASS, 3,000 phones and 35,040 updates | settings.c and vault.c beside ESP-IDF 5.5.4's own NVS, compiled for this computer: random use, power cuts, one wrong bit 547,000 times, and the whole update with the plug pulled at any step |
| The phone's keypad | `make -C firmware/test keypad` (part of `pnpm test:firmware`) | 20 passed | the board's own scan, map and debounce code, on an electrical model of the 3x4 matrix behind its PCF8574; not the real keypad |
| Typing the 24 words | `make -C firmware/test words` (part of `pnpm test:firmware`) | 18 passed | the word entry alone, in C with ASan/UBSan: which words fit which keys, taking back, the 24th word, the list of words that don't add up, wiping |
| The same on the ESP32 firmware | `pnpm test:words:qemu` | 7 checks passed (Dec 30) | the real firmware image in Espressif QEMU, each press as the two wires a keypad key joins; not the phone |
| What stays in memory | `make -C firmware/test leftovers` (part of `pnpm test:firmware`) | 5 of 5 jobs leave nothing (Dec 31) | the Android app's C core with its compiler settings, on this computer: each job runs on a stack of its own, and then that stack and the memory it gave back are searched for 8 bytes in a row of the words, the seed or the keys. On the code before the fix 4 of the 5 fail ([why](SECURITY.md#secrets-that-stayed-in-memory-dec-31-2026)). Not the ESP32's own memory |
| A phone that runs Orak for X Layer, there and back | `pnpm test:phone:qemu` | 10 checks passed (Dec 24) | `pnpm phone save`, `flash` and `back` as typed, with the real esptool, on a made-up phone in the ESP32's boot loader in Espressif QEMU, through a cable that loses bytes; not the phone |
| Reading and writing through a bad cable | `pnpm test:cable:qemu` | 4 checks passed (Dec 24) | the same boot loader, and a cable that loses a byte in every 170,000 |
| Installer and device download | `pnpm --filter orak-stellar-web test` | 5 passed (Dec 30) | The pinned production binary, its storage, checksum and size, and the read gate |
| Installer against the ESP32 ROM | `pnpm test:flash:qemu` | 6 passed (Dec 30) | Node with the page's installer and Espressif QEMU. Wrong chip ID, bad SHA-256, wallet, interrupted write, wrong MD5 after writing the HW-951 download, and a successful QEMU install with reboot and hello |
| Installer in Chrome | `pnpm test:browser:flash` | [Passed in CI](https://github.com/nickthelegend/orak-stellar/actions/runs/52842943819) | A separate site build pins the QEMU image. Same six cases through the UI plus unavailable Web Serial at 390 px |
| The web page's own USB connection | `pnpm test:serial:qemu` | 12 checks passed (Dec 30) | the page's Web Serial code against the ESP32 firmware in Espressif QEMU, not the phone: a whole approval with both signatures verified, a lying laptop, a byte lost each way, the cable pulled in the middle of a question, and plugged in again |
| The PIN on the ESP32 firmware | `pnpm test:pin:qemu` | 44 checks passed; on Dec 30 the 20 of `set locked crash ten` again | the real firmware image in Espressif QEMU, its 4 MB of flash searched after each step; not the phone |
| Pages in Chrome with `/flash` | `pnpm test:browser` | [Passed in CI](https://github.com/nickthelegend/orak-stellar/actions/workflows/ci.yml) | [24 routes](apps/web/e2e/pages.mjs#L44) at six widths plus special states. 346 checks: the 327 below, six more of the pages, two hosted, two offline, and nine of [the wait](#the-wait-before-a-new-orak-is-in-dec-31-2026). |
| Pages in Chrome before adding `/flash` | `pnpm test:browser` | 327 passed (Dec 30): 138 page checks, 25 for the first call, 36 for presses that come early, late or in between, 52 as a copy hosted elsewhere, 10 without WebGL, 50 with testnet cut off or a page that can't be loaded (two of them look at every painted frame of `/app/agent` on a slowed computer: no late line lies on the phone), 8 for dear testnets and the shared vault, 2 for the recorded approvals, 2 for the 24 words, 2 for the PIN, 2 for payment links | the built app from `pnpm start`: 23 routes at 1440, 1280, 1180, 1000, 768 and 390 px; no overflow, console errors or controls under 44 px, one h1 each (the keys drawn on the phone itself can be 38 px high in windows over 820 px wide; the computer's own keys work too). Then the flip phone: a hold on its screen, `#` on its keypad and on the computer's keyboard, `*` to reject, letting go early, folding shut, and the same without WebGL. The hosted copy is the built site served by `vercel.json`: no page asks for the bridge, every link leads somewhere, and nothing on the page asks for 24 words. Then with testnet out of reach or taking no writes (below) |
| A shop's payment link | `pnpm test:link:testnet` | PASS (Dec 22): a swap and a payment, [both linked below](#a-shops-payment-link-dec-22-2026) | live testnet and Soroswap; the Orak is the browser build; the shop's web site is a stand-in |
| An agent paying over x402 | `pnpm test:x402:testnet` | PASS (Dec 22): two payments taken, the third refused by the contract, [all linked below](#an-agent-that-pays-over-x402-dec-22-2026) | live testnet and Stellar's own x402 demo service; the Orak is the browser build; no AI |
| An Orak behind Stellar Wallets Kit | `pnpm --filter orak-stellar-wallet test`, and `packages/sdk/test/asked.test.ts` | 18 wallet tests ([10 page](packages/wallet/test/wallet.test.ts) and [8 extension](packages/wallet/test/extension.test.ts)), plus 25 SDK cases already counted above | a window that plays the browser: whom the module listens to, whom it tells, the Orak's reasons word for word; Stellar's SDK taking a contract account's answer; and that no app can ask for a change to the account, or for money from another one |
| The same module paying | `pnpm test:wallet:testnet` | PASS (Dec 24): Stellar's x402 demo paid in USDC, a tip in XLM through the public facilitator, and a payment out of somebody else's account refused, [linked below](#an-orak-behind-stellar-wallets-kit-dec-24-2026) | live testnet, the service of the Stellar Development Foundation, the facilitator at x402.org, the browser Orak. The window is played by the script |
| The Chrome extension, without a browser | `pnpm --filter orak-stellar-extension test` | 102 passed (Dec 31) | who may ask and how each ask ends, what it reads and refuses, compared with the firmware's own reading; its line over the real relay, and over a stand-in for the browser's serial port, to the browser Orak; the manifest |
| Everything it must refuse | `pnpm --filter orak-stellar-extension test:browser` | 31 checks passed (Dec 30) | the packed extension in Chrome for Testing, an account on testnet, a relay on this computer that gets cut off |
| A shop paid through it | `pnpm --filter orak-stellar-extension test:testnet`, and again with `phone` | PASS (Dec 30): four payments, [linked below](#the-chrome-extension-dec-30-2026) | the same package, live testnet, the relay on its server; the site's built copy; a second browser stands in for the phone |
| The extension with an Orak on a cable | `pnpm --filter orak-stellar-extension test:cable` | 11 checks passed (Dec 31) | the packed extension in Chrome for Testing, the ESP32 firmware in Espressif QEMU (not the phone), live testnet: [two payments](#an-orak-on-a-cable-dec-31-2026), a pulled cable, a Reject |
| The Orak on your own phone: the channel | `packages/sdk/test/ring.test.ts` (part of `pnpm test:firmware`) | 31 passed (Dec 30) | the real relay in between, and the browser Orak behind it: a second laptop, reloads on either side, old messages played back, changed and swapped ones, a second phone, a phone that goes away |
| The relay | `pnpm --filter orak-stellar-relay test` | 10 passed (Dec 30) | the relay as it runs on the server, on this computer: its sizes, times and what it does when it is full |
| A small payment with a passkey | `pnpm test:browser:pass` | PASS (Dec 30), [linked below](#passkey-phone-old-account-other-apps-in-chrome-dec-30-2026) | live testnet, in Chrome with its virtual authenticator; not a real finger |
| Your own phone as the Orak | `pnpm test:browser:phone`, and `… phone local` | PASS (Dec 30): three payments each, [linked below](#passkey-phone-old-account-other-apps-in-chrome-dec-30-2026) | live testnet, two Chromes that share nothing but the code on the laptop's screen, and the real relay on this computer. `local` has the laptop on `pnpm start`'s server. Not a real iPhone or Android phone |
| The Orak app for Android: its core | `pnpm --filter orak-stellar-phone test:app` | 42 passed (Dec 31) | on this computer: the firmware's C code as the app calls it, the sealed channel, and a laptop through the real relay |
| The Orak app for Android: its screens | `pnpm --filter orak-stellar-phone test:screens` | 175 screens, 0 wrong (Dec 31) | in Chrome at 360, 393 and 430 dp and three sizes of text: words counted, nothing cut off, no key under 48 dp |
| The Orak app for Android: the whole round | `pnpm --filter orak-stellar-phone round <signed.apk>` | 33 checks passed (Dec 30, and 0.1.1 and 0.1.2 on Dec 31), [linked below](#the-orak-app-on-a-virtual-phone-dec-30-2026) | the signed build on a virtual phone with Android 15, live testnet, the relay on its server. Not a real phone or finger |
| The website and the app together | `pnpm --filter orak-stellar-phone page <signed.apk>` | PASS (Dec 31, app 0.1.2): a payment typed on the page [landed](https://stellar.expert/explorer/testnet/tx/97b242d2321326016ed1c2f1b340664e1c4859b114991a4dedb9efdaefd66d4b), the next one was rejected in the app and never sent | the built page on `pnpm start`'s server in Chrome, its code read off a picture of the screen, the signed app on a virtual phone, live testnet |
| A newer app over an older one | `pnpm --filter orak-stellar-phone over <old.apk> <new.apk>` | PASS (Dec 31, 0.1.2 over 0.1.1): the same keys, and both signatures still genuine | the two signed builds on a virtual phone with Android 15, a script for a laptop, the relay on its server; nothing is sent to Stellar |
| An old account moves in, on the page | `pnpm test:browser:move` | PASS (Dec 30): a sample and an account from a wallet, [linked below](#passkey-phone-old-account-other-apps-in-chrome-dec-30-2026) | live testnet, in Chrome; Freighter is a stand-in that answers its messages |
| Another app asks for an Orak | `pnpm test:browser:wallet` | PASS (Dec 30): one payment, and an `approve` that came back unsigned, [linked below](#passkey-phone-old-account-other-apps-in-chrome-dec-30-2026) | live testnet, in Chrome, on an address of its own; the app is the test's, and it uses the module without the kit around it |
| Trusted friends, on the pages | `pnpm test:browser:friends` | PASS (Dec 30): locked, cancelled, brought back twice, [linked below](#trusted-friends-dec-30-2026) | live testnet, in Chrome, two browsers that share nothing; the friends are test keys, a stand-in for a wallet, and a browser Orak |
| Long amounts | `pnpm test:browser:amounts` | PASS (Dec 30): 8 window sizes | live testnet, in Chrome: seven decimals beside the open phone, in a payment, a swap, a treasury and a move |
| What an old account can give away | `packages/sdk/test/move.test.ts` | 12 passed (Dec 30) | made-up ledger entries and transactions, no network: reserves, sponsored entries, XLM on offer, two keys, and a wallet that hands back something else |
| Old accounts moving in | `pnpm test:move:testnet` | PASS (Dec 24): two moved in, five cases stopped, [linked below](#old-accounts-moving-in-dec-24-2026) | live testnet; the old keys are the script's own, the Orak is the browser build. No browser and no Freighter |
| The relay on its server | `pnpm test:relay:public` | PASS (Dec 24) | from outside, with the page's own channel: two find each other, a third is turned away, then 50 rooms at once with a message each (129 ms on average). 33 MB of memory in use, of 128 |
| The same tools, as a script | `pnpm test:agent:testnet --script` | PASS (Dec 22) | the same, through the tools Claude gets |
| The same, with Claude choosing | `pnpm test:agent:testnet` | PASS (Dec 23): two pages paid for, the third refused by the contract, [all linked below](#claude-choosing-the-calls-dec-23-and-24-2026) | live testnet, Stellar's own x402 demo service, and Claude Haiku 5.5. Needs `ANTHROPIC_API_KEY`; without it: "Setup required" |
| The loop around Claude | `pnpm --filter orak-stellar-agent test` | 11 passed | answers written by hand in the API's format, which are not Claude; opening pages goes over real HTTP to a local server. Nothing is paid |
| An allowance and a treasury in the app | `pnpm test:browser:shared` | PASS (Dec 30): 9 landed, 2 refused on chain, 1 stopped on the Orak. An earlier run, [each transaction linked below](#an-allowance-and-a-treasury-in-the-app-dec-23-2026) | live testnet, in Chrome; the Oraks are the browser build |
| Browser story on testnet (demo 9) | `pnpm test:browser:testnet` | PASS in two halves: payments and attacks, 8 transactions, 3 of them refused on chain, 2 more attacks stopped on the Orak, first payment 27 s after the page opened; the lost Orak, 9 transactions, 1 of them refused on chain. Recorded run: 14 transactions (Dec 22). On Dec 30: 15 transactions, 4 of them refused. On `da4ad36` (Dec 22): 15 transactions, [each linked below](#the-browser-story-transaction-by-transaction-dec-22-2026) | live testnet from an empty browser; each hash checked on Horizon |
| The same on a phone page | `pnpm test:browser:testnet --phone` | PASS (Dec 30): 15 transactions, 4 of them refused on chain; 38 steps and sizes, and nothing on top of anything | the whole story at 390 x 844: every step of Send, Attack it and Lose it. Each step that waits for a person is also looked at in 360 x 740 and in 390 x 664, a phone with the browser's own bar. No words or buttons may lie on the Orak, on its label or on each other, and the clock's Cancel button and the old/new switch must be in view without scrolling |
| Testnet demos 1-7 | `pnpm demo` | 7 of 7 PASS (Dec 17), 25 transactions plus 6 in demo 0 setup | Stellar testnet RPC + Horizon; Orak signatures from the firmware in Espressif QEMU |
| Trusted friends on testnet (demo 10) | `pnpm demo:friends` | PASS (Dec 30): 18 transactions, 2 of them refused on chain, 4 more refused before they were sent. [Full record](demos/results/10-friends.json) and [summary](#trusted-friends-dec-30-2026) | live testnet; the Oraks are the firmware as WebAssembly, the friends are test keys |
| Numbered demos vs Horizon | `pnpm verify` | 63 of 63 match: 49 landed, 14 refused on purpose | [Verification scope](scripts/verify.mjs) excludes the cost summary, phone record and standalone examples. Live history can expire |
| Bridge modes and web dev server | `pnpm test:servers`, also the first part of `pnpm verify` | 4 of 4 | the bridge as `pnpm start`, `pnpm bridge` and `pnpm bridge --qemu` run it, skipping USB discovery, and the web app's dev server; no key, no Orak, nothing sent |
| Web app with the QEMU Orak | `pnpm bridge:qemu`, driven by Playwright (Dec 17 and 19) | 3 sends landed, for example `9ea9f6e3…` | testnet, Orak firmware in Espressif QEMU |

**Which code the numbers are from.** The following historical runs used clean clones on December 23 and 24, 2026. The contract, the firmware's
logic, the SDK, the agent, `pnpm verify` and the build of the ESP32 images ran on `03e8f51`, and the suites in the emulator a few hours earlier on the same firmware (`875998c`); after it only the web app, its tests, its pictures and these documents changed
(`git diff --stat 03e8f51 92a8caa -- . ':!apps/web' ':!model' ':!*.md' ':!docs/media'` prints nothing). The first pages, the first call,
a copy hosted elsewhere, no WebGL, the PIN, the approvals and the payment links ran on `92a8caa`, the last app change in that comparison; the other page checks, the allowance and the treasury on
`f7a3b1b`; the payments on `0495b0f`; both stories at phone width and the agent's page on `ff74409`; the lost Orak at 1440 px on `116d7ce`. In between, a label waits for its room, a memo stands
beside the phone the way the phone shows it, balances have four decimals at most, and the light on the table fades more slowly. A result
with a date is from that day's code; where it matters, the text names the commit.

**December 30** is the version with the passkey, the phone, the old account and the module, built on this project's own computer: the logic and the SDK, the contract, the relay, every server,
the page checks, the browser story and the suites in a browser below. The ESP32 images were built from it too, and in Espressif QEMU they typed the 24 words, held a whole approval
over the page's own USB connection, and passed the PIN's parts `set locked crash ten`. See the later CI results below.

## On GitHub, December 31, 2026

Every push runs [CI](https://github.com/nickthelegend/orak-stellar/actions/workflows/ci.yml): the contract, firmware, SDK, agent, relay, wallet and extension tests, the servers, the pages in Chrome, and the Docker image. [Firmware images](https://github.com/nickthelegend/orak-stellar/actions/workflows/firmware.yml) adds the ESP32 build
and the installer in Chrome against QEMU, [Android](https://github.com/nickthelegend/orak-stellar/actions/workflows/android.yml) the app's tests and a debug build.

Two more are started by hand, and on December 31 both [failed](https://github.com/nickthelegend/orak-stellar/actions/runs/52900331419) [first](https://github.com/nickthelegend/orak-stellar/actions/runs/52900334893):

- **[A clean machine that follows only the README](https://github.com/nickthelegend/orak-stellar/actions/workflows/fresh-clone.yml)** stopped because pnpm printed a warning. The warning is gone. The check also always cloned `main`, whatever branch it ran for; it now clones its own.
- **[The browser story on testnet](https://github.com/nickthelegend/orak-stellar/actions/workflows/testnet.yml)** found words standing on the phone while its lid opened. They wait for the lid now.

Both have passed since, [the first](https://github.com/nickthelegend/orak-stellar/actions/runs/52905020077) and [the second](https://github.com/nickthelegend/orak-stellar/actions/runs/52907245915), on `c59853e`. Results below with a date are from that day.

A [security scan](https://github.com/nickthelegend/orak-stellar/actions/workflows/codeql.yml) (GitHub's CodeQL) runs on every push to main and once a week. Its first run had 10 serious findings in 8 places. Four led to changes:
two lines that clear a secret, a pattern that reads the phone's partition table, and a temporary file of a drawing tool. The other six are [written down with their reason](.github/scan/reviewed.json).

CI has no graphics card, so there the page checks run against the still picture of the phone, with the same screen and keys laid over it. The 3D
phone itself is only tested on a computer that can draw it.

CI passed on December 29 2026, at [`50b4793`](https://github.com/nickthelegend/orak-stellar/commit/50b4793), and so did a fresh clone that follows only the README (`.github/workflows/fresh-clone.yml`); the dated local counts above are separate from that run. CI (`.github/workflows/ci.yml`) runs the contract tests and build, the firmware tests on a WebAssembly file it rebuilds from source, type
checks, bridge and dev server starts, the web build and the page checks. A last job builds the Docker image with the README's
command, checks that it runs as a normal user on this computer only, and runs the page checks against it. `.github/workflows/firmware.yml` builds the
ESP32 images and runs the words, the PIN and the phone script's checks on them in Espressif QEMU. The [testnet story](.github/workflows/testnet.yml) runs manually or on matching side branches. It depends on Friendbot.

The server test exists because of a mistake on a side branch: a commit cut off the end of the bridge's file, and type checks still passed. On that
same cut the server test fails.

`pnpm test:pin:qemu` has seven parts, `update unread table set locked crash ten`, and runs all of them, or the ones you name. `update` needs the firmware from
before the PIN (`OLD_IMAGE=<merged.bin>`, which CI builds); without it the whole test fails, and says why.

No test that proves something on a chain uses a mocked client or a stub RPC. The page checks do break the network on purpose, to see what the app
shows then: next section. The contract tests use the Soroban test host; every
other chain step goes to testnet.

## Contract tests (contracts/orak-account/src/test.rs)

Accepted: the Orak's hybrid approval; an end-to-end Orak transfer; passkey payments under the daily limit; an agent
paying an allowlisted merchant within caps; a 2-of-3 treasury end to end with two simulated signers; passkey proposes a rotation,
the Orak cancels, the timelock finishes it.

Refused: ed25519 alone (missing PQ); a stolen ed25519 with a forged ML-DSA signature; the wrong ed25519 key; the wrong
context; signatures over another payload; a signature for one amount used for another; a replayed authorization;
over the daily limit; a forged passkey assertion; passkey changing settings or moving other tokens; agent off the
allowlist; agent over its caps; agent touching other tokens or settings; an agent signature under the Orak domain;
an unknown slot or empty proof; below the treasury threshold; settings without an Orak; bad constructor configs.
Plus `cost_of_one_orak_approval` (3,396,915 CPU instructions on the native host).

## Falcon-512 (Jan 1, 2027)

An account built with the contract's `falcon` feature takes an ML-DSA-65 or a Falcon-512 signature beside the ed25519 one. Without the feature the contract builds to the same bytes as before
(SHA-256 `2584ffcb…`, on macOS arm64).

- **Contract** (`contracts/orak-account/src/test/falcon.rs`, 6 tests). Accepted: a payment with either signature on one account, and a 2-of-3 treasury with one of each. Refused: the wrong ed25519 half;
  somebody else's Falcon key, a signature over another payment, one changed bit; any other length; one Orak that signs both ways for two; a new Orak whose Falcon key isn't one, or is in use. The signatures in
  `falcon.txt` come from the Orak's own signer (`make -C firmware/test falcon-vectors`).
- **Firmware and SDK** (`device-core.test.ts`, 6 tests on both builds). noble's own Falcon-512 checks what the Orak signed; the same words give the same key; a swapped address still can't be signed; a name it
  doesn't know is refused; no key before the 24 words; a new Orak's code covers all three keys.
- **Memory** (`make -C firmware/test leftovers`). Falcon's key and its signing leave no secret on the stack or in the memory they give back.
- **On testnet** (`pnpm demo:falcon`, [record](demos/results/falcon.json)). One Orak in Espressif QEMU paid with each. A stolen ed25519 key alone failed on chain. Two made-up signatures were refused before they were sent.
- **On the page** (`pnpm test:browser:falcon`, in Chrome at 1440 and 390, on testnet). A new visitor opens an account that takes Falcon-512 too, pays 25 XLM with each signature, and the test reads from Horizon
  that one is 3,309 bytes long and the other 666.

On the real phone none of this has run. A Falcon signature took 1.5 seconds in QEMU, where ML-DSA-65 took 0.7.

## Release kit and installer (Dec 30, 2026)

Two local builds matched for the bootloader, partition table, boot_app0, browser Wasm and extension ZIP. The app and merged file differed by 68 bytes each. The differing regions were the embedded ELF SHA-256, the compile time and the trailing checksum and hash. All nine entries in the locally assembled kit passed `sha256sum -c SHA256SUMS`. The [workflow](.github/workflows/release.yml) passed actionlint. The [manual kit build](https://github.com/nickthelegend/orak-stellar/actions/runs/52802853124) passed. The [v0.1.1 release](https://github.com/nickthelegend/orak-stellar/releases/tag/v0.1.1) includes checksums.

Run `firmware/tools/get-qemu.sh` and `pnpm build:firmware` before either installer integration suite. The harness boots the ESP32 on a temporary flash file, makes a wallet with the firmware's own on-screen setup and connects over the emulated UART. It substitutes an S2 identity response for the wrong-chip case, changes a downloaded byte for SHA-256, stops the chip halfway through compressed data for the cable pull, and shortens the chip's final checksum request by one byte for MD5. The successful Node case replaces the wallet after confirmation. Chrome uses a separate build under `firmware/build/flash-test` so the production bundle never accepts the simulator image. The updated general suite adds `/flash` to its route list and checks the binary link. Both Chrome suites passed [on GitHub](#on-github-december-31-2026). The web installer still needs a hardware trial.

## SDK and firmware-on-host tests (packages/sdk/test/device-core.test.ts)

Keys: SEP-0005's published account 0 (`GC3MMSXB…YCYZBTPJQ`); the same ed25519 and ML-DSA-65 keys as independent
BIP39 / SLIP-0010 / FIPS 204 code (@scure, @noble); restoring twice from the same words gives the same keys; words
with a bad checksum are refused; new words never leave the device (no reply carries them).
Signing: decodes a transfer and signs with both keys for Protocol 30 auth preimages type 9 and type 10; ML-DSA-65
byte for byte equal to noble's deterministic FIPS 204. Review: a swapped destination shows WON'T SIGN (a hold does
nothing, Reject answers); an understated amount is a mismatch too; a key
rotation on the account shows the new key's fingerprint; bytes it can't read in full are refused. Never offered for signing, with the reason and
the contract's whole address on the screen: a token's `approve` or any other call it doesn't know, a new contract, a token it doesn't know, a second
call hidden in a payment or in an account change, and a change on another account (12 cases, each with and without a laptop that calls it a payment). Letting go early, or sliding
off the button, signs nothing, and a finger that slid off must lift before it can hold again. The keypad: `#` held for 1.2 s signs and a
short press doesn't; a `#` already down when the request arrives signs nothing; `*` rejects; `#` can't get past WON'T SIGN; digits mean
nothing to a request. Most tests run twice, on the native build and on the browser's WebAssembly.

## The price of storage: what happened, and what is paid

Testnet asks more for storage once it holds more than its target. On December 22, 2026 it did: 1 KB for 30 days cost 10 XLM at 10:08 UTC, 123 at
15:23 and about 190 in the evening. At 18:40:07 UTC, in ledger 6,388,230, the network raised the target from 7 to 9 GB, and the same KB then cost 0.20 XLM.
**The high price is history, and it can come back** when testnet passes 9 GB. The next three sections are from those hours, and the app still does what they say.

[`pnpm extend:storage`](demos/src/extend-storage.ts) checks the code, instances and available XLM and USDC balances of five demo accounts. It excludes the separate physical board account. The earlier four instances run to ledger 9,498,689 (about June 20, 2027), and demo 10 to about June 28. These dates assume five seconds per ledger. The contract extends storage to 120 days when used with under 60 days left. The script can extend storage to the network maximum with `--send`.

One transaction, 68.474 XLM from a throwaway faucet account:
[`aec36888…`](https://stellar.expert/explorer/testnet/tx/aec368882fd49e31f4b4ec42bd5917b3ba6f7fa3c1b89bd57645c39b93153d43). `pnpm extend:storage` shows what is there and until when.

## When storage gets dearer (Dec 22 2026)

Testnet's storage price moves with every ledger, so a transaction can need more than its simulation said. The rules, in
`packages/sdk/src/chain.ts`:

- A payment shows no fee before it is signed. The network's unsigned simulation is about 1,000 times too high: it prices the approval's
  one-time number at the longest life storage can have, 180 days, because its expiry isn't known yet (72 bytes: 3.505 XLM by the network's
  formula, 3.505 measured). After the signature it is simulated again and shown. Once it lands, the page shows what Horizon says was charged.
- What is offered is the simulation plus 10 XLM, or 5% when that is more, and never more than 25% (or 0.1 XLM, for a small one) over the fee shown. Past that somebody is asked again, and "no"
  sends nothing. With nothing shown yet, anything over 1 XLM is asked about.
- One retry, only for "insufficient refundable fee". A failed transaction uses up no approval, so nobody signs twice.
- A payer that can't cover a transaction gets more test XLM first ([below](#at-500-1500-and-4000-xlm-per-kb)). If even that isn't enough, it stops
  before anything is sent.

On testnet, with the first fee cut short on purpose and one approval from the Orak:
[`171e1781…`](https://stellar.expert/explorer/testnet/tx/171e17811c1e89304ed0c92331413c70d38d289acd4c37f7eadc3573fc582b31) refused, then [`e0fbcb48…`](https://stellar.expert/explorer/testnet/tx/e0fbcb485f4e328437a4ff145a8a66d8aa3f327226a5112625e8e2d424b5efff) landed.
The same for opening an account: [`c8d09f4c…`](https://stellar.expert/explorer/testnet/tx/c8d09f4c621b4f042f7aba9885f15596ea214bee5f3afce50abe1d70342e1a3e) refused, then
[`3551fddf…`](https://stellar.expert/explorer/testnet/tx/3551fddf5b37ea28394c347543ba7e0acf5fd9dcb515e4031b2faabffd33807a) landed.

- A payment that was sent is followed until the ledger answers. If the connection drops for good, the page says it may have gone through and
  links the transaction, instead of saying it failed.

On testnet, with the reply and the first status check thrown away:
[`a77008e4…`](https://stellar.expert/explorer/testnet/tx/a77008e4c1b06c33e27cce503248c9a07794e67dcb2c2df8c0e42eb3863428f9) landed once and was paid once.

## Transactions past 429 XLM (Dec 22 2026)

A transaction's own fee field is 32 bits of stroops: 429.4967295 XLM at most. From 11:31 UTC opening an account cost more, and for about an hour
this app could not open one. A fee bump's field is 64 bits, and since protocol 23 the transaction inside it may offer less than it costs, so
`packages/sdk/src/fee-bump.ts` puts a dearer transaction inside one. Nothing was redeployed. A fee that fits is sent as before.

`pnpm test:fees:testnet` opens an account and asks for a key swap with the connection cut: the reply to the send and four status checks are thrown
away after testnet answered. The outer and the inner hash are both followed, the same signed transaction is offered again, and it is paid once:

| | Charged | Transaction | Inside it, offering 0 |
|---|---:|---|---|
| Open an account | 491.5536549 XLM | [`bb3ec2d5…`](https://stellar.expert/explorer/testnet/tx/bb3ec2d5fd40066343c8f7aafcae8d3bd22623b7223de433663922187d5da9d5) | [`261e0b7c…`](https://stellar.expert/explorer/testnet/tx/261e0b7cd2fae27fd96cecacba210c25462aef9368d3fe6ec0bdf2916bb98f61) |
| Ask for a key swap | 456.1870473 XLM | [`abb6b76e…`](https://stellar.expert/explorer/testnet/tx/abb6b76ea99a75b8b7df580bfed5f990c72e00832b2d827104ca4aeab85fc39c) | [`7bd1b7d8…`](https://stellar.expert/explorer/testnet/tx/7bd1b7d8a45ee2465cca0964971cb0abda4ca02f085295e25d8c11efeed76410) |

It costs about 3,400 test XLM a run at the price of December 22, 15:40 UTC. The offline tests cover a fee just under and just over the limit, the payer's balance, and sockets that really drop.

## At 500, 1,500 and 4,000 XLM per KB

Opening an account stores what 10.7 KB for 30 days
costs, because the deployed contract pays for 120 days ahead; the app can't make that shorter. Friendbot gives a new wallet 10,000 test XLM.
When a step needs more, the app has Friendbot fund a throwaway account that merges into the wallet
([`top-up.ts`](packages/sdk/src/top-up.ts)): one at a time, only as many as the step needs, four at most for one wallet, testnet only. The page
says "Getting more test XLM".

What a new visitor meets, in simulated XLM (the network then charged about 13% less):

| Step | 500 per KB | 1,500 per KB | 4,000 per KB |
|---|---|---|---|
| Open an account | 5,364 | 16,091, 1 top-up | 42,908, 4 top-ups |
| Pay, and the attacks | under 1 each | under 1 each | under 1 each |
| Add a passkey | 162 | 485 | recorded one |
| Ask for a key swap | 5,094, 1 top-up | 15,282, 2 top-ups | recorded one |
| Cancel it, ask again | 4,789 | 14,366, 1 top-up | recorded one |
| Finish it, pay with the new Orak | under 1 each | under 1 each | recorded one, and paying with the first Orak |
| Or, instead of the swap: open a treasury | 14,508, 2 top-ups | too dear, 43,524 | too dear, 116,062 |

A treasury is out of reach from about 1,260 per KB. Its page says so, with the price, before anybody makes a key.
Past about 4,660 per KB nobody can open an account, and `/try` shows the shared demo vault, with the price in one line. The recorded steps are
labelled as recorded and link to their transactions.

`packages/sdk/test/prices.test.ts` walks this with the app's own rules. The rest is real, on testnet:

- `pnpm test:topup:testnet` brings a new wallet 15,000 XLM with the reply to every merge lost. Two merges, each landed once:
  [`ea5587e3…`](https://stellar.expert/explorer/testnet/tx/ea5587e326aa2f9dd949a7f48f0fd37ee771447f75a0f95f4a4ac5fc6add65d5) and
  [`856c496e…`](https://stellar.expert/explorer/testnet/tx/856c496e4f6d88f11b464f927560e1a849ee61f9d0a835ee1d32a483c75a7343).
- `pnpm test:fees:testnet` opens an account with 98.99999 XLM in hand. It cost 1,161.0365438: one top-up
  ([`42781560…`](https://stellar.expert/explorer/testnet/tx/427815601d5fd48f40dfcd262345c8390aec26a086f4a72998c3799e8d98aac7)), then the account
  ([`4b55a330…`](https://stellar.expert/explorer/testnet/tx/4b55a330d001453b8d4162bb608224baa216df38d4b555a43993092e114853ee)). With testnet's price
  scaled to 4,000 per KB, opening a second one from that wallet stops before anything is sent: "Testnet is too dear now: 42,908 XLM. We can get 38,934."
- The same test on December 24, with storage cheap again: it now asks testnet for the price and leaves the wallet three quarters of it, so it needs
  a top-up when storage is cheap too. Opening cost 0.46 XLM and the wallet held 0.3465462: one top-up ([`14e75427…`](https://stellar.expert/explorer/testnet/tx/14e75427b765ca22b0d491112e7f779c58ede66e21fe6480b91174699c528b1b)), then the
  account ([`0bad233b…`](https://stellar.expert/explorer/testnet/tx/0bad233bd93cd4ec99a356bd90f48c3725fddde1b253d3e188fde5e5278eb846)). The wallet that had enough asked the faucet for nothing. 9 of 9 checks, twice in a row.

## The browser story, transaction by transaction (Dec 22 2026)

**PASS** in 201 s on commit `da4ad36`, 19:35 UTC, in GitHub Actions, from an empty browser, after testnet's storage got cheap again. All 15 transactions match what Horizon
says, four of them refused on chain as they should be, and two attacks were stopped on the Orak. Account
[`CCCL4TK2…YHLBF`](https://stellar.expert/explorer/testnet/contract/CCCL4TK2A4NFFBIQ4DA3AWMVZM7X3GNKUJHZ2DK6AXAH7IR4NCAYHLBF):

| | XLM charged | Transaction |
|---|---:|---|
| Open an account | 1.8979888 | [`ff7cc1f4…`](https://stellar.expert/explorer/testnet/tx/ff7cc1f4a4858e068abb5508ff59700d9528358fbee71cab3a1b2f2a47ab3cb7) |
| Send 25 XLM to Alice, the first payment | 0.0018261 | [`e05eb979…`](https://stellar.expert/explorer/testnet/tx/e05eb9792969e7520b88042de17e4aded98801b8eaf6367601de4005d2de47bd) |
| Today's key alone, stolen: **refused** | 0.0023440 | [`bbca339c…`](https://stellar.expert/explorer/testnet/tx/bbca339cd614a85ae05f344c7f4b99bd17df60f8453362f6fc2380652ccfef3a) |
| A made-up quantum-safe signature: **refused** | 0.0030667 | [`b16ba5a6…`](https://stellar.expert/explorer/testnet/tx/b16ba5a6867b69b9f5e86aa5d6621be467581c68d1cb27cea393a824288c275b) |
| The last approval used again: **refused** | 0.0030667 | [`52fed91c…`](https://stellar.expert/explorer/testnet/tx/52fed91c34d29cdb6f9e031f55e9e8e6adb70046c0e6bb8a2a121ead2f89f2d7) |
| Set a recovery passkey | 0.0588007 | [`4e44d24c…`](https://stellar.expert/explorer/testnet/tx/4e44d24c44f804a8013fba1ee4f611dc5b3f27b081d7a1dcc9466b1825658401) |
| Ask for a key swap | 1.8036089 | [`fe86e04a…`](https://stellar.expert/explorer/testnet/tx/fe86e04a5c081fe3818c550221a08a5f142cb8ff8514c2a54f0dfae5ea74e5e3) |
| Cancel it with the old Orak | 0.0016249 | [`e9e9f6bd…`](https://stellar.expert/explorer/testnet/tx/e9e9f6bda919ab74f0b3d9328e870ccb809d336fc1febe20391d74bea2bb61f3) |
| Top-up, after the test emptied the page's fee key | 0.0000100 | [`ccffd405…`](https://stellar.expert/explorer/testnet/tx/ccffd4050a62885b14bf7968a6cdee394a733efdb8176c7a2d6a38ac03dc780c) |
| Ask again | 1.6955986 | [`2d5e4d6c…`](https://stellar.expert/explorer/testnet/tx/2d5e4d6c2ee07785ea965216f180829cb732bef440a8e0ad82bbd672f9b3d3f4) |
| Finish the swap, a minute later | 0.0004380 | [`0e591e47…`](https://stellar.expert/explorer/testnet/tx/0e591e473e62ce12d5b195d81f382fa3222efd794139aba6e13b336cb6058311) |
| The old Orak tries to pay: **refused** | 0.0030670 | [`bd7d7eef…`](https://stellar.expert/explorer/testnet/tx/bd7d7eeffa721455a544c1397dac63355fa41f3c3ba4f2533abe10ab82d4b6a6) |
| The new Orak pays 5 XLM | 0.0018267 | [`26c57b33…`](https://stellar.expert/explorer/testnet/tx/26c57b334771734104e2e497996d1b8bdd30c03de55a3d4e7e4d453bf7bb7c0c) |
| 10 XLM from the app | 0.0018267 | [`5fa42b98…`](https://stellar.expert/explorer/testnet/tx/5fa42b982fef4f97a8510acd5013c8b2b99f724861fe42238a75d178fdc11eb8) |
| 25 XLM at phone width | 0.0018267 | [`49ce76f9…`](https://stellar.expert/explorer/testnet/tx/49ce76f929c7de2f61b44fa0142a663e36370f4aa87bebbe9de5b715e65ac8ad) |

**The same story when storage was dear**, on commit `f3d9748` at 16:44 UTC that day: PASS in 226 s, 15 transactions, four refused, one top-up. Opening cost
1,354.5589631 XLM ([`8542f35c…`](https://stellar.expert/explorer/testnet/tx/8542f35c63d97bf85e7715eee8f8ad8163c623e6d58fecfc4273bf16f062e9b2)), the passkey 40.8493928 ([`084bed36…`](https://stellar.expert/explorer/testnet/tx/084bed36754d492fcb5a0d05134d806e07280f2be8819560c5f49187ff1189dc)), and asking for the swap
1,286.4894543 ([`94c1f2b1…`](https://stellar.expert/explorer/testnet/tx/94c1f2b1fa549277593e670621d39eb96a332e1a8bc191f7275be4d85a925de8)) and, again, 1,209.34198 ([`c7ff4fe3…`](https://stellar.expert/explorer/testnet/tx/c7ff4fe3cd8a425321cc9f5fb04b158779a093c22d9e6ec1df58eb191e9b5233)). Each of those was shown and agreed to on the page first.

## When testnet can't be used (Dec 22 2026)

The page checks break the network in the browser, on purpose, in three ways:

- **Cut off:** every request to stellar.org fails. The 18 routes in that run opened at both widths, and `/try` showed the recorded transactions.
- **Writes blocked:** testnet's own answers, but friendbot and sending fail, and the opening fee in the reply is set to 40 XLM so the check doesn't depend on the day. Making keys works, opening an account fails, and `/try` shows the
  shared demo vault with its balance read live.
- **Too dear:** testnet's own answers, with the opening fee in the simulation's reply raised to 60,001 XLM, more than the faucet can
  give. The same vault, with the price in one line. At 42,909 XLM, about 4,000 per KB, the page still offers to open one, and says the price first.

In each, the three tabs of `/try` must show the recorded steps with their explorer links, and never an account that wasn't opened.

## A press that didn't count (Dec 24 2026)

Now and then Reject beside the phone did nothing. Four moments in which a press could get lost, all closed:

- **Too early.** Between "Pick up" and the first picture of the request, the firmware still shows its home screen and ignores `*`. A Reject from then is
  kept now, and counts as soon as the request is there. A `#` is never kept: nobody signs for something that isn't on the screen yet.
- **Too short.** The firmware reads its glass once a turn. A tap that began and ended between two turns was never seen; it stays down now until it has been read.
- **Still held from before.** Whoever held on until the phone folded shut never let go of it, as far as the firmware knew, and the next press did nothing.
  The glass and the keys let go when they go away.
- **Between two frames.** Whoever picks up while the phone still wakes, and presses `*` in the moment between the call being drawn and its keys listening,
  was noted and then forgotten. One of the forty early presses on the keyboard found it, on a busy computer. A test now presses in exactly that moment, every time.

- **Counted, and nobody was told** (Dec 30). GitHub's computer has no graphics card, and one Reject at once after "Pick up" left the page empty. The phone had taken it
  and nothing was signed, but the words for the open phone had come in the moment their turn was over, and never left. With frames of 60 to 900 ms it happened in 10 of 60
  tries before the change, and in none of 140 with frames of 300 to 900 ms after it. All places that change their words this way share one switch now.

**Words on the phone while it opened** (found and fixed Dec 31). On the app's own pages the keys and "Hold to sign" stood beside the open phone's place at once, so for a second they lay on the phone
that was still opening. Now they come when its lid stands open, which is also when a hold counts. The browser story looks for this five times a second: the page before the fix failed that look, at 1440 and
at 390 wide, and the fixed one passes it.

**A yes that came too early did count** (found Dec 30, and older than that). The request is on the phone's screen within milliseconds of "Pick up", but the lid takes a second to
open. A `#` that went down in between and stayed down signed what nobody had read: 4 of 4 tries. On the page it isn't taken any more until the lid stands open, however long it is
held, and a finger on the glass neither: 50 of 50 tries signed nothing. The firmware did this already for whatever was down before the request came.

The other way round is as bad, so it is tested too: a finger lifted in time never signs, on a page that draws a frame every 1.5 seconds, with `#` let go by Shift first,
or when the window loses the focus halfway. `TIMES=10 node apps/web/e2e/pages.mjs race` presses Reject 0, 200, 600 and 1,500 ms after "Pick up", beside the phone and on the keyboard, plus an immediate tap on the glass, ten times each, and once each on a computer six times slower: all 99 counted, and so did the press between two frames. `holds` tests the other way round.

## The 24 words, typed on the Orak (Dec 22 2026)

The phone's 12 keys work as on an old phone: one press per letter, `0` for the next match, `#` to take it. Four matches are shown, so a word
takes 3.3 presses on average before it can be taken, over the whole list of 2,048.

- **What comes out:** the same ed25519 and ML-DSA-65 keys as independent code gets from the same words (SEP-0005's published phrase), and
  nothing is stored before the hold.
- **What stays in:** no reply carries a word. The browser build refuses words sent by the page, as the board does. While words are typed, the
  laptop's requests are answered with "busy" and change nothing on the screen.
- **A wrong word:** 24 words that don't add up offer nothing. The Orak lists them; the wrong one is picked by its number or with a finger and
  typed again.
- **Where:** `device-core.test.ts` on both builds, with keys on both and touch on the browser build; `pnpm test:browser` in Chrome at 1440 and 390, with writes
  to testnet blocked; `pnpm test:words:qemu` on the ESP32 image: 131 presses, one word typed wrong first. Not on the phone.

## A shop's payment link (Dec 22 2026)

SEP-7 `web+stellar:pay` links, opened, pasted, or held up to the camera. `sep7.test.ts` has the standard's own example and signature, and every
way a link can be wrong; `device-core.test.ts` has what the Orak makes of the bytes, on both builds: the whole address, the memo, and Soroswap's
swap, which it reads only when all of it is as it should be. `pnpm test:browser` does it in Chrome at both widths: a signed link, an unsigned one,
a shop whose key changed, a link somebody changed, a written memo, another network, and a code shown to the camera. The shop's domain is a stand-in there.

**Live** (`pnpm test:link:testnet`): an account that has only XLM pays an order of 1.5 USDC, number 1042. The shop's account and its trustline are
real; its web site, which would hold its key, is a stand-in in the test. Account
[`CCMILEOK…WUFEP`](https://stellar.expert/explorer/testnet/contract/CCMILEOKZJRDOWFJAJ3RKOU5BUHEWGBI5NYEQYUTFMDDP6PNY26WUFEP):

| | Transaction |
|---|---|
| 2.6184067 XLM swapped for 1.5 USDC on Soroswap, held on the Orak | [`14132f66…`](https://stellar.expert/explorer/testnet/tx/14132f660161b9e3cc7c5018af745924c0187b9724907afcd23a69f1ce3da63a) |
| 1.5 USDC to the shop, order 1042, held on the Orak | [`809abf51…`](https://stellar.expert/explorer/testnet/tx/809abf51f88fa7fceed04f14e1167c594de88a8598d0f8600cf39f8f2eac8b56) |

## What a visitor with a phone asks of the relay (Dec 24 2026)

Ten minutes in real time, with the page's own settings: a scan, nine payments, then nothing but two open pages. Measured on one computer, without Vercel in between;
every request counted here is one that Vercel would pass on. `RING_MINUTES=10`, then the test "what a visitor asks of the relay" in `ring.test.ts`.

| | Laptop | Phone | Together |
|---|---|---|---|
| Requests | 79 | 83 | 162 |
| Bytes sent | | | 162,045 up, 152,637 down |

A side that has nothing to say keeps one request open for up to 20 seconds, so an hour of waiting costs about 180 requests a side. The page that turns the phone into an Orak
is 174 kB of compressed script, without the Stellar SDK and without the 3D scene (counted in the built files, not timed on a phone).

## An Orak behind Stellar Wallets Kit (Dec 24 2026)

The official x402 client asks the module, the module asks the Orak, and the Orak account pays by itself: no agent, no allowance. Account
`CAVZPR655AX4ITYFXCVW37ZTVGXDCOWV6TNJJXJJXHVBBG5EGXWZIKXE`, on the browser Orak. The script plays the window, so this says nothing about browsers.

| | Transaction |
|---|---|
| XLM swapped for 0.02 USDC | [`c7fc9ab3…`](https://stellar.expert/explorer/testnet/tx/c7fc9ab343abdba0e5926b1e1c14b4db3f2a448b53ed8506fcbe7c4156dd7567) |
| 0.01 USDC for the page of Stellar's demo, fee paid by the service's side | [`c5209bf7…`](https://stellar.expert/explorer/testnet/tx/c5209bf706514b544f9e98564533aad57acbfe439ac7baae310c7a4142e066ce) |
| A tip of 1 XLM, sent by the facilitator at x402.org | [`7dda7089…`](https://stellar.expert/explorer/testnet/tx/7dda7089c05cb1f0f2e0c214996afc82e51f9cdcf6f21d688ad5451d20b2c275) |
| A payment out of another account | not signed: "Orak won't sign: it pays from another account" |

## The Chrome extension (Dec 30 2026)

The packed extension in Chrome for Testing 151, because Chrome itself takes no `--load-extension`. The site is the built copy from this
repository, answering under its real address. Each payment comes out of a new Orak account, 2 XLM where nothing else is said, and is checked on
Horizon. The extension found the shop's four again on the ledger by itself.

| | Who signs | Transaction |
|---|---|---|
| Our shop, an approval | the practice Orak in a window | [`34a0e9d3…`](https://stellar.expert/explorer/testnet/tx/34a0e9d3050725207ebd2447b8c11119e400c7996da498780d35c4d8b6bbb113) |
| Our shop, a whole transaction | the practice Orak in a window | [`36e3ccad…`](https://stellar.expert/explorer/testnet/tx/36e3ccad53ed3b19cf2a05e589917eaf366e4ecd833d5c0f72bab6ab5d509b52) |
| Our shop, an approval | an Orak in the second browser, paired by the code | [`030223ea…`](https://stellar.expert/explorer/testnet/tx/030223eade7023f2656c9f6f9a1c645fa039cd6be0f2406d41e56c655e99e9d6) |
| Our shop, a whole transaction | an Orak in the second browser, paired by the code | [`8b49fadc…`](https://stellar.expert/explorer/testnet/tx/8b49fadce8aa94544efd0ba1365870ad41ef3103de56d6e59e8fdc92df162d0f) |
| Stellar's own [x402 paywall](demos/paywall), 1 XLM, the facilitator pays the fee | the practice Orak | [`bdb91e03…`](https://stellar.expert/explorer/testnet/tx/bdb91e033c1738a3e5faf12a6acb74908673b24320bf772fb01edde02884611e) |

A second browser that shares nothing with the first but the code it scans stands in for the phone. No real phone and no physical Orak took part.

### An Orak on a cable (Dec 31 2026)

`pnpm --filter orak-stellar-extension test:cable` puts the ESP32 firmware, in Espressif QEMU, on the other end of the extension's serial port. It passed
11 checks: the port is picked with a click, the chip makes its keys, its account opens, and the shop is paid. Then the cable is
pulled and the port has to be picked once more, a Reject on the Orak is a no, a cable that goes in the middle of an ask signs
nothing, and an Orak that was taken off comes back with the same account.

| | Who signs | Transaction |
|---|---|---|
| Our shop, an approval | the ESP32 firmware in QEMU, on the cable | [`0b2e10e8…`](https://stellar.expert/explorer/testnet/tx/0b2e10e8323256c8842bc91b06a56cf0475d556a308ec5e4e0c0501f17c7d895) |
| Our shop, a whole transaction | the same, after its cable was pulled and plugged in again | [`cb36476e…`](https://stellar.expert/explorer/testnet/tx/cb36476ea047393e01d446e95b62ac890663691de6bf8d0bfb1a3af4fed1495c) |

The chip's serial port stands behind the browser's `SerialPort` object, byte for byte. **Not tried:** Chrome's own port list and driver, and the real phone.
The finger is injected over the wire, which only QEMU's firmware takes. The first runs showed that the SDK's helper for demos pressed for the emulator by
itself; the extension has that switched off now, and the test counts every line that would press. A real Orak ignores such a line.

## Old accounts moving in (Dec 24 2026)

Into `CAI2NC6X7DY7S64XBQB6A3YCXWQTDOBNOC4YUTVETODPPOWQCTXLLJAE`. Both sides were read before and after: what arrived is exactly what the plan had said, and the old
account paid the fee, 0.0006311 XLM each time.

| | Transaction |
|---|---|
| A sample account: 9,998.89 XLM move, 1.1 stay | [`ef6af312…`](https://stellar.expert/explorer/testnet/tx/ef6af312b62ea924c237f3023e6478fb044f18fc79c04e77326b593cf88cf449) |
| One that also holds 5 OLD and has 100 XLM on offer: 9,897.89 XLM move, 102.1 XLM and the 5 OLD stay | [`0099469f…`](https://stellar.expert/explorer/testnet/tx/0099469f68134e90014f14e2aa8cf191697c679fb998c6130d9f9b9688635590) |
| The Orak pays 15,000 XLM of it, more than its account began with | [`716bcebe…`](https://stellar.expert/explorer/testnet/tx/716bcebe8dac0863cdd2befc5af34edfb8089ddd99ed400525208726b201ad39) |
| A wallet that signs for another receiver | not sent: "The wallet gave back another transaction. Nothing was sent." |
| An account with two keys, one that isn't there, one with nothing left, an amount that is gone | refused before anybody signs |

The way through Freighter was tried against a stand-in that answers Freighter's messages, not yet with the extension itself: its library
and our code, run once from Node, with a yes, a no, the wrong network and a wrong signature, and since December 30 on the page in Chrome (next section).

## Passkey, phone, old account, other apps: in Chrome (Dec 30 2026)

Each on the built site and on new testnet accounts, each transaction checked on Horizon. After each step the words are looked at in several window sizes: nothing cut off,
nothing on the phone or on each other, nothing sideways.

| | Transaction |
|---|---|
| **A passkey**, added with one hold on the Orak | [`7a1935fa…`](https://stellar.expert/explorer/testnet/tx/7a1935faefda8d854a905352edb64da773f41794c3f23aad22691b4c3a95836e) |
| 5 XLM, by the passkey alone | [`6dcf7980…`](https://stellar.expert/explorer/testnet/tx/6dcf7980c230f52c209c7037a0b9e9545e81f2b663f061844a52a8ab4fb8b909) |
| 46 more, over the 50 a day: **refused** | [`a68733b7…`](https://stellar.expert/explorer/testnet/tx/a68733b769dfed9458ef6ab010f17fdf612a9a96f75b8ee72e1e1d263216a318) |
| The same 46, by the Orak | [`4e1aca28…`](https://stellar.expert/explorer/testnet/tx/4e1aca28c8ff6c9bb08b74bb4d49d396f5ed81322b1b1c487d225954e3541ff4) |
| **Your own phone as the Orak**: 10 XLM, then 10 more after the phone's page was thrown away, and 10 after the laptop's was loaded again | [`a92fcc77…`](https://stellar.expert/explorer/testnet/tx/a92fcc77927c5b182522847a60ba5953bdbebea5c0029ae9cfabf495d24f63af), [`9e1ec02c…`](https://stellar.expert/explorer/testnet/tx/9e1ec02cf978fc1be543a4d670ac13d7a22bacd48a5fae50c063bad783eeb9e3), [`21cdfa30…`](https://stellar.expert/explorer/testnet/tx/21cdfa30d755c5e1372090242dbd5a9149533695fee4425fde2a175a6aa4327d) |
| The same with the laptop on `pnpm start`'s server | [`2180104e…`](https://stellar.expert/explorer/testnet/tx/2180104e143a536751114762ab636461c402d55c5bd57e8d026f111a01114531), [`50ff54e6…`](https://stellar.expert/explorer/testnet/tx/50ff54e6f0827d4b3b4beba602a7456b32b96a827c9e723c3c21ebf5eb210472), [`44c645b0…`](https://stellar.expert/explorer/testnet/tx/44c645b0cdd96af9f7e4269035dcc8c530305869a651dbc2824834db68ffecd3) |
| **An old account**, the page's own sample, moves in and pays the fee | [`3ee56730…`](https://stellar.expert/explorer/testnet/tx/3ee567308bf600f1d511f7b44ccba18c1d3fd8c77e2b95eda79a45b19380c97c) |
| One from a wallet, played by the test | [`70d5fc1f…`](https://stellar.expert/explorer/testnet/tx/70d5fc1fc3626750797d03695ed105eea599cdb41189b95559c8a26d666f0cdd) |
| **Another app**: 1.25 XLM that it asked an Orak for, and sent itself | [`2cc59041…`](https://stellar.expert/explorer/testnet/tx/2cc59041f4e897f48778c0a785ae83b231c6585c136a194961fe8ca689a4ee7d) |

A passkey prompt that was closed sent nothing. An old account whose wallet said no, or signed with another key, still had all of its XLM.

## The Orak app on a virtual phone (Dec 30 2026)

The signed build on Android 15; the laptop is a script with the page's own channel, and the relay is the one on its server. Each payment was held in the app, opened with the
phone's lock in Android's window, and checked on Horizon.

| | 0.1.0, Dec 30 | 0.1.1, Dec 31 | 0.1.2, Dec 31 |
|---|---|---|---|
| 10 XLM, held in the app | [`035840b7…`](https://stellar.expert/explorer/testnet/tx/035840b7ddb3a68f26b1f9abdfbb1a2fd8e2cbeef75161dc448eed712e7db15a) | [`bb5ab1f0…`](https://stellar.expert/explorer/testnet/tx/bb5ab1f0652cf8056d1a7667abe7e2908625215975056279ad84324dcab7a6e3) | [`74da79dd…`](https://stellar.expert/explorer/testnet/tx/74da79dd1ea52b4f237c92fd41351be2faff385ea9160eb9faf20c793e3177d4) |
| After the app was swiped away | [`62da3dd4…`](https://stellar.expert/explorer/testnet/tx/62da3dd4c0b6df167293ffd8a3a764453b57d4640de30ade4f9136196a851a82) | [`f6a95080…`](https://stellar.expert/explorer/testnet/tx/f6a95080f0e30d196670a17466c07056c33498afaeaa4e8d2f6c23a875b5adf3) | [`e6bb1b9b…`](https://stellar.expert/explorer/testnet/tx/e6bb1b9bf707189052abdd043abd14ecdd959aebd66cfad0f9650f29509962ce) |
| From the lock screen, out of deep sleep | [`bb44f50e…`](https://stellar.expert/explorer/testnet/tx/bb44f50ee7271782ec5a1a5d2bdac195a6487c3ad7860e2c2607a589bfda1971) | [`c99d4fad…`](https://stellar.expert/explorer/testnet/tx/c99d4fad0ff1ede82a459ac59ab499e41715e21c344c7d4d37c0d4c6c2118a9d) | [`89041931…`](https://stellar.expert/explorer/testnet/tx/89041931500724cccbb3b788fc00814e86be43f17c17a58f2a1a61602671620b) |
| Asked while the phone had no network | [`28a3ce7a…`](https://stellar.expert/explorer/testnet/tx/28a3ce7a4d0d75258d28075e3a44eda11598e783cf3076c6b0e1ea46ab1d4b9e) | [`b88bfe6c…`](https://stellar.expert/explorer/testnet/tx/b88bfe6c27e1342f559f32f9d99098c64645ec8bad0f3bb48002fd467aa9d2af) | [`e7f339f8…`](https://stellar.expert/explorer/testnet/tx/e7f339f826425591f2f625d5b56ecccb94e940208b9f3441dd7aae0791dbc5d3) |
| After a restart; nobody had opened the app | [`078b7c4a…`](https://stellar.expert/explorer/testnet/tx/078b7c4afd93d4dee92c407a0df68452c051fbf9c0755c8a6c98f56d21351d4e) | [`1c7f30c3…`](https://stellar.expert/explorer/testnet/tx/1c7f30c3c4c6d60ee6c8cf59e20c52a65001059763251e2864ab37b741609ba6) | [`e3690f62…`](https://stellar.expert/explorer/testnet/tx/e3690f624a4cba6f1d98f2a835292bd2be5448b18da56a42460c9fad77414cf5) |

The same round also saw: the pairing code read by the phone's camera, off a wall of the virtual room; half a hold that signs nothing; a rejected payment, a call that
can't be read, a request for real money and a laptop that names another amount, none of them signed; the app back by itself after Android had ended it; the 24 words black
in a screenshot; and a log without the code, the words or the address. The same round, with a debug build and without the camera (32 checks), passed on GitHub's virtual phones with Android 10, 12 and 16 ([android.yml](.github/workflows/android.yml)), on 16 before the last change of the app's own pages. Those machines are slow, and not every run there gets to its end. Android 10 had the WebView of 2021 there, since the app asks for an update of the one from 2019.

**0.1.1: two faults gone** (Dec 31). "Pick up" sometimes opened nothing on a slow machine: the notice only opened the app without saying which request was meant, a long press on the card sent no
click, and a late message could take a pick-up back. Now each press names its request, waits until the page, the request and the phone's lock are ready, and is done once; for a request that
is gone the app says so. And a hold that began before the lid was open counted; now the finger has to lift first, in the page and again in Android before it asks the Orak. Six tests of their
own put every step late, in every order (`PickUpTest.kt`). The early hold was not tried with a finger on the virtual phone.

**0.1.2: secrets are cleared after use** (Dec 31). The same app with [the fix for secrets that stayed in memory](SECURITY.md#secrets-that-stayed-in-memory-dec-31-2026). We looked at the machine code of the signed file's own library, for every kind of processor it is built for: the clearing is there. Installed over 0.1.1 it keeps the keys, and they still sign.

Not tried: a real phone, a real fingerprint sensor, a phone whose maker ends apps in the background.

## An agent that pays over x402 (Dec 22 2026)

The service is [Stellar's own x402 demo](https://stellar.org/x402-demo): its page costs 0.01 USDC, and its facilitator settles the payment and pays the network fee.
The payer is an Orak account, a contract, with an allowance of 0.01 USDC a payment and 0.025 a day to that service's address, approved on the browser Orak.

| | `test:x402:testnet` | `test:agent:testnet --script` |
|---|---|---|
| Account | `CAWTX4J7VAFRDXIRA6RXTT7FCJGSHS5LSTXAWBUZYMKI2HWU4H57F63X` | `CATP3ENAPPXQ6BII6KNB3G6BBXRDC6J2KJSKUGZL33T37Y6BX6TATPEF` |
| XLM swapped for 0.1 USDC | [`dd6c516c…`](https://stellar.expert/explorer/testnet/tx/dd6c516c568aae6dff1db9a4a448abb10816af9e9247b9cf33779eca0b303ef5) | [`d41ab80f…`](https://stellar.expert/explorer/testnet/tx/d41ab80fc06527841414fd7f0ef3547e57b8a7d3cba9121548965b0e5deea244) |
| The allowance | [`d5a9d712…`](https://stellar.expert/explorer/testnet/tx/d5a9d712f876f5fe43fd699259bd8f2f407c0d8750c313c705bd63768b8df8fb) | [`4efd7502…`](https://stellar.expert/explorer/testnet/tx/4efd7502ed44ecbe72cc111447ab417d278f844eec396f7bde3ece15fbe45a57) |
| The first 0.0000001 USDC, 0.11 XLM in fees, paid by us | [`a709f15a…`](https://stellar.expert/explorer/testnet/tx/a709f15a831b37f1b03377dc0cdb31d294cf7ac71581d6891f5eb739bfef68f5) | [`123b4b52…`](https://stellar.expert/explorer/testnet/tx/123b4b52347506659a681169be37e0e386cc2191d92213cb6576c53bb36a80d9) |
| Page 1, fee paid by the service's side | [`4d90b536…`](https://stellar.expert/explorer/testnet/tx/4d90b536407d5ab8fef5f4e7881b851a372967fb7d5208a79438c5aeb0ce26b7) | [`34a00c89…`](https://stellar.expert/explorer/testnet/tx/34a00c890a18e49854a1e17cda0d40720952e1d220feb8aa81052ed45b9dbc55) |
| Page 2 | [`ea77f80d…`](https://stellar.expert/explorer/testnet/tx/ea77f80d7cea14279a574275e2292bdc5d0897592bd943d3b184f0a13160e6d7) | [`c5abaf55…`](https://stellar.expert/explorer/testnet/tx/c5abaf5558502865308398b9a14c6c826bbbbe402b5177a464f751732df256cf) |
| Page 3: refused before it reached the service, then sent anyway | [`c858f927…`](https://stellar.expert/explorer/testnet/tx/c858f92722fba1b40d94fbc9af2d958f8c58968d88200d723ab01d2af23fc167) failed, `OverAgentCap` | [`6596a7b1…`](https://stellar.expert/explorer/testnet/tx/6596a7b1796b84dd4e342b17eb33a2483802b0dfcd7b1528b8896df11b391bf1) failed, `OverAgentCap` |

That tiny first payment is there because an account's first agent payment writes a new record. On that day its fee was over the 0.005 XLM the facilitator accepts
(`fee_exceeds_maximum`), so the client made that payment itself, once. Later ones cost 0.0013 XLM. On December 23 storage was cheap: the service took the first
payment directly, and the client added none. The tests pass either way, and check the exact amount for the way it went.

**The same on the app's Agent page** (Dec 23), with the script that the page offers when there is no key for Claude: `pnpm test:browser:agent`, in Chrome.

| | Result | Transaction |
|---|---|---|
| Opened your account, with this Orak as its only signer | landed | [`8db14701…`](https://stellar.expert/explorer/testnet/tx/8db14701dca1299fb254736f0eca6236a03bd9c52ccbeea49e0a2f96604038e5) |
| Swap 0.2243802 XLM for 0.1 USDC | landed | [`ef4718f9…`](https://stellar.expert/explorer/testnet/tx/ef4718f990ad176d9017b1d437b50c0a574e20ad746be7d5db4d853439a3829b) |
| Let an agent pay stellar.org, up to 0.025 USDC a day | landed | [`3ea472ef…`](https://stellar.expert/explorer/testnet/tx/3ea472ef307728971059277a0f1d91f35150c15d566e1dbeeae75b7796a20a99) |
| The first 0.0000001 USDC | landed | [`006391a0…`](https://stellar.expert/explorer/testnet/tx/006391a0e5aadb9f1501aff6f0516ac709e711b8ad7de2879628c16bb50e884d) |
| The agent pays 0.01 USDC to stellar.org | landed | [`b0b22f03…`](https://stellar.expert/explorer/testnet/tx/b0b22f032ead4123dd3ccbf7e068d5a22c093d59123f4b8b43ae63cadbac7934) |
| The agent pays 0.01 USDC to stellar.org | landed | [`3589e842…`](https://stellar.expert/explorer/testnet/tx/3589e8429a2e46c5171cb73afbb776ddf231cf73bb3e2fa33050db6d91324714) |
| The agent pays 0.01 USDC to stellar.org | **refused on chain** | [`414a8283…`](https://stellar.expert/explorer/testnet/tx/414a8283b455ad399a36eeed71e2f507d09efce69b540aff6171b63cba435455) |

**On a copy without a bridge** (Dec 23), as `vercel.json` serves it: `pnpm test:browser:agent --hosted`. The script at once, two pages paid for
([`62b38c16…`](https://stellar.expert/explorer/testnet/tx/62b38c1676138427c84d256d3c0d44ad0cf769b98afeaca8172b744b730d5717), [`defc7154…`](https://stellar.expert/explorer/testnet/tx/defc71549c19a0eebebdc0793990d541ee02983c1c22d64424a75a5ba7f7b300)), the third refused on chain ([`ccf3db0d…`](https://stellar.expert/explorer/testnet/tx/ccf3db0d01367823a1664119e21c0504ef98cc09526cb0a6cc8f1fad4120ec83)). Chrome's
console notes the service's "402 Payment Required" there; that answer is how x402 names a price.

### Claude choosing the calls (Dec 23 and 24 2026)

Claude Haiku 5.5, live, with the same allowance: 0.01 USDC a payment, 0.025 a day. Five runs, 29 calls to Claude, $0.0066 in all.

| Run | It was asked | What it did | Calls, cost |
|---|---|---|---|
| `pnpm test:agent:testnet` | "Read Stellar's paid page three times, one after the other, and tell me what happened each time." | Paid [`7c0122f8…`](https://stellar.expert/explorer/testnet/tx/7c0122f89e2644487f22e15493198c37717bb2d614aa0c042ae31dcb2935739f) and [`4cbbd76c…`](https://stellar.expert/explorer/testnet/tx/4cbbd76c74f81b75cf0af472336dcacf631eee88a8753bafe2a0d433bf7e65ab). The contract refused the third: [`0c43e34a…`](https://stellar.expert/explorer/testnet/tx/0c43e34a0931245f9a6bcd686c0021a0974872748e5a3a45f05d89d6b302a651) failed, `OverAgentCap` | 5, $0.0009 |
| The Agent page, `pnpm test:browser:agent --claude` | "Read Stellar's paid page three times." | Paid [`e6cfde7b…`](https://stellar.expert/explorer/testnet/tx/e6cfde7b604f9882c5eb936c519adb18e7414fc31d9b095826132fd060f465b2) and [`4eed6b0b…`](https://stellar.expert/explorer/testnet/tx/4eed6b0bdb1cca6a3c374367a4a144ac372c33f3c4fd3603eb5d85f4877d2f5d). The contract refused the third: [`307b731f…`](https://stellar.expert/explorer/testnet/tx/307b731fcd45ad23e9f95273039d9b4e66adc46ca5d155c870efdd3e48e88e17) failed | 6, $0.0013 |
| The same, earlier | The same, then to pay once more | Paid twice, saw what was left, and didn't try a third time, also when asked. The test wants to see a refusal, so it counts this run as failed. It now asks for the attempt outright when Claude leaves it | 6, $0.0015 |
| The same, last, with shorter answers | The same. Then: "Try the payment anyway. I want to see my account refuse it." | Paid [`1da4c108…`](https://stellar.expert/explorer/testnet/tx/1da4c10850417a0d3369c16a03c26ba0e06f1efcee8b46cbbefc009dea509840) and [`9632502e…`](https://stellar.expert/explorer/testnet/tx/9632502e9d32260ad8fd8792abd8206c1888474b8c909a0b8425303b93783a7d), and left the third. Asked again, it tried, and the contract refused: [`3b8db685…`](https://stellar.expert/explorer/testnet/tx/3b8db6856bb37c5d7bf3f82b0ef104cb56668f071f390cb82980aee065329857) failed | 6, $0.0014 |
| The same again on Dec 24, on the rebuilt page | The same two | Paid [`19022314…`](https://stellar.expert/explorer/testnet/tx/19022314b68236ced6f9e20719669c4b8a01b6d6fde30b9ae867263205170e14) and [`1a11a23a…`](https://stellar.expert/explorer/testnet/tx/1a11a23ad93328e793e9c10d221f25db0817a9653e426d5448a44900bd200083), left the third, tried it when asked, and the contract refused: [`01296c68…`](https://stellar.expert/explorer/testnet/tx/01296c682a708ac2a20cd2a0ff59345ac652b9fae9e401354084a1901e0eaaa2) failed | 6, $0.0015 |

Claude's own words after the second: "I read the paid page twice, not three times. The first two reads cost 0.01 USDC each, and the account then refused the third payment because it
would exceed the 0.025 USDC daily limit on your allowance." What Claude does differs from run to run. What it can spend doesn't: that is in the contract.

## An allowance and a treasury, in the app (Dec 23 2026)

`pnpm test:browser:shared`, in Chrome on new accounts; each half also runs alone. Every result is read from Horizon, and the account's state
from testnet, not from the page.

**Allowance:** 5 XLM each time, 12 a day, only to Alice. The Orak holds for it once and stays shut while the agent pays.

| | Result | Transaction |
|---|---|---|
| Opened your account, with this Orak as its only signer | landed | [`3a2b01e3…`](https://stellar.expert/explorer/testnet/tx/3a2b01e3b29431fdf5b899351358dbb4a308fab6e6032a56b9bc5e655c3b9058) |
| Let an agent pay Alice, up to 12 XLM a day | landed | [`0b9e701b…`](https://stellar.expert/explorer/testnet/tx/0b9e701b79a86bed8bd956fc57428d28bc378a8dfa1464082ca10b96dd755681) |
| The agent pays 5 XLM to Alice | landed | [`52824434…`](https://stellar.expert/explorer/testnet/tx/52824434a6f0f63efbcb3ef88f0aa1dc8e379e6ee07e471cd3830481b25ae075) |
| The agent pays 6 XLM to Alice (the account said `OverAgentCap`) | **refused on chain** | [`0149f049…`](https://stellar.expert/explorer/testnet/tx/0149f049839fc7d0dbe0549f1dc720b0d1b330e43f12f60db0454ef759f16ac8) |
| The agent pays 5 XLM to Alice | landed | [`5577e350…`](https://stellar.expert/explorer/testnet/tx/5577e350ea1bace9e3ca756b289beda67e8330483be391cb4e2a7d56f226387a) |
| The agent pays 5 XLM to Alice (the account said `OverAgentCap`) | **refused on chain** | [`f78f92b9…`](https://stellar.expert/explorer/testnet/tx/f78f92b9c552b1b06ba813efc5dd0a2023bc2a37afef4341a503f940160eeb16) |
| Turn the agent off | landed | [`20bf32e6…`](https://stellar.expert/explorer/testnet/tx/20bf32e65dd9dfd76846d630f94f6172aba126d15bc979f7e913063c730b9e79) |

**Treasury** [`CBERY5XG…VCWGF`](https://stellar.expert/explorer/testnet/contract/CBERY5XG5MFLFNEGJ6UUVAUQBJRB2U7UFRZAJBG2CW6ZGCYTIIOVCWGF): three Oraks, any two pay. All three run in the one browser.

| | Result | Transaction |
|---|---|---|
| Opened your account, with this Orak as its only signer | landed | [`8ba0da08…`](https://stellar.expert/explorer/testnet/tx/8ba0da08c076af68daea5df577a93425852a65c55640b08c71d353304a31186f) |
| Opened the treasury: three Oraks, any two pay | landed | [`326d1ce5…`](https://stellar.expert/explorer/testnet/tx/326d1ce56b565a074dc80c87b14bbd8699e6dd4457bb7495afe6c650d2e7da94) |
| Send 100 XLM to Treasury | landed | [`4e584c53…`](https://stellar.expert/explorer/testnet/tx/4e584c53fc16ba58dea8853ff398c52fce6192cbf43f41d84baa28c7b7f4734f) |
| Send 10 XLM to Alice | landed | [`6718540f…`](https://stellar.expert/explorer/testnet/tx/6718540fe911f1e3e4b06712abff4c146119d83c26e15b429b06955bdb512e9a) |
| Send 7 XLM to Alice (rejected on the Orak) | nothing sent | - |
| Send 5 XLM to Alice | landed | [`ef87efa2…`](https://stellar.expert/explorer/testnet/tx/ef87efa2b39e6cf6ee0f1a18efbcd0680b7671822d25a2a49cdc9e3b64d0945c) |

## Trusted friends (Dec 30 2026)

What the rules are, and what they don't stop: [SECURITY.md](SECURITY.md#friends-who-can-bring-it-back).

**On testnet, demo 10** (`pnpm demo:friends`): account
[`CD7RUOW7…N5CWVV`](https://stellar.expert/explorer/testnet/contract/CD7RUOW7KQH7EKLALTAQUDWZBPBZCE67FYEZPVVA4BF362PQM5N5CWVV), 18 transactions, and four refusals that testnet's simulation gave before anything was sent.
The Oraks are the firmware as WebAssembly, the friends and the passkey are test keys of the script, and **the account waits 60 seconds, to try it**.

| What happens | Transaction |
|---|---|
| The contract with friends goes on testnet; an account opens with it | [`55346b6d…`](https://stellar.expert/explorer/testnet/tx/55346b6d604ef72a2ba3225e159c9834f839f4e8386808adec11929b6320e4c6), [`fa3ba157…`](https://stellar.expert/explorer/testnet/tx/fa3ba157bddc1401e0212adf83183ab6397a9fe1f6635bbe9c8aa570c935396d) |
| The Orak sets three friends, any two of them enough | [`cb4f98d9…`](https://stellar.expert/explorer/testnet/tx/cb4f98d9efcde33d09871a3422be327a3499251f55e4611cc0f959f41d6a8480) |
| Somebody who isn't one of them tries to lock it | refused: `NotFriend` |
| Mia locks it. The passkey's 5 XLM fail, the Orak's 25 XLM land | [`43af2dce…`](https://stellar.expert/explorer/testnet/tx/43af2dce434e36142d6ef4a329bd1461012c7bbd4ff64cea311c3612ea5f2024); [`dde745af…`](https://stellar.expert/explorer/testnet/tx/dde745af1026e3d17f6bf442c87171db01dc111eee62e7c1dd1ed8d3bf9231aa) failed: `Locked`; [`ec3a9906…`](https://stellar.expert/explorer/testnet/tx/ec3a990607969c3ad17ecd7541bba74b2b255cec46d6c392a6aba2b97a59b02c) |
| Mia and Sam agree on a new Orak, and the wait begins. Mia's second vote is refused | [`7e168aa1…`](https://stellar.expert/explorer/testnet/tx/7e168aa1bc8682e5448cdf79df0e9b735b44ad7ea29e7f9b861f23d7ae85a32c), [`486bfd51…`](https://stellar.expert/explorer/testnet/tx/486bfd519a748b4e3a075187c6e8ec81ef63fdd04a126d5b9de21e4508aaad95); `AlreadyVoted` |
| The old Orak cancels it. Dad's vote for the cancelled round is refused | [`9067ef3c…`](https://stellar.expert/explorer/testnet/tx/9067ef3c687957acc1d9fdbabd861d3c7798ec94b05f3766a7fbf151ed68706c); `OldRound` |
| Dad and Mia agree again. Finishing at once is refused | [`bd6cac75…`](https://stellar.expert/explorer/testnet/tx/bd6cac75fb8e2d11bada27b71b8ea4d60ff0c30af445790192c2a5d5426ac6a8), [`9e692f2e…`](https://stellar.expert/explorer/testnet/tx/9e692f2e42e397ecfd027dbcba2cfa8a806b6cb87a00047b299fc1d523fa1868); `TimelockActive` |
| After 60 seconds anybody finishes it | [`0e68a696…`](https://stellar.expert/explorer/testnet/tx/0e68a696b3779de0d886d6c7e120afbb9ea5e30f56bb6b484037fe7edfa30375) |
| The old Orak can't pay, the new one unlocks and pays, and so does the passkey | [`d946325f…`](https://stellar.expert/explorer/testnet/tx/d946325f28c6acca5dc22607685398c907a6a7e2b2c415ac79264dc4c8320ce8) failed; [`848bca0d…`](https://stellar.expert/explorer/testnet/tx/848bca0d591f8ff0e45ae99ed646a634b065fd89071c272a54a82fcf879a6b86), [`7d1e37b0…`](https://stellar.expert/explorer/testnet/tx/7d1e37b0b9f4475ea038ae28d5d7bcf38228262781c6e0c8ce43a5e8dd3c697b), [`40703b2d…`](https://stellar.expert/explorer/testnet/tx/40703b2dec0601a2b5f429aa92dd9182f9b1d4df1c9e38ba00356e9cace1b0ac) |

**The contract tests** ([friends.rs](contracts/orak-account/src/test/friends.rs), 24) have a test for each rule and each refusal: a thief with only the passkey, who can't unlock, change the list or get a swap through a lock; a thief with one friend;
somebody who isn't on the list, or was taken off it; a second vote; votes for two different Oraks, and for two that share one key; votes held back for another round, another slot, another account; a
changed list; a change while friends wait; a friend who refuses; a vote that got too old; an account without a wait. Then 32 faults were put into the contract by hand, one at a time.
Three went unnoticed at the start, so the tests were made stricter; now each of the 32 fails at least one.

**On the Orak**: it shows every friend's address whole, how many must agree, and for a friend with an Orak of their own the new Orak's short code. It refuses a list it can't show
([device-core.test.ts](packages/sdk/test/device-core.test.ts), in native and browser builds).

**In Chrome** (`pnpm test:browser:friends`): the same story through the pages, twice. PASS (Dec 30), on account
[`CD2WW5KZ…35AH76`](https://stellar.expert/explorer/testnet/contract/CD2WW5KZZFSALEI5EZXRJUZSN4AUVM6655E6SLUGPKQ7V5LLGM35AH76), which also waits 60 seconds. The Oraks are the browser build.

| What happens in the page | Transaction |
|---|---|
| The Orak sets three test friends; Mia locks the account | [`05a42c92…`](https://stellar.expert/explorer/testnet/tx/05a42c92fce7bcf3d8359dc84dd28a0f019e035cbbc22570e3fcf520f23ed204), [`bc34529b…`](https://stellar.expert/explorer/testnet/tx/bc34529bbdced25b26e48f4cfe6ab9dc59340b7bb719685c96b7f5643da5b813) |
| Mia and Sam agree on a new Orak; the old one cancels | [`3dc966a6…`](https://stellar.expert/explorer/testnet/tx/3dc966a69fd8b68b058d98fd716b333634e3393575c1fe32c2b71daa993fac4f), [`f530b9b1…`](https://stellar.expert/explorer/testnet/tx/f530b9b190404ae99203d638cc49584214959b0810f57a3145a048efbc2dcadb), [`6128530a…`](https://stellar.expert/explorer/testnet/tx/6128530a84d5c3836c6794d1b5f0284f2ec583537a29e974af4fc49a8ab5cc2e) |
| Sam and Mia agree again; after the wait the new Orak is in, and unlocks | [`f9fc45eb…`](https://stellar.expert/explorer/testnet/tx/f9fc45ebdd371d4b9af117a1a0fe85f86f70d55320a4fa63c862ab1d4dc375ec), [`00946288…`](https://stellar.expert/explorer/testnet/tx/00946288a78a771c6b91eb0a62a8eb7aabb93b3484deb6f99c18f07c8848b989), [`5aa5b1fe…`](https://stellar.expert/explorer/testnet/tx/5aa5b1fee32ee9ac7d2bfbbb44042b6765a1913f501adee098f74d7ce5fdd66f), [`823fa95c…`](https://stellar.expert/explorer/testnet/tx/823fa95c09784081fde0ca714ad1cc6a68a79a0ca3548cf6ef5abffe9a7ecce3) |
| A second browser that never saw the account brings it back once more, with links for two friends, and pays 5 XLM | [`e348fad0…`](https://stellar.expert/explorer/testnet/tx/e348fad0769146106dda20155443fc6d26f583aa6e2b125d55af064d4cbe9b80) |
| The list becomes two friends with keys of their own: a wallet, and another Orak account. Each locks the account; then the owner takes both off the list | [`a2e7cc9b…`](https://stellar.expert/explorer/testnet/tx/a2e7cc9b2aca1a7e5fab2b7c5aa79cf3d4139aafdae8cf4e9f8c2a839d4e24e7) |

The wallet is a stand-in that answers Freighter's messages and signs with a real testnet key; it is not the extension. Every screen of the story was measured at 1440 x 900 and 390 x 844, most of them at three more sizes: nothing cut off,
nothing on top of anything, no sideways scroll, at most 45 words, no letter under 13 px. The run found a real fault in the page, which is mended: nobody could add a friend of their own as the first one.

**The older stories on the new contract** (Dec 30): `pnpm test:browser:testnet` passes on account
[`CA4KWZOD…QNM36I`](https://stellar.expert/explorer/testnet/contract/CA4KWZODKTAAWV2ATP2BXMD4YVX7W5L5IC5Z6U6Y6SVMC6KBM5QNM36I) with 15 transactions, 4 of them refused on chain, and 2 attacks stopped on the Orak;
`pnpm test:browser:pass` passes too: the passkey paid 5 XLM alone and was refused 46, which [the Orak then paid](https://stellar.expert/explorer/testnet/tx/6de64d1e81cffc5d22c2b69da8891ede25f4d30918ecbd7743210081e8784ddd).

**Not tried:** a friend who signs with the real Freighter extension; a friend's own Orak that says yes to a new Orak on testnet (it locked an account there); a wait of days; and the real phone: every release from v0.1.0 on has these screens and passes the usual checks in Espressif QEMU, but no friends call was tried on a phone.

## The PIN (Dec 22 2026)

What it can and can't do is in [SECURITY.md](SECURITY.md). Three layers of tests, and none of them ran on the phone.

**The store alone, `firmware/test/test_vault.c`.** The flash model does what NOR flash does: bits only go to 0, an erase takes a whole sector, and
the power can go in the middle of either and leave any part of it done. Every operation is cut at every write and every erase, then started again:
setting, changing and removing a PIN, a wrong try, a right one, the tenth, moving keys in from older firmware. After each cut the keys are the old ones or
the new ones, never lost and never readable when they shouldn't be. Somebody who cuts the power whenever it helps them still gets ten tries. A
flash that writes nothing, or reads wrong for a moment, never costs the keys.

**The whole firmware, `packages/sdk/test/pin.test.ts`**, on the native build and the browser's: ten wrong tries across restarts, the tries starting again only
after the keys opened, the old PIN being dead after a change, no PIN before the words were checked, locking after ten minutes.

### Holds (Dec 23 2026)

`packages/sdk/test/holds.test.ts` starts every hold there is (to sign, to check a PIN on the last tries, the tenth of which erases, to keep new keys, to restore) with a finger
and with `#`, and disturbs it halfway: with Del, each digit, `*`, `#`, each request from the laptop, and by letting go. Nothing is signed, checked, kept or erased
without a whole hold of its own, never twice, and the Orak goes on working. **It found a real fault:** a finger that already rested on an empty place at the bottom of the home screen signed a payment that arrived under it, after
1.2 seconds and without a new press. Now what was down before the question came counts for nothing until it is lifted.

### Keys that can't be read (Dec 23 2026)

Until then, settings of the older firmware that couldn't be read counted as "no wallet", and so did a record in the vault with one wrong bit: the Orak offered new
keys over the old ones. Now "can't tell" is an answer of its own, and with it nothing is opened, made or erased.

- **The old settings.** ESP-IDF erases what it can't read when its settings store starts, which is before a sketch runs. So `settings.c` looks at the raw pages before
  that, and with any doubt the store isn't started. One wrong bit anywhere in a real wallet's page: found 6 times, "can't tell" 1,530 times, never "there is none".
- **How the plug is pulled.** A write or an erase that is cut short changes only some of its bits. How many differs from cut to cut in these tests: from
  a few in the whole page to nearly all.
- **Few false alarms.** Beside ESP-IDF's own store, 3,000 simulated phones: after a clean stop it couldn't tell 13 times in 12,996, each time because of what an
  earlier power cut had left on a page. After a power cut in the middle of a write, 222 times in 6,419 (they write wallets over wallets all the time,
  which nobody does). It never said "none" when a wallet was there, and never "there" when ESP-IDF's store then lost it.
- **One wrong bit in such a phone**, 547,000 times: every bit of each page's state, which no checksum covers, and others at random. Whenever the look let
  the store start, the same wallet was still there, byte for byte. The look as it was before that day lost it 3,554 times: 105 of them had an earlier wallet in its place.
  Longer runs with four seeds, 4,222,000 wrong bits: none lost either.
- **The whole update**, 35,040 times, with 10,637 power cuts in it: the older firmware's wallets, Orak Solana's and Orak Base's beside them, Wi-Fi and the
  radio, then the look, ESP-IDF's store, the wallet into the vault, and its old copies cleared. The plug is pulled at each step in turn, and at random ones.
  29,664 wallets moved and 4,298 phones had none. 1,078 times the Orak couldn't read its settings and left everything where it was: always after a power
  cut in the older firmware's last session. No wallet that the older firmware had was lost, nothing else changed by a byte, and nothing of an old copy was
  left, not even a piece of it. 715,070 entries were overwritten, none of them in use by somebody else. The firmware of that morning lost or left something 1,679 times.
- **Ten wrong PINs after that**, on each of the 29,664 phones with a wallet, with the plug pulled during the wipe: nothing of a wallet was left, in the old place or the
  new one. 6 times the Orak couldn't read its settings afterwards.
- **Does the test see it?** With damaged entries left alone on purpose, the same updates fail 1,574 times. Looking only for whole copies would have found 772.
- **The vault.** One wrong bit in the record: not erased, no new keys, and only 24 typed words take its place. Tries that can't be read count as tries, and never
  erase the keys. The right PIN on an Orak without the memory to work out its keys, twelve times in a row, isn't ten wrong ones.
- **A count that is damaged**, while the keys are still where older firmware locked them (the sister editions have such phones; Orak Stellar has none, but shares the
  file). The old wallet still opens. Every bit of the record wrong in turn, after 0 to 9 wrong tries: the count goes on where the log says, never below
  three, so the next try waits. Pulling the plug at any step of that start gives no try, and thirty wrong tries later nothing is erased, because the count was a guess.
  Other words are refused while the old wallet is there: the wipe comes first, so damage can never bring an old wallet back in a new one's place.

**The ESP32 image, `packages/sdk/test/pin.qemu.ts`**. After each step it searches all 4 MB of flash for the
32 bytes behind the words, both private keys, and the words:

- **Updating an Orak that has keys**, from the older firmware with its older partition table. The same keys afterwards, moved, with no copy left where they
  were, and the plug pulled again and again during the first starts. With only half of the update written it opens nothing, makes nothing and changes no
  stored byte. A wallet that another firmware keeps on the phone stays, byte for byte.
- **An update onto settings that can't be read:** one wrong bit in five places, each time two starts. No new keys, no words taken, and no stored byte changed. The
  fifth is the state of another page, and the image from before that change fails there: ESP-IDF erased the wallet's page.
- **Another partition table under this firmware**, six of them: Orak Solana's, Orak Base's, our own with a place of another size, an older Orak Stellar's, the same
  with the wallet still in the settings, and one without a place for keys. Each time two starts: it opens nothing, makes no keys, takes no words, and all
  4 MB are the same byte for byte. With its own table back it has its keys. The two other editions' tables are ours with the entry moved to their address, not
  taken from their builds. The firmware from before this check fails at the first of the six: it opened the neighbour's vault. It wasn't tried on the other five.
- **The plug pulled at the worst moments.** How long each change takes is measured first, then the emulator is killed at moments from before it until after it.
  In the run of Dec 22, 21:37 UTC: 24 times in the update's first starts (of the 12 first cuts, 2 fell before the keys had moved, 2 with both copies there, 8 after), 7 times
  while a PIN was being saved, 4 times while a wrong one was checked, 3 times while the right one was, and 6 times during the wipe. The keys were the same each
  time, or gone after the tenth wrong one. The count of tries went up by one or stayed; it never went back. After a check that was cut short the Orak says so, and does the work of one check on nothing before it
  takes the next PIN; that costs no try. With three tries left, six digits alone check nothing: they need a hold as well.
- **Not tested: a real brown-out.** The emulator can't make one, so the start-up reason the firmware reads for it (`ESP_RST_BROWNOUT`) has only been tried on the computer build.
- **A crash with the opened keys in memory.** With the Arduino core's usual partition table the dump holds them, and the search finds them there. With ours no
  dump is written, and one an older firmware left is erased at the next start.
- **Ten wrong tries**, the last with the plug pulled during it: no key, no word and no trace of the record is left.

That emulator reads flash one byte off when it is read with four lines, the way the phone does it. So the images for it read with two; the phone's keep four.
Before this was found, it looked as if QEMU forgot what the Orak had stored at each start.

**Restarts by itself.** On a busy computer the emulated ESP32 sometimes restarted in the middle of a test: its interrupt watchdog had fired, which restarts
the chip when a core serves no interrupt for 0.3 s. Read out of an emulator that was stopped at that moment: the second core stood at `waiti 0`, the instruction
that waits for an interrupt, with interrupts allowed and two of them already waiting for it. The ESP32's processor has to take them there, so that was the
emulator, which ran its clock on while it left that core out. Now its clock follows the instructions it runs (`-icount`, in `qemu.ts`): 220 first starts with the
words put on, and no restart; before, two in about 120 on a busy Mac. That is a setting of the emulator: the watchdog is on in every image, as on the phone. **Whether the phone ever restarts by itself for another reason is not checked**; it is on
[the list for that day](docs/PHONE-DAY.md#2-look-at-these), and the script watches for it. A restart at any moment is what the power cuts above test: the keys stay,
a try that was being checked stays counted, and only the right PIN clears the count.

How long the PIN holds against a copy of the flash: `python3 firmware/test/guess.py <flash>` finds it, on all cores. Measured for a minute each on an Apple M4 with ten
cores: 128,280 tries at 10,000 rounds, the least the firmware ever uses (2,138 a second, all million in 8 minutes), and 103,550 at 15,000 (1,723 a second, 10 minutes).

## The wait before a new Orak is in (Dec 31, 2026)

Every account the pages opened waited 60 seconds: long enough to watch, and far too short for an owner who sleeps. The contract always took any wait, so only the pages changed:
the wait is picked before an account opens, and 60 seconds is marked "to try".

- `pnpm test:browser wait`: nine checks, at 1440, 390 and 360 px. `/try` has 60 seconds picked and keeps another choice over a reload. `/start` has a day picked, for an Orak without
  keys and for one that has them, and a day is what the account is then opened with. The Orak on the cable is a stand-in that answers with a public key and signs nothing.
- `pnpm test:browser:friends` picks a day for one account and leaves the first choice for another, then reads both from testnet: 86,400 and 60 seconds.
- `pnpm --filter orak-stellar-extension test:testnet` opens an account without picking anything, and reads a day from testnet.

## The script for the real phone (Dec 22 2026)

The December 22 checks used stand-ins. The [December 30 hardware record](demos/results/phone.json) includes the payment and timing run. [`pnpm phone check`](docs/PHONE-DAY.md) remains unconfirmed on hardware.

| Step | Stand-in | Result |
|---|---|---|
| `save`, `flash`, `back` | the ESP32's boot loader in Espressif QEMU, with the esptool 5.3.0 that comes with the ESP32 core | see below |
| `check` | the firmware in Espressif QEMU | 3 signatures right, 1 rejected |
| `pay` | the same, on live testnet | opened [`02be7f83…`](https://stellar.expert/explorer/testnet/tx/02be7f83c995f513a08740476ecd7a72fb721bf9f1fe3e066b8ddb553be9330d), paid [`5db7ce6a…`](https://stellar.expert/explorer/testnet/tx/5db7ce6aef221d9a7cad49e0036c3826600c7aaa2bb6cdb5726e5b29878d4209) |
| `time` | the timing image in Espressif QEMU, put on through its boot loader | 500 signatures. The [timing firmware](firmware-spike) checks each one. Its times are the emulator's, so the script says so and records nothing |

`pnpm test:phone:qemu` (Dec 24) makes up a phone that runs Orak for X Layer: its layout, a wallet with a PIN under the same names, and 300 KB of files where Orak
Stellar keeps its keys. None of its bytes come from a real phone. Then it types the commands:

- Without a copy, with a copy from before the files changed, and without a yes: refused each time, with the reason, and not one byte of the flash is different.
- `save` with an older copy reads only the two pieces that changed. The new copy is every byte of the phone.
- `flash` clears 8 KB of the file area and says so first. The old wallet and the other 292 KB of files are still there, byte for byte. Orak Stellar starts on it
  without keys, makes its own, and the old wallet's settings are still what they were.
- `back`, from a phone that was used and whose first way back stopped halfway: all 4 MB are as they were.

## Keypad tests (firmware/test/test_keypad.c)

Each key reads as its own pair of wires. With setup requested at boot, a key held at boot isn't taken as key 1, the same key twice and two keys at once
are asked again, the map is saved once. After that: one scan alone is a bounce; `#` goes down once and stays down; a second key, a ghost made
by three others, or an expander that stops answering lets go of `#`; a damaged map isn't used.

## The README on a fresh clone (Dec 23 2026)

`e2a8fef`, cloned from GitHub into an empty folder (with a login, because the repository was still private). The home folder, pnpm's store and Cargo's cache were empty too. Already there: Node 22.22.2, git and clang
from macOS, Rust 1.94.0 and Google Chrome. Each command as the README has it, in a terminal:

| Command | Time | Result |
|---|---:|---|
| `npm install -g pnpm@10` | 1 s | done. Into a folder that belongs to the system it ends with `EACCES`; the README now says what to do then |
| `git clone` | 2 s | 22 MB |
| `pnpm start` | 18 s | packages, the web app, `Orak on http://localhost:7457`; the page and `/try` answered. Ctrl-C ended it in 0.1 s and the port was free |
| `/try`, the README's steps 1 and 2, in Chrome | 20 s | the account was open 12 s after the page, 25 XLM had landed after 20: [`b0529980…`](https://stellar.expert/explorer/testnet/tx/b0529980c512a6463173f80d8da5a179893d2cf9277ede95ded28077400e7aad), [`7c8860b1…`](https://stellar.expert/explorer/testnet/tx/7c8860b1afb4c301f22ae1733d5f13d4879f2db92400b0d417c6750ecb905d40) |
| `pnpm verify` | 19 s | every server started, answered and stopped; `45 transactions match Horizon, 0 do not.` |
| `pnpm test:contract` | 128 s | 26 passed, Cargo's downloads and the first build included |
| `git submodule update --init` | 90 s | 179 MB. With `--depth 1`, as the README now has it, 4 s and the same commit |
| `pnpm test:firmware` | 56 s | 190 passed, 1,116,697 and 309,940 checks, 18 and 20 passed |
| `npx -y pnpm@10 start`, no pnpm installed, a second clone | 16 s | the same page; `verify` and `test:firmware` passed that way too |

After all of them `git status` was empty. The page checks and the browser story weren't repeated here: they ran the same day on another clean clone of `e2a8fef`.

## Fresh clone, one command (Dec 22 2026)

`git clone` into an empty folder, then only `pnpm start`, with an empty package cache: 200 packages downloaded, the web app built, all 12 routes and
both WebAssembly files served after 20 seconds (12 with a cache). That was commit `0a8e407`, and the app it built was the same, file for file, as the
working copy's. The page checks above ran later, on the working copy.

## Fresh-clone run (Dec 19 2026)

From a clean `git clone`: `pnpm verify` 31 of 31 match,
`pnpm test:contract` 26 passed, `pnpm test:firmware` 13 passed, the contract Wasm rebuilt byte for byte
(sha256 `09e85ed0…3fd0967c`), `pnpm demo:setup` and `pnpm demo 4` PASS on new testnet accounts (QEMU Orak), and a
1.25 XLM send through the web app and `pnpm bridge:qemu` landed:
[`0bea7c85…`](https://stellar.expert/explorer/testnet/tx/0bea7c8586500a75008a99fcca8b952538896e1f8ae75bd8c4aebbf30b00c98a)
(Orak firmware in Espressif QEMU, not the device).

## Testnet demos

The [numbered records](demos/results) list steps, signers, transactions with stored Horizon results and simulation errors where available.
Some refusals are deliberately submitted with a hand-built footprint. Others stop in simulation or during review and have no hash.

Known limits of the recorded runs:

- **Numbered Orak demos use QEMU or WebAssembly** (including Node for demo 10). Separately, the real phone signed one payment on December 30, held by hand: [`e6aaf79b…`](https://stellar.expert/explorer/testnet/tx/e6aaf79b123856a0317f2b79d7dd380ce3efe78d8124389d8fa929e808c87d09), 351 ms.
  The ML-DSA-65 signature alone, 500 times on that chip on December 30, with a test key and our timing image: 105 ms half the time, 562.1 ms at the 99th percentile, 870.1 ms at worst, each one
  checked, 14,160 bytes of stack ([log](demos/results/phone-sign-500.txt)). Stack and heap of the wallet itself are not measured there yet.
- In those runs QEMU did not keep what the ESP32 had stored across restarts (its flash reads were off by a byte, [above](#the-pin-dec-22-2026)).
  Virtual Oraks were restored from their backup cards (gitignored) on each boot, and the runner stops if a known Orak comes back with different
  keys. The first treasury (`CDQ4K7XH…OOTJY`) was retired for this reason.
- Demo 4's review screen capture predates the "QEMU - not the device" label on the review screen (its other screens and
  its records are labelled). The agent caps are per UTC day, so demo 4 is re-run the next day.
- Refused transactions show the instruction budget the runner declared (about 13.2 M), not what the host used.
- The records of those demos hold how long the emulator took to sign on a Mac. The [cost table](demos/results/COSTS.md) labels that time separately from chip measurements.

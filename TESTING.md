# Testing

| Suite | Command | Count | Runs against |
|---|---|---:|---|
| Account contract | `pnpm test:contract` | 26 passed | soroban-sdk 30 test host (native), real ML-DSA-65 / ed25519 / P-256 host functions |
| Firmware logic + SDK | `pnpm test:firmware` | 59 passed | 18 on the network fee, top-ups and storage prices (real XDR, no chain), 41 on the firmware's C/C++ (oa.c, words_in.c, stellar.c, keys.c, bip39.c, ui.c, ed25519, mldsa-native), once as a native build with ASan/UBSan and once as the browser's WebAssembly |
| The phone's keypad | `make -C firmware/test keypad` (part of `pnpm test:firmware`) | 20 passed | the board's own scan, map and debounce code, on an electrical model of the 3x4 matrix behind its PCF8574; not the real keypad |
| Typing the 24 words | `make -C firmware/test words` (part of `pnpm test:firmware`) | 18 passed | the word entry alone, in C with ASan/UBSan: which words fit which keys, taking back, the 24th word, the list of words that don't add up, wiping |
| The same on the ESP32 firmware | `pnpm test:words:qemu` | 7 checks passed (Dec 22) | the real firmware image in Espressif QEMU, each press as the two wires a keypad key joins; not the phone |
| Every page in Chrome | `pnpm test:browser` | 68 passed: 24 page checks, 24 with testnet cut off, 6 without WebGL, 6 for the shared vault, 8 on the phone | the built app from `pnpm start`: 12 routes at 1440 and 390 px; no overflow, console errors or controls under 44 px, one h1 each. Then the flip phone: a hold on its screen, `#` on its keypad and on the computer's keyboard, `*` to reject, letting go early, folding shut, and the same without WebGL. Then with testnet out of reach or taking no writes (below) |
| Browser story on testnet (demo 9) | `pnpm test:browser:testnet` | Recorded run: PASS, 14 transactions + 2 attacks stopped on the Orak, 198 s (Dec 22). Latest run, on `14670d7`: every step ended as it should, then the script's own check stopped, [see below](#the-latest-browser-story-dec-22-2026) | live testnet from an empty browser; each hash checked on Horizon |
| Testnet demos 1-7 | `pnpm demo` | 7 of 7 PASS, 31 transactions | Stellar testnet RPC + Horizon; Orak signatures from the firmware in Espressif QEMU |
| Recorded runs vs Horizon | `pnpm verify` | 45 of 45 match | Horizon testnet, no keys |
| Web app with the QEMU Orak | `pnpm bridge:qemu`, driven by Playwright (Dec 17 and 19) | 3 sends landed, for example `9ea9f6e3…` | testnet, Orak firmware in Espressif QEMU |

CI has no graphics card, so there the page checks run against the still picture of the phone, with the same screen and keys laid over it. The 3D
phone itself is only tested on a computer that can draw it.

CI (`.github/workflows/ci.yml`) runs the contract tests and build, the firmware tests on a WebAssembly file it rebuilds from source, type
checks, the web build and the page checks. A last job builds the Docker image with the README's
command, checks that it runs as a normal user on this computer only, and runs the page checks against it. The testnet suites are run by hand: they
depend on friendbot.

No test that proves something on a chain uses a mocked client or a stub RPC. The page checks do break the network on purpose, to see what the app
shows then: next section. The contract tests use the Soroban test host; every
other chain step goes to testnet.

## Contract tests (contracts/orak-account/src/test.rs)

Accepted: the Orak's hybrid approval; an end-to-end Orak transfer; passkey payments under the daily limit; an agent
paying an allowlisted merchant within caps; a 2-of-3 treasury end to end with two devices; passkey proposes a rotation,
the Orak cancels, the timelock finishes it.

Refused: ed25519 alone (missing PQ); a stolen ed25519 with a forged ML-DSA signature; the wrong ed25519 key; the wrong
context; signatures over another payload; a signature for one amount used for another; a replayed authorization;
over the daily limit; a forged passkey assertion; passkey changing settings or moving other tokens; agent off the
allowlist; agent over its caps; agent touching other tokens or settings; an agent signature under the Orak domain;
an unknown slot or empty proof; below the treasury threshold; settings without an Orak; bad constructor configs.
Plus `cost_of_one_orak_approval` (3,396,915 CPU instructions on the native host).

## SDK and firmware-on-host tests (packages/sdk/test/device-core.test.ts)

Keys: SEP-0005's published account 0 (`GC3MMSXB…YCYZBTPJQ`); the same ed25519 and ML-DSA-65 keys as independent
BIP39 / SLIP-0010 / FIPS 204 code (@scure, @noble); restoring twice from the same words gives the same keys; words
with a bad checksum are refused; new words never leave the device (no reply carries them).
Signing: decodes a transfer and signs with both keys for Protocol 30 auth preimages type 9 and type 10; ML-DSA-65
byte for byte equal to noble's deterministic FIPS 204. Review: a swapped destination shows WON'T SIGN (a hold does
nothing, Reject answers); an understated amount is a mismatch too; unknown tokens are named, not guessed; a key
rotation on the account shows the new key's fingerprint; bytes it can't read in full are refused. Letting go early, or sliding
off the button, signs nothing, and a finger that slid off must lift before it can hold again. The keypad: `#` held for 1.2 s signs and a
short press doesn't; a `#` already down when the request arrives signs nothing; `*` rejects; `#` can't get past WON'T SIGN; digits mean
nothing to a request. Most tests run twice, on the native build and on the browser's WebAssembly.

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

One new KB for 30 days cost 10 XLM on testnet on December 22 at 10:08 UTC, and 123 at 15:23. Opening an account stores what 10.7 KB for 30 days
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

## The latest browser story (Dec 22 2026)

Commit `14670d7`, from an empty browser, 192 s. Nine transactions landed, four were refused on chain and two attacks were stopped on the Orak, as
they should be. Three were dear enough for a fee bump, paid for with "Pay it" on the page:

| | Charged | Transaction |
|---|---:|---|
| Open an account | 652.6529886 XLM | [`b270d505…`](https://stellar.expert/explorer/testnet/tx/b270d5059e589faf3187afeed36fa32972757ed4b63e0ae2fa57767d9b8d7290) |
| Ask for a key swap | 619.8569067 XLM | [`008b301b…`](https://stellar.expert/explorer/testnet/tx/008b301bb4af0fda26c7f872df1ac2bffd3804e669c02a80647086fb5011f8cb) |
| Ask again, after cancelling | 582.6865627 XLM | [`c49bf2f3…`](https://stellar.expert/explorer/testnet/tx/c49bf2f37a1e598a925a63008dea1f50993f0e1482379085640c5e4bfce1e216) |

The run itself ended with an error, not a PASS. At the end the script reads each transaction back from Horizon, and it looked for the opening's
instruction budget on the fee bump instead of on the transaction inside. That is fixed (`budget` in `apps/web/e2e/lib.mjs`), and the fixed reader
matches all 13 transactions of this run. The whole story has not been run again since: it costs about 1,900 test XLM.

## When testnet can't be used (Dec 22 2026)

The page checks break the network in the browser, on purpose, in three ways:

- **Cut off:** every request to stellar.org fails. All 12 routes still open at both widths, and `/try` shows the recorded transactions.
- **Writes blocked:** testnet's own answers, but friendbot and sending fail, and the opening fee in the reply is set to 40 XLM so the check doesn't depend on the day. Making keys works, opening an account fails, and `/try` shows the
  shared demo vault with its balance read live.
- **Too dear:** testnet's own answers, with the opening fee in the simulation's reply raised to 60,001 XLM, more than the faucet can
  give. The same vault, with the price in one line. At 42,909 XLM, about 4,000 per KB, the page still offers to open one, and says the price first.

In each, the three tabs of `/try` must show the recorded steps with their explorer links, and never an account that wasn't opened.

## The 24 words, typed on the Orak (Dec 22 2026)

The phone's 12 keys work as on an old phone: one press per letter, `0` for the next match, `#` to take it. Four matches are shown, so a word
takes 3.3 presses on average before it can be taken, over the whole list of 2,048.

- **What comes out:** the same ed25519 and ML-DSA-65 keys as independent code gets from the same words (SEP-0005's published phrase), and
  nothing is stored before the hold.
- **What stays in:** no reply carries a word. The browser build refuses words sent by the page, as the board does. While words are typed, the
  laptop's requests are answered with "busy" and change nothing on the screen.
- **A wrong word:** 24 words that don't add up offer nothing. The Orak lists them; the wrong one is picked by its number or with a finger and
  typed again.
- **Where:** `device-core.test.ts` on both builds, with keys and with a finger; `pnpm test:browser` in Chrome at 1440 and 390, with writes
  to testnet blocked; `pnpm test:words:qemu` on the ESP32 image: 131 presses, one word typed wrong first. Not on the phone.

## The script for the real phone (Dec 22 2026)

[`pnpm phone`](docs/PHONE-DAY.md) has not met the phone yet. Its steps were run against stand-ins:

| Step | Stand-in | Result |
|---|---|---|
| `save`, `flash`, `back` | the ESP32's boot loader in Espressif QEMU, with esptool 4.5.1 (the script uses the 5.x that comes with the ESP32 core; 5.x can't talk to a socket) | the copy, the new image and the restored flash are each byte for byte right; flashing without a copy is refused |
| `check` | the firmware in Espressif QEMU | 3 signatures right, 1 rejected |
| `pay` | the same, on live testnet | opened [`02be7f83…`](https://stellar.expert/explorer/testnet/tx/02be7f83c995f513a08740476ecd7a72fb721bf9f1fe3e066b8ddb553be9330d), paid [`5db7ce6a…`](https://stellar.expert/explorer/testnet/tx/5db7ce6aef221d9a7cad49e0036c3826600c7aaa2bb6cdb5726e5b29878d4209) |
| `time` | TIMEROW | |

## Keypad tests (firmware/test/test_keypad.c)

Each key reads as its own pair of wires. Setup on first boot: a key held at boot isn't taken as key 1, the same key twice and two keys at once
are asked again, the map is saved once. After that: one scan alone is a bounce; `#` goes down once and stays down; a second key, a ghost made
by three others, or an expander that stops answering lets go of `#`; a damaged map isn't used.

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

Each run writes `demos/results/<id>.json`: every step, the signer that produced it, the transaction, the Horizon check,
and the simulation error for refusals (the account's own error code, e.g. `Error(Contract, #5) OverDailyLimit`).
Transactions the account must refuse are submitted on purpose with a hand-built footprint, so the refusal is a FAILED
transaction on chain rather than only a simulation.

Known limits of the recorded runs:

- **Espressif QEMU or a browser, not the device.** The board is not plugged in; flashing, on-device sign time, stack and heap, and
  a physical hold are BLOCKED ([`pnpm phone`](docs/PHONE-DAY.md) does and measures them once it is).
- QEMU does not keep the ESP32's NVS across restarts. Virtual Oraks are restored from their backup cards (gitignored)
  on each boot, and the runner stops if a known Orak comes back with different keys. The first treasury
  (`CDQ4K7XH…OOTJY`) was retired for this reason.
- Demo 4's review screen capture predates the "QEMU - not the device" label on the review screen (its other screens and
  its records are labelled). The agent caps are per UTC day, so demo 4 is re-run the next day.
- Refused transactions show the instruction budget the runner declared (about 13.2 M), not what the host used.
- QEMU sign times (38-85 ms) are wall-clock time of the emulator on a Mac, not ESP32 time.

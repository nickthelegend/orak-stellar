# The Orak extension for Chrome

A site asks. Your Orak answers.

The extension carries a site's question to the Orak on your phone, or to one on a USB cable. The phone hears it over the same sealed line as [`/app`](../web/src/orak/store.ts)
([`packages/sdk/src/ring.ts`](../../packages/sdk/src/ring.ts)), and brings the answer back. It holds no key that can spend. Testnet.

| File | What it does |
|---|---|
| [`src/desk.ts`](src/desk.ts) | who may ask, one ask at a time, and every way an ask ends in a no |
| [`src/read.ts`](src/read.ts) | reads an approval or a whole transaction in full, or refuses it |
| [`src/answer.ts`](src/answer.ts) | read, show, ask the Orak, compare what it read, check both signatures |
| [`src/line.ts`](src/line.ts) | what every line to an Orak has: its screen, its public keys, one ask at a time |
| [`src/far.ts`](src/far.ts) | the line to the phone, or to the practice Orak in a window |
| [`src/cable.ts`](src/cable.ts) | the line to an Orak on this computer's USB port, through Chrome's Web Serial |
| [`src/landed.ts`](src/landed.ts) | finds a payment on the ledger by its approval's one-time number |
| [`src/db.ts`](src/db.ts) | all that is kept, in IndexedDB |
| [`manifest.mjs`](manifest.mjs) | one host (our relay), no permission. Why: [`store/PRIVACY-TAB.md`](store/PRIVACY-TAB.md) |

```sh
pnpm --filter orak-stellar-extension test             # the desk, the reader against the firmware, the manifest
pnpm --filter orak-stellar-extension build            # into dist/: load that folder unpacked
pnpm --filter orak-stellar-extension run pack         # the store's zip, and the download for the site
pnpm --filter orak-stellar-extension test:browser     # every refusal, in Chrome for Testing, with an account on testnet
pnpm --filter orak-stellar-extension test:testnet     # a shop is paid twice on testnet. `test:testnet phone`: a second browser is the phone
pnpm --filter orak-stellar-extension test:cable       # the same shop, with the ESP32 firmware in QEMU on the cable (firmware/tools/get-qemu.sh)
```

The browser tests load the packed zip and serve the built site (`pnpm web:build`). They need Playwright's Chromium, because Chrome itself takes no
`--load-extension`.

## A site that wants to ask

It uses [`packages/wallet`](../../packages/wallet), alone or in Stellar Wallets Kit. The module asks the extension when it is there and opens
Orak's page when it isn't. [`/shop`](../web/src/shop/till.ts) is a whole example.

`signTransaction` works through the extension. An Orak account is a contract, so it can't send a transaction. The site sends it from an account of its
own, with one payment or swap in it that needs the Orak's approval. The same transaction comes back with that approval in it and its fee worked out
anew. The sender signs after that.

## An Orak on a cable

In the extension's tab, press "It's on a cable." and pick the Orak in Chrome's list. A shop's ask then rings on it. Nothing goes over the relay.

- Chrome or Edge, on a computer, with a data cable. The extension's small popup can't ask for a port, so this is in its tab.
- One program has the port at a time. Close our web page or the phone script if they have it.
- The HW-951's USB chip has no serial number, so Chrome forgets it when it is pulled out. The window then asks once more.
- It was tested with the ESP32 firmware in Espressif QEMU ([TESTING.md](../../TESTING.md#an-orak-on-a-cable-dec-31-2026)). It hasn't been tried with the real phone yet.

## Trusted friends

It opens accounts with the same contract as the site, the one that can have [trusted friends](../../SECURITY.md#friends-who-can-bring-it-back); a test compares the two files.
No site can ask for anything about friends through it. A list, an unlock, a lock or a yes to a new Orak is refused before the Orak sees it, also when it hides inside a payment.
The Orak's own page asks for those. Accounts that the extension opened before December 30's merge have the older contract and can't get friends.

## What it can't do

- Sites find it through our module. A site whose wallet list is fixed doesn't show Orak.
- A pairing with a phone lasts an hour at most, because the relay's rooms do. After that the extension shows a new code.
- When you reject in the browser, the Orak still shows the ask. The next one waits until you have answered it there.
- Any site can tell that the extension is installed. It learns nothing else until you allow it.
- A real Orak signed its first payment on Stellar testnet on December 30: [`e6aaf79b…`](https://stellar.expert/explorer/testnet/tx/e6aaf79b123856a0317f2b79d7dd380ce3efe78d8124389d8fa929e808c87d09). That was over USB, not through this extension. A phone in your hand runs the firmware as software, and the practice Orak runs it in your browser.

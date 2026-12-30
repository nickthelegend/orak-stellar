# An Orak in other apps

A module for [Stellar Wallets Kit](https://github.com/Creit-Tech/Stellar-Wallets-Kit).

| An Orak signs | It refuses, with the reason |
|---|---|
| a payment in XLM or test USDC | a payment in any other token |
| a swap between the two on Soroswap | every other call: `approve`, `deposit`, lending, vaults, other exchanges |
| with the [extension](../../apps/extension): one of these inside a transaction that you send | any other whole transaction, and messages |
| | any change to its own account, when another app asks for it |

It signs what its small screen can show in full, and nothing else. So it fits a checkout, a tip jar, or a page behind x402. It doesn't fit an app whose
main button calls that app's own contract. Testnet only.

```ts
import { OrakModule } from "orak-stellar-wallet";
import { authorizeContract } from "orak-stellar-wallet/authorize";

StellarWalletsKit.init({ network: Networks.TESTNET, modules: [new FreighterModule(), new OrakModule()] });

const { address } = await StellarWalletsKit.getAddress(); // C…: a contract account
await tx.signAuthEntries({ address, signAuthEntry: (e, o) => StellarWalletsKit.signAuthEntry(e, o), authorizeEntry: authorizeContract });
// then your app, or whoever pays its fees, sends the transaction
```

`authorizeContract` is there because Stellar's SDK puts only plain ed25519 signatures into an entry by itself. x402's Stellar client takes it too, as
`authorizeEntry` in its signer (from 2.34).

Your page needs one copy of `@stellar/stellar-sdk`, 17.4 or later: an approval made with one copy can't be read by another. `pnpm why @stellar/stellar-sdk`
shows how many there are.

## With the extension, or without

The module looks for the [Orak extension](../../apps/extension) each time. When it is there, the browser carries the question to it and no window of
ours opens over your site. When it isn't, Orak's page opens in a window, as before. You change nothing. `new OrakModule({ extension: false })` always
takes the page.

`signTransaction` needs the extension. Give it a transaction that your own account sends, with the Orak's payment or swap in it, simulated once. The
same transaction comes back with the approval in it and its fee worked out anew. Your account signs it after that. A whole example:
[`/shop`](../../apps/web/src/shop/till.ts).

## What you get when it says no

An `Error` whose `message` can be shown as it is, and SEP-43's `code`:

| `code` | `message`, for example |
|---|---|
| -3 | `Orak won't sign: it calls deposit` |
| -3 | `Orak won't sign: a payment in a token it doesn't know` |
| -3 | `Orak won't sign: an app can't change this account` |
| -4 | `Rejected on the Orak: …`, or `Orak's window was closed.` |
| -1 | `The browser blocked Orak's window. Allow it and try again.` |
| -1 | `Orak is busy with another request. Answer that one, then ask again.` (extension) |
| -2 | `Testnet doesn't answer. Nothing was signed.` (extension) |

The words after "Orak won't sign:" come from the Orak itself, except for the third.

## What your site needs

- It may not send `Cross-Origin-Opener-Policy: same-origin`, because the answer comes from a window. `same-origin-allow-popups` is fine.
- If your app works something out between the click and the question, the browser may block the window. The module then shows one button, "Open your Orak".

It isn't on npm. [`demos/paywall`](../../demos/paywall) puts it into Stellar's own x402 paywall. What an app can and can't do with it: [SECURITY.md](../../SECURITY.md#when-another-app-asks).

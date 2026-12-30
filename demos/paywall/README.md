# Somebody else's app, asking an Orak

The app is [Stellar's own x402 paywall](https://github.com/stellar/x402-stellar) (Apache-2.0), at commit `b8f68fb`. We run it; we didn't write it.
It picks a wallet with [Stellar Wallets Kit](https://github.com/Creit-Tech/Stellar-Wallets-Kit), asks for money, and shows a page once that is paid.
[`orak.patch`](orak.patch) is all we changed:

| File | Why |
|---|---|
| `useSWKConnection.ts` | one more wallet in the list: `new OrakModule()` |
| `useSWKSigner.ts` | an Orak account is a contract, so its signature goes into the payment through `authorizeContract` |
| `app.ts` | the server told browsers to cut the page off from windows it opens (`Cross-Origin-Opener-Policy: same-origin`). A wallet in a window needs `same-origin-allow-popups` |
| `env.ts`, `payment.ts`, `StellarPaywall.tsx` | it could ask for USDC only. With `PAYMENT_XLM=1` it asks for 1 XLM, which every new testnet account has |
| `package.json`, `build.ts` | the module as a dependency, `@x402/stellar` 2.34 for its `authorizeEntry`, and which Orak page to open |

```bash
ORAK_URL=http://localhost:5174 node demos/paywall/setup.mjs ../paywall
```

It prints the command that starts it. The payment is checked and sent by the public testnet facilitator at x402.org, which also pays the network fee.

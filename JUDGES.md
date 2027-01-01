# For judges

**The post-quantum hardware wallet.** A large payment needs two signatures made on the phone, ed25519 and ML-DSA-65 (FIPS 204), and Stellar checks both. The home page
rings with a quantum computer that has your old key. Its signature is genuine and [Stellar refuses it](https://stellar.expert/explorer/testnet/tx/5da55ac8b416ece165eb131e4d3173e7d8f67475289be69f53583657b289ebd5): our own test, with our own key.

## The product, in three minutes

```sh
pnpm start        # installs, builds, prints http://localhost:7457
```

Node 22 and pnpm 10 are enough. Open `/try`: make the Orak's keys, open an account on testnet, and hold to sign a payment. Then
**Attack it** and **Lose it**, in the tabs at the top. Everything that reached Stellar links to its transaction, the failed ones included. The
Orak there is the firmware's own logic compiled to WebAssembly: software, not the hardware, and it says so on its screen. A real Orak signed its first payment on Stellar testnet on December 30: [`e6aaf79b…`](https://stellar.expert/explorer/testnet/tx/e6aaf79b123856a0317f2b79d7dd380ce3efe78d8124389d8fa929e808c87d09).

Opening an account cost 0.52 test XLM on the morning of December 23, 2026. It cost over 1,000 for part of the day before, when testnet's storage was full, and that can come back.
The page shows the price first and the faucet pays it, more than once if it has to. If that isn't enough, or testnet is down, `/try` shows the shared demo vault instead: its balance, if testnet still answers, and its real past transactions.

## The chain, in one command

```sh
pnpm verify
```

It starts the bridge, in its three ways, and the web server once, asks them for answers and stops them. Then it fetches the 63 testnet transactions of the numbered demos (`demos/results/<number>-*.json`) from Horizon and checks that the 49 recorded as landed are
`successful: true` and the 14 recorded as refused failed on chain. No keys, about a minute. Expected last line:
`63 transactions match Horizon, 0 do not.`

## What to look at, in order

1. **The contract:** `contracts/orak-account/src/lib.rs`, `verify_oraks` and `__check_auth`, then `friends.rs`. 56 tests, 6 of them on Falcon-512: `pnpm test:contract`.
2. **What the Orak does before it signs:** `firmware/orak_stellar/src/core/stellar.c` reads the authorization bytes, and
   `src/app/oa.c` compares them with what the laptop claimed and runs the signing job. `pnpm test:firmware` checks that C
   code against independent implementations, as a native build and as the browser build.
3. **Demo 9, the browser story:** `demos/results/9-browser-orak.json`, made by `pnpm test:browser:testnet`. Demos 1 to 7 are the same
   firmware as an ESP32 image in Espressif QEMU.
4. **An address swap:** `demos/shots/9-browser-wont-sign.png`. The Orak shows the attacker's address in red and offers only
   Reject. There is no transaction for that one, by design.
5. **A shop's payment link:** `packages/sdk/src/sep7.ts`, then paste one on `/app/send`. The live run is in
   [TESTING.md](TESTING.md#a-shops-payment-link-dec-22-2026), with its transactions.
6. **An agent with an allowance:** `packages/agent/src/x402.ts` pays, and nothing in `packages/agent` checks a limit; `__check_auth` does.
   The live run against Stellar's own x402 service is in [TESTING.md](TESTING.md#an-agent-that-pays-over-x402-dec-22-2026). On the page: `/app/allowance`, then `/app/agent`.
7. **A passkey for small payments:** after your first payment on `/try`, press **Add a passkey**. The contract refuses it over 50 XLM a day (`pnpm test:browser:pass`).
8. **Your own phone as the Orak:** **Use your phone** on `/try`. `packages/sdk/src/ring.ts` seals what the two say, `packages/relay` passes it on, and
   [SECURITY.md](SECURITY.md#the-orak-on-your-own-phone) says what that relay can still learn (`pnpm test:browser:phone`).
9. **An old account moves in:** **Bring your old account** on `/app`, with a sample if you have none (`packages/sdk/src/move.ts`, `pnpm test:browser:move`).
10. **Friends who bring a lost account back:** `contracts/orak-account/src/friends.rs`, and `demos/results/10-friends.json` for the whole story on testnet. On the page: `/app/friends`,
   **Use test friends**, then be Mia and Sam yourself. The wait is 60 seconds if you left the first choice on `/try`, to try it; a day and three days are beside it. What dishonest friends can do is in [SECURITY.md](SECURITY.md#friends-who-can-bring-it-back).

## What is not done

- **The real phone has signed one payment**, on December 30: [`e6aaf79b…`](https://stellar.expert/explorer/testnet/tx/e6aaf79b123856a0317f2b79d7dd380ce3efe78d8124389d8fa929e808c87d09), both signatures in 351 ms. One payment, one phone, one of our own test accounts. The numbered demos were signed by the same firmware in an emulator or as WebAssembly.
- The browser Orak's keys are in the browser's storage. It is for trying the product, not for holding money.
- The Orak's PIN slows down somebody who holds the phone. It doesn't stop somebody who copies its flash and tries every PIN on a
  computer ([SECURITY.md](SECURITY.md), with the time that takes). The flash itself isn't encrypted.
- The account's rules (daily limit, allowance, 2 of 3, key swap) are our own, in our own contract. They aren't a Stellar feature.
- **Friends**: the ones who signed so far were test keys, made by the page or a script, and one browser Orak, which locked an account. Freighter was a stand-in, not the extension. Accounts opened before December 30 can't have friends. Every released phone image has their screens, from v0.1.0 on, but nobody has tried them on the real phone.
- The Orak itself talks over USB only. The recorded demos' passkey is a software key, and the one in our browser tests is Chrome's virtual one, not a finger.
- "Use your phone" was tested with two Chromes on one computer, not yet with a real iPhone or Android phone. The Orak on that phone is software.
- An old account gives its XLM only. Other assets and the old key stay as they are. Freighter was a stand-in in our tests, not the extension.
- Payment links were paid live, but the shop in that run was ours: its account is real, its web site a stand-in.
- Claude chose the agent's calls in five live runs ([TESTING.md](TESTING.md#claude-choosing-the-calls-dec-23-and-24-2026)). You need your own `ANTHROPIC_API_KEY` for that. Without one, and
  on the online copy, a script uses the same tools, and it says so.
- The app's treasury runs its three Oraks in one browser. It shows the rule, not the safety of three devices ([SECURITY.md](SECURITY.md#a-treasury-any-two-of-three-oraks)).
- Testnet only, unaudited. GitHub's runners build the Docker image and open every page from it on each push; it was never deployed. The online copy is the static site alone. It reaches an Orak on USB from
  Chrome or Edge without anything installed; that was tested against the ESP32 firmware in Espressif QEMU, not with the real phone. When its agent runs, Chrome's console shows stellar.org's "402" in red; that is how x402 names a price.

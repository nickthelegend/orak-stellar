# orak-sdk

Talk to an [Orak](https://github.com/nickthelegend/orak-stellar), a hardware wallet that signs with today's key (ed25519) and a quantum-safe one (ML-DSA-65), and use the Stellar account that asks for both signatures. It reads accounts, builds payments, asks the Orak over USB, checks both signatures and sends the transaction.

**Stellar testnet only.** Nothing in it points at the main network.

```sh
npm install orak-sdk
```

## Read an account

No Orak and no key needed. Save it as `read.mjs` and run `node read.mjs`:

```js
import { accountInfo, server } from "orak-sdk";

// the account of the first real Orak
const account = await accountInfo(server(), "CCTN4GW6A76MZNE4JRX3PREOOZN3ALARKHEX4SJ4YYLBOKPX2TULS3BA");

console.log(account.balanceXlm, "XLM");
console.log("today's key:      ", account.oraks[0].address);
console.log("quantum-safe key: ", account.oraks[0].pqFingerprint);
console.log("wait to swap keys:", account.timelockSecs, "seconds");
```

## Ask an Orak

This one needs an Orak on USB, and a person who holds its key. Open an account for it first, at [orak-stellar.vercel.app/start](https://orak-stellar.vercel.app/start).

```js
import { Keypair } from "@stellar/stellar-sdk";
import { OrakLink, SerialTransport, TESTNET, addr, friendbot, i128, invokeAuthorized, orakSigner, server } from "orak-sdk";

const [port, account, to] = process.argv.slice(2);     // /dev/cu.usbserial-10 C… G…
const link = new OrakLink(await new SerialTransport(port).open());
await link.getHello();
const keys = await link.keys();

const payer = Keypair.random();                        // pays the network fee, and can't spend from the account
await friendbot(payer.publicKey());

const sent = await invokeAuthorized(server(), {
  payer, account,
  contract: TESTNET.xlmSac, fn: "transfer",
  args: [addr(account), addr(to), i128(10_000_000)],   // 1 XLM
  sign: orakSigner([{ slot: 0, link, keys, claim: { to, amount: "1", label: "Alice" } }]),
});
console.log(sent.simulation.ok ? sent.tx.explorer : sent.simulation.error);
link.close();
```

The Orak reads the amount and the address out of the bytes it signs, and compares them with your `claim`. If they differ, it only offers "Reject".

### With Falcon-512

An account can be opened to take Falcon-512 as well as ML-DSA-65. Then ask for it by name (from 0.2.0):

```js
if (!link.hello.falcon) throw new Error("This Orak has no Falcon key.");
const both = { ...keys, falcon: await link.falconKey() };
// … sign: orakSigner([{ slot: 0, link, keys: both, pq: "falcon-512", claim }])
```

The signature is 666 bytes instead of 3,309. Falcon's final standard isn't published yet, and the one real Orak doesn't have this firmware: so far it runs in Espressif's emulator and in the browser.

In a web page, import from `orak-sdk/browser`: the same without Node's USB, plus Web Serial (`WebSerialTransport`).

## What is not real yet

- **Test money only.** Stellar testnet, and nobody from outside has audited the code or the contract.
- **No secure chip.** The Orak is an ESP32. Whoever has the device and its flash can copy the keys out, and only a PIN stands in the way.
- **One real Orak has signed one payment.** Everything else ran on an emulator or in software.
- **The interface can change.** This is 0.2.0.

More: [how it works](https://github.com/nickthelegend/orak-stellar#how-it-works), [SECURITY.md](https://github.com/nickthelegend/orak-stellar/blob/main/SECURITY.md), [TESTING.md](https://github.com/nickthelegend/orak-stellar/blob/main/TESTING.md).

MIT, Copyright (c) 2026 Nivesh Gajengi.

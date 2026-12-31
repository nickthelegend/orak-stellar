# Privacy tab

Copy each block. The labels are Google's; if one has changed, go by its meaning.

## Single purpose description

```
Orak carries a website's request for a payment approval on Stellar's test network to the user's own Orak wallet, on their phone or on a USB cable, shows it in plain words, and returns the answer.
```

## Why each permission is needed

The manifest has no `permissions` entry. It has one host permission.

**Host permission justification** (`https://orak-relay.201-18-198-162.sslip.io/*`)

```
This is our own relay, the one connection between the browser and the user's phone when no cable is used. The extension posts end-to-end encrypted messages to it and waits there for the phone's answer. The relay can't read them. The extension needs the host permission because the relay sends no CORS headers. It has no access to any website.
```

An Orak on a USB cable needs no permission. The extension's own tab uses Chrome's Web Serial, so Chrome shows its list of ports after a click, and the extension gets only the port that the user picks.

Two more entries that a reviewer may ask about:

- `externally_connectable` (https pages, and pages on the user's own computer). Any Stellar site may ask through Orak, so any https page may send it a message. That gives the extension no access to the page. It runs no script in any page and reads none. A site gets nothing until the user allows it.
- `connect-src` in its content security policy names four servers: the relay, and Stellar's testnet RPC, Horizon and Friendbot. Those three allow every origin, so they need no permission.

What was left out, and why:

| Not asked for | Instead |
|---|---|
| `storage` | the extension's own IndexedDB |
| `tabs`, `activeTab`, `scripting`, content scripts | it never looks at a page |
| `sidePanel` | a full tab |
| `notifications` | its window opens in front |

## Are you using remote code?

**No, I am not using remote code.** All scripts are in the package. The policy is `script-src 'self'`, without `unsafe-eval` and without WebAssembly.

`account-contract.wasm` in the package is data. The extension uploads it to Stellar's test network when it opens an account, and never runs it. A reviewer may ask.

## Data usage

| Category | Tick? | Why |
|---|---|---|
| Personally identifiable information | no | no name, email or ID is asked for |
| Health information | no | |
| Financial and payment information | **yes** | the account's address goes to Stellar's servers and to sites the user allowed; so do approved test payments |
| Authentication information | no | no password, no secret key. Those stay on the Orak |
| Personal communications | no | |
| Location | **yes** | the category includes IP addresses, and our relay counts requests per address in memory. It writes nothing down |
| Web history | no | it can't see it. The list of allowed sites stays on the computer |
| User activity | no | |
| Website content | no | it reads no page |

Tick all three statements below the table. They are true:

- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

## Privacy policy URL

```
https://orak-stellar.vercel.app/privacy
```

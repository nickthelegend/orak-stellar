# How Nick uploads it

Nobody but you can do this: it needs your Google account and a payment.

## Before you start

1. Release the site from this branch. The store checks the privacy link, and pairing needs `/ring`. Open these four, each must show its own page:
   [/privacy](https://orak-stellar.vercel.app/privacy), [/extension](https://orak-stellar.vercel.app/extension), [/shop](https://orak-stellar.vercel.app/shop), [/ring](https://orak-stellar.vercel.app/ring).
2. Have this folder open: `apps/extension/store`.

## Your account (once)

3. Open https://chrome.google.com/webstore/devconsole and sign in.
4. Agree to the developer agreement and pay the one-time registration fee. The page shows the amount.
5. Open **Account**. Fill in the publisher name and your contact email, and confirm the email.

## The item

6. Click **Add new item**, then **Choose file**. Take `orak-extension-store.zip`. Click **Upload**.
   Not the zip from the website: that one has a `key` in it, and the store refuses it.
7. **Store listing**: copy each field from [LISTING.md](LISTING.md). Add the icon, the five screenshots in order and the small tile. Click **Save draft**.
8. **Privacy**: copy each field from [PRIVACY-TAB.md](PRIVACY-TAB.md). Click **Save draft**.
9. **Distribution**: free of charge, visibility **Public**, all regions. Click **Save draft**.
10. **Test instructions**: paste this:

```
No account is needed.
1. Click the Orak icon, then "Connect it". Click "No phone? Practice."
2. In the window that opens, click "Switch it on".
3. In the tab, click "Make them on it". In the practice window, hold "I wrote them".
4. In the tab, click "Open its account". It can take a minute or two: the test network's faucet is slow.
5. Open https://orak-stellar.vercel.app/shop, click "Connect a wallet", choose Orak, click "Connect".
6. Click "Pay 2 XLM". In the practice window, hold the button until the ring is full.
All of it is on Stellar's test network, with free test money.
```

## Its ID, before anybody installs it

Sites find the extension by its ID, and the store gives your copy a new one.

11. Copy the item's ID: 32 letters, in the dashboard's address and under the item's name.
12. In the repository, run `node apps/extension/scripts/store-id.mjs <the ID>`, commit it, and release the site again. Or give the ID to Claude.

## Send it

13. Click **Submit for review**. In the dialog, untick the box that publishes it by itself after the review. Confirm.
14. Google writes to you when the review is over. You then have 30 days: open the item and click **Publish**.
15. After that, and not before, the site may say that it is in the store.

If it is refused, the email names the rule. Give it to Claude as it is.

A new version later: raise `version` in `apps/extension/package.json`, then `pnpm --filter orak-stellar-extension build` and `pnpm --filter orak-stellar-extension run pack`. Upload the new zip under **Package**.

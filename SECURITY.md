# Security notes

Orak Stellar is unaudited hackathon software. **Testnet only.**

## How an Orak keeps its keys

Exactly as the firmware does it ([`vault.h`](firmware/orak_stellar/src/core/vault.h), [`vault.c`](firmware/orak_stellar/src/core/vault.c)):

- **What is stored:** 32 bytes, the ones behind the 24 backup words. The ed25519 key and the ML-DSA-65 key are both made from them again at every
  start. They lie in two flash sectors of their own, and no message sends them out.
- **Without a PIN they are not sealed.** The 32 bytes lie in the flash as they are, and whoever copies the flash has both keys. Every new Orak
  starts this way. The PIN is offered on its home screen, once the words are backed up.
- **With a PIN they are encrypted.** PBKDF2-HMAC-SHA512 turns six digits and 32 random bytes into a key that encrypts and a key that checks. Until the PIN is typed,
  the Orak can't sign and doesn't know its own address. Ten wrong tries in a row erase the keys.
- **A PIN slows a thief down, and that is all.** The ESP32-WROOM-32 has no secure element, and flash encryption and secure boot are off. Somebody who copies the
  flash can try all million PINs on a laptop in minutes. So replace a lost Orak the same day, with the passkey or another Orak.
- **What it does stop** is the laptop. Over the cable it never gets a key, and the Orak reads what it signs by itself. A computer that starts the chip's boot loader can still read or replace
  the flash ([the installer](#the-board-installer)).
- **The PIN was tested in QEMU, not on a real phone.** The one real phone that has run this firmware had no PIN.

The measured numbers and every limit are under [Limits and honest caveats](#limits-and-honest-caveats).

## What the design protects

- **A quantum computer with your old key gets nothing.** If ed25519 falls, a forged ed25519 signature is still refused, because the account also wants
  ML-DSA-65 (FIPS 204) for the same payment (demo 1, contract tests).
- **An account opened with Falcon-512 takes either of the two, never neither.** That makes it as strong as the weaker one: a thief who can forge ML-DSA-65 or Falcon-512 and has
  the ed25519 key can pay. An account opened without it has no Falcon code at all. The Falcon key comes from the same 32 bytes, and the signer uses whole numbers only and is wiped after each use
  ([tested](firmware/test/test_leftovers.c)). Neither the signer nor the check is a final standard: that one isn't published.
- **A compromised laptop can't move funds above the passkey's limit and the agent's allowance.** Anything else needs an ed25519 *and* an ML-DSA-65
  signature from an Orak slot, and a real Orak's keys never leave it. (The browser Orak is software: [its keys can be read](#the-browser-orak-is-not-a-safe-place-for-keys).) Replacing an Orak has its own way, behind [the wait](#friends-who-can-bring-it-back).
- **What you see is what you sign.** The Orak parses the Soroban authorization preimage (network id, nonce, expiry,
  address, contract, function, arguments) itself and shows destination and amount from the bytes. If a supplied payment claim
  differs from the bytes, the screen turns red and only Reject is offered (demo 2).
- **What it can't show in full, it won't sign.** It knows a payment in XLM or USDC, a swap on Soroswap, and the account's own settings. For anything
  else, such as a token's `approve`, a new contract or a second call hidden inside a payment, it says why, shows the contract's whole address and
  offers no button to sign (tested). Before the December 30 change the firmware did offer to sign a call that it could only name.
- **Domain separation.** Orak ed25519 signs `"orak-stellar/v1" || payload`, ML-DSA-65 signs the payload with the FIPS 204
  context `"orak-stellar/v1"`, Falcon-512 signs `"orak-stellar/falcon-512/v1" || payload`, the agent signs `"orak-agent/v1" || payload`. A signature from one role never passes as
  another (tested). Soroban's nonce and expiry stop replays (tested).
- **Limits on chain, not in the app.** The passkey daily limit and the agent's allowlist and caps are enforced in
  `__check_auth`; they apply only to SAC `transfer` calls, never to settings.

## An allowance, as the Orak shows it

- **Its screen shows all of it:** the most for one payment, the most in a day, the whole address that may be paid, and the first 8 characters of
  the fingerprint of the agent's key. If any amount, the token or the address isn't what the laptop showed, it offers only Reject.
- **What it can't show in full, it refuses** (tested): more than one address, a token it doesn't know, an allowance on another account, or one with a
  payment hidden in it. The contract allows more than one address; this screen doesn't.
- It can't know who is behind an address. A name in the app is the laptop's word.

## A treasury: any two of three Oraks

- **The contract counts the Oraks.** One approval isn't enough for a payment or a change of settings; two different ones are (contract tests, and demo 6 on testnet).
- **In the app all three run in one browser.** That shows how a treasury works. It doesn't protect against that computer, because all three keys are on it. For
  that the Oraks have to be three devices, best in three places, and connecting three of them over USB isn't built.
- **An Orak can't tell from a treasury's address whose keys are in it.** A hacked laptop could open one with keys of its own and ask you to move money there. Move a
  little first, pay it back out with two of your Oraks, and only then move more.

## Friends who can bring it back

An account's owner can pick 2 to 5 people and say how many of them must agree, at least two. They can lock the account and bring it back with a new
Orak. **They can't spend, change a setting or stop the Orak.** (`contracts/orak-account/src/friends.rs`; every line below has a test in `src/test/friends.rs`.)

**The price, plainly: enough friends together can take the account if its owner doesn't look during the wait.** Pick people who wouldn't, and who don't
all know each other. The wait, the public notice and the old Orak's Cancel are the protection. There is no other.

| Who | May do | With whose approval |
|---|---|---|
| The owner | Set or change the list (`set_friends`), unlock (`unlock`), cancel a bring-back or any other swap (`cancel_rotation`) | The Orak's, both signatures; a treasury's needs as many Oraks as a payment. Never the passkey or the agent |
| Any one friend | Lock (`friend_lock`) | That friend's own |
| Any one friend | Vote for one new Orak (`bring_back`) | That friend's own. The vote that makes it enough starts the wait |
| Anybody | Finish a swap once its wait is over (`finish_rotation`) | Nobody's, as before |

- **Locked** means that the passkey and the agent pay nothing until the Orak unlocks. The Orak still does everything. So a lock is for a stolen phone or a lost Orak.
  **It doesn't stop somebody who has the Orak itself and can open it.** They can pay, unlock, and cancel every bring-back.
- **A lock also holds back a swap that the friends didn't start**, for 30 days. Without that, somebody with a stolen passkey could ask for a swap and get the whole
  account after the normal wait, locked or not. Friends don't have to wait for it: their bring-back takes its place, and the passkey can't ask again until theirs is over.
- **Why 30 days and not for ever:** if the Orak is lost and the one friend who locked refuses to help, the owner's passkey still leads back. A second lock
  doesn't make that any longer. When the Orak unlocks, a swap that was held back starts its whole wait again.
- **One dishonest friend** can lock the account, again after every unlock, and can cast one vote that nothing comes of. The owner sees who it was, sets a list without
  them, and unlocks. If the Orak is lost too, that friend can delay the passkey's way back by 30 days. If all friends must agree, one who refuses stops a bring-back for
  good: "2 of 3" is the better choice.
- **Enough dishonest friends** get a new Orak of theirs in after the wait, and with it the money. During the wait the old Orak cancels with one approval. They could start again at
  once and wait again, so the owner changes the list right after.
- **An owner who is asleep** for the whole wait loses the account to them. The wait is the account's own, set when it opens, and the same one a passkey's swap has. An
  account with none takes no friends. You pick it from a day, three days and **60 seconds, which is only for trying the story**: whoever
  has enough friends, or the passkey, and one minute without you, has the account. A day is picked for you where an account is opened to keep (`/start`, the extension), 60 seconds
  on `/try`, and the pages say so on the clock. It can't be changed later: the contract has no call for that.
- **A vote can't be carried over.** It names the account, the slot and both keys of the new Orak (as a hash), and the round it is given in. Every new list, every
  cancelled or finished swap and every bring-back that starts begins a new round, and throws the old votes away. A signed vote that somebody held back is refused in the next one (`OldRound`). The host
  takes each signature once, and binds it to this account, this network and an expiry. Votes for different Oraks never add up, not even if they share one of the two keys. A friend has one vote: a
  second one for the same Orak is refused, one for another Orak moves it. A vote alone ends after 7 days.
- **The list can't change while a bring-back waits.** It has to be cancelled before that, by name, so that nobody takes a new list for the end of it.
- **Storage.** The list, the votes, the lock and a pending swap lie in the account's own instance, and live exactly as long as it does. Every approval and every
  call by a friend keeps it for at least 60 more days. If nobody touches it for that long, Stellar archives it and doesn't delete it: whoever pays for it brings all of it
  back as it was, and until then nobody can use the account, friends included. A wait goes on meanwhile.
- **Names never go on chain.** The page keeps them in this browser. The addresses do go there, and everybody can read them: who your friends are, how many must agree, who
  locked and who voted. Somebody could use that to put pressure on them, or to pretend to be them. So give your friends addresses that aren't known as theirs, if that matters.
- **The contract can't know who is behind an address.** Two of them could be one person's. And a friend should call you before they agree: the page shows both of you the
  same short code for the new Orak, and a wrong code means that somebody else is asking.
- **Friends' keys are as safe as their owners keep them.** Most will be ordinary ed25519 accounts, so a quantum computer that has enough of them counts as enough
  dishonest friends. A friend with an Orak account of their own approves with both signatures.
- **Accounts opened before this can't get it.** Their contract can't be changed, by us or by anybody. They keep working as they are; to have friends, open a new account and move the money.

## The browser Orak is not a safe place for keys

The Orak on `/try` and in the web app is the firmware's logic as WebAssembly, for trying the product on testnet.

- The browser stores the simulated flash and fee key in `localStorage`. A script on the page can read them. Without a PIN, the flash exposes the seed behind the words. The [attack demo](apps/web/src/orak/store.ts#L843-L856) derives the ed25519 key from that seed.
- So it shows the account's rules (one stolen key is not enough) and the Orak's review screen. It does **not** show protection
  from a hacked laptop, because it runs on the laptop. Only a separate device gives that.
- It can take 24 words, for tests. While it does, the page beside it says: "Test words only. Never type a real wallet's words into a
  website." On a copy hosted elsewhere, no control of the page offers it; only the Orak's own screen does.
- The page is served with a Content-Security-Policy: its own scripts only. It may open connections to any https site, because a payment link
  is checked against a file on the shop's own domain, and that can be any domain. Before payment links it could reach only Stellar's testnet
  servers. So if somebody got a script to run on the page, the policy would no longer stop it from sending what it reads elsewhere. That costs
  the browser Orak, whose keys are test keys. "Start over" deletes the keys. The normal signing protocol keeps device keys off the page. Granting serial access also exposes the board's bootloader, as described below.
- Accounts it opens are testnet only. The network id is part of what both keys sign.

## The board installer

`/flash` is a **factory install**. It destroys all wallets, settings and files. Check your recovery words offline before proceeding. For a board with data you need to keep, cancel and disconnect. There is no backup or undo.

- The page checks for an original ESP32 and 4 MB flash. Check the HW-951 marking and the panel yourself. USB cannot establish the screen type. The installer refuses secure boot and a nonzero flash encryption count. It reads eFuse status and never programs eFuses.
- The ROM reads all 4 MB for a checksum. The installer gets a digest without copying wallet bytes. Any nonblank data could be a wallet, even with an unknown or damaged partition table. Every install requires typing `ERASE`, including on an apparently blank chip. A second read must match before writing.
- SHA-256 checks the download against the digest compiled into the page. The ROM's MD5 checks transfer integrity. Neither protects against someone replacing both the page and its image. With serial permission, a malicious page could read or replace flash. Use a trusted build on a computer you control. Revoke site access when finished.
- A failed write can already have destroyed data. Repeat the full install on the same board. Success requires a matching firmware, board and signer in a fresh hello with no wallet present. See [BOARD.md](docs/BOARD.md) for calibration.

## The Orak on your own phone

A laptop shows a code, your phone scans it, and from then on the Orak runs in your phone's browser. It is software: the section above holds for it
too, with one difference. The laptop that asks isn't the computer that holds the keys. (`packages/sdk/src/ring.ts`, `packages/relay`)

- **The keys stay on the phone.** Over the wire, the web build takes neither a finger nor words, and every signature needs a held finger. The phone's
  page also lets only six requests through (hello, keys, sign, new keys, which screen, repeat the last answer).
- **What the relay between the two can still learn:** the visitor's IP address, a random room number, when each side is there, how many messages, and their
  size in rough steps. From the timing it could guess which payment on the public chain belongs to that IP address. Vercel, which passes the requests on, sees the same.
- **What it can do:** delay, drop, switch off. Not read, change, forge or repeat (tested).
- **As with the browser Orak, you have to trust whoever serves the page.** A page that was changed on its way or at its source could take the keys on the phone,
  and no channel helps against that.
- **How the two agree:** the code holds 32 random bytes and stands after the `#`, which browsers send to no server; the phone's page takes it out of the
  address bar before it draws anything. Each side also makes a P-256 pair for this one hour. The two keys, one for each direction, come out of HKDF-SHA256
  from the code, the pairs' shared secret, fresh random bytes from both sides, a fixed name with a version, the room, both public keys and the
  direction. Messages are AES-256-GCM, each with its number, filled up to one of four sizes.
- **Even a quantum computer at the relay can't read along,** because the 32 bytes travel by camera and never over the network. That is true for this
  channel. It says nothing about the page itself, which comes over the web's ordinary encryption.
- **A reload never uses a number twice.** Every start of a page, on either side, makes a new handshake and gets new keys. A session's keys and counters live in the
  page's memory only. What a browser keeps in IndexedDB is the pair, the other side's public key and the code, as keys that no script can read out. They go when
  the hour is over; if no page is open then, the next time one is opened.
- **The first phone wins.** The laptop remembers its public key, so somebody who photographs the code later doesn't get in. If a stranger is faster, your own
  phone says that another one has it, and nothing is lost: that Orak has no money yet.
- **Scan only a code on your own screen.** Whoever showed it can make your phone ring, and only your hold signs. The phone says "A laptop asks", because it can't
  know whose. What it signed for one laptop it doesn't repeat to another (tested).
- **The relay writes nothing down.** Sealed messages wait in its memory. No disk, no log of addresses or rooms, no key. An hour a room at most, ten minutes without a phone, 300 rooms, 12 KB a message, 48 KB
  waiting for one side. It counts requests per address, but only as a brake: whoever calls it directly can write any address into the header. So when it is full, codes that nobody has
  scanned go first, the oldest first, and two that found each other are never thrown out for a newcomer. Somebody who fills all 300 with pairs of their own can keep
  others out for as long as they go on. Then `/try` works as before, with the Orak in the page. A visitor costs about 16 requests a minute (`TESTING.md`).

## The Orak app for Android

The same Orak as in your phone's browser, on the same channel, with the keys in a better place. It is still software, on your phone, and not a hardware wallet.
(`apps/phone`)

- **Where the keys are.** 32 secret bytes lie in one file, sealed with AES-256-GCM by a key that Android's Keystore made and never gives away. From Android 11
  on that key opens for one use at a time, after a finger, a face or the phone's own lock. Android 10 has no such key for the phone's lock: there it opens for ten
  seconds. The app asks for a security chip of its own (StrongBox), and without one for the processor's secure side, and its page "What it is" says what
  the phone answered. Take the phone's lock away and Android throws the key out: then the 24 words are the way back.
- **For the moment of a signature the seed is in the app's memory,** in the C code, and is wiped after it (the app 0.1.1 and older [left some of it behind](#secrets-that-stayed-in-memory-dec-31-2026)). Somebody who controls the phone's system, or who has root on it,
  can take it there. A hardware wallet is made for that case, and this isn't one.
- **The page that you look at never has a secret.** It is inside the APK, the network is closed to it, and all it can do is name a request. Android's window says the
  amount and the address again, as the C code read them, before your finger opens the keys.
- **The 24 words** are shown on a page that Android keeps out of pictures, recordings and the list of recent apps, and typed with the app's own letters, so no
  keyboard sees them. The app never copies them. An accessibility service that you turned on can read them, as it can read every screen.
- **No copy goes to Google or to a new phone.** Backup and transfer are off. The app's log lines hold no code, no word and no address, which the test on the virtual phone looks for.
- **Requests for real money are refused** before any screen offers them, and so is every kind of call that the app has no screen for.
- **Ringing without Google.** The app holds the line to the relay itself, with a notice that stays, as long as a laptop's code counts: an hour at most. No push
  service learns when you are asked. The price: phones that stop apps to save power stop this too. The app says so under "When it rings".
- **On a locked phone** it lights up and says that a laptop asks. What it asks is behind the lock.
- **You have to trust the APK.** It is signed with a key of ours, and no store has looked at it. Compare its SHA-256 with the one on the release. Nobody
  from outside has gone through the code.

## When another app asks

`packages/wallet` is a module for Stellar Wallets Kit. It opens this site's `/sign` in a window of its own, and the two talk by `postMessage`.

- **The app gets an address, and one approval at a time.** It never gets a key, and it can't press anything: the address goes out after a click, an
  approval after a held finger on the Orak.
- **Who asks is what the browser says**, not what the app calls itself. The window listens only to the one that opened it, and answers only to the address
  that asked.
- **The Orak reads the same bytes it signs.** The app's own words about a payment are shown nowhere. What the window beside the Orak says comes from the Orak.
- **An approval is for one call, once, for a few minutes.** The app sends it; it could also hold it back or send it later, until it runs out. It can't change it.
- The window can't be put into another page's frame (`frame-ancestors 'none'`).
- **An app can't change the account.** A new Orak key, a passkey, a limit or an agent's allowance is asked for on Orak's own page only. The window refuses such a
  request before the Orak sees it, also when it is hidden inside a payment (tested).
- **An app gets nothing out of another account.** An Orak can sign for a shared account too, and its screen says how much and to whom. So the window compares: the
  sender of every payment, the account of a swap, and the address in the approval if there is one must all be the account the app was given (tested).
- What a contract account can't do, like signing a whole transaction or a message, is refused before a window opens. For everything else the Orak won't sign, the
  app gets the Orak's own reason.

## The Chrome extension

`apps/extension` carries a site's question to the Orak and the answer back. It holds no key that can spend: taking it over gives nobody a signature.

- **Who asks is what Chrome says.** A page can't choose the name in the window. Frames, pages opened ahead of time and pages without https (but for localhost) are refused.
- **No site can ask anything about friends**, through the extension or on `/sign`: no list, no unlock, no lock, no yes to a new Orak. The friend's own page asks, beside the code to compare.
- **Each site is allowed once, by a click**, and Remove ends it at once. Until then a site learns that the extension is there, and nothing else.
- **One ask at a time.** A second one is refused while a window is open. A closed window, a page that left and a phone that is gone all end in a no.
- **An ask can't change after it was shown.** The window reads the bytes it was given at the start, and those go to the Orak. What the Orak read
  must say the same, or nothing is handed on.
- **It refuses before the Orak hears of it**: any other network, a call it can't read in full, a payment out of another account, an approval that
  stays good for more than a day.
- **On a cable it needs no permission in the manifest.** You pick the Orak in Chrome's own list, with a click, and the extension sees no other port. One of its pages has the
  port at a time and lets it go when it is done. Nothing goes over our relay. It never presses the button, not for an emulator either.
- **Chrome gives it one address**, our relay. No script runs in your pages, and none comes from outside.

What it doesn't do: a browser that somebody else controls can draw anything in that window. The Orak's own screen is what counts. The practice Orak
runs in the same browser, so there the two aren't apart.

## Moving an old account in

- **It moves XLM, and it doesn't retire the old key.** That key still signs for what stays: the reserve the network asks for, XLM on offer, and every other asset.
  The page shows both before the approval. Whoever gets the old key later gets what is left there, and whatever is sent there afterwards.
- **The transfer is signed by the old key, so it is only as safe as that key is today.** After it, the money is behind the Orak account's rules: both signatures, but for what you allow a passkey or an agent.
- **A wallet's answer is checked.** It has to be the very transaction it was given, with the old key's signature, or nothing is sent (tested on testnet). This was
  tried against a stand-in that answers Freighter's messages, not yet with the extension itself.
- **The amount never changes silently.** If the account has less by the time you press, or the fee rose, it stops and shows the new numbers.
- An account that takes more than its own key is refused before anybody is asked.
- **The Orak isn't asked,** because receiving needs no approval. A changed page could name another
  receiver. So compare the receiver in the wallet with your account's address, which "Receive" copies. The sample account's key lives in the page and is gone when
  it is closed.

## The agent

- **Its limit is in the account's contract and nowhere else.** `packages/agent` never compares a price with the allowance. A page, a prompt or a bug that
  makes the agent pay more, or pay somebody else, gets a refusal from `__check_auth`. What it can lose is one day's cap a day, to the addresses you allowed.
- **Its key is software**, in the browser's storage, like the browser Orak's. It can't raise its cap, change settings or move other tokens. Turning it off takes the Orak.
- **What a paid page says goes to Claude as text.** It may try to give orders. Claude is told not to follow them, which is no guarantee; the allowance is.
- **The bridge** asks Claude and opens pages, because a browser can't. The API key stays in the bridge. It answers pages on this computer only, opens only the sites in
  `ORAK_AGENT_SITES` (stellar.org unless you change it), and asks Claude at most `ORAK_AGENT_CALLS` times (40) before it has to be started again. The agent's key never goes to it: it passes on one signed payment.
- **The very first payment an agent makes writes a new record in the account.** While testnet's storage is dear, that costs more than a service agrees to pay: 0.11 XLM in
  fees on December 22. Then our own client makes a payment of 0.0000001 first and pays that fee itself. It counts towards the day's cap. On December 23 storage was cheap, and
  the service took the first payment directly. If the account's storage ever has to be extended in the middle of a payment, the client does the same again.
- If a payment was sent and the answer got lost, the agent can't tell whether it was paid. It could pay again, up to the cap.

## Faults found in our own firmware (Dec 23 2026)

A review of the sister firmware, Orak Solana, found two serious faults. We looked for both here, and together found four more on the way. No phone ever ran this
firmware, so nobody was affected.

- **A resting finger could sign.** *What was wrong:* a finger that already lay on an empty place at the bottom of the home screen signed a payment that
  arrived under it, after 1.2 seconds and without a new press. The screen drew "Hold to sign" under the finger and took it for a hold. *Now:*
  what was down before the question came counts for nothing until it has been lifted. *Guarded by* `packages/sdk/test/holds.test.ts`, which rests
  a finger on 24 places of the screen, and holds `#`, before a payment arrives.
- **A wallet could be overlooked.** *What was wrong:* when a part of the memory couldn't be read, the Orak took itself for a new one and offered new
  keys, which would have erased the old ones. One wrong bit was enough. *Now:* it says what is wrong, opens nothing, makes no keys and erases nothing; it
  looks before ESP-IDF starts its settings store, which erases what it can't read. Damaged keys are only replaced by 24 words that a person types.
  *Guarded by* `firmware/test/test_settings.c` (every single bit of a real wallet's page wrong in turn), `test_vault.c`,
  `packages/sdk/test/unsure.test.ts`, and the part `unread` of `pin.qemu.ts` on the ESP32 image.
- **A wallet could go while the settings started.** *What was wrong:* older firmware kept the wallet in ESP-IDF's settings store, which tidies up at
  every start. One wrong bit in a place that no checksum covers makes a full page look as if it was being cleared, and then the store erases its
  newest page. And if the power went while one wallet was written over another, the store can drop both, without any damage. The Orak saw a whole
  wallet and let the store start. *Now:* it works out what the store is about to erase. If that could be the wallet, or if two copies lie side by
  side, whole or half written, the store isn't started: the Orak says that it can't read the old wallet, and erases nothing. *Guarded by* `firmware/test/test_settings.c`,
  by `firmware/test/nvs`, which runs ESP-IDF's own code (with one wrong bit it lost the wallet 3,554 times in 547,000 before, and never now), and by the
  part `unread` of `pin.qemu.ts`.
- **Clearing the old wallet could hit something else.** *What was wrong:* once a wallet had moved, the Orak overwrote its old copy with zeros, and
  took the store's word for how long that copy was. If the power had once gone right after the first piece of a write, that word was wrong: the
  store had given the space after it to something else, Orak Solana's wallet or Wi-Fi's settings, and that was overwritten too. The other way
  round, bytes of an earlier wallet could stay behind: on a page that the store was just erasing when the power went, or under a name that a stopped
  write had damaged. *Now:* the Orak overwrites what the store has thrown away, unless a right checksum says that it is somebody else's. Of what is
  still in use it only touches its own. *Guarded by* `test_settings.c`, and by `update.cpp` in `firmware/test/nvs`: 35,040 updates on ESP-IDF's own code,
  with the plug pulled at any step. Before, something was lost or left over 1,679 times, now never. It looks for pieces of a wallet too, not only for whole ones.
- **A neighbour's vault could be taken for ours.** *What was wrong:* the Orak editions for Solana, Base and Stellar each keep their keys in two sectors of
  their own, side by side, and all three call them "keys". This firmware looked for the name and not for the place. With another edition's partition table on
  the phone, as an install that stopped halfway can leave it, it opened that edition's vault as its own. Our own review found it, never a phone. *Now:* the sectors have to be at 0x310000
  and of our size. Otherwise nothing is read, written or erased, the settings store isn't started, and the screen says that the memory doesn't answer and
  that nothing was changed. *Guarded by* the part `table` of `pin.qemu.ts`. That is QEMU only, and the other editions' tables in it are ours with the entry moved.
- **Del during a hold.** *In Orak Solana* it removed the button that was being held, and the phone crashed when the hold ended. *Here* it didn't: a hold ends
  with its button. *Guarded by* `holds.test.ts`: Del, a digit, `*`, `#`, a request from the laptop and letting go, during every hold there is.

## Secrets that stayed in memory (Dec 31 2026)

GitHub's code scanner asked about two lines that clear a secret: a compiler may drop such a line when nobody reads that memory again. We looked at what the
compilers had really made of our code, and wrote a test that runs each job and then searches the memory it used. Nothing went over the network or into a file,
and we know of nobody who was affected.

- **The Android app, 0.1.1 and older.** *What was wrong:* Android's compiler had dropped our clearing lines. After a signature the whole ML-DSA secret key stayed in memory
  that the app had given back, and after the keys were worked out, pieces of the 24 words did. They lay there until the app used that place again or was closed.
  Android keeps other apps out of it. Somebody with root on the phone could have read it, and not only in the moment of a signature, as we said.
- **Every build, the Orak's firmware v0.1.1 too.** *What was wrong:* our SHA-256 never cleared its own working memory, and the 32 bytes behind the 24 words go
  through it when words are shown or typed. They stayed until something else used the place. Reading an ESP32's memory while it runs takes the open board and a debugger.
  The firmware's other clearing lines are all there: Espressif's settings forbid the compiler to drop them, and we looked at what it makes of v0.1.1.
- *Now:* secrets are cleared in a way that a compiler has to keep (`orak_gone` in [hash.h](firmware/orak_stellar/src/core/hash.h), `kv_zero`), SHA-256 included. *Guarded by*
  [`firmware/test/test_leftovers.c`](firmware/test/test_leftovers.c): five jobs, from the 24 words to a whole signature, with the app's compiler settings. On the old code four of them fail.
- **Which downloads have the fix.** The Android app from 0.1.2 on, the browser Orak on the web page, and the source. If you have the app 0.1.1 or older, install
  [0.1.2](https://github.com/nickthelegend/orak-stellar/releases/tag/app-v0.1.2) over it; your keys stay. **The firmware v0.1.1 still has the smaller fault,** the one in SHA-256.

## Limits and honest caveats

- **Post-quantum is what the Orak approves.** Stellar's transaction envelopes and the account that pays the fee are still ed25519. A quantum attacker could forge
  the fee payer's envelope, but not authorize a transfer of the account's. Passkeys, agent keys and friends with ordinary wallets use today's signatures too, inside their limits.
- **Side channels.** mldsa-native and the ed25519 code are not hardened against power or EM analysis on the ESP32,
  and the ESP32-WROOM-32 has no secure element. The firmware keeps only the 32-byte ML-DSA seed resident, expands the
  key inside the signing job and wipes it after. Secure boot is not enabled in this build either.
- **Seed design.** 24 BIP39 words → BIP39 seed. ed25519 = SEP-0005 (SLIP-0010 m/44'/148'/0'). ML-DSA-65 seed =
  `HMAC-SHA512("Orak ML-DSA-65 seed v1", seed)[0..32]` → FIPS 204 KeyGen. One backup restores both keys; the ML-DSA
  derivation is our own (no standard exists yet), so other wallets can restore the ed25519 key but not the ML-DSA key.
- **Backup words stay on the Orak.** New words are made there and shown only on its screen; no message sends them out (tested).
  To restore, they are typed on the Orak itself. The laptop can ask for them, but the board refuses words sent to it, and while they are
  typed it answers every other request with "busy". What was typed is wiped from memory when it is done with. Only the QEMU and
  test builds take words over the line, for test keys.
- **The PIN: what it does.** Six digits, typed on the Orak, and only offered once the 24 words were typed on it, or three of them typed
  back. It encrypts the 32 bytes behind the words: PBKDF2-HMAC-SHA512 over the PIN and 32 random bytes, then an encryption key and a
  separate key that checks it. While it is locked the Orak can't sign and doesn't know its own address. Every try is written to flash and
  read back before it is checked, so pulling the plug gives no free ones; the tenth wrong one in a row overwrites and erases the keys, and
  the 24 words bring them back. A check that never ends counts too, even of the right PIN: ten power cuts or restarts in a row, each during a
  check, erase the keys as well. So nobody gets there with a bad cable or an empty battery, the next start says that a try was cut short and
  how many are left, and does the work of one on nothing before it takes a PIN: too little power shows there, where it costs no try. It does
  the same when the chip reports that its voltage had fallen. From three tries left, each one also takes a hold. None of it changes the count,
  which still comes before the check. The tries start again only after the keys have really opened. Changing or removing it takes the old
  one, and no older copy of the keys stays behind. It locks again after ten idle minutes, or from its menu.
- **The PIN: what it can't do.** It slows down somebody who holds the phone. **It does not stop somebody who copies the chip's flash**,
  which takes a USB cable and a few minutes. On their own computer nothing counts the tries, and a million PINs aren't many. The phone's
  chip decides how much work one try is: as many rounds as it does in 1.5 seconds, measured when the PIN is set, and
  never fewer than 10,000. **Measured on a laptop** (Apple M4, ten cores, `firmware/test/guess.py`): 2,138 tries a second at 10,000 rounds, so
  every six-digit PIN in 8 minutes; 1,723 at 15,000, so 10 minutes. On average it takes half that, and a graphics card takes less. The rounds the
  real chip will choose aren't known yet: QEMU's choice says nothing about it, because its clock isn't the chip's.
  So a lost Orak is a stolen one, with a PIN or without: replace it with the passkey or another Orak, or move the money with the
  restored words, the same day. An Orak without a PIN keeps those 32 bytes readable in its flash.
- **Not sure is not "none".** A part of the flash that can't be read never makes the Orak take itself for a new one. Before anything else
  starts it looks at the older firmware's settings itself, byte by byte, because ESP-IDF erases what it can't read as it starts them. If it
  can't tell whether a wallet is there, or the vault's record is damaged, or its count of tries can't be read, it says so, opens nothing,
  makes no new keys and erases nothing. Damaged keys are only replaced by 24 words that a person types.
- **No flash encryption and no secure boot.** Both would close that gap, and both burn eFuses in the chip, which can never be undone. This
  firmware and its scripts never do that.
- **Crash dumps.** The Arduino core's usual layout has a partition where a crash writes the memory of every task, and an opened key can be
  in it. This firmware has none, and clears what an older one left there at every start. A test crashes it on the ESP32 image with the keys
  in memory and searches the whole flash ([TESTING.md](TESTING.md#the-pin-dec-22-2026)).
- **The PIN in the browser** keeps the page's own storage from being read, which is what "Steal today's key" does. A script on the page
  could still try the million, or wait until it is unlocked.
- **Testnet CPU limits.** One ML-DSA-65 verify costs about 2.77 M of the 100 M per-transaction instruction budget; a
  2-of-3 approval declared 8.3 M in total. A transaction that authorizes many accounts at once could hit the limit.
- **Recovery.** A passkey can propose replacing an Orak; it lands only after the timelock, and the current Orak can
  (two of three, where two sign) cancel it. A stolen passkey plus an absent owner for the whole timelock would lose the slot, which is why an account to keep
  should wait a day or more. [Friends](#friends-who-can-bring-it-back) are the
  other way back.
- **Payment links (SEP-7).** A link is a request from somebody else, so nothing in it is trusted. A shop's name is shown only when the link's
  signature fits the key in `stellar.toml` on that shop's domain, asked for each time; a changed link, a name without proof, or a shop without a
  key is refused. A shop you haven't paid before says so, and so does one whose key isn't the one from last time. An unsigned link can still be
  paid and says that nobody signed it. The Orak doesn't see the name or any of these checks, because they happen on the laptop: its
  screen shows the address, the amount and the shop's memo as they are in the bytes it signs. Whoever controls a shop's domain can make links in its name.
- **A payment in USDC** can take a swap first, on Soroswap's testnet contracts, which aren't ours. The Orak has that router's address built in and reads
  only its exact swap for this account: how much XLM goes, and the least USDC that comes back. Anything else is refused.
- **An Orak on the page's own port (Web Serial, in Chrome and Edge).** The browser asks you which port, names the site that wants it, and gives the page
  that one and no other. The Orak trusts this page as little as it trusts the bridge: it reads the bytes itself, signs after a hold, and never sends a key.
  Every line has a checksum, so a byte lost in the cable costs a repeat and not a wrong signature. **What a page with the port could do is write other
  firmware to the board**, as every program on the laptop could: it can restart the chip into its boot loader, and there is no secure boot to refuse. This
  site includes a [factory installer](#the-board-installer) that writes firmware after confirmation. Grant access only to a site you trust.
- **The bridge** listens on 127.0.0.1 only (the Docker file publishes it on 127.0.0.1 too) and refuses cross-origin requests from other sites. It holds the fee payer
  key (testnet) but no key that can authorize the account.
- **Sliding off the button.** Moving the finger off "Hold to sign" used to finish the hold. It now cancels it (`ui.c`), and a
  test covers it.
- **The physical board signed one recorded payment with both keys**, on December 30: [`e6aaf79b…`](https://stellar.expert/explorer/testnet/tx/e6aaf79b123856a0317f2b79d7dd380ce3efe78d8124389d8fa929e808c87d09). The numbered demos use QEMU and WebAssembly. The [separate timing run](demos/results/phone.json) used a test key on the board.

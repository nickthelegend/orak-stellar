# Orak for Android

Your phone becomes an Orak: it reads what a laptop asks, and signs with ed25519 and ML-DSA-65 while you hold a key. It is **software, on your
phone**, not a hardware wallet, and for Stellar's testnet. A real Orak signed its first payment on
December 30; this app is not that one.

## What it is made of

A small Android app in Kotlin, and no framework around it. Three parts:

- **The Orak itself** is the firmware's own C code ([`oa.c`](../../firmware/orak_stellar/src/app/oa.c)), unchanged, compiled for the phone. So the app, the
  board and the web page read the same bytes in the same way ([`phone.c`](android/app/src/main/cpp/phone.c)).
- **The keys, the bell and the line to the laptop** are Android's: the Keystore, a foreground service, notices, the camera. The 24 words are typed and shown
  on Android's own pages, with the app's own letters.
- **What you look at** is one page inside the APK, drawn by the phone's WebView on the website's own table ([`src`](src)). It can't reach the network, and it
  never gets a seed or a word. It says "sign request 7"; what Android's window then asks for is read out of the Orak again.

Why not the web page in a shell: a page would hold the seed, and it stops ringing when the app is closed.

## Build it

It needs Node 22, pnpm, Java 17, and Android's SDK with platform 36, NDK 27.1.12297006 and CMake 3.22.1.

```sh
pnpm install
git submodule update --init third_party/mldsa-native && ./firmware/tools/sync-mldsa.sh
pnpm --filter orak-stellar-phone debug      # android/app/build/outputs/apk/debug/app-debug.apk
pnpm --filter orak-stellar-phone release    # the signed one, for the owner of the key
```

A signed build reads `~/.config/orak-android/orak-android.properties`: `storeFile`, `storePasswordFile` and
`keyAlias`, with the files beside it. Without it Gradle says "Setup required". Whoever loses that key can't update the app on anybody's phone, so it needs a copy in a safe place, outside this repository.

## Test it

```sh
pnpm --filter orak-stellar-phone test:app       # the C code, the sealed channel and a laptop through the real relay, on this computer
pnpm --filter orak-stellar-phone test:screens   # each screen at 360, 393 and 430 dp and three sizes of text, in Chrome
ORAK_AVD_HOME=… pnpm --filter orak-stellar-phone round <signed.apk> [pictures]   # the whole round on a virtual phone, on testnet
ORAK_AVD_HOME=… pnpm --filter orak-stellar-phone page <signed.apk> [pictures]    # the website itself in Chrome asks, after `pnpm web:build`
ORAK_AVD_HOME=… pnpm --filter orak-stellar-phone over <old.apk> <new.apk>        # a newer app over an older one: the same keys, and they sign
```

## Put it online

1. `apps/web/public/.well-known/assetlinks.json` holds the certificate's fingerprint. Once the site serves it, the pairing link opens the app without asking.
2. Put the signed APK on a GitHub release, and link to it from the site with its size and its SHA-256. `apksigner verify --print-certs` has to show the
   fingerprint that is in `assetlinks.json`.
3. For the next version raise `versionCode` in [`build.gradle.kts`](android/app/build.gradle.kts), and sign with the same key.

## A place for friends

A friend's link (`/friend#…`) opens the site's own page for now. A screen of the app's own goes into `Link.Friend` ([`Links.kt`](android/app/src/main/java/io/github/nickthelegend/orak/Links.kt))
and `MainActivity.follow()`. What the friends' calls ask of an Orak has its screens already; they appear once the firmware reads those calls.

MIT, Copyright (c) 2026 Nivesh Gajengi. The fonts Tektur and Fustat are under the SIL Open Font License.

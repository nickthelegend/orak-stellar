Orak Stellar runs on **Stellar testnet**. Use test money. No security audit. A real Orak signed its first payment on Stellar testnet on December 30: [`e6aaf79b…`](https://stellar.expert/explorer/testnet/tx/e6aaf79b123856a0317f2b79d7dd380ce3efe78d8124389d8fa929e808c87d09).

**New in v0.1.1:** the colours on the real screen are right (in v0.1.0 gold is green and text is hard to read: don't install that one). The phone no longer opens its keypad setup at every start. Touch does everything. To teach it a keypad, hold a key while it starts. Installing over an Orak Stellar that has keys: the web installer and `orak-hw-951.bin` erase them, `pnpm phone flash` from the repository keeps them. The firmware still calls itself 0.1.0 over USB.

- **HW-951 with 4 MB flash** · [Parts and wiring](https://github.com/nickthelegend/orak-stellar/blob/HEAD/docs/BOARD.md). The complete `orak-hw-951.bin` starts at 0x0 and erases everything, including wallets from other editions. Check your recovery words offline before installing. Never enter them on a web page. For separate files the offsets are `bootloader.bin` 0x1000, `partitions.bin` 0x8000, `boot_app0.bin` 0xe000 and `app.bin` 0x10000.
- **Chrome** · Unzip `orak-extension.zip`. Enable Developer mode in chrome://extensions and load the extracted orak-extension folder unpacked.
- **Browser Orak** · `orak.wasm` is the signing and display code for the web app. Its test keys live in browser storage.

Verify the downloads with `sha256sum -c SHA256SUMS` in the download folder. The web installer uses its own pinned build. ESP32 builds can embed toolchain paths and build metadata. Compare each file against the sums shipped with that build.

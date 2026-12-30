// No wallet bytes cross the cable. The ESP32 ROM reads the whole chip for us.
// Use the ROM throughout, including for verification. No flasher stub or eFuse programming.
import { ESPLoader, Transport } from "@espressif/esptool-js";
import { OrakLink, WebSerialTransport } from "orak-stellar-sdk/browser";
import production from "./image.json";

const SIZE = 0x400000;
const EMPTY = "2b7a70fa59f8173635bcbe956bad56c6"; // MD5 of 4 MiB of 0xff
const silent = { clean() {}, write() {}, writeLine() {} };
export class InstallError extends Error {}

export async function checkedImage(bytes: ArrayBuffer, expected: string) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  const hex = Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2, "0")).join("");
  if (bytes.byteLength !== SIZE || hex !== expected)
    throw new InstallError("Firmware checksum failed. Reload before trying again.");
  return new Uint8Array(bytes);
}

export type Stage = "download" | "write" | "verify" | "hello";
type Progress = (stage: Stage, fraction?: number) => void;
export class Board {
  private loader: ESPLoader;
  private snapshot?: string;
  private usb?: WebSerialTransport;
  private closed = false;

  constructor(private port: SerialPort, private image = production) {
    this.loader = new ESPLoader({ transport: new Transport(port), baudrate: 115200, terminal: silent });
  }

  private async contents() {
    const sum = await this.loader.flashMd5sum(0, SIZE);
    if (!/^[0-9a-f]{32}$/.test(sum)) throw new InstallError("Read failed. Reconnect with another USB cable.");
    return sum;
  }

  async read() {
    const rom = this.loader;
    await rom.detectChip("default_reset", 3);
    if (rom.chip.CHIP_NAME !== "ESP32") throw new InstallError("Wrong chip. Connect an HW-951 with ESP32-WROOM-32.");
    // ESP32 EFUSE_BLK0_RDATA0/6: refuse even previously enabled flash encryption or secure boot.
    if (rom.secureDownloadMode || rom.detectedRunningStub() || ((await rom.readReg(0x3ff5a000)) & 0x07f00000) ||
        ((await rom.readReg(0x3ff5a018)) & 0x30))
      throw new InstallError("Use a standard, unprotected HW-951 board.");
    // ESP32 ROM SPI_ATTACH takes two words. SPI_SET_PARAMS describes the physical flash
    // (id, size, block, sector, page, status mask). Both settings are volatile.
    rom.FLASH_WRITE_SIZE = rom.chip.FLASH_WRITE_SIZE;
    await rom.checkCommand("attach flash", rom.ESP_SPI_ATTACH, new Uint8Array(8));
    if (await rom.detectFlashSize() !== "4MB") throw new InstallError("Connect an HW-951 with 4 MB flash.");
    const params = new DataView(new ArrayBuffer(24));
    [0, SIZE, 65536, 4096, 256, 65535].forEach((n, i) => params.setUint32(4 * i, n, true));
    await rom.checkCommand("set flash size", 0x0b, new Uint8Array(params.buffer));
    this.snapshot = await this.contents();
    return this.snapshot === EMPTY ? "empty" : "used";
  }

  async install(confirmation: string, progress: Progress) {
    const before = this.snapshot;
    if (this.closed || !before || confirmation !== "ERASE") throw new InstallError("Read the board and type ERASE.");
    this.snapshot = undefined; // one attempt per read, including on failure
    progress("download");
    const response = await fetch(this.image.file, { cache: "no-store", signal: AbortSignal.timeout(45000) });
    if (!response.ok) throw new InstallError("Download failed. Check your connection and retry.");
    const data = await checkedImage(await response.arrayBuffer(), this.image.sha256);
    const now = this.closed ? null : await this.contents().catch(() => null);
    if (this.closed || now !== before)
      throw new InstallError("The board changed. Reconnect and read again.");

    progress("write", 0);
    // A full-size compressed write erases every sector. esptool-js 0.8.3 compares
    // the uncompressed image MD5 with SPI_FLASH_MD5 before writeFlash resolves.
    await this.loader.writeFlash({
      fileArray: [{ address: 0, data }], compress: true, eraseAll: false,
      flashMode: "keep", flashSize: "keep", flashFreq: "keep",
      reportProgress: (_, written, total) => written === total ? progress("verify") : progress("write", written / total),
    });
    progress("hello");
    await this.loader.after("hard_reset", false);
    await this.loader.transport.disconnect();
    if (this.closed) throw new InstallError("Reconnect to check the installed version.");
    this.usb = new WebSerialTransport(this.port);
    const hello = await new OrakLink(await this.usb.open()).getHello(120000);
    if (hello.signer !== this.image.signer || hello.board !== this.image.board || hello.fw !== this.image.fw || hello.has_keys !== false)
      throw new InstallError("Unexpected firmware reply. Stop and check the board.");
    return hello.fw;
  }

  async close() {
    this.closed = true;
    this.snapshot = undefined;
    if (this.usb) await this.usb.close();
    else await this.loader.transport.disconnect().catch(() => {});
  }
}

// What a phone's 4 MB flash holds, and what an install may write to it: the firmware, never what the phone has stored.
// Both Oraks that came before this firmware (its own older one, and Orak Solana) use the Arduino core's huge_app layout, where
// NVS is in the same place. Copyright (c) 2026 Nivesh Gajengi. MIT License.

/** firmware/orak_stellar/partitions.csv */
export const FLASH = { table: 0x8000, nvs: 0x9000, nvsEnd: 0xe000, app: 0x10000, keys: 0x310000, keysEnd: 0x312000, dump: 0x3f0000, end: 0x400000 };
const SECTOR = 4096;
export interface Part { at: number; bytes: Uint8Array }

export interface Partition { type: number; sub: number; at: number; size: number; name: string }
export function partitions(table: Uint8Array): Partition[] {
  const v = new DataView(table.buffer, table.byteOffset), out: Partition[] = [];
  for (let i = 0; i + 32 <= table.length && v.getUint16(i, true) === 0x50aa; i += 32)
    out.push({ type: table[i + 2], sub: table[i + 3], at: v.getUint32(i + 4, true), size: v.getUint32(i + 8, true), name: new TextDecoder().decode(table.subarray(i + 12, i + 28)).replace(/\0.*$/, "") });
  return out;
}

/** The parts of a whole image that are firmware: the boot loader with the partition table, then the app. */
export function firmwareOf(image: Uint8Array): Part[] {
  let end = FLASH.keys;
  while (image[end - 1] === 0xff) end--;
  end = Math.ceil(end / SECTOR) * SECTOR;
  return [[0x1000, FLASH.nvs], [FLASH.nvsEnd, end]].map(([at, to]) => ({ at, bytes: image.subarray(at, to) }));
}

const has = (b: Uint8Array, word: string) => Buffer.from(b.buffer, b.byteOffset, b.length).includes(word);
/**
 * What to write, from what is there now. `was`: "ours" is an update, and the phone's keys, PIN and setup stay. "other" is
 * another firmware with the same layout: Orak Stellar starts without keys beside it, and what that one stored stays too.
 * "new" is a phone with some other layout: the whole image. Throws, before anything is written, when something unknown is
 * stored where the keys go.
 */
export function install(read: (at: number, n: number) => Uint8Array, image: Uint8Array): { parts: Part[]; was: "ours" | "other" | "new" } {
  const head = read(FLASH.table, FLASH.nvsEnd - FLASH.table), table = partitions(head.subarray(0, 0xc00));
  const nvs = table.find((p) => p.type === 1 && p.sub === 2);
  if (nvs?.at !== FLASH.nvs || nvs.size !== FLASH.nvsEnd - FLASH.nvs) return { parts: [{ at: 0, bytes: image }], was: "new" };
  const ourTable = table.some((p) => p.type === 0x40 && p.sub === 1 && p.at === FLASH.keys && p.name === "keys");
  const vault = read(FLASH.keys, FLASH.keysEnd - FLASH.keys);
  let kept = ourTable || has(head.subarray(FLASH.nvs - FLASH.table), "orak-xlm");
  for (let s = 0; s < vault.length; s += SECTOR) {
    const sector = vault.subarray(s, s + SECTOR), ours = has(sector.subarray(0, 4), "OVK1");
    kept ||= ours;
    if (!ourTable && !ours && sector.some((x) => x !== 0xff)) throw new Error("something this script doesn't know is stored where the Orak keeps its keys. Nothing was changed");
  }
  return { parts: firmwareOf(image), was: kept ? "ours" : "other" };
}

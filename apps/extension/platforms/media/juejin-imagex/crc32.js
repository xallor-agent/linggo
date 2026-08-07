/**
 * IEEE CRC-32 (ISO-HDLC) — public algorithm, used by ByteDance TOS Content-CRC32.
 * MIT-style standalone helper; no third-party dependency.
 */

/** @type {Uint32Array | null} */
let table = null;

function getTable() {
  if (table) return table;
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[i] = c >>> 0;
  }
  table = t;
  return t;
}

/**
 * @param {Uint8Array | ArrayBuffer} input
 * @returns {string} 8-char lowercase hex (TOS Content-CRC32)
 */
export function crc32Hex(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const t = getTable();
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = t[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, "0");
}

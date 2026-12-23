// Byte, hex and character-set helpers shared by the parsers.

// EBCDIC (code page 037) to ASCII; bytes with no printable ASCII equivalent map to '.'.
const CP037 =
  '................................................................ ...........<(+|&.........!$*);.-/.........,%_>?.........`:#@\'=".abcdefghi.......jklmnopqr.......~stuvwxyz......^.........[]....{ABCDEFGHI......}JKLMNOPQR......\\.STUVWXYZ......0123456789......';

/** Strips whitespace and common separators from a hex dump; throws when the rest is not valid hex. */
export function cleanHex(input) {
  const hex = String(input)
    .replace(/0x/gi, '')
    .replace(/[\s:,\-_]/g, '')
    .toUpperCase();
  if (hex.length === 0) throw new Error('Input is empty.');
  const bad = hex.search(/[^0-9A-F]/);
  if (bad !== -1) throw new Error(`Not a hex string: unexpected character "${hex[bad]}".`);
  if (hex.length % 2 !== 0) throw new Error(`Hex string has an odd number of digits (${hex.length}).`);
  return hex;
}

export function isHex(input) {
  try {
    cleanHex(input);
    return true;
  } catch {
    return false;
  }
}

export function hexToBytes(input) {
  const hex = cleanHex(input);
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

export function bytesToHex(bytes) {
  let s = '';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return s.toUpperCase();
}

export function textToBytes(text) {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c > 255) throw new Error(`Character "${text[i]}" is outside the single-byte range.`);
    out[i] = c;
  }
  return out;
}

export function bytesToAscii(bytes) {
  let s = '';
  for (const b of bytes) s += b >= 32 && b < 127 ? String.fromCharCode(b) : '.';
  return s;
}

export function bytesToEbcdic(bytes) {
  let s = '';
  for (const b of bytes) s += CP037[b];
  return s;
}

/** True when every byte is printable ASCII. */
export function isPrintable(bytes) {
  for (const b of bytes) if (b < 32 || b >= 127) return false;
  return bytes.length > 0;
}

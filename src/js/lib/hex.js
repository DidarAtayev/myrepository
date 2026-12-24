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

/** The hex digits of a piece of a dump line, or null when it holds anything but whole bytes. */
function pairs(piece) {
  const hex = piece.replace(/\s+/g, '');
  return /^(?:[0-9A-Fa-f]{2})*$/.test(hex) ? hex.toUpperCase() : null;
}

/** True when `text` can be the text column of the bytes in `hex`: one character for each byte, and every printable byte shown as itself. */
function showsBytes(text, hex) {
  const count = hex.length / 2;
  if (text.length > count) return false;
  for (let i = 0; i < count; i++) {
    const byte = parseInt(hex.substr(i * 2, 2), 16);
    // The end of a line is trimmed, so a text column may have lost the spaces it ended with.
    if (i >= text.length) {
      if (byte !== 0x20) return false;
    } else if (byte > 0x20 && byte < 0x7f && text[i] !== String.fromCharCode(byte)) return false;
  }
  return true;
}

/** The ways the part of a dump line after its address can be read: [{ hex, text }], text being true when a text column was left out. */
function dumpReadings(rest) {
  const found = new Map();
  const add = (hex, text) => found.set(`${hex}/${text}`, { hex, text });
  // hexdump -C sets the text column between bars, od -t x1z between > and <.
  const barred = /^(.*?)\s*(?:\|(.*)\||>(.*)<)$/.exec(rest);
  if (barred) {
    const hex = pairs(barred[1]);
    if (hex && showsBytes(barred[2] ?? barred[3], hex)) add(hex, true);
  }
  const whole = pairs(rest);
  if (whole !== null) add(whole, false);
  // xxd and packet analysers set the text column apart by two spaces or more, with no bars.
  for (const gap of rest.matchAll(/\s{2,}/g)) {
    const hex = pairs(rest.slice(0, gap.index));
    if (hex === null || hex === '') continue;
    for (let width = 2; width <= gap[0].length; width++) {
      if (showsBytes(rest.slice(gap.index + width), hex)) add(hex, true);
    }
  }
  return [...found.values()];
}

/**
 * Reads a hex dump that has an address column, as hexdump -C, xxd, od and packet analysers print it:
 *
 *   00000000  30 32 30 30 37 32 33 43  34 34 38 31 32 38 45 30  |0200723C448128E0|
 *   00000010  30 30 30 30 31 36 ...
 *
 * Returns { bytes, lines, textColumn }, or null when the text is not such a dump. A text is taken
 * for one only when the address of every line after the first is the address of the line before it
 * plus the number of bytes on that line. The first column is then an address by count and not by its
 * look, and it is left out with the text column. A text that does not pass is no dump for this function.
 */
export function readHexDump(input) {
  const rows = [];
  for (const line of String(input).split(/\r?\n/)) {
    if (line.trim() === '') continue;
    const m = /^([0-9A-Fa-f]{4,16}):?(?:\s+(\S.*))?$/.exec(line.trim());
    if (!m) return null;
    rows.push({ address: parseInt(m[1], 16), rest: m[2] ?? '' });
  }
  if (rows.length < 2) return null;
  const chosen = [];
  for (const [i, row] of rows.entries()) {
    const last = i === rows.length - 1;
    // hexdump ends with a line that holds only the address after the last byte.
    if (row.rest === '') {
      if (!last) return null;
      continue;
    }
    let options = dumpReadings(row.rest);
    if (!last) options = options.filter((o) => o.hex.length / 2 === rows[i + 1].address - row.address);
    // Nothing counts the bytes of the last line, so it is read the way the lines before it were.
    else if (options.length > 1) options = options.filter((o) => chosen.length > 0 && o.text === chosen.every((c) => c.text));
    if (options.length !== 1 || options[0].hex === '') return null;
    chosen.push(options[0]);
  }
  if (chosen.length === 0) return null;
  return { bytes: hexToBytes(chosen.map((o) => o.hex).join('')), lines: chosen.length, textColumn: chosen.some((o) => o.text) };
}

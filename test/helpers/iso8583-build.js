// Test helper: encodes an ISO 8583 message so the parser can be checked round-trip.
import { FIELDS, PRESETS } from '../../src/js/lib/iso8583.js';

const hexOfText = (s) => [...s].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('').toUpperCase();

// EBCDIC (code page 37) for the characters the tests use, written out here and not taken from the
// parser's own table, so that a wrong entry in that table shows as a failed test.
function ebcdicByte(c) {
  if (c >= '0' && c <= '9') return 0xf0 + Number(c);
  if (c >= 'A' && c <= 'I') return 0xc1 + c.charCodeAt(0) - 65;
  if (c >= 'J' && c <= 'R') return 0xd1 + c.charCodeAt(0) - 74;
  if (c >= 'S' && c <= 'Z') return 0xe2 + c.charCodeAt(0) - 83;
  const other = { ' ': 0x40, '-': 0x60, '=': 0x7e, '.': 0x4b }[c];
  if (other === undefined) throw new Error(`No EBCDIC byte for "${c}" in the test helper.`);
  return other;
}
const hexOfEbcdic = (s) => [...s].map((c) => ebcdicByte(c).toString(16)).join('').toUpperCase();

function digits(value, encoding, leftJustified = false) {
  if (encoding === 'bcd') {
    if (value.length % 2 === 0) return value;
    return leftJustified ? value + 'F' : '0' + value;
  }
  if (encoding === 'ebcdic') return [...value].map((c) => (0xf0 + Number(c)).toString(16)).join('').toUpperCase();
  return hexOfText(value);
}

/** Returns the message as a hex string. `fields` maps field number -> value (hex for binary fields). */
export function buildIso8583(mti, fields, presetKey) {
  const enc = PRESETS[presetKey];
  const text = (value, encoding) => (encoding === 'ebcdic' ? hexOfEbcdic(value) : hexOfText(value));
  const nums = Object.keys(fields).map(Number).sort((a, b) => a - b);
  const bitmap = new Uint8Array(nums.some((n) => n > 64) ? 16 : 8);
  if (bitmap.length === 16) bitmap[0] |= 0x80;
  for (const n of nums) bitmap[(n - 1) >> 3] |= 0x80 >> ((n - 1) & 7);
  const bitmapHex = [...bitmap].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();

  let out = digits(mti, enc.mti);
  out += enc.bitmap === 'hex' ? hexOfText(bitmapHex) : bitmapHex;

  for (const n of nums) {
    const def = FIELDS[n];
    const value = fields[n];
    if (def.type === 'b') {
      const bytes = value.length / 2;
      if (def.llen > 0) {
        const len = enc.binary === 'hex' ? value.length : bytes;
        out += digits(String(len).padStart(def.llen, '0'), enc.length);
      }
      out += enc.binary === 'hex' ? hexOfText(value) : value;
      continue;
    }
    if (def.llen > 0) out += digits(String(value.length).padStart(def.llen, '0'), enc.length);
    if (def.type === 'n') out += digits(value, enc.numeric);
    else if (def.type === 'z') out += enc.numeric === 'bcd' ? digits(value.replace('=', 'D'), 'bcd', true) : text(value, enc.numeric);
    else out += text(value, enc.text);
  }
  return out;
}

export const hexToText = (hex) => hex.match(/../g).map((h) => String.fromCharCode(parseInt(h, 16))).join('');

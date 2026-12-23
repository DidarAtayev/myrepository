// Test helper: encodes an ISO 8583 message so the parser can be checked round-trip.
import { FIELDS, PRESETS } from '../../src/js/lib/iso8583.js';

const hexOfText = (s) => [...s].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('').toUpperCase();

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
    else if (def.type === 'z') out += enc.numeric === 'bcd' ? digits(value.replace('=', 'D'), 'bcd', true) : hexOfText(value);
    else out += hexOfText(value);
  }
  return out;
}

export const hexToText = (hex) => hex.match(/../g).map((h) => String.fromCharCode(parseInt(h, 16))).join('');

// Hides card data in what the ISO 8583 parser and the EMV TLV decoder put on the screen.
// Nothing here changes how a message is parsed: a value is masked only when it is shown.
//
// What is hidden: the middle of a card number, the discretionary data of a track, the cardholder
// name, and PIN data. What stays: the expiry date and the service code, which say nothing without
// the card number and are needed to read a message.

import { bytesToAscii, bytesToHex } from './hex.js';

const stars = (n) => '*'.repeat(n);

/**
 * A card number with only its first six and last four digits, the most that PCI DSS lets a screen
 * show. A number of fewer than 13 digits keeps its last four only, so that at least three are hidden.
 */
export function maskPan(pan) {
  const n = pan.length;
  if (n <= 4) return stars(n);
  if (n < 13) return stars(n - 4) + pan.slice(-4);
  return pan.slice(0, 6) + stars(n - 10) + pan.slice(-4);
}

const TRACK2 = /^(;?)(\d{1,19})([=Dd])(\d{0,7})(.*?)([Ff]*\??)$/s;
const TRACK1 = /^(%?[A-Za-z])(\d{1,19})\^([^^]*)\^(\d{0,7})(.*?)(\??)$/s;

/** The card number of track 2 data ("5413…=2512…" or, in hex, "5413…D2512…F"), or null. */
export function panOfTrack2(text) {
  return TRACK2.exec(text)?.[2] ?? null;
}

/** The card number of track 1 data ("B5413…^NAME^2512…"), or null. */
export function panOfTrack1(text) {
  return TRACK1.exec(text)?.[2] ?? null;
}

/** Track 2 data with the card number masked and the discretionary data hidden. Text that is not track 2 is hidden whole. */
export function maskTrack2(text) {
  const m = TRACK2.exec(text);
  if (!m) return stars(text.length);
  return m[1] + maskPan(m[2]) + m[3] + m[4] + stars(m[5].length) + m[6];
}

/** Track 1 data with the card number masked and the name and the discretionary data hidden. */
export function maskTrack1(text) {
  const m = TRACK1.exec(text);
  if (!m) return stars(text.length);
  return `${m[1]}${maskPan(m[2])}^${stars(m[3].length)}^${m[4]}${stars(m[5].length)}${m[6]}`;
}

/**
 * The masked form of an ISO 8583 field that holds card data, or null for any other field.
 * Fields 2 and 34 are card numbers, 35, 36 and 45 are tracks, and 52 is the PIN block.
 */
export function maskField(num, value) {
  switch (num) {
    case 2:
      return /^\d+$/.test(value) ? maskPan(value) : stars(value.length);
    case 34:
      return stars(Math.max(0, value.length - 4)) + value.slice(-4);
    case 35:
      return maskTrack2(value);
    case 45:
      return maskTrack1(value);
    case 36:
    case 52:
      return stars(value.length);
    default:
      return null;
  }
}

// EMV data objects that hold card data, and how each is hidden.
const TAG_MASKS = {
  '5A': 'pan', // Application Primary Account Number
  '57': 'track2', // Track 2 Equivalent Data
  '9F6B': 'track2', // Track 2 Data, contactless mag-stripe
  '56': 'track1', // Track 1 Data
  '5F20': 'whole', // Cardholder Name
  '9F0B': 'whole', // Cardholder Name Extended
  '9F1F': 'whole', // Track 1 Discretionary Data
  '9F20': 'whole', // Track 2 Discretionary Data
  '99': 'whole', // Transaction PIN Data
};

/**
 * How to show an EMV data object that holds card data: { hex, lines } in place of its value and of
 * what the decoder says about it. Returns null for a data object that is not masked.
 */
export function maskTag(node) {
  const kind = TAG_MASKS[node.tag];
  if (!kind || node.constructed) return null;
  const hex = node.valueHex;
  const whole = { hex: stars(hex.length), lines: [`Hidden: ${node.length} byte${node.length === 1 ? '' : 's'}`] };
  if (kind === 'pan') {
    const m = /^(\d+)(F*)$/.exec(hex);
    return m ? { hex: maskPan(m[1]) + m[2], lines: [maskPan(m[1])] } : whole;
  }
  if (kind === 'track2') {
    const m = /^(\d{1,19})D(\d{4})(\d{3})(\d*)(F*)$/.exec(hex);
    if (!m) return whole;
    return {
      hex: maskTrack2(hex),
      lines: [`PAN: ${maskPan(m[1])}`, `Expiry (YYMM): ${m[2]}`, `Service code: ${m[3]}`, `Discretionary data: ${m[4] ? `hidden, ${m[4].length} digits` : '(none)'}`],
    };
  }
  if (kind === 'track1') {
    const text = bytesToAscii(node.value);
    const masked = maskTrack1(text);
    // Hex of the characters that stay, and two stars for each one that is hidden.
    const shown = [...masked].map((c, i) => (c === '*' && text[i] !== '*' ? '**' : bytesToHex(node.value.subarray(i, i + 1)))).join('');
    return { hex: shown, lines: [`"${masked}"`] };
  }
  return whole;
}

/** The card numbers that a parsed ISO 8583 message and a list of EMV data objects state, each one once. */
export function cardNumbers({ fields = [], nodes = [] }) {
  const found = new Set();
  const add = (pan) => {
    if (pan && /^\d{8,19}$/.test(pan)) found.add(pan);
  };
  for (const f of fields) {
    if (f.num === 2) add(f.value);
    if (f.num === 35) add(panOfTrack2(f.value));
    if (f.num === 45) add(panOfTrack1(f.value));
  }
  for (const node of nodes) {
    if (node.constructed) continue;
    const kind = TAG_MASKS[node.tag];
    if (kind === 'pan') add(node.valueHex.replace(/F+$/, ''));
    if (kind === 'track2') add(panOfTrack2(node.valueHex));
    if (kind === 'track1') add(panOfTrack1(bytesToAscii(node.value)));
  }
  return [...found];
}

/**
 * Masks the given card numbers wherever they are written out in a text: as digits, which is also how
 * packed digits look in hex, and as the hex of the digits as characters ("35 34 31 33" for 5413).
 * This catches a card number repeated in a field or a data object that the parser cannot name.
 */
export function maskNumbersIn(text, pans) {
  let out = text;
  for (const pan of pans) {
    const masked = maskPan(pan);
    out = out.replaceAll(pan, masked);
    const asCharacters = [...pan].map((d) => `3${d}`).join('');
    out = out.replaceAll(asCharacters, [...masked].map((c, i) => (c === '*' ? '**' : `3${pan[i]}`)).join(''));
  }
  return out;
}

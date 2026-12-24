// ISO 8583:1987 message parser with configurable wire encodings.
import { bytesToAscii, bytesToEbcdic, bytesToHex, cleanHex, hexToBytes, textToBytes } from './hex.js';
import { countryName, currencyName } from './codes.js';
import { isMonthDay, isTime } from './dates.js';
import { parseTlv } from './tlv.js';

// Field definitions: [name, type, length, variable-length prefix digits (0 = fixed)].
// Types: n numeric, an/ans text, z track data, b binary (length in bytes),
// xn = one sign character (C/D) followed by n digits.
const F = (name, type, len, llen = 0) => ({ name, type, len, llen });
export const FIELDS = {
  2: F('Primary account number (PAN)', 'n', 19, 2),
  3: F('Processing code', 'n', 6),
  4: F('Amount, transaction', 'n', 12),
  5: F('Amount, settlement', 'n', 12),
  6: F('Amount, cardholder billing', 'n', 12),
  7: F('Transmission date and time', 'n', 10),
  8: F('Amount, cardholder billing fee', 'n', 8),
  9: F('Conversion rate, settlement', 'n', 8),
  10: F('Conversion rate, cardholder billing', 'n', 8),
  11: F('System trace audit number (STAN)', 'n', 6),
  12: F('Time, local transaction', 'n', 6),
  13: F('Date, local transaction', 'n', 4),
  14: F('Date, expiration', 'n', 4),
  15: F('Date, settlement', 'n', 4),
  16: F('Date, conversion', 'n', 4),
  17: F('Date, capture', 'n', 4),
  18: F('Merchant type (MCC)', 'n', 4),
  19: F('Acquiring institution country code', 'n', 3),
  20: F('PAN extended, country code', 'n', 3),
  21: F('Forwarding institution country code', 'n', 3),
  22: F('Point of service entry mode', 'n', 3),
  23: F('Card sequence number', 'n', 3),
  24: F('Network international identifier (NII)', 'n', 3),
  25: F('Point of service condition code', 'n', 2),
  26: F('Point of service PIN capture code', 'n', 2),
  27: F('Authorisation identification response length', 'n', 1),
  28: F('Amount, transaction fee', 'xn', 8),
  29: F('Amount, settlement fee', 'xn', 8),
  30: F('Amount, transaction processing fee', 'xn', 8),
  31: F('Amount, settlement processing fee', 'xn', 8),
  32: F('Acquiring institution identification code', 'n', 11, 2),
  33: F('Forwarding institution identification code', 'n', 11, 2),
  34: F('Primary account number, extended', 'ans', 28, 2),
  35: F('Track 2 data', 'z', 37, 2),
  36: F('Track 3 data', 'z', 104, 3),
  37: F('Retrieval reference number', 'an', 12),
  38: F('Authorisation identification response', 'an', 6),
  39: F('Response code', 'an', 2),
  40: F('Service restriction code', 'an', 3),
  41: F('Card acceptor terminal identification', 'ans', 8),
  42: F('Card acceptor identification code', 'ans', 15),
  43: F('Card acceptor name/location', 'ans', 40),
  44: F('Additional response data', 'ans', 25, 2),
  45: F('Track 1 data', 'ans', 76, 2),
  46: F('Additional data – ISO', 'ans', 999, 3),
  47: F('Additional data – national', 'ans', 999, 3),
  48: F('Additional data – private', 'ans', 999, 3),
  49: F('Currency code, transaction', 'n', 3),
  50: F('Currency code, settlement', 'n', 3),
  51: F('Currency code, cardholder billing', 'n', 3),
  52: F('PIN data', 'b', 8),
  53: F('Security related control information', 'n', 16),
  54: F('Additional amounts', 'ans', 120, 3),
  55: F('ICC data (EMV)', 'b', 999, 3),
  56: F('Reserved ISO', 'ans', 999, 3),
  57: F('Reserved national', 'ans', 999, 3),
  58: F('Reserved national', 'ans', 999, 3),
  59: F('Reserved national', 'ans', 999, 3),
  60: F('Reserved private', 'ans', 999, 3),
  61: F('Reserved private', 'ans', 999, 3),
  62: F('Reserved private', 'ans', 999, 3),
  63: F('Reserved private', 'ans', 999, 3),
  64: F('Message authentication code (MAC)', 'b', 8),
  65: F('Bitmap, extended', 'b', 1),
  66: F('Settlement code', 'n', 1),
  67: F('Extended payment code', 'n', 2),
  68: F('Receiving institution country code', 'n', 3),
  69: F('Settlement institution country code', 'n', 3),
  70: F('Network management information code', 'n', 3),
  71: F('Message number', 'n', 4),
  72: F('Message number, last', 'n', 4),
  73: F('Date, action', 'n', 6),
  74: F('Credits, number', 'n', 10),
  75: F('Credits, reversal number', 'n', 10),
  76: F('Debits, number', 'n', 10),
  77: F('Debits, reversal number', 'n', 10),
  78: F('Transfer, number', 'n', 10),
  79: F('Transfer, reversal number', 'n', 10),
  80: F('Inquiries, number', 'n', 10),
  81: F('Authorisations, number', 'n', 10),
  82: F('Credits, processing fee amount', 'n', 12),
  83: F('Credits, transaction fee amount', 'n', 12),
  84: F('Debits, processing fee amount', 'n', 12),
  85: F('Debits, transaction fee amount', 'n', 12),
  86: F('Credits, amount', 'n', 16),
  87: F('Credits, reversal amount', 'n', 16),
  88: F('Debits, amount', 'n', 16),
  89: F('Debits, reversal amount', 'n', 16),
  90: F('Original data elements', 'n', 42),
  91: F('File update code', 'an', 1),
  92: F('File security code', 'an', 2),
  93: F('Response indicator', 'an', 5),
  94: F('Service indicator', 'an', 7),
  95: F('Replacement amounts', 'an', 42),
  96: F('Message security code', 'b', 8),
  97: F('Amount, net settlement', 'xn', 16),
  98: F('Payee', 'ans', 25),
  99: F('Settlement institution identification code', 'n', 11, 2),
  100: F('Receiving institution identification code', 'n', 11, 2),
  101: F('File name', 'ans', 17, 2),
  102: F('Account identification 1', 'ans', 28, 2),
  103: F('Account identification 2', 'ans', 28, 2),
  104: F('Transaction description', 'ans', 100, 3),
  128: F('Message authentication code (MAC)', 'b', 8),
};
for (let i = 105; i <= 111; i++) FIELDS[i] = F('Reserved for ISO use', 'ans', 999, 3);
for (let i = 112; i <= 119; i++) FIELDS[i] = F('Reserved for national use', 'ans', 999, 3);
for (let i = 120; i <= 127; i++) FIELDS[i] = F('Reserved for private use', 'ans', 999, 3);

/**
 * Wire-encoding presets.
 *  mti/numeric/length: 'ascii' | 'ebcdic' | 'bcd'
 *  text: 'ascii' | 'ebcdic'
 *  bitmap/binary: 'binary' (raw bytes) | 'hex' (two characters per byte)
 */
export const PRESETS = {
  ascii: {
    label: 'ASCII, hex-character bitmap',
    mti: 'ascii', bitmap: 'hex', numeric: 'ascii', length: 'ascii', text: 'ascii', binary: 'hex',
  },
  'ascii-binary': {
    label: 'ASCII, binary bitmap',
    mti: 'ascii', bitmap: 'binary', numeric: 'ascii', length: 'ascii', text: 'ascii', binary: 'binary',
  },
  bcd: {
    label: 'BCD (packed) numerics, binary bitmap, ASCII text',
    mti: 'bcd', bitmap: 'binary', numeric: 'bcd', length: 'bcd', text: 'ascii', binary: 'binary',
  },
  'bcd-ebcdic': {
    label: 'BCD (packed) numerics, binary bitmap, EBCDIC text',
    mti: 'bcd', bitmap: 'binary', numeric: 'bcd', length: 'bcd', text: 'ebcdic', binary: 'binary',
  },
  ebcdic: {
    label: 'EBCDIC, binary bitmap',
    mti: 'ebcdic', bitmap: 'binary', numeric: 'ebcdic', length: 'ebcdic', text: 'ebcdic', binary: 'binary',
  },
};

const MTI_VERSION = { 0: 'ISO 8583:1987', 1: 'ISO 8583:1993', 2: 'ISO 8583:2003', 8: 'National use', 9: 'Private use' };
const MTI_CLASS = {
  1: 'Authorisation', 2: 'Financial', 3: 'File action', 4: 'Reversal / chargeback',
  5: 'Reconciliation', 6: 'Administrative', 7: 'Fee collection', 8: 'Network management',
};
const MTI_FUNCTION = {
  0: 'Request', 1: 'Request response', 2: 'Advice', 3: 'Advice response', 4: 'Notification',
  5: 'Notification acknowledgement', 6: 'Instruction', 7: 'Instruction acknowledgement',
};
const MTI_ORIGIN = {
  0: 'Acquirer', 1: 'Acquirer repeat', 2: 'Issuer', 3: 'Issuer repeat', 4: 'Other', 5: 'Other repeat',
};

export const RESPONSE_CODES = {
  '00': 'Approved or completed successfully',
  '01': 'Refer to card issuer',
  '02': 'Refer to card issuer, special condition',
  '03': 'Invalid merchant',
  '04': 'Pick up card',
  '05': 'Do not honour',
  '06': 'Error',
  '07': 'Pick up card, special condition',
  '08': 'Honour with identification',
  '09': 'Request in progress',
  '10': 'Approved for partial amount',
  '11': 'Approved (VIP)',
  '12': 'Invalid transaction',
  '13': 'Invalid amount',
  '14': 'Invalid card number',
  '15': 'No such issuer',
  '19': 'Re-enter transaction',
  '21': 'No action taken',
  '25': 'Unable to locate record on file',
  '30': 'Format error',
  '31': 'Bank not supported by switch',
  '33': 'Expired card, pick up',
  '34': 'Suspected fraud, pick up',
  '36': 'Restricted card, pick up',
  '38': 'Allowable PIN tries exceeded, pick up',
  '39': 'No credit account',
  '40': 'Requested function not supported',
  '41': 'Lost card, pick up',
  '43': 'Stolen card, pick up',
  '51': 'Not sufficient funds',
  '52': 'No chequing account',
  '53': 'No savings account',
  '54': 'Expired card',
  '55': 'Incorrect PIN',
  '56': 'No card record',
  '57': 'Transaction not permitted to cardholder',
  '58': 'Transaction not permitted to terminal',
  '59': 'Suspected fraud',
  '61': 'Exceeds withdrawal amount limit',
  '62': 'Restricted card',
  '63': 'Security violation',
  '65': 'Exceeds withdrawal frequency limit',
  '68': 'Response received too late',
  '75': 'Allowable number of PIN tries exceeded',
  '90': 'Cutoff is in process',
  '91': 'Issuer or switch is inoperative',
  '92': 'Financial institution or intermediate network facility cannot be found for routing',
  '93': 'Transaction cannot be completed, violation of law',
  '94': 'Duplicate transmission',
  '95': 'Reconcile error',
  '96': 'System malfunction',
};

const PROCESSING_TYPES = {
  '00': 'Purchase', '01': 'Cash withdrawal', '02': 'Debit adjustment', '09': 'Purchase with cashback',
  '20': 'Refund / return', '21': 'Deposit', '22': 'Credit adjustment', '30': 'Balance inquiry',
  '31': 'Balance inquiry', '40': 'Account transfer',
};
const ACCOUNT_TYPES = {
  '00': 'default / unspecified', '10': 'savings', '20': 'cheque / current', '30': 'credit',
};

export function describeMti(mti) {
  if (!/^\d{4}$/.test(mti)) return null;
  const [v, c, f, o] = mti;
  return [
    MTI_VERSION[v] ?? `Version ${v}`,
    MTI_CLASS[c] ?? `Class ${c}`,
    MTI_FUNCTION[f] ?? `Function ${f}`,
    MTI_ORIGIN[o] ?? `Origin ${o}`,
  ].join(' · ');
}

class Reader {
  constructor(bytes) {
    this.bytes = bytes;
    this.pos = 0;
  }
  take(n, what) {
    if (this.pos + n > this.bytes.length) {
      throw new Error(
        `${what} needs ${n} byte${n === 1 ? '' : 's'} at offset ${this.pos}, but only ${this.bytes.length - this.pos} remain.`,
      );
    }
    const out = this.bytes.subarray(this.pos, this.pos + n);
    this.pos += n;
    return out;
  }
  get remaining() {
    return this.bytes.length - this.pos;
  }
}

function chars(bytes, encoding) {
  return encoding === 'ebcdic' ? bytesToEbcdic(bytes) : bytesToAscii(bytes);
}

/** Reads `digits` numeric digits. In BCD an odd count is padded with one leading nibble. */
function readDigits(r, digits, encoding, what, leftJustified = false) {
  if (encoding === 'bcd') {
    const hex = bytesToHex(r.take(Math.ceil(digits / 2), what));
    return leftJustified ? hex.slice(0, digits) : hex.slice(hex.length - digits);
  }
  return chars(r.take(digits, what), encoding);
}

function readBinary(r, byteCount, encoding, what) {
  if (encoding === 'hex') {
    const text = bytesToAscii(r.take(byteCount * 2, what));
    if (!/^[0-9A-Fa-f]*$/.test(text)) throw new Error(`${what} should be hex characters, got "${text}".`);
    return hexToBytes(text);
  }
  return r.take(byteCount, what);
}

const NOT_A_DATE = ' – not a real date or time';

function interpret(num, value) {
  switch (num) {
    case 3: {
      if (!/^\d{6}$/.test(value)) return null;
      const type = PROCESSING_TYPES[value.slice(0, 2)] ?? `Transaction type ${value.slice(0, 2)}`;
      const from = ACCOUNT_TYPES[value.slice(2, 4)] ?? value.slice(2, 4);
      const to = ACCOUNT_TYPES[value.slice(4, 6)] ?? value.slice(4, 6);
      return `${type}; from account: ${from}; to account: ${to}`;
    }
    // The digits are set out as a date or a time, and the note says so when they cannot be one.
    case 7:
      return /^\d{10}$/.test(value)
        ? `${value.slice(0, 2)}/${value.slice(2, 4)} (MM/DD) ${value.slice(4, 6)}:${value.slice(6, 8)}:${value.slice(8, 10)}${isMonthDay(value.slice(0, 4)) && isTime(value.slice(4)) ? '' : NOT_A_DATE}`
        : null;
    case 12:
      return /^\d{6}$/.test(value) ? `${value.slice(0, 2)}:${value.slice(2, 4)}:${value.slice(4, 6)}${isTime(value) ? '' : ' – not a time of day'}` : null;
    case 13: case 15: case 16: case 17:
      return /^\d{4}$/.test(value) ? `${value.slice(0, 2)}/${value.slice(2, 4)} (MM/DD)${isMonthDay(value) ? '' : NOT_A_DATE}` : null;
    case 14:
      return /^\d{4}$/.test(value) ? `20${value.slice(0, 2)}-${value.slice(2, 4)} (YYMM)${isMonthDay(`${value.slice(2)}01`) ? '' : NOT_A_DATE}` : null;
    case 19: case 20: case 21: case 68: case 69:
      return countryName(value);
    case 39:
      return RESPONSE_CODES[value] ?? null;
    case 49: case 50: case 51:
      return currencyName(value);
    case 70:
      return { '001': 'Sign-on', '002': 'Sign-off', '161': 'Key exchange', '301': 'Echo test' }[value] ?? null;
    default:
      return null;
  }
}

/**
 * Parses message bytes with a fixed encoding.
 * Returns { mti, mtiInfo, bitmapHex, fields: [{num, name, type, length, value, raw, note, tlv}], error, trailing }.
 * A field 55 has tlv when at least one data object was read from it; when none was, it has tlvError,
 * which says where the reading stopped.
 * Never throws for malformed messages: the fields decoded before the failure are returned
 * together with `error`, which is what you need to see where a message goes wrong.
 */
export function parseWithEncoding(bytes, enc, { header = 0 } = {}) {
  const r = new Reader(bytes);
  const out = { encoding: enc, fields: [], error: null, trailing: 0 };

  try {
    if (header > 0) out.headerHex = bytesToHex(r.take(header, 'Header'));

    out.mti = readDigits(r, 4, enc.mti, 'Message type indicator');
    if (!/^\d{4}$/.test(out.mti)) throw new Error(`Message type indicator "${out.mti}" is not four digits.`);
    out.mtiInfo = describeMti(out.mti);

    let bitmap = readBinary(r, 8, enc.bitmap, 'Primary bitmap');
    if (bitmap[0] & 0x80) {
      const secondary = readBinary(r, 8, enc.bitmap, 'Secondary bitmap');
      const joined = new Uint8Array(16);
      joined.set(bitmap);
      joined.set(secondary, 8);
      bitmap = joined;
    }
    out.bitmapHex = bytesToHex(bitmap);
    out.present = [];
    for (let i = 2; i <= bitmap.length * 8; i++) {
      if (bitmap[(i - 1) >> 3] & (0x80 >> ((i - 1) & 7))) out.present.push(i);
    }

    for (const num of out.present) {
      const def = FIELDS[num];
      const what = `Field ${num}`;
      const start = r.pos;
      let length = def.len;

      if (def.llen > 0) {
        const lenText = readDigits(r, def.llen, enc.length, `${what} length prefix`);
        if (!/^\d+$/.test(lenText)) throw new Error(`${what} length prefix "${lenText}" is not numeric.`);
        length = Number(lenText);
        if (length > def.len) throw new Error(`${what} length ${length} exceeds the maximum of ${def.len}.`);
      }

      const field = { num, name: def.name, type: def.type, variable: def.llen > 0, length };
      switch (def.type) {
        case 'n':
          field.value = readDigits(r, length, enc.numeric, what);
          break;
        case 'z':
          field.value = readDigits(r, length, enc.numeric, what, true);
          break;
        case 'xn': {
          const sign = chars(r.take(1, what), enc.text);
          field.value = sign + readDigits(r, length, enc.numeric, what);
          break;
        }
        case 'b': {
          const data = def.llen > 0 && enc.binary === 'hex'
            ? readBinary(r, length / 2, 'hex', what)
            : readBinary(r, length, enc.binary, what);
          field.value = bytesToHex(data);
          if (num === 55) {
            const tlv = parseTlv(data);
            if (tlv.nodes.length > 0) field.tlv = tlv;
            // Not one data object could be read: the field is given as bytes, as a network may define
            // it in its own way. Where the reading stopped is kept for a caller that needs it.
            else if (tlv.error) field.tlvError = tlv.error;
          }
          break;
        }
        default:
          field.value = chars(r.take(length, what), enc.text);
      }
      field.raw = bytesToHex(bytes.subarray(start, r.pos));
      field.offset = start;
      const note = interpret(num, field.value);
      if (note) field.note = note;
      out.fields.push(field);
    }
    out.trailing = r.remaining;
  } catch (e) {
    out.error = e.message;
  }
  return out;
}

function looksSane(result) {
  // Text fields full of unprintable bytes mean the encoding guess is wrong.
  for (const f of result.fields) {
    if ((f.type === 'an' || f.type === 'ans') && f.value.length > 0) {
      const dots = [...f.value].filter((c) => c === '.').length;
      if (dots > f.value.length / 2) return false;
    }
    if (f.type === 'n' && !/^\d*$/.test(f.value)) return false;
  }
  return true;
}

function score(result) {
  if (result.error) return result.fields.length;
  let s = 1000 + result.fields.length;
  if (result.trailing === 0) s += 1000;
  if (looksSane(result)) s += 500;
  if (result.mti && /^[012]/.test(result.mti)) s += 100;
  return s;
}

/**
 * Parses a pasted message.
 * `inputMode`: 'hex' (hex dump of the bytes), 'text' (the message itself, as characters), or 'auto'.
 * `preset`: a key of PRESETS, or 'auto' to try every preset and keep the best fit.
 */
export function parseIso8583(input, { preset = 'auto', inputMode = 'auto', header = 0 } = {}) {
  const candidates = [];
  const sources = [];
  const trimmed = String(input).trim();
  if (trimmed.length === 0) throw new Error('Input is empty.');

  if (inputMode !== 'text') {
    try {
      sources.push({ mode: 'hex', bytes: hexToBytes(cleanHex(trimmed)) });
    } catch (e) {
      if (inputMode === 'hex') throw e;
    }
  }
  if (inputMode !== 'hex') {
    try {
      sources.push({ mode: 'text', bytes: textToBytes(trimmed) });
    } catch (e) {
      if (inputMode === 'text') throw e;
    }
  }
  if (sources.length === 0) throw new Error('Input is neither a hex dump nor a plain-text message.');

  const presetKeys = preset === 'auto' ? Object.keys(PRESETS) : [preset];
  for (const source of sources) {
    for (const key of presetKeys) {
      const enc = PRESETS[key];
      if (!enc) throw new Error(`Unknown encoding preset "${preset}".`);
      const result = parseWithEncoding(source.bytes, enc, { header });
      result.preset = key;
      result.inputMode = source.mode;
      result.byteLength = source.bytes.length;
      candidates.push(result);
    }
  }
  candidates.sort((a, b) => score(b) - score(a));
  const best = candidates[0];
  best.autoDetected = preset === 'auto' || inputMode === 'auto';
  return best;
}

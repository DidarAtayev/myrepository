// EMV data-object dictionary and value decoders (EMV Book 3, Annex A and C).
import { bytesToAscii, bytesToHex, isPrintable } from './hex.js';
import { countryName, currencyName } from './codes.js';
import { isRealDate, isTime } from './dates.js';

// tag -> [name, format]. Formats: text, pan, track2, date, time, amount, currency, country,
// aid, bits:<TABLE>, cvmresults, cvmlist, cid, txntype, termtype, dol
const TAGS = {
  '42': ['Issuer Identification Number (IIN)'],
  '4F': ['Application Identifier (AID) – card', 'aid'],
  '50': ['Application Label', 'text'],
  '56': ['Track 1 Data', 'text'],
  '57': ['Track 2 Equivalent Data', 'track2'],
  '5A': ['Application Primary Account Number (PAN)', 'pan'],
  '5F20': ['Cardholder Name', 'text'],
  '5F24': ['Application Expiration Date', 'date'],
  '5F25': ['Application Effective Date', 'date'],
  '5F28': ['Issuer Country Code', 'country'],
  '5F2A': ['Transaction Currency Code', 'currency'],
  '5F2D': ['Language Preference', 'text'],
  '5F30': ['Service Code'],
  '5F34': ['Application PAN Sequence Number'],
  '5F36': ['Transaction Currency Exponent'],
  '5F50': ['Issuer URL', 'text'],
  '5F53': ['International Bank Account Number (IBAN)'],
  '5F54': ['Bank Identifier Code (BIC)', 'text'],
  '5F55': ['Issuer Country Code (alpha-2)', 'text'],
  '5F56': ['Issuer Country Code (alpha-3)', 'text'],
  '5F57': ['Account Type'],
  '61': ['Application Template'],
  '6F': ['File Control Information (FCI) Template'],
  '70': ['READ RECORD Response Message Template'],
  '71': ['Issuer Script Template 1'],
  '72': ['Issuer Script Template 2'],
  '73': ['Directory Discretionary Template'],
  '77': ['Response Message Template Format 2'],
  '80': ['Response Message Template Format 1'],
  '81': ['Amount, Authorised (Binary)'],
  '82': ['Application Interchange Profile (AIP)', 'bits:AIP'],
  '83': ['Command Template'],
  '84': ['Dedicated File (DF) Name', 'aid'],
  '86': ['Issuer Script Command'],
  '87': ['Application Priority Indicator'],
  '88': ['Short File Identifier (SFI)'],
  '89': ['Authorisation Code', 'text'],
  '8A': ['Authorisation Response Code', 'text'],
  '8C': ['Card Risk Management Data Object List 1 (CDOL1)', 'dol'],
  '8D': ['Card Risk Management Data Object List 2 (CDOL2)', 'dol'],
  '8E': ['Cardholder Verification Method (CVM) List', 'cvmlist'],
  '8F': ['Certification Authority Public Key Index'],
  '90': ['Issuer Public Key Certificate'],
  '91': ['Issuer Authentication Data'],
  '92': ['Issuer Public Key Remainder'],
  '93': ['Signed Static Application Data'],
  '94': ['Application File Locator (AFL)', 'afl'],
  '95': ['Terminal Verification Results (TVR)', 'bits:TVR'],
  '97': ['Transaction Certificate Data Object List (TDOL)', 'dol'],
  '98': ['Transaction Certificate (TC) Hash Value'],
  '99': ['Transaction PIN Data'],
  '9A': ['Transaction Date', 'date'],
  '9B': ['Transaction Status Information (TSI)', 'bits:TSI'],
  '9C': ['Transaction Type', 'txntype'],
  '9D': ['Directory Definition File (DDF) Name', 'aid'],
  '9F01': ['Acquirer Identifier'],
  '9F02': ['Amount, Authorised (Numeric)', 'amount'],
  '9F03': ['Amount, Other (Numeric)', 'amount'],
  '9F04': ['Amount, Other (Binary)'],
  '9F05': ['Application Discretionary Data'],
  '9F06': ['Application Identifier (AID) – terminal', 'aid'],
  '9F07': ['Application Usage Control', 'bits:AUC'],
  '9F08': ['Application Version Number (card)'],
  '9F09': ['Application Version Number (terminal)'],
  '9F0A': ['Application Selection Registered Proprietary Data'],
  '9F0B': ['Cardholder Name Extended', 'text'],
  '9F0C': ['Issuer Identification Number Extended (IINE)'],
  '9F0D': ['Issuer Action Code – Default', 'bits:TVR'],
  '9F0E': ['Issuer Action Code – Denial', 'bits:TVR'],
  '9F0F': ['Issuer Action Code – Online', 'bits:TVR'],
  '9F10': ['Issuer Application Data (IAD)'],
  '9F11': ['Issuer Code Table Index'],
  '9F12': ['Application Preferred Name', 'text'],
  '9F13': ['Last Online Application Transaction Counter (ATC) Register', 'counter'],
  '9F14': ['Lower Consecutive Offline Limit', 'counter'],
  '9F15': ['Merchant Category Code'],
  '9F16': ['Merchant Identifier', 'text'],
  '9F17': ['PIN Try Counter', 'counter'],
  '9F18': ['Issuer Script Identifier'],
  '9F19': ['Token Requestor ID'],
  '9F1A': ['Terminal Country Code', 'country'],
  '9F1B': ['Terminal Floor Limit', 'counter'],
  '9F1C': ['Terminal Identification', 'text'],
  '9F1D': ['Terminal Risk Management Data'],
  '9F1E': ['Interface Device (IFD) Serial Number', 'text'],
  '9F1F': ['Track 1 Discretionary Data', 'text'],
  '9F20': ['Track 2 Discretionary Data'],
  '9F21': ['Transaction Time', 'time'],
  '9F22': ['Certification Authority Public Key Index (terminal)'],
  '9F23': ['Upper Consecutive Offline Limit', 'counter'],
  '9F24': ['Payment Account Reference (PAR)', 'text'],
  '9F25': ['Last 4 Digits of PAN'],
  '9F26': ['Application Cryptogram'],
  '9F27': ['Cryptogram Information Data (CID)', 'cid'],
  '9F2D': ['ICC PIN Encipherment Public Key Certificate'],
  '9F2E': ['ICC PIN Encipherment Public Key Exponent'],
  '9F2F': ['ICC PIN Encipherment Public Key Remainder'],
  '9F32': ['Issuer Public Key Exponent'],
  '9F33': ['Terminal Capabilities', 'bits:TERMCAP'],
  '9F34': ['Cardholder Verification Method (CVM) Results', 'cvmresults'],
  '9F35': ['Terminal Type', 'termtype'],
  '9F36': ['Application Transaction Counter (ATC)', 'counter'],
  '9F37': ['Unpredictable Number'],
  '9F38': ['Processing Options Data Object List (PDOL)', 'dol'],
  '9F39': ['Point-of-Service (POS) Entry Mode'],
  '9F3A': ['Amount, Reference Currency'],
  '9F3B': ['Application Reference Currency'],
  '9F3C': ['Transaction Reference Currency Code', 'currency'],
  '9F3D': ['Transaction Reference Currency Exponent'],
  '9F40': ['Additional Terminal Capabilities'],
  '9F41': ['Transaction Sequence Counter'],
  '9F42': ['Application Currency Code', 'currency'],
  '9F43': ['Application Reference Currency Exponent'],
  '9F44': ['Application Currency Exponent'],
  '9F45': ['Data Authentication Code'],
  '9F46': ['ICC Public Key Certificate'],
  '9F47': ['ICC Public Key Exponent'],
  '9F48': ['ICC Public Key Remainder'],
  '9F49': ['Dynamic Data Authentication Data Object List (DDOL)', 'dol'],
  '9F4A': ['Static Data Authentication Tag List'],
  '9F4B': ['Signed Dynamic Application Data'],
  '9F4C': ['ICC Dynamic Number'],
  '9F4D': ['Log Entry'],
  '9F4E': ['Merchant Name and Location', 'text'],
  '9F4F': ['Log Format', 'dol'],
  '9F5A': ['Application Program Identifier (scheme-specific)'],
  '9F5B': ['Issuer Script Results (scheme-specific)'],
  '9F5D': ['Available Offline Spending Amount (scheme-specific)'],
  '9F66': ['Terminal Transaction Qualifiers (TTQ, contactless)'],
  '9F69': ['Card Authentication Related Data (contactless)'],
  '9F6B': ['Track 2 Data (contactless mag-stripe)', 'track2'],
  '9F6C': ['Card Transaction Qualifiers (CTQ, contactless)'],
  '9F6E': ['Form Factor Indicator / Third Party Data (scheme-specific)'],
  '9F7C': ['Customer Exclusive Data / Merchant Custom Data (scheme-specific)'],
  'A5': ['File Control Information (FCI) Proprietary Template'],
  'BF0C': ['FCI Issuer Discretionary Data'],
};

// Bit tables: one array per byte, labels listed from bit 8 down to bit 1; null = reserved.
// Bits that EMV 4.4 Book 3 leaves to the contactless specifications.
const FOR_CONTACTLESS = 'Reserved for the EMV Contactless Specifications';

// Bit tables, one row per byte, from bit 8 down to bit 1. null is a bit reserved for future use.
// EMV 4.4: Book 3 Annex C (AIP, AUC, TVR, TSI) and Book 4 Annex A2 (Terminal Capabilities).
const BITS = {
  // Book 3, Annex C5, Table 46. The action codes (9F0D, 9F0E, 9F0F and the terminal's) have the same layout.
  TVR: [
    ['Offline data authentication was not performed', 'SDA failed', 'ICC data missing',
      'Card appears on terminal exception file', 'DDA failed', 'CDA failed', 'SDA selected',
      'XDA selected'],
    ['ICC and terminal have different application versions', 'Expired application',
      'Application not yet effective', 'Requested service not allowed for card product', 'New card',
      null, 'Biometric performed and successful', 'Biometric template format not supported'],
    ['Cardholder verification was not successful', 'Unrecognised CVM', 'PIN Try Limit exceeded',
      'PIN entry required and PIN pad not present or not working',
      'PIN entry required, PIN pad present, but PIN was not entered', 'Online CVM captured',
      'Biometric required but Biometric capture device not working',
      'Biometric required, Biometric capture device present, but Biometric Subtype entry was bypassed'],
    ['Transaction exceeds floor limit', 'Lower consecutive offline limit exceeded',
      'Upper consecutive offline limit exceeded',
      'Transaction selected randomly for online processing',
      'Merchant forced transaction online', 'Biometric Try Limit exceeded',
      'A selected Biometric Type not supported', 'XDA signature verification failed'],
    ['Default TDOL used', 'Issuer authentication failed',
      'Script processing failed before final GENERATE AC',
      'Script processing failed after final GENERATE AC', FOR_CONTACTLESS, 'CA ECC key missing',
      'ECC key recovery failed', FOR_CONTACTLESS],
  ],
  TSI: [
    ['Offline data authentication was performed', 'Cardholder verification was performed',
      'Card risk management was performed', 'Issuer authentication was performed',
      'Terminal risk management was performed', 'Script processing was performed', null, null],
    [null, null, null, null, null, null, null, null],
  ],
  AIP: [
    ['XDA supported', 'SDA supported', 'DDA supported', 'Cardholder verification is supported',
      'Terminal risk management is to be performed', 'Issuer authentication is supported',
      'On-device cardholder verification is supported (contactless)', 'CDA supported'],
    ['EMV mode is supported (contactless)', null, null, null, null, null, null, null],
  ],
  AUC: [
    ['Valid for domestic cash transactions', 'Valid for international cash transactions',
      'Valid for domestic goods', 'Valid for international goods', 'Valid for domestic services',
      'Valid for international services', 'Valid at ATMs', 'Valid at terminals other than ATMs'],
    ['Domestic cashback allowed', 'International cashback allowed', null, null, null, null, null,
      null],
  ],
  TERMCAP: [
    ['Manual key entry', 'Magnetic stripe', 'IC with contacts', null, null, null, null, null],
    ['Plaintext PIN for ICC verification', 'Enciphered PIN for online verification',
      'Signature', 'Enciphered PIN for offline verification (RSA ODE)', 'No CVM required',
      'Online biometric', 'Offline biometric', 'Enciphered PIN for offline verification (ECC ODE)'],
    ['SDA', 'DDA', 'Card capture', null, 'CDA', 'XDA', null, null],
  ],
};

const CVM_METHODS = {
  0x00: 'Fail CVM processing',
  0x01: 'Plaintext PIN verification performed by ICC',
  0x02: 'Enciphered PIN verified online',
  0x03: 'Plaintext PIN verification by ICC and signature',
  0x04: 'Enciphered PIN verification performed by ICC',
  0x05: 'Enciphered PIN verification by ICC and signature',
  0x06: 'Facial biometric verified offline (by ICC)',
  0x07: 'Facial biometric verified online',
  0x08: 'Finger biometric verified offline (by ICC)',
  0x09: 'Finger biometric verified online',
  0x0a: 'Palm biometric verified offline (by ICC)',
  0x0b: 'Palm biometric verified online',
  0x0c: 'Iris biometric verified offline (by ICC)',
  0x0d: 'Iris biometric verified online',
  0x0e: 'Voice biometric verified offline (by ICC)',
  0x0f: 'Voice biometric verified online',
  0x1e: 'Signature',
  0x1f: 'No CVM required',
  0x3f: 'No CVM performed',
};

const CVM_CONDITIONS = {
  0x00: 'Always',
  0x01: 'If unattended cash',
  0x02: 'If not unattended cash, not manual cash and not purchase with cashback',
  0x03: 'If terminal supports the CVM',
  0x04: 'If manual cash',
  0x05: 'If purchase with cashback',
  0x06: 'If transaction is in the application currency and is under X value',
  0x07: 'If transaction is in the application currency and is over X value',
  0x08: 'If transaction is in the application currency and is under Y value',
  0x09: 'If transaction is in the application currency and is over Y value',
};

const TXN_TYPES = {
  '00': 'Purchase of goods or services',
  '01': 'Cash withdrawal / cash advance',
  '09': 'Purchase with cashback',
  '20': 'Refund / return',
  '21': 'Deposit',
  '30': 'Balance inquiry',
  '31': 'Balance inquiry',
  '40': 'Transfer',
};

// Registered application identifiers, matched by prefix (longest first).
const AIDS = [
  ['A0000000031010', 'Visa Credit or Debit'],
  ['A0000000032010', 'Visa Electron'],
  ['A0000000033010', 'Visa Interlink'],
  ['A0000000038010', 'Visa Plus'],
  ['A0000000980840', 'Visa US Common Debit'],
  ['A000000003', 'Visa'],
  ['A0000000041010', 'Mastercard Credit or Debit'],
  ['A0000000043060', 'Maestro'],
  ['A0000000046000', 'Cirrus'],
  ['A0000000042203', 'Mastercard US Maestro Debit'],
  ['A000000004', 'Mastercard'],
  ['A00000002501', 'American Express'],
  ['A0000001523010', 'Discover'],
  ['A0000001524010', 'Discover US Common Debit'],
  ['A0000000651010', 'JCB'],
  ['A000000333010101', 'UnionPay Debit'],
  ['A000000333010102', 'UnionPay Credit'],
  ['A000000333010103', 'UnionPay Quasi Credit'],
  ['A000000333', 'UnionPay'],
  ['A0000006581010', 'Mir'],
  ['A0000006582010', 'Mir'],
  ['A000000658', 'Mir'],
  ['A0000002771010', 'Interac'],
  ['A0000005241010', 'RuPay'],
].sort((a, b) => b[0].length - a[0].length);

function bcdDigits(bytes) {
  return bytesToHex(bytes);
}

function decodeBits(bytes, table) {
  const set = [];
  for (let i = 0; i < bytes.length; i++) {
    for (let bit = 8; bit >= 1; bit--) {
      if (bytes[i] & (1 << (bit - 1))) {
        const label = table[i]?.[8 - bit] ?? 'Reserved for future use / scheme-specific';
        set.push({ byte: i + 1, bit, label });
      }
    }
  }
  return set;
}

function cvmRule(code, condition) {
  const method = CVM_METHODS[code & 0x3f] ?? `Unknown or scheme-specific method (${(code & 0x3f).toString(16).padStart(2, '0').toUpperCase()})`;
  const onFail = code & 0x40 ? 'apply next rule if unsuccessful' : 'fail if unsuccessful';
  const cond = CVM_CONDITIONS[condition] ?? `Condition ${condition.toString(16).padStart(2, '0').toUpperCase()}`;
  return { method, onFail, cond };
}

function formatDate(bytes) {
  const d = bcdDigits(bytes);
  if (!/^\d{6}$/.test(d)) return null;
  return `20${d.slice(0, 2)}-${d.slice(2, 4)}-${d.slice(4, 6)}`;
}

function decodeDol(bytes) {
  // A data object list is a sequence of tag + one-byte length, with no values.
  const parts = [];
  let pos = 0;
  while (pos < bytes.length) {
    let end = pos + 1;
    if ((bytes[pos] & 0x1f) === 0x1f) {
      while (end < bytes.length && bytes[end] & 0x80) end++;
      end++;
    }
    if (end >= bytes.length) return null;
    const tag = bytesToHex(bytes.subarray(pos, end));
    parts.push(`${tag} (${TAGS[tag]?.[0] ?? 'unknown'}) – ${bytes[end]} bytes`);
    pos = end + 1;
  }
  return parts;
}

// TVR bits that Book 3 has only since version 4.4, as "byte.bit". They came with Specification
// Bulletins 113 (SDA selected), 185 (biometric verification) and 243 (XDA).
const TVR_SINCE_44 = new Set(['1.2', '1.1', '2.2', '2.1', '3.2', '3.1', '4.3', '4.2', '4.1', '5.3', '5.2']);

// Contactless Kernel 2 reads a TVR differently from a contact chip terminal in three ways. This is the
// table of EMV Contactless Book C-2, version 2.10 (March 2021), Annex A.1.170.
// 1. In bytes 1 to 4 it reserves these bits, most of which EMV 4.4 has given a meaning for contact chip.
const KERNEL2_RESERVED = [0x03, 0x07, 0x03, 0x07];
// 2. It keeps the narrower name that byte 3 bit 3 had before EMV 4.4.
const KERNEL2_ONLINE_PIN = 'Online PIN entered';
// 3. It gives the low four bits of byte 5 to its relay resistance protocol: two flags, and a two-bit status.
const KERNEL2_THRESHOLD = 'Relay resistance threshold exceeded';
const KERNEL2_TIME_LIMITS = 'Relay resistance time limits exceeded';
const KERNEL2_STATUS = [
  'Relay resistance protocol not supported',
  'Relay resistance protocol not performed',
  'Relay resistance protocol performed',
  'Relay resistance status: reserved value',
];

const RESERVED = 'Reserved for future use';
const lower = (text) => text[0].toLowerCase() + text.slice(1);

/** The ways to read a TVR that tvrBits() knows. */
export const TVR_PROFILES = {
  contact: 'Contact chip · EMV 4.4, Book 3',
  kernel2: 'Contactless · Kernel 2, Book C-2 v2.10',
};

/** What the two-bit status in byte 5 of a Kernel 2 TVR says. Unlike a flag it has a meaning at 00 too. */
export function relayResistanceStatus(byte5) {
  return KERNEL2_STATUS[byte5 & 0x03];
}

/** The low four bits of TVR byte 5, which the contact and the Kernel 2 specifications read differently. */
function tvrLowBits(value, profile) {
  const b4 = value & 0x08;
  const b3 = value & 0x04;
  const status = value & 0x03;
  const out = [];
  if (profile === 'kernel2') {
    if (b4) out.push({ bit: 4, label: KERNEL2_THRESHOLD });
    if (b3) out.push({ bit: 3, label: KERNEL2_TIME_LIMITS });
    if (status) out.push({ bit: '2–1', label: KERNEL2_STATUS[status] });
    return out;
  }
  // Both readings, for a TVR whose origin is not known.
  if (b4) out.push({ bit: 4, label: `${KERNEL2_THRESHOLD} (contactless Kernel 2)` });
  if (b3) out.push({ bit: 3, label: `CA ECC key missing (contact chip) or ${lower(KERNEL2_TIME_LIMITS)} (contactless Kernel 2)` });
  if (status === 2) out.push({ bit: 2, label: `ECC key recovery failed (contact chip) or ${lower(KERNEL2_STATUS[2])} (contactless Kernel 2)` });
  if (status === 1) out.push({ bit: 1, label: `${KERNEL2_STATUS[1]} (contactless Kernel 2)` });
  if (status === 3) out.push({ bit: 2, label: 'ECC key recovery failed (contact chip)' }, { bit: 1, label: FOR_CONTACTLESS });
  return out;
}

/**
 * The bits set in a TVR (tag 95) or in an action code, which has the same layout.
 * profile 'contact' reads every bit as EMV 4.4 Book 3 does, and 'kernel2' as Contactless Kernel 2 does.
 * 'any', the default, is for data whose origin is not known: where the two differ it gives both readings.
 * Returns [{ byte, bit, label, since44? }]. bit is a number, or '2–1' for the two-bit status of Kernel 2.
 */
export function tvrBits(bytes, profile = 'any') {
  const out = [];
  for (let i = 0; i < bytes.length; i++) {
    for (let bit = 8; bit >= 1; bit--) {
      const mask = 1 << (bit - 1);
      if (!(bytes[i] & mask)) continue;
      if (i === 4 && bit <= 4 && profile !== 'contact') continue;
      const contact = BITS.TVR[i]?.[8 - bit] ?? RESERVED;
      const reservedInKernel2 = Boolean(KERNEL2_RESERVED[i] & mask);
      const onlinePin = i === 2 && bit === 3;
      const entry = { byte: i + 1, bit, label: contact };
      if (profile === 'kernel2') {
        if (reservedInKernel2) entry.label = RESERVED;
        if (onlinePin) entry.label = KERNEL2_ONLINE_PIN;
      } else {
        if (TVR_SINCE_44.has(`${i + 1}.${bit}`)) entry.since44 = true;
        if (profile === 'any' && onlinePin) entry.label = `${contact} (contact chip) or ${lower(KERNEL2_ONLINE_PIN)} (contactless Kernel 2)`;
        if (profile === 'any' && reservedInKernel2 && contact !== RESERVED) entry.label = `${contact} (contact chip; reserved in contactless Kernel 2)`;
      }
      out.push(entry);
    }
    if (i === 4 && profile !== 'contact') out.push(...tvrLowBits(bytes[i], profile).map((entry) => ({ byte: 5, ...entry })));
  }
  return out;
}

const place = (i, bit) => `byte ${i + 1} bit ${bit}`;

/** The set bits of a TVR among those that the masks, one per byte, pick out, as "byte 1 bit 2, byte 4 bit 3". */
function placesOf(bytes, masks) {
  const out = [];
  for (let i = 0; i < 5; i++) {
    for (let bit = 8; bit >= 1; bit--) {
      if (bytes[i] & (masks[i] ?? 0) & (1 << (bit - 1))) out.push(place(i, bit));
    }
  }
  return out.join(', ');
}

/**
 * What does not fit together in a five-byte TVR that is read as 'contact' or as 'kernel2'. Each remark is a
 * sentence for the reader, and none of them changes how the bits are decoded. Returns [] for any other
 * profile and for any other length. Not for action codes: they are masks, and describe no transaction.
 */
export function tvrWarnings(bytes, profile) {
  const out = [];
  if (bytes.length !== 5) return out;
  if (profile === 'kernel2') {
    const reserved = placesOf(bytes, KERNEL2_RESERVED);
    if (reserved) out.push(`Kernel 2 reserves a bit that is set here (${reserved}). A contact chip terminal can set it, so check which kind of transaction this TVR comes from.`);
    const status = bytes[4] & 0x03;
    if (status === 0) out.push('Bits 2–1 of byte 5 are 00, "relay resistance protocol not supported". Book C-2 version 2.10 defines this value but does not use it, so check that this TVR comes from Kernel 2 and at which step it was recorded.');
    if (status === 3) out.push('Bits 2–1 of byte 5 are 11, a value that Kernel 2 reserves.');
  }
  if (profile === 'contact') {
    const unused = placesOf(bytes, [0, 0x04, 0, 0, 0x09]);
    if (unused) out.push(`A bit that the contact chip specification does not use is set (${unused}). Check which kind of transaction this TVR comes from.`);
    const failures = [];
    if (bytes[4] & 0x04) failures.push('CA ECC key missing');
    if (bytes[4] & 0x02) failures.push('ECC key recovery failed');
    if (bytes[3] & 0x01) failures.push('XDA signature verification failed');
    if (failures.length > 0 && !(bytes[0] & 0x01)) out.push(`An XDA failure is reported (${failures.join(', ')}) but "XDA selected" (byte 1 bit 1) is not set. Book 3 has the terminal set "XDA selected" whenever it uses XDA, so check the profile and the trace.`);
    if (failures.length > 1) out.push(`More than one XDA failure is reported (${failures.join(', ')}). Book 3 allows only one of the three at a time, so check the trace.`);
  }
  return out;
}

export function tagName(tag) {
  return TAGS[tag]?.[0] ?? null;
}

export function aidName(hex) {
  const hit = AIDS.find(([prefix]) => hex.startsWith(prefix));
  return hit ? hit[1] : null;
}

/**
 * Describes a parsed TLV node.
 * options.profile says how a TVR, or an action code with the same layout, is read: 'any' (the default)
 * when its origin is not known, or a key of TVR_PROFILES. For a TVR read as one of those, remarks say
 * what in the value does not fit that reading.
 * Returns { name, text?: string, lines?: string[], bits?: [{byte, bit, label}], remarks?: string[] }.
 */
export function describeTag(node, { profile = 'any' } = {}) {
  const entry = TAGS[node.tag];
  const out = { name: entry?.[0] ?? null };
  if (node.constructed) return out;
  const format = entry?.[1];
  const v = node.value;
  const hex = node.valueHex;

  if (!entry) {
    out.name = node.tagClass === 'private' ? 'Proprietary data object' : 'Unknown data object';
    if (isPrintable(v) && v.length >= 3) out.text = `ASCII: "${bytesToAscii(v)}"`;
    return out;
  }
  if (!format) return out;

  if (format.startsWith('bits:')) {
    out.bits = format === 'bits:TVR' ? tvrBits(v, profile) : decodeBits(v, BITS[format.slice(5)]);
    // Action codes are masks and describe no transaction, so only the TVR itself gets remarks.
    const remarks = node.tag === '95' ? tvrWarnings(v, profile) : [];
    if (remarks.length > 0) out.remarks = remarks;
    if (out.bits.length === 0) out.text = 'No bits set';
    return out;
  }

  switch (format) {
    case 'text':
      out.text = `"${bytesToAscii(v)}"`;
      break;
    case 'pan':
      out.text = hex.replace(/F+$/, '');
      break;
    case 'track2': {
      const m = hex.replace(/F+$/, '').match(/^(\d{8,19})D(\d{4})(\d{3})(\d*)$/);
      if (m) {
        out.lines = [
          `PAN: ${m[1]}`,
          `Expiry (YYMM): ${m[2]}`,
          `Service code: ${m[3]}`,
          `Discretionary data: ${m[4] || '(none)'}`,
        ];
      }
      break;
    }
    case 'date': {
      const d = formatDate(v);
      if (d) out.text = isRealDate(d) ? d : `${d} – not a real calendar date`;
      break;
    }
    case 'time':
      if (/^\d{6}$/.test(hex)) out.text = `${hex.slice(0, 2)}:${hex.slice(2, 4)}:${hex.slice(4, 6)}${isTime(hex) ? '' : ' – not a time of day'}`;
      break;
    case 'amount':
      if (/^\d+$/.test(hex)) out.text = `${BigInt(hex)} in minor units`;
      break;
    case 'counter':
      if (v.length <= 6) out.text = `${parseInt(hex, 16)} (decimal)`;
      break;
    case 'currency': {
      const name = currencyName(hex);
      if (name) out.text = name;
      break;
    }
    case 'country': {
      const name = countryName(hex);
      if (name) out.text = name;
      break;
    }
    case 'aid': {
      const name = aidName(hex);
      if (name) out.text = name;
      else if (isPrintable(v)) out.text = `"${bytesToAscii(v)}"`;
      break;
    }
    case 'txntype':
      out.text = TXN_TYPES[hex] ?? null;
      if (!out.text) delete out.text;
      break;
    case 'termtype': {
      const who = { 1: 'financial institution', 2: 'merchant', 3: 'cardholder' }[hex[0]];
      const how = {
        1: 'attended, online only', 2: 'attended, offline with online capability',
        3: 'attended, offline only', 4: 'unattended, online only',
        5: 'unattended, offline with online capability', 6: 'unattended, offline only',
      }[hex[1]];
      if (who && how) out.text = `Operated by ${who}; ${how}`;
      break;
    }
    case 'cid': {
      if (v.length !== 1) break;
      const type = ['AAC – transaction declined', 'TC – transaction approved offline',
        'ARQC – online authorisation requested', 'Reserved'][v[0] >> 6];
      out.lines = [type];
      if (v[0] & 0x08) out.lines.push('Advice required');
      const reason = v[0] & 0x07;
      if (reason) {
        out.lines.push(
          ['', 'Service not allowed', 'PIN Try Limit exceeded', 'Issuer authentication failed'][reason] ??
            `Reason code ${reason}`,
        );
      }
      break;
    }
    case 'cvmresults': {
      if (v.length !== 3) break;
      const rule = cvmRule(v[0], v[1]);
      const result = { 0: 'Unknown', 1: 'Failed', 2: 'Successful' }[v[2]] ?? `Value ${v[2]}`;
      out.lines = [
        `CVM performed: ${rule.method} (${rule.onFail})`,
        `Condition: ${rule.cond}`,
        `Result: ${result}`,
      ];
      break;
    }
    case 'cvmlist': {
      if (v.length < 10 || v.length % 2 !== 0) break;
      const x = parseInt(hex.slice(0, 8), 16);
      const y = parseInt(hex.slice(8, 16), 16);
      out.lines = [`Amount X: ${x}`, `Amount Y: ${y}`];
      for (let i = 8; i < v.length; i += 2) {
        const rule = cvmRule(v[i], v[i + 1]);
        out.lines.push(`Rule ${(i - 8) / 2 + 1}: ${rule.method} – ${rule.cond} (${rule.onFail})`);
      }
      break;
    }
    case 'afl': {
      if (v.length % 4 !== 0) break;
      out.lines = [];
      for (let i = 0; i < v.length; i += 4) {
        out.lines.push(
          `SFI ${v[i] >> 3}: records ${v[i + 1]}–${v[i + 2]}, ${v[i + 3]} used in offline data authentication`,
        );
      }
      break;
    }
    case 'dol': {
      const parts = decodeDol(v);
      if (parts) out.lines = parts;
      break;
    }
  }
  return out;
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { hexToBytes } from '../src/js/lib/hex.js';
import { flattenTlv, parseTlv } from '../src/js/lib/tlv.js';
import { describeTag, tvrBits, tvrWarnings } from '../src/js/lib/emv-tags.js';
import { TLV_AUTH, TLV_FCI } from '../src/js/samples.js';

const byTag = (hex) => {
  const { nodes, error } = parseTlv(hexToBytes(hex));
  assert.equal(error, null);
  return Object.fromEntries(flattenTlv(nodes).map((n) => [n.tag, n]));
};

test('parses a flat list with one- and two-byte tags', () => {
  const tags = byTag(TLV_AUTH);
  assert.equal(tags['9F26'].valueHex, '1A2B3C4D5E6F7081');
  assert.equal(tags['95'].valueHex, '0000048000');
  assert.equal(tags['5A'].valueHex, '4111111111111111');
  assert.equal(Object.keys(tags).length, 25);
});

test('parses nested templates', () => {
  const { nodes } = parseTlv(hexToBytes(TLV_FCI));
  assert.equal(nodes.length, 1);
  assert.equal(nodes[0].tag, '6F');
  assert.equal(nodes[0].constructed, true);
  const tags = byTag(TLV_FCI);
  assert.equal(describeTag(tags['84']).text, '"2PAY.SYS.DDF01"');
  assert.equal(describeTag(tags['4F']).text, 'Visa Credit or Debit');
  assert.equal(describeTag(tags['50']).text, '"VISA CREDIT"');
});

test('decodes TVR, AIP, CID and CVM results', () => {
  const tags = byTag(TLV_AUTH);
  // The origin of a pasted data object is not known, so a bit that the two specifications name differently gets both names.
  assert.deepEqual(describeTag(tags['95']).bits.map((b) => b.label), [
    'Online CVM captured (contact chip) or online PIN entered (contactless Kernel 2)',
    'Transaction exceeds floor limit',
  ]);
  assert.deepEqual(describeTag(tags['82']).bits.map((b) => b.label), [
    'DDA supported',
    'Cardholder verification is supported',
    'Terminal risk management is to be performed',
    'CDA supported',
  ]);
  assert.match(describeTag(tags['9F27']).lines[0], /^ARQC/);
  const cvm = describeTag(tags['9F34']).lines;
  assert.match(cvm[0], /Enciphered PIN verified online \(apply next rule if unsuccessful\)/);
  assert.match(cvm[1], /If terminal supports the CVM/);
  assert.match(cvm[2], /Unknown/);
});

test('decodes dates, amounts, currency, country and track 2', () => {
  const tags = byTag(TLV_AUTH);
  assert.equal(describeTag(tags['9A']).text, '2026-12-15');
  assert.equal(describeTag(tags['9F02']).text, '12500 in minor units');
  assert.equal(describeTag(tags['5F2A']).text, 'EUR');
  assert.equal(describeTag(tags['9F1A']).text, 'Germany');
  assert.deepEqual(describeTag(tags['57']).lines.slice(0, 3), [
    'PAN: 4111111111111111',
    'Expiry (YYMM): 2912',
    'Service code: 201',
  ]);
});

test('handles long-form lengths and padding bytes', () => {
  const value = 'AB'.repeat(200);
  const { nodes, error } = parseTlv(hexToBytes(`00009081C8${value}00`));
  assert.equal(error, null);
  assert.equal(nodes[0].tag, '90');
  assert.equal(nodes[0].length, 200);
});

test('returns what it decoded and an error when data is cut off', () => {
  const { nodes, error } = parseTlv(hexToBytes('9F2701809F260811223344'));
  assert.equal(nodes.length, 1);
  assert.equal(nodes[0].tag, '9F27');
  assert.match(error.message, /declares 8 bytes but only 4 remain/);
  assert.equal(error.offset, 4);
});

test('reads the TVR as EMV 4.4 Book 3 defines it', () => {
  const all = tvrBits(new Uint8Array([0xff, 0xff, 0xff, 0xff, 0xff]), 'contact');
  const at = (byte, bit) => all.find((b) => b.byte === byte && b.bit === bit).label;
  assert.equal(all.length, 40);
  // Table 46 names 37 bits; one is reserved for future use and two for the contactless specifications.
  assert.deepEqual(all.filter((b) => b.label.startsWith('Reserved')).map((b) => `${b.byte}.${b.bit}`), ['2.3', '5.4', '5.1']);
  assert.equal(at(2, 3), 'Reserved for future use');
  assert.equal(at(5, 4), 'Reserved for the EMV Contactless Specifications');
  assert.equal(at(1, 2), 'SDA selected');
  assert.equal(at(1, 1), 'XDA selected');
  assert.equal(at(2, 2), 'Biometric performed and successful');
  assert.equal(at(3, 3), 'Online CVM captured');
  assert.equal(at(4, 3), 'Biometric Try Limit exceeded');
  assert.equal(at(4, 1), 'XDA signature verification failed');
  assert.equal(at(5, 3), 'CA ECC key missing');
  assert.equal(at(5, 2), 'ECC key recovery failed');
  // Eleven of them are not in version 4.3 of Book 3.
  assert.equal(all.filter((b) => b.since44).length, 11);
  assert.equal(all.find((b) => b.byte === 3 && b.bit === 3).since44, undefined);
});

test('reads the low bits of TVR byte 5 as Contactless Kernel 2 does', () => {
  const labels = (hex, profile) => tvrBits(hexToBytes(hex), profile).map((b) => `${b.byte}.${b.bit} ${b.label}`);
  assert.deepEqual(labels('0000008002', 'kernel2'), ['4.8 Transaction exceeds floor limit', '5.2–1 Relay resistance protocol performed']);
  assert.deepEqual(labels('0000008002', 'contact'), ['4.8 Transaction exceeds floor limit', '5.2 ECC key recovery failed']);
  assert.deepEqual(labels('000000000D', 'kernel2'), [
    '5.4 Relay resistance threshold exceeded',
    '5.3 Relay resistance time limits exceeded',
    '5.2–1 Relay resistance protocol not performed',
  ]);
  // Status 00, "not supported", sets no bit; the high half of the byte is read as in Book 3.
  assert.deepEqual(labels('0000000040', 'kernel2'), ['5.7 Issuer authentication failed']);
  assert.deepEqual(labels('0000000003', 'kernel2'), ['5.2–1 Relay resistance status: reserved value']);
});

test('reads bytes 1 to 4 of a TVR as Contactless Kernel 2 version 2.10 does', () => {
  const kernel2 = tvrBits(new Uint8Array([0xff, 0xff, 0xff, 0xff, 0xf0]), 'kernel2');
  const reserved = kernel2.filter((b) => b.label === 'Reserved for future use').map((b) => `${b.byte}.${b.bit}`);
  // Ten bits are reserved, nine of which EMV 4.4 has given to SDA and XDA selection, biometrics and the XDA signature.
  assert.deepEqual(reserved, ['1.2', '1.1', '2.3', '2.2', '2.1', '3.2', '3.1', '4.3', '4.2', '4.1']);
  const at = (byte, bit) => kernel2.find((b) => b.byte === byte && b.bit === bit);
  assert.equal(at(3, 3).label, 'Online PIN entered');
  assert.equal(at(4, 8).label, 'Transaction exceeds floor limit');
  // "New in 4.4" is a remark about Book 3 and has no place in a Kernel 2 reading.
  assert.equal(kernel2.some((b) => b.since44), false);
});

test('names both readings wherever the two specifications differ, when the origin is not known', () => {
  const labels = (hex) => tvrBits(hexToBytes(hex)).map((b) => b.label);
  assert.deepEqual(labels('0000040000'), ['Online CVM captured (contact chip) or online PIN entered (contactless Kernel 2)']);
  assert.deepEqual(labels('0100000000'), ['XDA selected (contact chip; reserved in contactless Kernel 2)']);
  assert.deepEqual(labels('0000000100'), ['XDA signature verification failed (contact chip; reserved in contactless Kernel 2)']);
  // Reserved in both, and the same in both.
  assert.deepEqual(labels('0004000000'), ['Reserved for future use']);
  assert.deepEqual(labels('0000008000'), ['Transaction exceeds floor limit']);
  // An action code is read the same way.
  const { nodes } = parseTlv(hexToBytes('9F0E050200000000'));
  assert.deepEqual(describeTag(nodes[0]).bits.map((b) => b.label), ['SDA selected (contact chip; reserved in contactless Kernel 2)']);
});

test('remarks on a TVR that does not fit the reading it is given', () => {
  const remarks = (hex, profile) => tvrWarnings(hexToBytes(hex), profile);
  // Contact chip: an XDA failure needs "XDA selected", and Book 3 allows one failure bit at a time.
  assert.deepEqual(remarks('0000008000', 'contact'), []);
  assert.deepEqual(remarks('0100008002', 'contact'), []);
  assert.equal(remarks('0000008002', 'contact').length, 1);
  assert.match(remarks('0000008002', 'contact')[0], /ECC key recovery failed\) but "XDA selected" \(byte 1 bit 1\) is not set/);
  assert.match(remarks('0100008006', 'contact')[0], /More than one XDA failure is reported \(CA ECC key missing, ECC key recovery failed\)/);
  assert.equal(remarks('0000008006', 'contact').length, 2);
  assert.match(remarks('0004000009', 'contact')[0], /does not use is set \(byte 2 bit 3, byte 5 bit 4, byte 5 bit 1\)/);
  // Kernel 2: the reserved bits, and the two values of the status that a transaction should not show.
  assert.deepEqual(remarks('0000008002', 'kernel2'), []);
  assert.deepEqual(remarks('0000008001', 'kernel2'), []);
  assert.deepEqual(remarks('000000800A', 'kernel2'), []);
  assert.match(remarks('0000008000', 'kernel2')[0], /are 00, "relay resistance protocol not supported"/);
  assert.match(remarks('0000008003', 'kernel2')[0], /are 11, a value that Kernel 2 reserves/);
  assert.match(remarks('0100040102', 'kernel2')[0], /reserves a bit that is set here \(byte 1 bit 1, byte 4 bit 1\)/);
  assert.equal(remarks('0100008002', 'kernel2').length, 1);
  // Nothing is said about a value of another length, or when the origin is not known: an action code is a mask.
  assert.deepEqual(remarks('00000080', 'contact'), []);
  assert.deepEqual(remarks('0000008006', 'any'), []);
  assert.deepEqual(remarks('0000008006'), []);
});

test('names both readings of TVR byte 5 when the origin of the data is not known', () => {
  const labels = (hex) => tvrBits(hexToBytes(hex)).map((b) => b.label);
  assert.deepEqual(labels('0000000004'), ['CA ECC key missing (contact chip) or relay resistance time limits exceeded (contactless Kernel 2)']);
  assert.deepEqual(labels('0000000002'), ['ECC key recovery failed (contact chip) or relay resistance protocol performed (contactless Kernel 2)']);
  assert.deepEqual(labels('0000000001'), ['Relay resistance protocol not performed (contactless Kernel 2)']);
  assert.deepEqual(labels('0000000008'), ['Relay resistance threshold exceeded (contactless Kernel 2)']);
  // The decoder of a whole data object uses this reading, also for the action codes.
  const { nodes } = parseTlv(hexToBytes('95050000008004'));
  assert.match(describeTag(nodes[0]).bits[1].label, /^CA ECC key missing \(contact chip\) or /);
});

test('names the data objects of EMV 4.4: XDA and biometric verification', () => {
  const describe = (hex) => describeTag(parseTlv(hexToBytes(hex)).nodes[0]);
  assert.deepEqual(describe('82028000').bits.map((b) => b.label), ['XDA supported']);
  assert.deepEqual(describe('9F3303000704').bits.map((b) => b.label), [
    'Online biometric',
    'Offline biometric',
    'Enciphered PIN for offline verification (ECC ODE)',
    'XDA',
  ]);
  assert.match(describe('9F3403080002').lines[0], /Finger biometric verified offline \(by ICC\) \(fail if unsuccessful\)/);
});

test('marks a date or a time that cannot be', () => {
  const texts = (hex) => flattenTlv(parseTlv(hexToBytes(hex)).nodes).map((n) => `${n.tag} ${describeTag(n).text}`);
  assert.deepEqual(texts('9A032602309F21032579999A03261231'), [
    '9A 2026-02-30 – not a real calendar date',
    '9F21 25:79:99 – not a time of day',
    '9A 2026-12-31',
  ]);
  assert.deepEqual(texts('9F2103235959'), ['9F21 23:59:59']);
});

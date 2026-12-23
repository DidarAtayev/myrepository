import test from 'node:test';
import assert from 'node:assert/strict';
import { hexToBytes } from '../src/js/lib/hex.js';
import { flattenTlv, parseTlv } from '../src/js/lib/tlv.js';
import { describeTag } from '../src/js/lib/emv-tags.js';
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
  assert.deepEqual(describeTag(tags['95']).bits.map((b) => b.label), [
    'Online PIN entered',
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
  assert.equal(describeTag(tags['9F1A']).text, 'Georgia');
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

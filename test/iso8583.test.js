import test from 'node:test';
import assert from 'node:assert/strict';
import { parseIso8583, PRESETS, describeMti } from '../src/js/lib/iso8583.js';
import { buildIso8583, hexToText } from './helpers/iso8583-build.js';
import { ISO8583_ASCII, ISO8583_BCD, ISO8583_EMV } from '../src/js/samples.js';

const fieldMap = (r) => Object.fromEntries(r.fields.map((f) => [f.num, f.value]));

test('auto-detects a plain ASCII message', () => {
  const r = parseIso8583(ISO8583_ASCII);
  assert.equal(r.error, null);
  assert.equal(r.preset, 'ascii');
  assert.equal(r.inputMode, 'text');
  assert.equal(r.mti, '0200');
  assert.equal(r.trailing, 0);
  const f = fieldMap(r);
  assert.equal(f[2], '4111111111111111');
  assert.equal(f[4], '000000012500');
  assert.equal(f[35], '4111111111111111=29122010000012300000');
  assert.equal(f[41], 'TERM0001');
  assert.equal(f[43].length, 40);
  assert.equal(f[49], '978');
});

test('auto-detects a packed BCD message from a hex dump', () => {
  const r = parseIso8583(ISO8583_BCD);
  assert.equal(r.error, null);
  assert.equal(r.preset, 'bcd');
  assert.equal(r.inputMode, 'hex');
  assert.equal(r.mti, '0210');
  const f = fieldMap(r);
  assert.equal(f[2], '4111111111111111');
  assert.equal(f[38], 'A1B2C3');
  assert.equal(f[39], '00');
  assert.equal(r.fields.find((x) => x.num === 39).note, 'Approved or completed successfully');
  assert.equal(r.fields.find((x) => x.num === 49).note, 'EUR');
});

test('decodes EMV data inside field 55', () => {
  const r = parseIso8583(ISO8583_EMV);
  assert.equal(r.error, null);
  assert.equal(r.mti, '0100');
  const f55 = r.fields.find((x) => x.num === 55);
  assert.equal(f55.tlv.error, null);
  assert.equal(f55.tlv.nodes.length, 21);
  assert.equal(f55.tlv.nodes[0].tag, '9F26');
});

test('round-trips every preset, including odd-length BCD and a secondary bitmap', () => {
  const fields = {
    2: '411111111111111', // 15 digits: odd length in BCD
    3: '310000', 11: '000042', 22: '901', 35: '411111111111111=2912201',
    39: '51', 41: 'ATM00042', 52: '0123456789ABCDEF', 70: '301', 102: 'ACC-0001',
  };
  for (const key of Object.keys(PRESETS)) {
    const hex = buildIso8583('0420', fields, key);
    const r = parseIso8583(hex, { preset: key, inputMode: 'hex' });
    assert.equal(r.error, null, `${key}: ${r.error}`);
    assert.equal(r.trailing, 0, key);
    assert.equal(r.bitmapHex.length, 32, key);
    const f = fieldMap(r);
    assert.equal(f[2], fields[2], key);
    assert.equal(f[22], '901', key);
    assert.equal(f[35].replace('D', '='), fields[35], key);
    assert.equal(f[52], fields[52], key);
    assert.equal(f[70], '301', key);
    assert.equal(f[102], 'ACC-0001', key);
    assert.equal(f[41], 'ATM00042', key);
    assert.equal(f[39], '51', key);
  }
});

test('an EBCDIC message is read from its own bytes, digits and letters alike', () => {
  // The MTI 0200 in EBCDIC is F0 F2 F0 F0; the bytes below are written by hand, not by the helper.
  const hex = 'F0F2F0F0' + '2020000000800000' + 'F0F0F0F0F0F0' + 'F0F0F0F1F2F3' + 'E3C5D9D4F0F0F0F1';
  const r = parseIso8583(hex, { preset: 'ebcdic', inputMode: 'hex' });
  assert.equal(r.error, null);
  assert.equal(r.trailing, 0);
  assert.equal(r.mti, '0200');
  assert.deepEqual(fieldMap(r), { 3: '000000', 11: '000123', 41: 'TERM0001' });
});

test('auto-detection picks the right preset for each encoding', () => {
  const fields = { 3: '000000', 4: '000000001000', 11: '000001', 41: 'TERM0001', 49: '840' };
  for (const key of ['ascii', 'ascii-binary', 'bcd']) {
    const hex = buildIso8583('0200', fields, key);
    assert.equal(parseIso8583(hex).preset, key);
  }
  assert.equal(parseIso8583(hexToText(buildIso8583('0200', fields, 'ascii'))).preset, 'ascii');
});

test('a truncated message returns the fields read so far and an error', () => {
  const r = parseIso8583(ISO8583_ASCII.slice(0, 60), { preset: 'ascii', inputMode: 'text' });
  assert.match(r.error, /Field \d+ needs \d+ bytes? at offset \d+, but only \d+ remain/);
  assert.ok(r.fields.length >= 3);
  assert.equal(r.fields[0].num, 2);
});

test('describes the message type indicator', () => {
  assert.equal(describeMti('0200'), 'ISO 8583:1987 · Financial · Request · Acquirer');
  assert.equal(describeMti('0810'), 'ISO 8583:1987 · Network management · Request response · Acquirer');
  assert.equal(describeMti('1420'), 'ISO 8583:1993 · Reversal / chargeback · Advice · Acquirer');
});

test('rejects empty input', () => {
  assert.throws(() => parseIso8583('   '), /empty/);
});

test('says so when the digits of a date or time field cannot be one', () => {
  const notes = (message) => Object.fromEntries(parseIso8583(message, {}).fields.map((f) => [f.num, f.note]));
  const good = notes(ISO8583_ASCII);
  assert.deepEqual([good[7], good[12], good[13], good[14]], ['12/15 (MM/DD) 09:30:00', '13:30:00', '12/15 (MM/DD)', '2029-12 (YYMM)']);
  // Field 7 with month 13, day 45 and 25:61:99.
  const broken = ISO8583_ASCII.replace('1215093000', '1345256199');
  assert.notEqual(broken, ISO8583_ASCII);
  assert.equal(notes(broken)[7], '13/45 (MM/DD) 25:61:99 – not a real date or time');
});

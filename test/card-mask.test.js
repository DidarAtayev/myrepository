import test from 'node:test';
import assert from 'node:assert/strict';
import { cardNumbers, maskField, maskNumbersIn, maskPan, maskTag, maskTrack1, maskTrack2 } from '../src/js/lib/card-mask.js';
import { hexToBytes, textToBytes, bytesToHex } from '../src/js/lib/hex.js';
import { parseIso8583 } from '../src/js/lib/iso8583.js';
import { flattenTlv, parseTlv } from '../src/js/lib/tlv.js';
import { ISO8583_EMV } from '../src/js/samples.js';

// Every card number here is a test number.
const PAN = '5413330089600010';

test('keeps the first six and the last four digits of a card number', () => {
  assert.equal(maskPan(PAN), '541333******0010');
  assert.equal(maskPan('4111111111111111111'), '411111*********1111');
  assert.equal(maskPan('4111111111111'), '411111***1111');
  // Too short for six and four: only the last four stay.
  assert.equal(maskPan('123456789012'), '********9012');
  assert.equal(maskPan('1234'), '****');
  assert.equal(maskPan(''), '');
});

test('masks track 2 data but leaves the expiry date and the service code', () => {
  assert.equal(maskTrack2(`${PAN}=25122010000012345678`), '541333******0010=2512201*************');
  assert.equal(maskTrack2(`;${PAN}=2512201123?`), ';541333******0010=2512201***?');
  // In hex the separator is D and the padding is F.
  assert.equal(maskTrack2(`${PAN}D25122010000012345F`), '541333******0010D2512201**********F');
  // What is not track 2 is hidden whole, with its length.
  assert.equal(maskTrack2('NOT A TRACK'), '***********');
});

test('masks track 1 data, with the cardholder name', () => {
  assert.equal(maskTrack1(`B${PAN}^DOE/JANE^25122010000000000`), 'B541333******0010^********^2512201**********');
  assert.equal(maskTrack1(`%B${PAN}^DOE/JANE^2512201?`), '%B541333******0010^********^2512201?');
  assert.equal(maskTrack1('garbage'), '*******');
});

test('masks the ISO 8583 fields that hold card data and no others', () => {
  assert.equal(maskField(2, PAN), '541333******0010');
  assert.equal(maskField(34, 'AB1234567890'), '********7890');
  assert.equal(maskField(35, `${PAN}=2512201999`), '541333******0010=2512201***');
  assert.equal(maskField(36, '0159123456789'), '*************');
  assert.equal(maskField(45, `B${PAN}^A^2512`), 'B541333******0010^*^2512');
  assert.equal(maskField(52, '1A2B3C4D5E6F7081'), '****************');
  for (const num of [3, 4, 11, 14, 37, 41, 49, 55, 102]) assert.equal(maskField(num, '123456'), null);
});

test('masks the EMV data objects that hold card data', () => {
  const node = (hex) => parseTlv(hexToBytes(hex)).nodes[0];
  assert.deepEqual(maskTag(node(`5A08${PAN}`)), { hex: '541333******0010', lines: ['541333******0010'] });
  // An odd number of digits is padded with F, and the padding stays.
  assert.deepEqual(maskTag(node('5A08541333008960001F')).hex, '541333*****0001F');
  const track2 = maskTag(node(`5711${PAN}D2512201000001234F`));
  assert.equal(track2.hex, '541333******0010D2512201*********F');
  assert.deepEqual(track2.lines, ['PAN: 541333******0010', 'Expiry (YYMM): 2512', 'Service code: 201', 'Discretionary data: hidden, 9 digits']);
  // Cardholder name, track discretionary data and PIN data are hidden whole.
  assert.deepEqual(maskTag(node(`5F2008${bytesToHex(textToBytes('DOE/JANE'))}`)), { hex: '****************', lines: ['Hidden: 8 bytes'] });
  assert.equal(maskTag(node('99081A2B3C4D5E6F7081')).hex, '****************');
  assert.equal(maskTag(node('9F200412345678')).hex, '********');
  // Track 1 is text: the characters that stay are in hex, each hidden one is two stars.
  const track1 = maskTag(node(`5618${bytesToHex(textToBytes(`B${PAN}^A/B^25`))}`));
  assert.deepEqual(track1.lines, ['"B541333******0010^***^25"']);
  assert.equal(track1.hex, `42${bytesToHex(textToBytes('541333'))}${'**'.repeat(6)}${bytesToHex(textToBytes('0010^'))}******5E3235`);
  // Everything else is left alone: the TVR, the amount, the cryptogram.
  for (const hex of ['95050000008000', '9F0206000000001000', '9F26081122334455667788']) assert.equal(maskTag(node(hex)), null);
});

test('finds the card numbers of a message and masks them wherever they are repeated', () => {
  const r = parseIso8583(ISO8583_EMV);
  const nodes = r.fields.flatMap((f) => (f.tlv ? flattenTlv(f.tlv.nodes) : []));
  const pans = cardNumbers({ fields: r.fields, nodes });
  assert.equal(pans.length >= 1, true);
  for (const pan of pans) assert.match(pan, /^\d{8,19}$/);
  // As digits (also packed digits in hex), and as the hex of the digits as characters.
  assert.equal(maskNumbersIn(`ref ${PAN} end`, [PAN]), 'ref 541333******0010 end');
  assert.equal(maskNumbersIn(`DF01${bytesToHex(textToBytes(PAN))}`, [PAN]), `DF01${bytesToHex(textToBytes('541333'))}${'**'.repeat(6)}${bytesToHex(textToBytes('0010'))}`);
  assert.equal(maskNumbersIn('nothing to hide', [PAN]), 'nothing to hide');
  assert.equal(maskNumbersIn(PAN, []), PAN);
});

test('leaves no full card number in the masked view of the sample message', () => {
  const r = parseIso8583(ISO8583_EMV);
  const nodes = r.fields.flatMap((f) => (f.tlv ? flattenTlv(f.tlv.nodes) : []));
  const pans = cardNumbers({ fields: r.fields, nodes });
  const shown = [
    ...r.fields.map((f) => maskField(f.num, f.value) ?? maskNumbersIn(f.value, pans)),
    ...nodes.filter((n) => !n.constructed).map((n) => maskTag(n)?.hex ?? maskNumbersIn(n.valueHex, pans)),
  ].join('\n');
  for (const pan of pans) assert.equal(shown.includes(pan), false, 'a card number is still readable');
  assert.match(shown, /\d{6}\*+\d{4}/);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeText, ENCODINGS, readingOf } from '../src/js/lib/text.js';

const bytes = (...parts) => Uint8Array.from(parts.flatMap((p) => (typeof p === 'string' ? [...Buffer.from(p, 'latin1')] : [p])));

test('UTF-8 text is read as UTF-8', () => {
  const out = decodeText(new TextEncoder().encode(':86:MÜLLER GMBH 100 €'));
  assert.deepEqual(out, { text: ':86:MÜLLER GMBH 100 €', encoding: 'UTF-8', how: 'valid', damaged: false });
});

test('a byte-order mark is removed', () => {
  const out = decodeText(bytes(0xef, 0xbb, 0xbf, ':20:REF'));
  assert.deepEqual(out, { text: ':20:REF', encoding: 'UTF-8', how: 'mark', damaged: false });
});

test('text that is not valid UTF-8 is read as Windows-1252', () => {
  // 0xDC is Ü and 0x80 is the euro sign in Windows-1252; neither is valid UTF-8 on its own.
  const out = decodeText(bytes(':86:M', 0xdc, 'LLER GMBH 100 ', 0x80));
  assert.deepEqual(out, { text: ':86:MÜLLER GMBH 100 €', encoding: 'Windows-1252', how: 'assumed', damaged: false });
});

test('an XML file is read in the encoding it declares', () => {
  const out = decodeText(bytes('<?xml version="1.0" encoding="ISO-8859-1"?><Nm>Caf', 0xe9, '</Nm>'));
  assert.equal(out.text, '<?xml version="1.0" encoding="ISO-8859-1"?><Nm>Café</Nm>');
  assert.equal(out.encoding, 'ISO-8859-1');
});

test('an unknown declared encoding falls back to a guess', () => {
  const out = decodeText(bytes('<?xml version="1.0" encoding="no-such-charset"?><a>x</a>'));
  assert.equal(out.encoding, 'UTF-8');
  assert.equal(out.text.endsWith('<a>x</a>'), true);
});

test('UTF-16 with a byte-order mark is read', () => {
  const out = decodeText(Uint8Array.from([0xff, 0xfe, 0x3a, 0x00, 0x32, 0x00, 0x30, 0x00, 0x3a, 0x00]));
  assert.deepEqual(out, { text: ':20:', encoding: 'UTF-16', how: 'mark', damaged: false });
});

test('an empty file gives empty text', () => {
  assert.deepEqual(decodeText(new Uint8Array(0)), { text: '', encoding: 'UTF-8', how: 'valid', damaged: false });
});

// "Оплата услуг", as a Russian bank exports it in a statement saved in Windows-1251.
const OPLATA_1251 = [0xce, 0xef, 0xeb, 0xe0, 0xf2, 0xe0, 0x20, 0xf3, 0xf1, 0xeb, 0xf3, 0xe3];

test('does not pretend to know the encoding of a file that is not UTF-8 and names none', () => {
  const out = decodeText(bytes(':86:', ...OPLATA_1251));
  // Something has to be shown, and the result says that the encoding is an assumption.
  assert.equal(out.how, 'assumed');
  assert.equal(out.encoding, 'Windows-1252');
  assert.equal(out.text, ':86:Îïëàòà óñëóã');
  assert.match(readingOf('statement.sta', out), /^statement\.sta is not UTF-8 and does not say which encoding it uses\. It is shown as Windows-1252/);
});

test('reads the same bytes again in the encoding the visitor chooses', () => {
  const file = bytes(':86:', ...OPLATA_1251);
  const cyrillic = decodeText(file, 'windows-1251');
  assert.deepEqual(cyrillic, { text: ':86:Оплата услуг', encoding: 'Windows-1251 (Cyrillic)', how: 'chosen', damaged: false });
  assert.equal(readingOf('statement.sta', cyrillic), 'statement.sta is read as Windows-1251 (Cyrillic), as you chose.');
  // The same words from a DOS system, in CP866, and from a Unix one, in KOI8-R.
  assert.equal(decodeText(Uint8Array.from([0x8e, 0xaf, 0xab, 0xa0, 0xe2, 0xa0]), 'ibm866').text, 'Оплата');
  assert.equal(decodeText(Uint8Array.from([0xef, 0xd0, 0xcc, 0xc1, 0xd4, 0xc1]), 'koi8-r').text, 'Оплата');
  // Every encoding on offer is one that this runtime can decode.
  for (const [label] of ENCODINGS) assert.equal(typeof decodeText(file, label).text, 'string', label);
});

test('says so when bytes have no meaning in the chosen encoding', () => {
  const out = decodeText(bytes(':86:', ...OPLATA_1251), 'utf-8');
  assert.equal(out.damaged, true);
  assert.match(readingOf('a.sta', out), /as you chose\. Some bytes have no meaning in this encoding and are shown as \uFFFD\.$/);
});

test('says where the encoding comes from when the file states it', () => {
  assert.equal(decodeText(bytes(0xef, 0xbb, 0xbf, ':20:REF')).how, 'mark');
  assert.equal(decodeText(new TextEncoder().encode(':86:Оплата')).how, 'valid');
  const xml = decodeText(bytes('<?xml version="1.0" encoding="windows-1251"?><Nm>', ...OPLATA_1251, '</Nm>'));
  assert.equal(xml.how, 'declared');
  assert.equal(xml.text.includes('<Nm>Оплата услуг</Nm>'), true);
  assert.equal(readingOf('a.xml', xml), 'a.xml was read as WINDOWS-1251, the encoding that its XML declaration names.');
  // A declaration that names an encoding nobody knows says nothing: the bytes decide.
  assert.equal(decodeText(bytes('<?xml version="1.0" encoding="no-such-charset"?><a>x</a>')).how, 'valid');
});

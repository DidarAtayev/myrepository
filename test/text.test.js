import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeText } from '../src/js/lib/text.js';

const bytes = (...parts) => Uint8Array.from(parts.flatMap((p) => (typeof p === 'string' ? [...Buffer.from(p, 'latin1')] : [p])));

test('UTF-8 text is read as UTF-8', () => {
  const out = decodeText(new TextEncoder().encode(':86:MÜLLER GMBH 100 €'));
  assert.deepEqual(out, { text: ':86:MÜLLER GMBH 100 €', encoding: 'UTF-8' });
});

test('a byte-order mark is removed', () => {
  const out = decodeText(bytes(0xef, 0xbb, 0xbf, ':20:REF'));
  assert.deepEqual(out, { text: ':20:REF', encoding: 'UTF-8' });
});

test('text that is not valid UTF-8 is read as Windows-1252', () => {
  // 0xDC is Ü and 0x80 is the euro sign in Windows-1252; neither is valid UTF-8 on its own.
  const out = decodeText(bytes(':86:M', 0xdc, 'LLER GMBH 100 ', 0x80));
  assert.deepEqual(out, { text: ':86:MÜLLER GMBH 100 €', encoding: 'Windows-1252' });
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
  assert.deepEqual(out, { text: ':20:', encoding: 'UTF-16' });
});

test('an empty file gives empty text', () => {
  assert.deepEqual(decodeText(new Uint8Array(0)), { text: '', encoding: 'UTF-8' });
});

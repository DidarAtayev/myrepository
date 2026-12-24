import test from 'node:test';
import assert from 'node:assert/strict';
import { bytesToHex, readHexDump } from '../src/js/lib/hex.js';
import { locateIso8583, parseIso8583 } from '../src/js/lib/iso8583.js';
import { ISO8583_ASCII, ISO8583_BCD, MT103, TLV_AUTH } from '../src/js/samples.js';
import { buildIso8583 } from './helpers/iso8583-build.js';

const PACKED = ISO8583_BCD.replace(/\s+/g, '');
const pairsOf = (hex) => hex.match(/../g);
const hexOfText = (text) => [...text].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('').toUpperCase();
const shown = (hex) => pairsOf(hex).map((b) => (parseInt(b, 16) >= 32 && parseInt(b, 16) < 127 ? String.fromCharCode(parseInt(b, 16)) : '.')).join('');
const rowsOf = (hex) => hex.match(/.{1,32}/g);

// The same bytes as the common tools print them.
const DUMPS = {
  'hexdump -C': (hex) => rowsOf(hex).map((row, i) => `${(i * 16).toString(16).padStart(8, '0')}  ${pairsOf(row).join(' ').padEnd(47)}  |${shown(row)}|`).join('\n') + `\n${(hex.length / 2).toString(16).padStart(8, '0')}`,
  xxd: (hex) => rowsOf(hex).map((row, i) => `${(i * 16).toString(16).padStart(8, '0')}: ${row.toLowerCase().match(/.{1,4}/g).join(' ').padEnd(39)}  ${shown(row)}`).join('\n'),
  'a packet analyser': (hex) => rowsOf(hex).map((row, i) => `${(i * 16).toString(16).padStart(4, '0')}   ${pairsOf(row).join(' ').toLowerCase().padEnd(47)}   ${shown(row)}`).join('\n'),
  'addresses only': (hex) => rowsOf(hex).map((row, i) => `${(i * 16).toString(16).padStart(8, '0')}: ${pairsOf(row).join(' ')}`).join('\n'),
};

/** The one offer for a text, after checking that there is exactly one. */
function only(text, options) {
  const { offers, more } = locateIso8583(text, options);
  assert.equal(offers.length, 1, `one offer expected, got ${offers.length}`);
  assert.equal(more, false);
  return offers[0];
}

/** Reads the message of an offer the way a page does when the offer is taken. */
const take = (text, offer) => parseIso8583(text.slice(offer.from, offer.to), { inputMode: offer.mode, header: offer.skip });

test('a hex dump with an address column is read without its addresses and its text column', () => {
  for (const hex of [PACKED, hexOfText(ISO8583_ASCII)]) {
    for (const [tool, print] of Object.entries(DUMPS)) {
      const dump = readHexDump(print(hex));
      assert.ok(dump, `${tool}: taken for a dump`);
      assert.equal(bytesToHex(dump.bytes), hex, `${tool}: the bytes of the message, and no others`);
      assert.equal(dump.textColumn, tool !== 'addresses only', tool);
    }
  }
  const r = parseIso8583(DUMPS['hexdump -C'](hexOfText(ISO8583_ASCII)));
  assert.equal(r.error, null);
  assert.equal(r.trailing, 0);
  assert.equal(r.mti, '0200');
  assert.equal(r.fields.length, 18);
  assert.deepEqual(r.dump, { lines: 14, textColumn: true });
  assert.deepEqual(r.fields.map((f) => f.value), parseIso8583(ISO8583_ASCII).fields.map((f) => f.value));
  // A message pasted as it is has no such mark.
  assert.equal(parseIso8583(ISO8583_ASCII).dump, undefined);
  assert.equal(parseIso8583(ISO8583_BCD).dump, undefined);
});

test('a text is a dump only when every address is the count of the bytes before it', () => {
  const dump = DUMPS['addresses only'](PACKED);
  assert.equal(readHexDump(dump.replace('00000010:', '00000011:')), null, 'an address that does not fit');
  assert.equal(readHexDump(dump.split('\n')[0]), null, 'one line: nothing counts its bytes');
  assert.equal(readHexDump(PACKED.match(/.{1,32}/g).join('\n')), null, 'hex in rows, without addresses');
  assert.equal(readHexDump(PACKED.match(/.{1,8}/g).join(' ')), null);
  assert.equal(readHexDump(ISO8583_ASCII), null);
  assert.equal(readHexDump(MT103), null);
  assert.equal(readHexDump(`${dump}\nend of dump`), null, 'a line that is no dump line');
  // Rows of hex that start with four digits are data, and are read as before.
  const rows = PACKED.match(/.{1,32}/g).map((row) => row.match(/.{1,4}/g).join(' ')).join('\n');
  assert.equal(readHexDump(rows), null);
  assert.equal(parseIso8583(rows).mti, '0210');
  // What follows the bytes of a line has to be their text column. A line that carries something else
  // there is no dump line, even when the addresses fit.
  assert.ok(readHexDump('00000000: 3031 3233 3435 3637  01234567\n00000008: 3839'));
  assert.equal(readHexDump('00000000: 3031 3233 3435 3637  ABCDEFGH\n00000008: 3839'), null);
  // A text column with a bar or two spaces in it does not change what the bytes are.
  const text = hexOfText('AB|CD  EF>GH|IJKLMNOP1234');
  assert.equal(bytesToHex(readHexDump(DUMPS.xxd(text)).bytes), text);
  assert.equal(bytesToHex(readHexDump(DUMPS['hexdump -C'](text)).bytes), text);
});

test('a message after the start of a log line is offered, and read whole when the offer is taken', () => {
  const before = '2026-12-15 09:30:00.123 INFO  [acq-1] OUT msg=';
  const text = before + ISO8583_ASCII;
  // Read from its first character the text is no message: this is what the page shows first.
  assert.ok(parseIso8583(text).error);
  const offer = only(text);
  assert.deepEqual(
    { from: offer.from, to: offer.to, mode: offer.mode, skip: offer.skip, mti: offer.mti, fields: offer.fields, bytes: offer.bytes, line: offer.line, column: offer.column },
    { from: before.length, to: text.length, mode: 'text', skip: 0, mti: '0200', fields: 18, bytes: 220, line: 0, column: before.length + 1 },
  );
  assert.equal(offer.before, before.trim());
  assert.equal(offer.after, '');
  const r = take(text, offer);
  assert.equal(r.error, null);
  assert.equal(r.trailing, 0);
  assert.deepEqual(r.fields.map((f) => [f.num, f.value]), parseIso8583(ISO8583_ASCII).fields.map((f) => [f.num, f.value]));
});

test('a packed message in a log line is offered: as hex after the text, in brackets, after a time of day', () => {
  for (const [text, before, after] of [
    [`2026-12-15 09:30:01.007 DEBUG [iss-2] IN  <- ${PACKED}`, '2026-12-15 09:30:01.007 DEBUG [iss-2] IN  <-', ''],
    [`09:30:01 recv [${pairsOf(PACKED).join(' ')}]`, '09:30:01 recv [', ']'],
    // The digits of the time stand in one run with the message, and are no part of it.
    [`09:30:01 ${PACKED}`, '09:30:01', ''],
    [`  payload: ${pairsOf(PACKED).map((b) => `0x${b}`).join(', ')};`, 'payload: 0x', ';'],
  ]) {
    const offer = only(text);
    assert.equal(offer.mode, 'hex', text.slice(0, 30));
    assert.equal(offer.mti, '0210');
    assert.equal(offer.fields, 12);
    assert.equal(offer.bytes, 71);
    assert.equal(offer.before, before.trim());
    assert.equal(offer.after, after);
    const r = take(text, offer);
    assert.equal(r.error, null);
    assert.deepEqual(r.fields.map((f) => f.value), parseIso8583(ISO8583_BCD).fields.map((f) => f.value));
  }
});

test('a length or a transport header before the message is named for what it is, when it says so exactly', () => {
  const cases = [
    [`0220${ISO8583_ASCII}`, 'text', 'The four characters before it, 0220, give its length.'],
    [`0047${PACKED}`, 'hex', 'The two bytes before it, 0047, give its length: 71 bytes.'],
    [`004C6000000000${PACKED}`, 'hex', 'The first two bytes, 004C, give the length of what follows them: 76 bytes.'],
    // Five bytes that count nothing: left out, and nothing is said about what they are.
    [`6000000000${PACKED}`, 'hex', ''],
    // A length that is not the length of the message is not called one.
    [`0048${PACKED}`, 'hex', ''],
    [`0221${ISO8583_ASCII}`, 'text', ''],
  ];
  for (const [text, mode, note] of cases) {
    const offer = only(text);
    assert.equal(offer.mode, mode, text.slice(0, 16));
    assert.equal(offer.lengthNote, note, text.slice(0, 16));
    assert.equal(take(text, offer).error, null);
    assert.equal(take(text, offer).trailing, 0);
  }
});

test('in a dump with addresses the bytes before the message are skipped as a header', () => {
  const text = DUMPS['hexdump -C'](`0047${PACKED}`);
  const offer = only(text);
  assert.deepEqual([offer.from, offer.to, offer.mode, offer.skip, offer.before, offer.line], [0, text.length, 'hex', 2, '0047', 0]);
  assert.equal(offer.lengthNote, 'The two bytes before it, 0047, give its length: 71 bytes.');
  const r = take(text, offer);
  assert.equal(r.headerHex, '0047');
  assert.equal(r.mti, '0210');
  assert.equal(r.error, null);
});

test('each message of a log is offered by its line, and the choice is left to the visitor', () => {
  const text = [
    `2026-12-15 09:30:00.123 INFO  [acq-1] OUT msg=${ISO8583_ASCII}`,
    '2026-12-15 09:30:00.500 INFO  [acq-1] waiting',
    `2026-12-15 09:30:01.007 INFO  [acq-1] IN  msg=${PACKED}`,
  ].join('\n');
  const { offers, more } = locateIso8583(text);
  assert.equal(more, false);
  assert.deepEqual(offers.map((o) => [o.line, o.column, o.mode, o.mti]), [[1, 47, 'text', '0200'], [3, 47, 'hex', '0210']]);
  for (const offer of offers) assert.equal(take(text, offer).error, null);
  // A long log: the message in its last line is found, and no other line is taken for one.
  const noise = Array.from({ length: 400 }, (_, i) => `2026-12-15 09:30:${String(i % 60).padStart(2, '0')}.123 INFO  [acq-1] heartbeat ${i} ok 0200 0210 1234567890ABCDEF`);
  const long = [...noise, `2026-12-15 09:31:00.000 INFO OUT msg=${ISO8583_ASCII}`].join('\n');
  assert.equal(only(long).line, 401);
  assert.deepEqual(locateIso8583(noise.join('\n')), { offers: [], more: false });
  // More messages than are offered: the first three, and the word that there are more.
  const many = locateIso8583(Array.from({ length: 5 }, () => `IN ${PACKED}`).join('\n'));
  assert.equal(many.offers.length, 3);
  assert.equal(many.more, true);
  assert.deepEqual(many.offers.map((o) => o.line), [1, 2, 3]);
});

test('a message wrapped over several lines, or followed by closing marks, is offered whole', () => {
  const wrapped = `Response:\n${PACKED.match(/.{1,32}/g).join('\n')}`;
  const offer = only(wrapped);
  assert.equal(offer.line, 2);
  assert.equal(offer.bytes, 71);
  assert.equal(take(wrapped, offer).fields.length, 12);
  const quoted = `payload="${ISO8583_ASCII}";`;
  const inQuotes = only(quoted);
  assert.equal(inQuotes.after, '";');
  assert.equal(take(quoted, inQuotes).fields.length, 18);
  // What follows the message on its line is more than closing marks: the message is not offered.
  assert.deepEqual(locateIso8583(`msg=${ISO8583_ASCII} rc=00`).offers, []);
});

test('a message carried inside a field of another is not offered beside the message that holds it', () => {
  const inner = buildIso8583('0800', { 7: '1215093000', 11: '000123', 70: '301' }, 'ascii');
  const innerText = Buffer.from(inner, 'hex').toString('latin1');
  const outerText = Buffer.from(buildIso8583('0200', { 3: '000000', 11: '000123', 48: innerText }, 'ascii'), 'hex').toString('latin1');
  // The inner message reads whole from its own first character, as a text by itself shows.
  assert.equal(parseIso8583(innerText).error, null);
  assert.equal(outerText.endsWith(innerText), true);
  const offer = only(`OUT msg=${outerText}`);
  assert.deepEqual([offer.mti, offer.fields, offer.column], ['0200', 3, 9]);
});

test('the built-in samples behind a log prefix and behind five header bytes are offered, not read as they stand', () => {
  // The year of the log line reads as a message type; that reading breaks off and is not the result.
  const logged = `2026-12-24 14:00:00.123 INFO ${ISO8583_ASCII}`;
  const asItStands = parseIso8583(logged);
  assert.equal(asItStands.mti, '2026');
  assert.ok(asItStands.error);
  const a = only(logged);
  assert.deepEqual([a.column, a.mti, a.fields, a.bytes, a.before, a.mode], [30, '0200', 18, 220, '2026-12-24 14:00:00.123 INFO', 'text']);

  // Five bytes of a transport header before the packed sample: the offer is the message that the
  // setting "header bytes to skip = 5" reads, and it says what stands before it.
  const packed = `6000000000${ISO8583_BCD.replace(/\s+/g, '')}`;
  assert.ok(parseIso8583(packed).error);
  const b = only(packed);
  assert.deepEqual([b.column, b.skip, b.mti, b.fields, b.before, b.mode], [11, 0, '0210', 12, '6000000000', 'hex']);
  const skipped = parseIso8583(packed, { header: 5 });
  const taken = parseIso8583(packed.slice(b.from, b.to), { inputMode: b.mode });
  assert.deepEqual([skipped.error, skipped.mti, skipped.fields.length], [null, '0210', 12]);
  assert.deepEqual(taken.fields.map((f) => [f.num, f.value]), skipped.fields.map((f) => [f.num, f.value]));
});

test('nothing is offered on a likeness: a place is offered only when a whole message reads from there', () => {
  const none = { offers: [], more: false };
  // A message pasted as it is needs no offer.
  assert.deepEqual(locateIso8583(ISO8583_ASCII), none);
  assert.deepEqual(locateIso8583(ISO8583_BCD), none);
  assert.deepEqual(locateIso8583(`  ${ISO8583_BCD}\n`), none);
  assert.deepEqual(locateIso8583(pairsOf(PACKED).map((b) => `0x${b}`).join(' ')), none);
  assert.deepEqual(locateIso8583(DUMPS.xxd(PACKED)), none);
  // A message that breaks off is not offered, with or without a text before it.
  assert.deepEqual(locateIso8583(PACKED.slice(0, 80)), none);
  assert.deepEqual(locateIso8583(`IN <- ${PACKED.slice(0, 80)}`), none);
  assert.deepEqual(locateIso8583(`OUT msg=${ISO8583_ASCII.slice(0, 120)}`), none);
  // Other formats, and bytes that are no message.
  assert.deepEqual(locateIso8583(TLV_AUTH), none);
  assert.deepEqual(locateIso8583(MT103), none);
  assert.deepEqual(locateIso8583('A1B2C3D4E5F60718293A4B5C6D7E8F90112233445566778899AABBCCDDEEFF00'), none);
  assert.deepEqual(locateIso8583('0200 is the type of a financial request, and 0210 that of its response.'), none);
  // A type that the standard does not define, a date that is none, or fewer than three fields.
  const packed = (mti, fields) => buildIso8583(mti, fields, 'bcd');
  assert.equal(only(`IN ${packed('0800', { 7: '1215093000', 11: '000123', 70: '301' })}`).mti, '0800');
  assert.deepEqual(locateIso8583(`IN ${packed('0900', { 7: '1215093000', 11: '000123', 70: '301' })}`), none);
  assert.deepEqual(locateIso8583(`IN ${packed('0800', { 7: '1315093000', 11: '000123', 70: '301' })}`), none);
  assert.deepEqual(locateIso8583(`IN ${packed('0800', { 11: '000123', 70: '301' })}`), none);
});

test('the search keeps to the settings the visitor chose', () => {
  const text = `09:30:01 recv [${pairsOf(PACKED).join(' ')}]`;
  assert.equal(only(text, { inputMode: 'hex' }).mode, 'hex');
  assert.deepEqual(locateIso8583(text, { inputMode: 'text' }).offers, []);
  assert.equal(only(text, { preset: 'bcd' }).encoding, 'BCD (packed) numerics, binary bitmap, ASCII text');
  assert.deepEqual(locateIso8583(text, { preset: 'ascii' }).offers, []);
  const asText = `OUT msg=${ISO8583_ASCII}`;
  assert.equal(only(asText, { inputMode: 'text' }).mode, 'text');
  assert.deepEqual(locateIso8583(asText, { inputMode: 'hex' }).offers, []);
  assert.throws(() => locateIso8583(text, { preset: 'none' }), /Unknown encoding preset/);
});

test('the search stays quick on a long text that holds no message', () => {
  const text = Array.from({ length: 40 }, (_, i) => `line ${i} ${'AB12'.repeat(3000)}`).join('\n');
  const start = performance.now();
  assert.deepEqual(locateIso8583(text).offers, []);
  assert.ok(performance.now() - start < 3000, 'under three seconds for half a megabyte');
});

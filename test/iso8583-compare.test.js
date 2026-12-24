import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toCsv } from '../src/js/lib/csv.js';
import { compareIso8583, compareReport, resultWord } from '../src/js/lib/iso8583-compare.js';
import { parseIso8583 } from '../src/js/lib/iso8583.js';
import { ISO8583_ASCII, ISO8583_BCD, ISO8583_PAIR, ISO8583_PAIR_EMV } from '../src/js/samples.js';

const compare = (textA, textB, options) => compareIso8583(parseIso8583(textA), parseIso8583(textB), options);
const of = (result, field, tag = '') => result.rows.find((row) => row.field === field && row.tag === tag);
const statuses = (result, wanted) => result.rows.filter((row) => row.tag === '' && row.status === wanted).map((row) => row.field);

test('a request and its response: what both have, what differs, and what only one of them has', () => {
  const c = compare(...ISO8583_PAIR);
  assert.deepEqual(c.counts, { same: 10, differs: 0, onlyA: 4, onlyB: 2 });
  assert.deepEqual([of(c, 'MTI').a, of(c, 'MTI').b, of(c, 'MTI').status], ['0100', '0110', 'differs']);
  assert.deepEqual(statuses(c, 'onlyA'), ['014', '022', '025', '042']);
  assert.deepEqual(statuses(c, 'onlyB'), ['038', '039']);
  assert.deepEqual([of(c, '039').a, of(c, '039').b], [null, '00']);
  assert.equal(of(c, '039').noteB !== '', true, 'the response code keeps its meaning');
  // The counts are of fields: the message type is a row of its own and is not counted.
  assert.equal(c.rows.filter((row) => row.field !== 'MTI' && row.tag === '').length, 16);
  // A message next to itself has no difference at all.
  const self = compare(ISO8583_PAIR[0], ISO8583_PAIR[0]);
  assert.equal(self.rows.every((row) => row.status === 'same'), true);
});

test('each message is read by itself, so text and packed digits compare as the same value', () => {
  const [a, b] = [parseIso8583(ISO8583_ASCII), parseIso8583(ISO8583_BCD)];
  assert.notEqual(a.preset, b.preset);
  const c = compareIso8583(a, b);
  for (const field of ['002', '003', '004', '011', '037', '041', '049']) assert.equal(of(c, field).status, 'same', field);
  assert.deepEqual([of(c, '007').a, of(c, '007').b, of(c, '007').status], ['1215093000', '1215093001', 'differs']);
});

test('the chip data of field 55 is compared one data object at a time', () => {
  const c = compare(...ISO8583_PAIR_EMV);
  assert.equal(of(c, '055').status, 'differs');
  const chip = c.rows.filter((row) => row.tag !== '');
  assert.equal(chip.every((row) => row.field === '055'), true);
  assert.deepEqual([of(c, '055', '9F26').status, of(c, '055', '91').status], ['onlyA', 'onlyB']);
  assert.equal(of(c, '055', '95').name, 'Terminal Verification Results (TVR)');
  // Data objects are not fields: they do not add to the counts.
  assert.equal(c.counts.same + c.counts.differs + c.counts.onlyA + c.counts.onlyB, c.rows.filter((row) => row.field !== 'MTI' && row.tag === '').length);
  // The same request twice, with one byte of the TVR changed in the second.
  const changed = ISO8583_PAIR_EMV[0].replace('95050000048000', '95050000008000');
  assert.notEqual(changed, ISO8583_PAIR_EMV[0]);
  const d = compare(ISO8583_PAIR_EMV[0], changed);
  assert.deepEqual(d.rows.filter((row) => row.status !== 'same').map((row) => `${row.field}.${row.tag}`), ['055.', '055.95']);
  assert.deepEqual([of(d, '055', '95').a, of(d, '055', '95').b], ['0000048000', '0000008000']);
});

test('masked values are compared as they are, and a difference that cannot be seen is said', () => {
  const PAN = '4111111111111111';
  const other = ISO8583_PAIR[0].replace(PAN, '4111112111111111');
  const c = compare(ISO8583_PAIR[0], other, { mask: true });
  const pan = of(c, '002');
  assert.deepEqual([pan.a, pan.b, pan.status, pan.hiddenDifference], ['411111******1111', '411111******1111', 'differs', true]);
  assert.equal(resultWord(pan), 'Different, in the part that is hidden');
  assert.equal(resultWord(of(c, '003')), 'Same');
  const report = compareReport(c, { a: { result: parseIso8583(ISO8583_PAIR[0]), how: 'test' }, b: { result: parseIso8583(other), how: 'test' }, masked: true });
  const out = [toCsv(report.table.columns, report.table.rows), toCsv(report.table.columns, report.table.rows, { delimiter: '\t' }), JSON.stringify(report.json)].join('\n');
  assert.equal(out.includes(PAN) || out.includes('4111112111111111'), false);
  assert.equal(report.json.masked, true);
  assert.deepEqual(report.json.fields, { same: 13, different: 1, onlyInA: 0, onlyInB: 0 });
  assert.equal(report.table.rows.length, c.rows.length);
  // Unmasked, the same comparison shows both numbers.
  const plain = compare(ISO8583_PAIR[0], other);
  assert.deepEqual([of(plain, '002').a, of(plain, '002').b, of(plain, '002').hiddenDifference], [PAN, '4111112111111111', false]);
  // The chip data in one piece is not shown while it is masked, on either side.
  const chip = compare(...ISO8583_PAIR_EMV, { mask: true });
  assert.match(of(chip, '055').a, /^\d+ bytes, listed below/);
  assert.match(of(chip, '055').b, /^\d+ bytes, listed below/);
});

test('the sample pairs of the tool are the request and response examples of the guides', () => {
  const links = (slug) => [...readFileSync(new URL(`../src/guides/${slug}.html`, import.meta.url), 'utf8').matchAll(/iso8583-parser\/#in=([^"]+)">([^<]+)</g)].map((m) => ({ input: decodeURIComponent(m[1]), text: m[2] }));
  const mti = links('iso8583-mti-explained');
  const chip = links('iso8583-field-55-emv-data');
  assert.deepEqual(ISO8583_PAIR, [mti.find((l) => l.text.startsWith('0100:')).input, mti.find((l) => l.text.startsWith('0110:')).input]);
  assert.deepEqual(ISO8583_PAIR_EMV, [chip.find((l) => l.text.startsWith('The authorisation request')).input, chip.find((l) => l.text.startsWith('Its response')).input]);
  for (const text of [...ISO8583_PAIR, ...ISO8583_PAIR_EMV]) {
    const r = parseIso8583(text);
    assert.equal(r.error, null);
    assert.equal(r.trailing, 0);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toCsv } from '../src/js/lib/csv.js';
import { compareIso8583, compareReport, compareSummary, pairOf, resultWord, selectRows } from '../src/js/lib/iso8583-compare.js';
import { parseIso8583 } from '../src/js/lib/iso8583.js';
import { ISO8583_ASCII, ISO8583_BCD, ISO8583_PAIR_EMV, ISO8583_RESPONSES } from '../src/js/samples.js';
import { buildIso8583 } from './helpers/iso8583-build.js';

const PAN = '4111111111111111';
// The fields of the packed sample response: the samples for the comparison are this message with one change.
const RESPONSE = { 2: PAN, 3: '000000', 4: '000000012500', 7: '1215093001', 11: '000123', 12: '133000', 13: '1215', 37: '634909000123', 38: 'A1B2C3', 39: '00', 41: 'TERM0001', 49: '978' };
const REQUEST = { 2: PAN, 3: '000000', 4: '000000012500', 7: '1215093000', 11: '000123', 37: '634909000123', 41: 'TERM0001', 49: '978' };

function compare(textA, textB, { mask = false, readB = {} } = {}) {
  const [a, b] = [parseIso8583(textA), parseIso8583(textB, readB)];
  const result = compareIso8583(a, b, { mask });
  return { a, b, result, summary: compareSummary(result, { a, b }) };
}
const of = (result, field, tag = '') => result.rows.find((row) => row.field === field && row.tag === tag);
const fieldsBy = (result, status) => result.rows.filter((row) => row.tag === '' && row.field !== 'MTI' && row.status === status).map((row) => row.field);
const warnings = (result) => result.notices.filter((n) => n.kind === 'warn').map((n) => n.text);
const everything = (report) => [toCsv(report.table.columns, report.table.rows, { delimiter: '\t' }), toCsv(report.table.columns, report.table.rows), JSON.stringify(report.json)].join('\n');

test('the sample responses are the packed sample with one change each', () => {
  const { 38: approval, ...withoutApproval } = RESPONSE;
  assert.equal(approval, 'A1B2C3');
  assert.equal(buildIso8583('0210', RESPONSE, 'bcd'), ISO8583_BCD);
  assert.equal(buildIso8583('0210', { ...withoutApproval, 39: '05' }, 'bcd'), ISO8583_RESPONSES.declined);
  assert.equal(buildIso8583('0210', { ...RESPONSE, 11: '000124' }, 'bcd'), ISO8583_RESPONSES.otherTrace);
  assert.equal(buildIso8583('0210', { ...RESPONSE, 4: '000000012950' }, 'bcd'), ISO8583_RESPONSES.otherAmount);
  const field41 = parseIso8583(ISO8583_BCD).fields.find((f) => f.num === 41);
  assert.equal(ISO8583_RESPONSES.cutOff, ISO8583_BCD.slice(0, (field41.offset + 3) * 2));
});

test('approved: a request as text and its response as packed bytes, each read by itself', () => {
  const { a, b, result } = compare(ISO8583_ASCII, ISO8583_BCD);
  assert.notEqual(a.preset, b.preset);
  assert.deepEqual(result.pair, { request: 'A', response: 'B' });
  assert.deepEqual(result.complete, { A: true, B: true });
  assert.deepEqual(result.counts, { same: 9, differs: 1, onlyA: 8, onlyB: 2, unread: 0 });
  assert.deepEqual(fieldsBy(result, 'differs'), ['007']);
  assert.deepEqual(fieldsBy(result, 'onlyB'), ['038', '039']);
  // Leading zeros are kept, and the same digits are the same value in either encoding.
  assert.deepEqual([of(result, '011').a, of(result, '011').b, of(result, '011').status], ['000123', '000123', 'same']);
  assert.deepEqual([of(result, '039').a, of(result, '039').gapA, of(result, '039').b], [null, 'absent', '00']);
  assert.equal(of(result, '004').remark, 'EUR 125.00 in both.');
  assert.deepEqual(result.key.map((row) => row.field), ['MTI', '004', '011', '037', '039', '041', '049']);
  // The fields that tie the pair agree, which is said without calling it proof.
  assert.deepEqual(warnings(result), []);
  assert.match(result.notices[0].text, /^Field 11 \(system trace audit number\), field 37 \(retrieval reference number\) and field 41 \(terminal identification\) are the same/);
  assert.match(result.notices[0].text, /does not prove that the two belong together/);
  // A message next to itself has no difference at all, and is not a request with its response.
  const self = compare(ISO8583_ASCII, ISO8583_ASCII).result;
  assert.equal(self.rows.every((row) => row.status === 'same'), true);
  assert.equal(self.pair, null);
  assert.match(self.notices[0].text, /^Message types 0200 and 0200 are not a request and its response/);
});

test('declined: code 05 is shown as a decline without a reason, and no reason is made up', () => {
  const { result, summary } = compare(ISO8583_ASCII, ISO8583_RESPONSES.declined);
  const code = of(result, '039');
  assert.deepEqual([code.b, code.noteB, code.status], ['05', 'Do not honour', 'onlyB']);
  assert.match(code.remark, /a network can define its own codes\. Code 05 is a decline without a reason: only the issuer can explain it\.$/);
  assert.equal(of(result, '038'), undefined, 'a declined response has no approval code');
  assert.deepEqual(warnings(result), []);
  assert.match(summary, /^Response code \(field 39\) in message B: 05$/m);
  assert.equal(/insufficient|stolen|expired|fraud/i.test(JSON.stringify(result)), false);
});

test('another trace number: the pair is doubted even though the response says 00', () => {
  const { result, summary } = compare(ISO8583_ASCII, ISO8583_RESPONSES.otherTrace);
  assert.equal(of(result, '039').b, '00');
  assert.deepEqual([of(result, '011').a, of(result, '011').b, of(result, '011').status], ['000123', '000124', 'differs']);
  assert.equal(warnings(result).length, 1);
  assert.match(warnings(result)[0], /^Field 11 \(system trace audit number\) differs between the request \(message A\) and the response \(message B\)\. The two messages may belong to different transactions, so do not take the response code as the answer to this request\./);
  assert.match(summary, /fields that tie them: 011 different, 037 same, 041 same$/m);
  // Swapped, the request is message B, and the warning says so.
  const swapped = compare(ISO8583_RESPONSES.otherTrace, ISO8583_ASCII).result;
  assert.deepEqual(swapped.pair, { request: 'B', response: 'A' });
  assert.match(warnings(swapped)[0], /between the request \(message B\) and the response \(message A\)/);
});

test('another amount: the difference is worked out only in a currency whose decimals are known', () => {
  const amount = of(compare(ISO8583_ASCII, ISO8583_RESPONSES.otherAmount).result, '004');
  assert.deepEqual([amount.a, amount.b, amount.status], ['000000012500', '000000012950', 'differs']);
  assert.equal(amount.remark, 'EUR 125.00 in A, EUR 129.50 in B: field 4 differs by EUR 4.50.');
  assert.equal(/overpay|overcharg|debit|refund/i.test(amount.remark), false);

  const pair = (currencyA, currencyB, amountB = '000000012950') => {
    const rest = (currency) => (currency === null ? {} : { 49: currency });
    const { 49: _a, ...request } = REQUEST;
    const { 49: _b, ...response } = RESPONSE;
    return of(compare(buildIso8583('0200', { ...request, ...rest(currencyA) }, 'ascii'), buildIso8583('0210', { ...response, 4: amountB, ...rest(currencyB) }, 'ascii')).result, '004');
  };
  // Yen have no decimals, Bahraini dinars have three: two decimals are never assumed.
  assert.equal(pair('392', '392').remark, 'JPY 12500 in A, JPY 12950 in B: field 4 differs by JPY 450.');
  assert.equal(pair('048', '048').remark, 'BHD 12.500 in A, BHD 12.950 in B: field 4 differs by BHD 0.450.');
  // Different currencies: the digits may even be the same, and the amounts are still not compared.
  assert.equal(pair('978', '840').remark, 'Field 49 differs (978 in A, 840 in B): the two amounts are in different currencies and are not compared as amounts.');
  const sameDigits = pair('978', '840', '000000012500');
  assert.deepEqual([sameDigits.status, sameDigits.remark], ['same', 'Field 49 differs (978 in A, 840 in B): the two amounts are in different currencies and are not compared as amounts.']);
  // A currency that the tool has no decimals for, and a message without field 49.
  assert.equal(pair('999', '999').remark, 'The number of decimals of currency 999 is not known to this tool, so the difference is not worked out as an amount.');
  assert.equal(pair('978', null).remark, 'Field 49 (currency) was not read in both messages, so the difference is not worked out as an amount.');
  assert.equal(pair(null, null).remark, 'Field 49 (currency) was not read in both messages, so the difference is not worked out as an amount.');
});

test('cut off: what was not read is not a difference, and nothing is concluded about the pair', () => {
  const { b, result, summary } = compare(ISO8583_ASCII, ISO8583_RESPONSES.cutOff, { readB: { preset: 'bcd', inputMode: 'hex' } });
  assert.match(b.error, /^Field 41 needs 8 bytes/);
  assert.deepEqual(result.complete, { A: true, B: false });
  assert.deepEqual(result.unread, { A: [], B: [41, 49] });
  assert.deepEqual(result.counts, { same: 7, differs: 1, onlyA: 8, onlyB: 2, unread: 2 });
  for (const field of ['041', '049']) {
    const row = of(result, field);
    assert.deepEqual([row.status, row.b, row.gapB, resultWord(row)], ['unread', null, 'unread', 'Not read in B'], field);
    assert.equal(fieldsBy(result, 'onlyA').includes(field), false, `${field} is not called missing`);
  }
  assert.deepEqual(result.notices.map((n) => n.kind), ['warn']);
  assert.equal(
    result.notices[0].text,
    'The comparison is partial. Message B was read up to field 39: fields 41 and 49 of message B could not be read and are not counted as a difference. Nothing is concluded here about whether the two messages belong together.',
  );
  assert.equal(of(result, '004').remark, '');
  assert.match(summary, /^Message B: 0210, not read to the end, fields 41 and 49 not read$/m);
  assert.match(summary, /^Not read: 041, 049$/m);
  assert.match(summary, /^The comparison is partial: nothing is concluded/m);
  assert.equal(/fields that tie them/.test(summary), false);

  // Left to detection, the same bytes are taken for text and leave bytes over. That is said, and
  // the fields that would tie the pair are not judged on such a reading.
  const guessed = compare(ISO8583_ASCII, ISO8583_RESPONSES.cutOff);
  assert.equal(guessed.b.error, null);
  assert.ok(guessed.b.trailing > 0);
  assert.equal(guessed.result.complete.B, false);
  assert.deepEqual(guessed.result.notices.map((n) => n.kind), ['warn']);
  assert.match(guessed.result.notices[0].text, /^The comparison is partial\. Message B has \d+ bytes left over after its last field\. It may have been read in the wrong encoding/);
  assert.equal(of(guessed.result, '004').remark, '');
});

test('a request and its response are told by the message types, and nothing else is', () => {
  assert.deepEqual(pairOf('0200', '0210'), { request: 'A', response: 'B' });
  assert.deepEqual(pairOf('0110', '0100'), { request: 'B', response: 'A' });
  assert.deepEqual(pairOf('0420', '0430'), { request: 'A', response: 'B' });
  assert.deepEqual(pairOf('0201', '0210'), { request: 'A', response: 'B' });
  for (const [x, y] of [['0200', '0200'], ['0200', '0110'], ['0200', '0220'], ['0210', '0230'], ['0210', '0220'], ['0220', '0210'], ['0200', '0420'], ['1200', '0210'], ['0200', undefined], ['02', '0210']]) {
    assert.equal(pairOf(x, y), null, `${x} ${y}`);
  }
});

test('the chip data of field 55 is compared one data object at a time', () => {
  const { result, summary } = compare(...ISO8583_PAIR_EMV);
  assert.equal(of(result, '055').status, 'differs');
  const chip = result.rows.filter((row) => row.tag !== '');
  assert.equal(chip.every((row) => row.field === '055'), true);
  assert.deepEqual([of(result, '055', '9F26').status, of(result, '055', '91').status], ['onlyA', 'onlyB']);
  assert.equal(of(result, '055', '95').name, 'Terminal Verification Results (TVR)');
  // Data objects are not fields: they do not add to the counts.
  const c = result.counts;
  assert.equal(c.same + c.differs + c.onlyA + c.onlyB + c.unread, result.rows.filter((row) => row.field !== 'MTI' && row.tag === '').length);
  assert.match(summary, /^EMV tags in field 55, only in B: 91, 9F18, 86$/m);
  // The same request twice, with one byte of the TVR changed in the second.
  const changed = ISO8583_PAIR_EMV[0].replace('95050000048000', '95050000008000');
  assert.notEqual(changed, ISO8583_PAIR_EMV[0]);
  const d = compare(ISO8583_PAIR_EMV[0], changed).result;
  assert.deepEqual(d.rows.filter((row) => row.status !== 'same').map((row) => `${row.field}.${row.tag}`), ['055.', '055.95']);
  assert.deepEqual([of(d, '055', '95').a, of(d, '055', '95').b], ['0000048000', '0000008000']);
  // Chip data that breaks off: a tag that is missing there was not read, which is not the same as absent.
  const whole = parseIso8583(ISO8583_PAIR_EMV[0]);
  const broken = structuredClone(whole);
  const f55 = broken.fields.find((f) => f.num === 55);
  f55.tlv.nodes = f55.tlv.nodes.slice(0, 2);
  f55.tlv.error = { offset: 14, message: 'test' };
  const partial = compareIso8583(whole, broken);
  assert.deepEqual([of(partial, '055', '9F26').status, of(partial, '055', '95').status, of(partial, '055', '95').gapB], ['same', 'unread', 'unread']);
});

test('chip data that breaks off is named with its place, and what follows it is not a difference', () => {
  // The same request twice. In the second the length of tag 95 is not a length, so the reading of field 55 stops there.
  const text = ISO8583_PAIR_EMV[0].replace('95050000048000', '95FE0000048000');
  assert.notEqual(text, ISO8583_PAIR_EMV[0]);
  const [a, b] = [parseIso8583(ISO8583_PAIR_EMV[0]), parseIso8583(text)];
  const stopped = b.fields.find((f) => f.num === 55).tlv;
  assert.equal(b.error, null);
  assert.match(stopped.error.message, /^Tag 95 /);
  const result = compareIso8583(a, b);
  assert.deepEqual([result.complete, result.partial], [{ A: true, B: true }, true]);
  assert.deepEqual(result.chipErrors, { A: [], B: [{ field: 55, ...stopped.error }] });
  assert.deepEqual(warnings(result), [
    `Field 55 of message B could not be read in full as EMV data. At offset ${stopped.error.offset}: ${stopped.error.message} The data objects that were read are compared. One that is missing from message B is marked “Not read” and is not counted as a difference: it may lie in the part that was not read.`,
  ]);
  // What was read before that point is compared. What comes after it is neither absent nor different.
  const chip = result.rows.filter((row) => row.tag !== '');
  const at = chip.findIndex((row) => row.tag === '95');
  assert.equal(at > 0 && at < chip.length - 1, true);
  assert.equal(chip.slice(0, at).every((row) => row.status === 'same'), true);
  assert.equal(chip.slice(at).every((row) => row.status === 'unread' && row.gapB === 'unread' && resultWord(row) === 'Not read in B'), true);
  assert.deepEqual([fieldsBy(result, 'onlyA'), fieldsBy(result, 'onlyB'), fieldsBy(result, 'differs')], [[], [], ['055']]);
  const report = compareReport(result, { a: { result: a, how: 'A' }, b: { result: b, how: 'B' } });
  assert.equal(report.json.partial, true);
  assert.equal(report.json.messageA.chipDataError, undefined);
  assert.equal(report.json.messageB.chipDataError, `Field 55: EMV data is incomplete at offset ${stopped.error.offset}: ${stopped.error.message}`);
  const summary = compareSummary(result, { a, b });
  assert.match(summary, /^Field 55 of message B: chip data not read in full$/m);
  assert.match(summary, /^EMV tags in field 55, not read: 95, /m);
  // The other way round, the message that broke off is A.
  const swapped = compareIso8583(b, a);
  assert.deepEqual([swapped.chipErrors.A.length, swapped.chipErrors.B.length, swapped.partial], [1, 0, true]);
  assert.match(warnings(swapped)[0], /^Field 55 of message A could not be read in full as EMV data\. /);
  // Whole chip data on both sides: nothing of this is said.
  const whole = compare(...ISO8583_PAIR_EMV).result;
  assert.deepEqual([whole.chipErrors, whole.partial, warnings(whole)], [{ A: [], B: [] }, false, []]);
});

test('chip data that goes wrong inside a template, or in its first data object, is said and is not a difference', () => {
  const read = { preset: 'bcd', inputMode: 'hex' };
  const message = (chip) => parseIso8583(buildIso8583('0100', { 11: '000123', 55: chip }, 'bcd'), read);
  const stopped = 'Tag 95 declares 6 bytes but only 5 remain.';
  // In each second message tag 95 states six bytes where five follow. The length of field 55 itself is right.
  const cases = [
    { name: 'inside template 77', good: '770795050000048000', bad: '770795060000048000', offset: 2, inside: '77' },
    { name: 'in the first data object', good: '95050000048000', bad: '95060000048000', offset: 0 },
  ];
  for (const { name, good, bad, offset, inside } of cases) {
    const [a, b] = [message(good), message(bad)];
    assert.deepEqual([a.error, b.error, a.trailing, b.trailing], [null, null, 0, 0], name);
    const place = `offset ${offset}${inside ? `, inside template ${inside}` : ''}: ${stopped}`;
    // The message that goes wrong as B, and then as A.
    for (const [x, y, side, other] of [[a, b, 'B', 'A'], [b, a, 'A', 'B']]) {
      const result = compareIso8583(x, y);
      const row = of(result, '055', '95');
      assert.deepEqual([row.status, resultWord(row), of(result, '055').status], ['unread', `Not read in ${side}`, 'differs'], name);
      assert.equal(result.rows.some((r) => r.status === 'onlyA' || r.status === 'onlyB'), false, name);
      assert.deepEqual(result.chipErrors[side], [{ field: 55, offset, message: stopped, ...(inside ? { inside } : {}) }], name);
      assert.deepEqual([result.chipErrors[other], result.partial, result.complete], [[], true, { A: true, B: true }], name);
      assert.deepEqual(warnings(result), [
        `Field 55 of message ${side} could not be read in full as EMV data. At ${place} The data objects that were read are compared. One that is missing from message ${side} is marked “Not read” and is not counted as a difference: it may lie in the part that was not read.`,
      ], name);
      const report = compareReport(result, { a: { result: x, how: 'A' }, b: { result: y, how: 'B' } });
      assert.equal(report.json.partial, true, name);
      assert.equal(report.json[`message${side}`].chipDataError, `Field 55: EMV data is incomplete at ${place}`, name);
      assert.equal(report.json[`message${other}`].chipDataError, undefined, name);
      // The summary says so, calls nothing absent and repeats no value of a field.
      const summary = compareSummary(result, { a: x, b: y });
      assert.match(summary, new RegExp(`^Field 55 of message ${side}: chip data not read in full$`, 'm'), name);
      assert.match(summary, /^EMV tags in field 55, not read: 95$/m, name);
      assert.doesNotMatch(summary, /^EMV tags in field 55, only in/m, name);
      for (const value of ['000123', '0000048000', good, bad]) assert.equal(summary.includes(value), false, `${name}: ${value}`);
    }
    // The same message twice, whole: nothing is said.
    const same = compareIso8583(a, message(good));
    assert.deepEqual([warnings(same), same.partial, same.chipErrors, of(same, '055', '95').status], [[], false, { A: [], B: [] }, 'same'], name);
    // Wrong in the same way on both sides: no data object was read from either, so the field is compared as a whole.
    const both = compareIso8583(b, message(bad));
    assert.deepEqual([of(both, '055').status, both.rows.filter((r) => r.tag !== ''), warnings(both), both.partial], ['same', [], [], false], name);
  }
  // When not one data object can be read, the parser gives the field as bytes and keeps where the reading stopped.
  const whole = message('95060000048000').fields.find((f) => f.num === 55);
  assert.deepEqual([whole.tlv, whole.tlvError, whole.value], [undefined, { offset: 0, message: stopped }, '95060000048000']);
  assert.equal(message('95050000048000').fields.find((f) => f.num === 55).tlvError, undefined);
  // The data objects around a template that goes wrong are read, and are still compared.
  const [a, b] = [message('9F270180770795050000048000' + '9A03261215'), message('9F270180770795060000048000' + '9A03261216')];
  const around = compareIso8583(a, b);
  assert.deepEqual(
    around.rows.filter((r) => r.tag !== '').map((r) => `${r.tag} ${resultWord(r)}`),
    ['9F27 Same', '95 Not read in B', '9A Different'],
  );
  assert.deepEqual(around.chipErrors.B, [{ field: 55, offset: 6, message: stopped, inside: '77' }]);
  // A template inside a template: the place is still found, and names the inner template.
  const deep = compareIso8583(message('7009770795050000048000'), message('7009770795060000048000'));
  assert.deepEqual(deep.chipErrors, { A: [], B: [{ field: 55, offset: 4, message: stopped, inside: '77' }] });
  assert.equal(resultWord(of(deep, '055', '95')), 'Not read in B');
});

test('the copied table and the saved files hold the rows that the page shows, and no others', () => {
  const { a, b, result } = compare(...ISO8583_PAIR_EMV);
  const sides = { a: { result: a, how: 'A' }, b: { result: b, how: 'B' } };
  const keys = (rows) => rows.map((row) => `${row.field}.${row.tag ?? row.emvTag ?? ''}`);
  // All fields: every row, as before.
  const all = selectRows(result);
  assert.deepEqual([all.rows, all.leftOut, all.onlyOther], [result.rows, 0, false]);
  const full = compareReport(result, sides);
  assert.equal(full.table.rows.length, result.rows.length);
  assert.equal(full.json.rowsIncluded, undefined);
  assert.equal(everything(full).includes(PAN), true);
  // Only what is not the same: the rows that are the same are in neither the table nor the files.
  const part = selectRows(result, true);
  const same = result.rows.filter((row) => row.status === 'same');
  assert.equal(same.length > 5 && part.rows.length > 5, true);
  assert.deepEqual(keys(part.rows), keys(result.rows.filter((row) => row.status !== 'same')));
  assert.deepEqual([part.leftOut, part.onlyOther], [same.length, true]);
  const report = compareReport(result, { ...sides, selection: part });
  assert.deepEqual(keys(report.table.rows), keys(part.rows));
  assert.deepEqual(report.json.rows.map((row) => `${row.field}.${row.emvTag ?? ''}`), keys(part.rows));
  assert.deepEqual([report.json.rowsIncluded, report.json.rowsLeftOut], ['Only the rows that are not the same', same.length]);
  // The figures stay those of the whole comparison.
  assert.deepEqual(report.json.fields, full.json.fields);
  // Field 2 is the same in both messages: with the rows that are the same left out, the card number is in no file, masked or not.
  assert.equal(of(result, '002').status, 'same');
  assert.equal(everything(report).includes(PAN), false);
  // The same request twice, with one byte of the TVR changed in the second: every other data object is the same.
  // The row of field 55 does not bring those back inside the whole field.
  const twice = compare(ISO8583_PAIR_EMV[0], ISO8583_PAIR_EMV[0].replace('95050000048000', '95050000008000'));
  const changed = selectRows(twice.result, true);
  assert.deepEqual(keys(changed.rows), ['055.', '055.95']);
  const f55 = changed.rows[0];
  assert.match(f55.a, /^\d+ bytes\. The whole field is left out of this view; choose “All fields” to see it\.$/);
  assert.equal(f55.a, f55.b);
  assert.equal(of(twice.result, '055').a, twice.a.fields.find((f) => f.num === 55).value);
  const changedReport = compareReport(twice.result, { a: { result: twice.a, how: 'A' }, b: { result: twice.b, how: 'B' }, selection: changed });
  const sameObjects = twice.result.rows.filter((row) => row.tag !== '' && row.status === 'same' && row.a.length >= 6);
  assert.equal(sameObjects.length > 5, true);
  for (const row of sameObjects) assert.equal(everything(changedReport).includes(row.a), false, `tag ${row.tag}`);
  assert.equal(everything(changedReport).includes(PAN), false);
  assert.equal(everything(changedReport).includes('0000008000'), true);
  // Masked, field 55 is shown as its size on both sides. The row below shows what differs, so the
  // difference is not called a hidden one. It is, when no row below shows it.
  const maskedTwice = compare(ISO8583_PAIR_EMV[0], ISO8583_PAIR_EMV[0].replace('95050000048000', '95050000008000'), { mask: true }).result;
  assert.equal(of(maskedTwice, '055').a, of(maskedTwice, '055').b);
  assert.equal(resultWord(of(maskedTwice, '055')), 'Different');
  const other = structuredClone(twice.a);
  const field = other.fields.find((f) => f.num === 55);
  // One byte of the field is changed, and the data objects read from it are left as they were.
  field.value = field.value.slice(0, -2) + (field.value.endsWith('00') ? '01' : '00');
  assert.equal(resultWord(of(compareIso8583(twice.a, other, { mask: true }), '055')), 'Different, in the part that is hidden');
  // Masked, the selection is the same rows.
  const masked = compare(...ISO8583_PAIR_EMV, { mask: true }).result;
  assert.deepEqual(keys(selectRows(masked, true).rows), keys(part.rows));
  // A message against itself leaves no row, so there is nothing to save.
  const none = compare(ISO8583_PAIR_EMV[0], ISO8583_PAIR_EMV[0]).result;
  assert.deepEqual([selectRows(none, true).rows, selectRows(none, true).leftOut], [[], none.rows.length]);
});

test('two messages that both break off: the fields not read are listed, and are not called the same', () => {
  const read = { preset: 'bcd', inputMode: 'hex' };
  // The packed sample response, cut inside field 41 at two places.
  const [a, b] = [parseIso8583(ISO8583_RESPONSES.cutOff, read), parseIso8583(ISO8583_BCD.slice(0, (61 + 5) * 2), read)];
  assert.match(a.error, /^Field 41 needs 8 bytes/);
  assert.match(b.error, /^Field 41 needs 8 bytes/);
  const result = compareIso8583(a, b);
  assert.deepEqual([fieldsBy(result, 'unread'), fieldsBy(result, 'differs'), fieldsBy(result, 'onlyA'), fieldsBy(result, 'onlyB')], [['041', '049'], [], [], []]);
  assert.equal(resultWord(of(result, '041')), 'Not read in A or B');
  assert.equal(result.partial, true);
  // In the view of what is not the same these two rows stay: the page does not say "No difference".
  assert.deepEqual(selectRows(result, true).rows.map((row) => row.field), ['041', '049']);
});

test('masked values are compared as they are, and a difference that cannot be seen is said', () => {
  const other = ISO8583_ASCII.replace(PAN, '4111112111111111').replace(`${PAN}=`, '4111112111111111=');
  const { a, b, result } = compare(ISO8583_ASCII, other, { mask: true });
  const pan = of(result, '002');
  assert.deepEqual([pan.a, pan.b, pan.status, pan.hiddenDifference], ['411111******1111', '411111******1111', 'differs', true]);
  assert.equal(resultWord(pan), 'Different, in the part that is hidden');
  assert.equal(resultWord(of(result, '003')), 'Same');
  const report = compareReport(result, { a: { result: a, how: 'test' }, b: { result: b, how: 'test' }, masked: true });
  const out = everything(report);
  assert.equal(out.includes(PAN) || out.includes('4111112111111111'), false);
  assert.equal(report.json.masked, true);
  assert.equal(report.table.rows.length, result.rows.length);
  // Unmasked, the same comparison shows both numbers.
  const plain = compare(ISO8583_ASCII, other).result;
  assert.deepEqual([of(plain, '002').a, of(plain, '002').b, of(plain, '002').hiddenDifference], [PAN, '4111112111111111', false]);
  // The chip data in one piece is not shown while it is masked, on either side.
  const chip = compare(...ISO8583_PAIR_EMV, { mask: true }).result;
  assert.match(of(chip, '055').a, /^\d+ bytes, listed below/);
  assert.match(of(chip, '055').b, /^\d+ bytes, listed below/);
  // A file saved from a partial comparison says that it is partial.
  const cut = compare(ISO8583_ASCII, ISO8583_RESPONSES.cutOff, { readB: { preset: 'bcd', inputMode: 'hex' } });
  const cutReport = compareReport(cut.result, { a: { result: cut.a, how: 'test' }, b: { result: cut.b, how: 'test' } });
  assert.deepEqual([cutReport.json.partial, cutReport.json.fields.notRead], [true, 2]);
  assert.equal('partial' in report.json, false);
});

test('the summary for a ticket holds no value of a field, apart from the message types and the response code', () => {
  // Every sample, masked or not: the summary is the same text and gives nothing away.
  const cases = [
    [ISO8583_ASCII, ISO8583_BCD, {}],
    [ISO8583_ASCII, ISO8583_RESPONSES.declined, {}],
    [ISO8583_ASCII, ISO8583_RESPONSES.otherTrace, {}],
    [ISO8583_ASCII, ISO8583_RESPONSES.otherAmount, {}],
    [ISO8583_ASCII, ISO8583_RESPONSES.cutOff, { preset: 'bcd', inputMode: 'hex' }],
    [...ISO8583_PAIR_EMV, {}],
  ];
  for (const [textA, textB, readB] of cases) {
    const plain = compare(textA, textB, { readB });
    assert.equal(compare(textA, textB, { readB, mask: true }).summary, plain.summary);
    // No value of any field or data object that is longer than a response code appears in it.
    const values = [...plain.a.fields, ...plain.b.fields].flatMap((f) => [f.value, ...(f.tlv ? f.tlv.nodes.map((n) => n.valueHex) : [])]).filter((v) => v.length > 2);
    for (const value of values) {
      // Three digits can coincide with a field number, such as currency 978 with nothing here, or 000 with none: only longer values are telling.
      if (value.length >= 4) assert.equal(plain.summary.includes(value), false, `the summary repeats ${value}`);
    }
    for (const private_ of [PAN, '411111', 'TERM0001', 'MERCHANT', 'EXAMPLE STORE', '634909000123', 'A1B2C3', '125', '129', 'EUR', '978']) {
      assert.equal(plain.summary.includes(private_), false, `the summary holds ${private_}`);
    }
    assert.match(plain.summary, /^ISO 8583 comparison \(payfiletools\.com\)\nMessage A: 0[12]00, read to the end\nMessage B: 0[12]10, /);
    assert.match(plain.summary, /This summary holds no field values other than the message types and the response code: no card data, no identifiers and no amounts\.$/);
  }
  // A response code that is not two letters or digits is not repeated.
  const odd = parseIso8583(ISO8583_BCD);
  odd.fields.find((f) => f.num === 39).value = '4111111111111111';
  const a = parseIso8583(ISO8583_ASCII);
  assert.match(compareSummary(compareIso8583(a, odd), { a, b: odd }), /^Response code \(field 39\) in message B: not shown$/m);
});

test('the sample pair with chip data is the request and response example of the guide to field 55', () => {
  const links = [...readFileSync(new URL('../src/guides/iso8583-field-55-emv-data.html', import.meta.url), 'utf8').matchAll(/iso8583-parser\/#in=([^"]+)">([^<]+)</g)].map((m) => ({ input: decodeURIComponent(m[1]), text: m[2] }));
  assert.deepEqual(ISO8583_PAIR_EMV, [links.find((l) => l.text.startsWith('The authorisation request')).input, links.find((l) => l.text.startsWith('Its response')).input]);
  for (const text of ISO8583_PAIR_EMV) {
    const r = parseIso8583(text);
    assert.equal(r.error, null);
    assert.equal(r.trailing, 0);
  }
});

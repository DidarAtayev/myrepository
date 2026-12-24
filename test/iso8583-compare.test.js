import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toCsv } from '../src/js/lib/csv.js';
import { compareIso8583, compareReport, compareSummary, pairOf, resultWord } from '../src/js/lib/iso8583-compare.js';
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

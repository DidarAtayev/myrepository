// What travels with an exported table: the marks in the name of a statement file, and the values
// that Excel would change when it opens the file by itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { changedByExcel, statementMarks, toCsv } from '../src/js/lib/csv.js';
import { parseStatements, statementRows } from '../src/js/lib/swift-mt.js';
import { camtRows, parseCamt } from '../src/js/lib/iso20022.js';
import { CAMT053, MT940 } from '../src/js/samples.js';

const FEE = /:61:2612151215D35,00NCHGNONREF\/\/CH26349000789\r?\n:86:MONTHLY ACCOUNT FEE\r?\n/;

test('a statement whose balances do not add up is named for it, and its rows stay what the file states', () => {
  const whole = parseStatements(MT940);
  assert.deepEqual(statementMarks({ leftOut: whole.leftOut, summaries: whole.statements }), { suffix: '', mismatch: 0 });

  // The same statement without its fee of 35.00: every line that is there is read, and the sum is short.
  assert.match(MT940, FEE);
  const short = parseStatements(MT940.replace(FEE, ''));
  assert.equal(short.leftOut, 0);
  assert.deepEqual([short.statements[0].check.balanced, short.statements[0].check.difference], [false, '35.00']);
  assert.deepEqual(statementMarks({ leftOut: short.leftOut, summaries: short.statements }), { suffix: '-balance-mismatch', mismatch: 1 });

  // The file itself is not changed to say it: the same columns, and one line for each entry.
  const rows = statementRows(short.statements);
  const columns = Object.keys(rows[0]).map((key) => ({ key, label: key }));
  assert.equal(columns.length, 11);
  const lines = toCsv(columns, rows).trimEnd().split('\r\n');
  assert.equal(lines.length, 1 + rows.length);
  assert.equal(rows.length, statementRows(whole.statements).length - 1);
  assert.equal(lines.every((line) => !/mismatch|balance/i.test(line)), true);
});

test('entries left out and a failed check are two marks, and a check that was not done is neither', () => {
  const failed = { check: { balanced: false } };
  const passed = { check: { balanced: true } };
  const notDone = { unchecked: 'the file gives no closing balance' };
  assert.equal(statementMarks({ leftOut: 2, summaries: [passed] }).suffix, '-incomplete');
  assert.equal(statementMarks({ leftOut: 2, summaries: [failed] }).suffix, '-incomplete-balance-mismatch');
  assert.deepEqual(statementMarks({ leftOut: 0, summaries: [passed, failed, failed, notDone] }), { suffix: '-balance-mismatch', mismatch: 2 });
  assert.deepEqual(statementMarks({ leftOut: 0, summaries: [notDone] }), { suffix: '', mismatch: 0 });
  assert.deepEqual(statementMarks({ leftOut: 0, summaries: [] }), { suffix: '', mismatch: 0 });

  // camt.053: a closing balance that is not the opening balance plus the entries.
  const camt = parseCamt(CAMT053);
  assert.equal(statementMarks({ leftOut: camt.leftOut, summaries: camt.statements }).suffix, '');
  const closing = /(<Cd>CLBD<\/Cd>[\s\S]*?<Amt Ccy="EUR">)([\d.]+)(<\/Amt>)/;
  assert.match(CAMT053, closing);
  const wrong = parseCamt(CAMT053.replace(closing, (all, a, amount, c) => `${a}${(Number(amount) + 1).toFixed(2)}${c}`));
  assert.equal(statementMarks({ leftOut: wrong.leftOut, summaries: wrong.statements }).suffix, '-balance-mismatch');
  assert.equal(camtRows(wrong.statements).length, camtRows(camt.statements).length);
});

test('the values that Excel would change are found by their shape, column by column', () => {
  const columns = [
    { key: 'account', label: 'Account' },
    { key: 'amount', label: 'Amount', numeric: true },
    { key: 'reference', label: 'Reference' },
    { key: 'note', label: 'Note' },
  ];
  const one = (value) => changedByExcel([{ key: 'v', label: 'V' }], [{ v: value }])[0]?.why ?? null;
  // Leading zeros go, a long number keeps 15 digits, digits around E become an exponent, 1/2 a date.
  assert.deepEqual(['000123', '0200', '00', '123456789012345678', '4111111111111111', '12E5', '1e10', '1/1', '12-03', '3/4/26'].map(one),
    ['zeros', 'zeros', 'zeros', 'digits', 'digits', 'exponent', 'exponent', 'date', 'date', 'date']);
  // What Excel leaves alone, or reads as what it is.
  for (const value of ['', '0', '123', '123456789012345', 'NL91ABNA0417164300', 'INV-2026-1187', 'FT26349000123', '00245/001', '2026-12-15', '411111******1111', '0012-03', '12.50', 'E5', '0x12', 'A0000000041010']) {
    assert.equal(one(value), null, value);
  }

  // One entry for each column, with its first such value; a numeric column is meant to be a number.
  const rows = [
    { account: 'NL91ABNA0417164300', amount: '000123', reference: 'INV-1', note: '' },
    { account: '000123', amount: '1.00', reference: '123456789012345678', note: 'x' },
    { account: '0001', amount: '2.00', reference: '000777', note: 'y' },
  ];
  assert.deepEqual(changedByExcel(columns, rows), [
    { label: 'Account', example: '000123', why: 'zeros' },
    { label: 'Reference', example: '123456789012345678', why: 'digits' },
  ]);
  assert.deepEqual(changedByExcel(columns, []), []);

  // The built-in statements hold no such value, so the line does not show on a first visit.
  const mt = statementRows(parseStatements(MT940).statements);
  const camt = camtRows(parseCamt(CAMT053).statements);
  for (const sample of [mt, camt]) {
    assert.deepEqual(changedByExcel(Object.keys(sample[0]).map((key) => ({ key, label: key, numeric: key === 'amount' })), sample), []);
  }
  // A statement of an all-digit account with a short statement number does: both columns are named.
  const numeric = statementRows(parseStatements(MT940.replace(':25:NL91ABNA0417164300', ':25:000123456').replace(':28C:00245/001', ':28C:1/1')).statements);
  assert.deepEqual(
    changedByExcel(Object.keys(numeric[0]).map((key) => ({ key, label: key, numeric: key === 'amount' })), numeric).map((c) => [c.label, c.example, c.why]),
    [['account', '000123456', 'zeros'], ['statement', '1/1', 'date']],
  );
});

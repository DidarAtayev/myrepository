import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMt, parseStatementLine, parseStatements, statementRows, splitMessages } from '../src/js/lib/swift-mt.js';
import { MT103, MT940 } from '../src/js/samples.js';

const field = (mt, tag) => mt.fields.find((f) => f.tag === tag);

test('parses MT103 blocks and headers', () => {
  const mt = parseMt(MT103);
  assert.equal(mt.mt, '103');
  assert.equal(mt.title, 'Single Customer Credit Transfer');
  assert.deepEqual(mt.blocks.map((b) => b.id), [1, 2, 3, 4, 5]);
  const b1 = Object.fromEntries(mt.blocks[0].rows);
  assert.equal(b1['Sender BIC'], 'EXMPGE20');
  const b2 = Object.fromEntries(mt.blocks[1].rows);
  assert.equal(b2['Receiver BIC'], 'EXMPDEF0');
  assert.equal(b2['Priority'], 'Normal');
  assert.equal(mt.blocks[2].rows[1][1], 'c8b66b47-2bd9-48fe-be90-93c2096f27d2');
  assert.deepEqual(mt.warnings, []);
});

test('names and decodes MT103 fields', () => {
  const mt = parseMt(MT103);
  assert.equal(field(mt, '20').name, "Sender's Reference");
  assert.deepEqual(field(mt, '32A').decoded, [
    ['Value date', '2026-12-15'],
    ['Currency', 'EUR'],
    ['Amount', '12500.00'],
  ]);
  assert.deepEqual(field(mt, '50K').decoded[0], ['Account', 'GE29NB0000000101904917']);
  assert.equal(field(mt, '59').decoded[1][1], 'MUSTER GMBH\nHAUPTSTRASSE 1\n60311 FRANKFURT AM MAIN');
  assert.match(field(mt, '71A').decoded[0][1], /shared/);
  assert.equal(field(mt, '57A').decoded[0][1], 'EXMPDEF0');
});

test('parses an output header and a bare field list', () => {
  const out = parseMt('{1:F01EXMPDEF0AXXX0000000000}{2:O1031200261215EXMPGE20AXXX00000000002612151201N}{4:\n:20:X\n-}');
  assert.equal(out.direction, 'O');
  assert.equal(Object.fromEntries(out.blocks[1].rows)['Sender BIC'], 'EXMPGE20');
  const bare = parseMt(':20:REF1\n:23B:CRED\n:32A:261215USD100,\n:59:/123\nNAME\n:71A:OUR');
  assert.equal(bare.mt, '103');
  assert.equal(bare.guessed, true);
  assert.equal(field(bare, '32A').decoded[2][1], '100');
});

test('reads statement lines in all their variants', () => {
  assert.deepEqual(parseStatementLine('2612151215C12500,00NTRFINV-1//BANK1\nExtra'), {
    valueDate: '2026-12-15', entryDate: '2026-12-15', mark: 'C', reversal: false, credit: true,
    fundsCode: null, amount: '12500.00', typeCode: 'NTRF', customerRef: 'INV-1', bankRef: 'BANK1',
    supplementary: 'Extra',
  });
  const noEntryDate = parseStatementLine('261215DR35,00NCHGNONREF');
  assert.equal(noEntryDate.entryDate, null);
  assert.equal(noEntryDate.fundsCode, 'R');
  assert.equal(noEntryDate.credit, false);
  const reversal = parseStatementLine('2612310102RD10,5NTRFREF');
  assert.equal(reversal.credit, true);
  assert.equal(reversal.entryDate, '2027-01-02');
  assert.equal(reversal.amount, '10.5');
  assert.equal(parseStatementLine('garbage'), null);
});

test('extracts an MT940 statement and checks that it balances', () => {
  const { statements, warnings } = parseStatements(MT940);
  assert.deepEqual(warnings, []);
  assert.equal(statements.length, 1);
  const st = statements[0];
  assert.equal(st.account, 'GE29NB0000000101904917');
  assert.equal(st.currency, 'EUR');
  assert.equal(st.opening.amount, '25000.00');
  assert.equal(st.closing.amount, '35945.25');
  assert.equal(st.transactions.length, 4);
  assert.equal(st.balanced, true);
  assert.equal(st.transactions[0].info, 'MUSTER GMBH INVOICE 2026-1187');
  const rows = statementRows(statements);
  assert.deepEqual(rows.map((r) => r.amount), ['12500.00', '-1840.50', '-35.00', '320.75']);
  assert.equal(rows[0].description, 'Incoming payment | MUSTER GMBH INVOICE 2026-1187');
  assert.equal(rows[2].reference, 'NONREF');
  assert.equal(rows[2].bank_reference, 'CH26349000789');
});

test('handles several statements in one file, with and without SWIFT headers', () => {
  const bare = [
    ':20:A\n:25:ACC1\n:28C:1/1\n:60F:C261201USD100,00\n:61:261202D40,00NTRFX\n:86:ONE\n:62F:C261202USD60,00',
    ':20:B\n:25:ACC2\n:28C:1/1\n:60F:D261201USD5,00\n:61:261202C7,50NTRFY\n:62F:C261202USD2,50',
  ].join('\n-\n');
  const r = parseStatements(bare + '\n-\n');
  assert.equal(r.statements.length, 2);
  assert.deepEqual(r.statements.map((s) => s.balanced), [true, true]);
  assert.equal(splitMessages(MT940 + '\n' + MT940).length, 2);
  assert.equal(parseStatements(MT940 + '\r\n' + MT940).statements.length, 2);
});

test('warns when a statement does not balance or a line is unreadable', () => {
  const broken = MT940.replace(':61:2612151215D35,00NCHGNONREF//CH26349000789', ':61:not a statement line');
  const { statements, warnings } = parseStatements(broken);
  assert.equal(statements[0].transactions.length, 3);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /could not read statement line/);
  // The lost line was a debit of 35.00, so the entries that are left add up to 35.00 too much.
  assert.equal(statements[0].balanced, false);
  assert.deepEqual(statements[0].check, { balanced: false, opening: '25000.00', movement: '10980.25', expected: '35980.25', reported: '35945.25', difference: '35.00' });
});

test('reports a balanced statement with the figures it compared', () => {
  const { statements } = parseStatements(MT940);
  assert.deepEqual(statements[0].check, { balanced: true, opening: '25000.00', movement: '10945.25', expected: '35945.25', reported: '35945.25', difference: '0.00' });
});

test('does not check the balance when a statement has no closing balance', () => {
  const { statements } = parseStatements(MT940.replace(/^:62F:.*\r?\n/m, ''));
  assert.equal(statements[0].check, undefined);
  assert.equal(statements[0].balanced, undefined);
});

test('rejects text that is not a statement', () => {
  assert.throws(() => parseStatements('hello world'), /No statement found/);
  assert.throws(() => parseStatements(MT103), /none of them belong to a statement/);
});

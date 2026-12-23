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
  const { statements, warnings, problems, leftOut } = parseStatements(broken);
  assert.equal(statements[0].transactions.length, 3);
  assert.deepEqual(warnings, []);
  assert.deepEqual(problems, ['Statement 1: the line ":61:not a statement line" could not be read and is not in the CSV.']);
  assert.equal(leftOut, 1);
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

test('does not check a balance across two currencies', () => {
  // 100 EUR less 10 is not 90 USD, whatever the digits say.
  const mixed = ':20:REF1\n:25:ACC1\n:28C:1/1\n:60F:C260301EUR100,00\n:61:2603010301D10,00NTRFNONREF\n:62F:C260301USD90,00';
  const { statements, problems, leftOut } = parseStatements(mixed);
  assert.equal(statements[0].check, undefined);
  assert.equal(statements[0].balanced, undefined);
  assert.equal(statements[0].unchecked, 'the opening balance is in EUR and the closing balance in USD');
  assert.equal(problems.length, 1);
  assert.match(problems[0], /^Statement 1: the opening balance is in EUR and the closing balance in USD\. .*contradicts itself/);
  // The entry is kept, but no currency is claimed for it.
  assert.equal(leftOut, 0);
  assert.deepEqual(statementRows(statements).map((r) => [r.amount, r.currency]), [['-10.00', '']]);
});

test('keeps statements apart that follow each other without a separator', () => {
  const one = ':20:REF1\n:25:ACCOUNT-ONE\n:28C:1/1\n:60F:C260301EUR100,00\n:61:2603010301D10,00NTRFA\n:86:FIRST\n:62F:C260301EUR90,00';
  const two = ':20:REF2\n:25:ACCOUNT-TWO\n:28C:7/1\n:60F:C260301USD500,00\n:61:2603010301C25,00NTRFB\n:62F:C260301USD525,00\n:64:C260301USD525,00';
  const r = parseStatements(`${one}\n${two}`);
  assert.equal(r.statements.length, 2);
  assert.deepEqual(statementRows(r.statements).map((row) => [row.account, row.statement, row.amount, row.currency]), [
    ['ACCOUNT-ONE', '1/1', '-10.00', 'EUR'],
    ['ACCOUNT-TWO', '7/1', '25.00', 'USD'],
  ]);
  assert.deepEqual(r.statements.map((s) => s.balanced), [true, true]);
  assert.deepEqual([r.warnings, r.problems], [[], []]);
  // The same holds inside one SWIFT envelope, and when the second statement has no :20: line.
  assert.equal(parseStatements(`{1:F01BANKGE22AXXX0000000000}{2:I940BANKGE22XXXXN}{4:\n${one}\n${two}\n-}`).statements.length, 2);
  const bare = parseStatements(`${one}\n${two.replace(':20:REF2\n', '')}`);
  assert.deepEqual(bare.statements.map((s) => [s.account, s.balanced]), [['ACCOUNT-ONE', true], ['ACCOUNT-TWO', true]]);
  // An MT942 report has no balances: its next :20: still starts the next report.
  const reports = parseStatements(':20:R1\n:25:ACC1\n:28C:1\n:34F:EUR0,\n:13D:2603011200+0100\n:61:260301C5,00NTRFA\n:20:R2\n:25:ACC2\n:28C:1\n:34F:EUR0,\n:13D:2603011200+0100\n:61:260301D6,00NTRFB');
  assert.deepEqual(statementRows(reports.statements).map((row) => [row.account, row.amount, row.currency]), [['ACC1', '5.00', 'EUR'], ['ACC2', '-6.00', 'EUR']]);
});

test('says so when a date in a statement is not a real day', () => {
  const r = parseStatements(':20:REF1\n:25:ACC1\n:28C:1/1\n:60F:C260228EUR100,00\n:61:2602300230D10,00NTRFNONREF\n:62F:C260228EUR90,00');
  // The row has the date as the file does, and the reader is told.
  assert.deepEqual(statementRows(r.statements).map((row) => [row.value_date, row.entry_date]), [['2026-02-30', '2026-02-30']]);
  assert.deepEqual(r.warnings, [
    'Statement 1: the value date 2026-02-30 in ":61:2602300230D10,00NTRFNONREF" is not a real calendar date. The CSV has it as the file does.',
    'Statement 1: the entry date 2026-02-30 in ":61:2602300230D10,00NTRFNONREF" is not a real calendar date. The CSV has it as the file does.',
  ]);
  assert.equal(r.statements[0].balanced, true);
  // 29 February exists in 2028 and not in 2026; a thirteenth month never does.
  const leap = (date) => parseStatements(`:20:R\n:25:A\n:28C:1\n:60F:C${date}EUR1,00\n:62F:C${date}EUR1,00`).warnings.length;
  assert.deepEqual([leap('280229'), leap('260229'), leap('261301'), leap('260100')], [0, 2, 2, 2]);
});

test('does not call a statement balanced when lines are missing from the sum', () => {
  // Opening and closing balance are the same, and not one line between them can be read.
  const r = parseStatements(':20:R\n:25:ACC\n:60F:C260301EUR1,00\n:61:first bad line\n:61:second bad line\n:62F:C260301EUR1,00');
  assert.equal(r.leftOut, 2);
  assert.equal(r.problems.length, 2);
  assert.deepEqual([r.statements[0].check, r.statements[0].balanced, r.statements[0].unchecked], [undefined, undefined, '2 statement lines could not be read']);
});

test('says why there is no balance check', () => {
  const reason = (text) => parseStatements(text).statements[0].unchecked;
  assert.equal(reason(MT940), undefined);
  assert.match(reason(MT940.replace(/^:62F:.*\r?\n/m, '')), /no closing balance/);
  assert.match(reason(MT940.replace(/^:60F:.*\r?\n/m, '')), /no opening balance/);
  const unreadable = parseStatements(MT940.replace(/^:60F:.*$/m, ':60F:what'));
  assert.match(unreadable.statements[0].unchecked, /no opening balance/);
  assert.match(unreadable.warnings[0], /the opening balance ":60F:what" could not be read/);
});

test('rejects text that is not a statement', () => {
  assert.throws(() => parseStatements('hello world'), /No statement found/);
  assert.throws(() => parseStatements(MT103), /none of them belong to a statement/);
});

test('marks an impossible date in a decoded field', () => {
  const decoded = (text, tag) => Object.fromEntries(parseMt(text).fields.find((f) => f.tag === tag).decoded);
  assert.equal(decoded(':20:X\n:32A:260230EUR1,00', '32A')['Value date'], '2026-02-30 – not a real calendar date');
  assert.equal(decoded(':20:X\n:32A:260228EUR1,00', '32A')['Value date'], '2026-02-28');
  assert.equal(decoded(':20:X\n:25:A\n:60F:C261301EUR1,00', '60F').Date, '2026-13-01 – not a real calendar date');
  assert.equal(decoded(':20:X\n:25:A\n:61:2602300230D10,00NTRFNONREF', '61')['Entry date'], '2026-02-30 – not a real calendar date');
});

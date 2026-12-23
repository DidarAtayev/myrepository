import test from 'node:test';
import assert from 'node:assert/strict';
import { parseXml, textAt } from '../src/js/lib/xml.js';
import { camtRows, creditTransferSummaries, elementName, groupHeaderSummary, identifyMessage, parseCamt } from '../src/js/lib/iso20022.js';
import { toCsv } from '../src/js/lib/csv.js';
import { CAMT053, PACS008 } from '../src/js/samples.js';

test('XML parser handles namespaces, attributes, entities, comments and CDATA', () => {
  const root = parseXml('<?xml version="1.0"?><!-- c --><a:r xmlns:a="urn:x" k="1 &amp; 2"><a:b>x &lt; y</a:b><c/><d><![CDATA[<raw>]]></d></a:r>');
  assert.equal(root.local, 'r');
  assert.equal(root.prefix, 'a');
  assert.equal(root.attrs.k, '1 & 2');
  assert.equal(textAt(root, 'b'), 'x < y');
  assert.equal(textAt(root, 'd'), '<raw>');
  assert.equal(root.children.length, 3);
});

test('XML parser reports mismatched and unclosed tags with a line number', () => {
  assert.throws(() => parseXml('<a>\n<b>\n</a>'), /line 3: expected <\/b> but found <\/a>/);
  assert.throws(() => parseXml('<a><b></b>'), /<a> is never closed/);
  assert.throws(() => parseXml('not xml'), /text before the first tag/);
});

test('identifies the message type', () => {
  assert.deepEqual(identifyMessage(parseXml(CAMT053)), {
    id: 'camt.053.001.08', family: 'camt.053', title: 'Bank to Customer Statement',
  });
  const wrapped = `<Envelope><AppHdr xmlns="urn:iso:std:iso:20022:tech:xsd:head.001.001.02"/>${PACS008.replace(/<\?xml[^>]*\?>/, '')}</Envelope>`;
  assert.equal(identifyMessage(parseXml(wrapped)).id, 'pacs.008.001.08');
  assert.equal(elementName('IntrBkSttlmAmt'), 'Interbank Settlement Amount');
});

test('extracts a camt.053 statement', () => {
  const { message, statements, warnings } = parseCamt(CAMT053);
  assert.equal(message.family, 'camt.053');
  assert.deepEqual(warnings, []);
  const st = statements[0];
  assert.equal(st.account, 'GE29NB0000000101904917');
  assert.equal(st.owner, 'Example Trading LLC');
  assert.deepEqual(st.balances.map((b) => [b.type, b.amount]), [['OPBD', '25000.00'], ['CLBD', '35945.25']]);
  assert.equal(st.entries.length, 4);
  const rows = camtRows(statements);
  assert.deepEqual(rows.map((r) => r.amount), ['12500.00', '-1840.50', '-35.00', '320.75']);
  assert.equal(rows[0].counterparty, 'Muster GmbH');
  assert.equal(rows[0].counterparty_account, 'DE89370400440532013000');
  assert.equal(rows[1].counterparty, 'Smith & Sons Supplies Ltd');
  assert.equal(rows[1].transaction_code, 'PMNT/ICDT/XBCT');
  assert.equal(rows[2].description, 'Monthly account fee');
  assert.equal(rows[0].status, 'BOOK');
});

test('supports older camt versions and batch entries', () => {
  const v2 = `<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><Stmt><Id>1</Id>
    <Acct><Id><Othr><Id>12345</Id></Othr></Id></Acct>
    <Ntry><Amt Ccy="USD">30.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts>BOOK</Sts><BookgDt><DtTm>2026-12-01T10:00:00</DtTm></BookgDt>
      <NtryDtls><TxDtls><AmtDtls><TxAmt><Amt Ccy="USD">10.00</Amt></TxAmt></AmtDtls><RltdPties><Dbtr><Nm>A</Nm></Dbtr></RltdPties></TxDtls>
      <TxDtls><AmtDtls><TxAmt><Amt Ccy="USD">20.00</Amt></TxAmt></AmtDtls><RltdPties><Dbtr><Nm>B</Nm></Dbtr></RltdPties></TxDtls></NtryDtls></Ntry>
    <Ntry><Amt Ccy="USD">5.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><RvslInd>true</RvslInd><Sts>BOOK</Sts></Ntry>
  </Stmt></BkToCstmrStmt></Document>`;
  const rows = camtRows(parseCamt(v2).statements);
  assert.deepEqual(rows.map((r) => [r.amount, r.counterparty]), [['10.00', 'A'], ['20.00', 'B'], ['5.00', '']]);
  assert.equal(rows[0].account, '12345');
  assert.equal(rows[0].booking_date, '2026-12-01');
  assert.equal(rows[0].status, 'BOOK');
  assert.equal(rows[2].reversal, 'yes');
});

test('refuses a message that is not a statement, naming what it is', () => {
  assert.throws(() => parseCamt(PACS008), /pacs\.008\.001\.08 \(FI to FI Customer Credit Transfer\), which has no statement/);
});

test('summarises a pacs.008 credit transfer', () => {
  const root = parseXml(PACS008);
  const header = Object.fromEntries(groupHeaderSummary(root));
  assert.equal(header['Message ID'], 'PAY-2026-000123');
  assert.equal(header['Settlement method'], 'INDA');
  const [tx] = creditTransferSummaries(root);
  const facts = Object.fromEntries(tx.rows);
  assert.equal(facts['Amount'], '12500.00 EUR');
  assert.equal(facts['UETR'], 'c8b66b47-2bd9-48fe-be90-93c2096f27d2');
  assert.equal(facts['Debtor'], 'Example Trading LLC – Tbilisi, GE');
  assert.equal(facts['Creditor account'], 'DE89370400440532013000');
  assert.equal(facts['Creditor agent'], 'EXMPDEF0');
  assert.match(facts['Charges'], /SHAR – shared/);
});

test('CSV writer quotes, localises numbers and neutralises formulas', () => {
  const columns = [{ key: 'a', label: 'Text' }, { key: 'n', label: 'Amount', numeric: true }];
  const rows = [{ a: 'plain', n: '-12.50' }, { a: '=SUM(A1)', n: '3' }, { a: 'say "hi"; ok', n: '1.5' }];
  assert.equal(toCsv(columns, rows), 'Text,Amount\r\nplain,-12.50\r\n\'=SUM(A1),3\r\n"say ""hi""; ok",1.5\r\n');
  assert.equal(
    toCsv(columns, rows, { delimiter: ';', decimal: ',' }),
    'Text;Amount\r\nplain;-12,50\r\n\'=SUM(A1);3\r\n"say ""hi""; ok";1,5\r\n',
  );
});

test('checks that a camt.053 statement balances', () => {
  const { statements } = parseCamt(CAMT053);
  assert.deepEqual(statements[0].check, { balanced: true, opening: '25000.00', movement: '10945.25', expected: '35945.25', reported: '35945.25', difference: '0.00' });

  const off = parseCamt(CAMT053.replace('<Amt Ccy="EUR">35945.25</Amt>', '<Amt Ccy="EUR">35946.25</Amt>'));
  assert.deepEqual(off.statements[0].check, { balanced: false, opening: '25000.00', movement: '10945.25', expected: '35945.25', reported: '35946.25', difference: '1.00' });
});

test('leaves pending entries out of the camt.053 balance check', () => {
  const pending = '<Ntry><Amt Ccy="EUR">999.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts><Cd>PDNG</Cd></Sts><BookgDt><Dt>2026-12-16</Dt></BookgDt></Ntry>';
  const { statements } = parseCamt(CAMT053.replace('</Stmt>', `${pending}</Stmt>`));
  assert.equal(statements[0].check.balanced, true);
});

test('does not check a camt balance it cannot be sure of, and says why', () => {
  const outcome = (xml) => {
    const [st] = parseCamt(xml).statements;
    return [st.check, st.unchecked];
  };
  assert.deepEqual(outcome(CAMT053)[1], undefined);
  // No opening balance at all.
  const noOpening = CAMT053.replace(/<Bal>\s*<Tp><CdOrPrtry><Cd>OPBD[\s\S]*?<\/Bal>/, '');
  assert.deepEqual(outcome(noOpening), [null, 'the file gives no opening booked balance (OPBD)']);
  // An entry in another currency than the balances.
  const foreign = '<Ntry><Amt Ccy="USD">10.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts><Cd>BOOK</Cd></Sts></Ntry>';
  assert.deepEqual(outcome(CAMT053.replace('</Stmt>', `${foreign}</Stmt>`)), [null, 'an entry is in USD, while the balances are in EUR']);
  // Balances in two currencies: the same digits must not pass as the same money.
  const twoCurrencies = CAMT053.replace('<Amt Ccy="EUR">35945.25</Amt>', '<Amt Ccy="USD">35945.25</Amt>');
  assert.notEqual(twoCurrencies, CAMT053);
  assert.deepEqual(outcome(twoCurrencies), [null, 'the opening balance is in EUR and the closing balance in USD']);
  // A balance whose sign the file does not give.
  const noSign = CAMT053.replace(/(<Bal>[\s\S]*?)<CdtDbtInd>\w+<\/CdtDbtInd>/, '$1');
  const r = parseCamt(noSign);
  assert.equal(r.statements[0].balances[0].credit, null);
  assert.deepEqual([r.statements[0].check, r.statements[0].unchecked], [null, 'a balance has no credit or debit mark (CdtDbtInd)']);
  assert.match(r.warnings[0], /^The opening booked balance has no credit or debit mark/);
});

/** The sample statement with its first entry changed by `change`. */
function withFirstEntry(change) {
  const from = CAMT053.indexOf('<Ntry>');
  const to = CAMT053.indexOf('</Ntry>', from);
  const changed = change(CAMT053.slice(from, to));
  assert.notEqual(changed, CAMT053.slice(from, to), 'the change must apply');
  return CAMT053.slice(0, from) + changed + CAMT053.slice(to);
}

test('never guesses the direction of a camt entry', () => {
  // The first entry of the sample is money in: 12 500.00 EUR.
  assert.deepEqual([camtRows(parseCamt(CAMT053).statements)[0].debit_credit, camtRows(parseCamt(CAMT053).statements)[0].amount], ['CRDT', '12500.00']);

  const r = parseCamt(withFirstEntry((e) => e.replace(/<CdtDbtInd>\w+<\/CdtDbtInd>/, '')));
  const rows = camtRows(r.statements);
  // It is not turned into money out. It is named and left out.
  assert.equal(rows.length, 3);
  assert.ok(rows.every((row) => row.amount !== '-12500.00' && row.amount !== '12500.00'));
  assert.equal(r.leftOut, 1);
  assert.equal(r.problems.length, 1);
  assert.equal(
    r.problems[0],
    'Entry 1 (booked 2026-12-15, reference FT26349000123) has no credit or debit mark (CdtDbtInd), so the file does not say whether its 12500.00 EUR came in or went out. It is not in the CSV.',
  );
  // The rows that are left do not add up to the closing balance, and the check says by how much.
  assert.deepEqual([r.statements[0].check.balanced, r.statements[0].check.difference], [false, '12500.00']);

  const odd = parseCamt(withFirstEntry((e) => e.replace(/<CdtDbtInd>\w+<\/CdtDbtInd>/, '<CdtDbtInd>credit</CdtDbtInd>')));
  assert.match(odd.problems[0], /has the credit or debit mark "credit", which is neither CRDT nor DBIT/);
  assert.equal(camtRows(odd.statements).length, 3);
});

test('leaves out a camt entry without an amount it can read', () => {
  const none = parseCamt(withFirstEntry((e) => e.replace(/<Amt[^>]*>[^<]*<\/Amt>/, '')));
  assert.equal(camtRows(none.statements).length, 3);
  assert.ok(camtRows(none.statements).every((row) => /^-?\d+\.\d+$/.test(row.amount)));
  assert.match(none.problems[0], /^Entry 1 \(booked 2026-12-15, reference FT26349000123\) has no amount \(Amt\)\. It is not in the CSV\.$/);
  assert.equal(none.leftOut, 1);

  for (const text of ['12,500.00', '-12500.00', 'abc', '1.234567']) {
    const bad = parseCamt(withFirstEntry((e) => e.replace(/(<Amt[^>]*>)[^<]*/, `$1${text}`)));
    assert.match(bad.problems[0], /which is not a plain number/, text);
    assert.equal(camtRows(bad.statements).length, 3, text);
  }
});

test('says so when a date in a camt statement is not a real day', () => {
  const r = parseCamt(withFirstEntry((e) => e.replace(/(<BookgDt>\s*<Dt>)[^<]+/, '$12026-02-30')));
  assert.equal(camtRows(r.statements)[0].booking_date, '2026-02-30');
  assert.equal(r.warnings.length, 1);
  assert.equal(r.warnings[0], 'The booking date 2026-02-30 of entry 1 (reference FT26349000123) is not a real calendar date. The CSV has it as the file does.');
  assert.deepEqual([r.problems, r.leftOut], [[], 0]);
  assert.equal(r.statements[0].check.balanced, true);
});

test('splits a camt batch only when its parts say the same as the booking', () => {
  const batch = (parts, booked = '30.00') => `<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08"><BkToCstmrStmt><Stmt><Id>1</Id>
    <Acct><Id><Othr><Id>12345</Id></Othr></Id></Acct>
    <Ntry><Amt Ccy="USD">${booked}</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts><Cd>BOOK</Cd></Sts><BookgDt><Dt>2026-12-01</Dt></BookgDt><AddtlNtryInf>Collections</AddtlNtryInf>
      <NtryDtls>${parts.map(([amount, name, extra = '']) => `<TxDtls>${amount}${extra}<RltdPties><Dbtr><Pty><Nm>${name}</Nm></Pty></Dbtr></RltdPties></TxDtls>`).join('')}</NtryDtls></Ntry>
  </Stmt></BkToCstmrStmt></Document>`;
  const rowsOf = (xml) => camtRows(parseCamt(xml).statements).map((row) => [row.amount, row.currency, row.counterparty]);
  const usd = (amount) => `<Amt Ccy="USD">${amount}</Amt>`;

  assert.deepEqual(rowsOf(batch([[usd('10.00'), 'A'], [usd('20.00'), 'B']])), [['10.00', 'USD', 'A'], ['20.00', 'USD', 'B']]);

  // Parts that do not add up, are in another currency or go the other way would make rows that
  // disagree with the booking. The booking is exported as it stands, and names no single counterparty.
  const cases = [
    [batch([[usd('10.00'), 'A'], [usd('25.00'), 'B']]), /whose amounts do not add up to the booked amount/],
    [batch([['<Amt Ccy="EUR">10.00</Amt>', 'A'], ['<Amt Ccy="EUR">20.00</Amt>', 'B']]), /with amounts in another currency than the booking/],
    [batch([[usd('10.00'), 'A', '<CdtDbtInd>DBIT</CdtDbtInd>'], [usd('20.00'), 'B']]), /that go in different directions/],
    [batch([['', 'A'], ['', 'B']]), /without individual amounts/],
  ];
  for (const [xml, why] of cases) {
    const r = parseCamt(xml);
    assert.deepEqual(rowsOf(xml), [['30.00', 'USD', '']], String(why));
    assert.equal(camtRows(r.statements)[0].description, 'Collections | Batch of 2 transactions');
    assert.match(r.warnings[0], why);
    assert.match(r.warnings[0], /^Entry 1 \(booked 2026-12-01\) is a batch of 2 transactions .* It is exported as one row with the booked amount\.$/);
  }
});

test('does not call a statement balanced when entries are missing from the sum', () => {
  // Two entries that cancel out lose their direction: what is left still adds up to the closing balance.
  const pair = (mark) => `<Ntry><Amt Ccy="EUR">50.00</Amt>${mark}<Sts><Cd>BOOK</Cd></Sts></Ntry>`;
  const whole = CAMT053.replace('</Stmt>', `${pair('<CdtDbtInd>CRDT</CdtDbtInd>')}${pair('<CdtDbtInd>DBIT</CdtDbtInd>')}</Stmt>`);
  assert.equal(parseCamt(whole).statements[0].check.balanced, true);
  const r = parseCamt(CAMT053.replace('</Stmt>', `${pair('')}${pair('')}</Stmt>`));
  assert.equal(r.leftOut, 2);
  assert.deepEqual([r.statements[0].check, r.statements[0].unchecked], [null, '2 entries are not in the CSV']);
});

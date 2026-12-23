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

test('does not check a camt balance it cannot be sure of', () => {
  // No opening balance at all.
  const noOpening = CAMT053.replace(/<Bal>\s*<Tp><CdOrPrtry><Cd>OPBD[\s\S]*?<\/Bal>/, '');
  assert.equal(parseCamt(noOpening).statements[0].check, null);
  // An entry in another currency than the balances.
  const foreign = '<Ntry><Amt Ccy="USD">10.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts><Cd>BOOK</Cd></Sts></Ntry>';
  assert.equal(parseCamt(CAMT053.replace('</Stmt>', `${foreign}</Stmt>`)).statements[0].check, null);
});

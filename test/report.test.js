import test from 'node:test';
import assert from 'node:assert/strict';
import { cardNumbers } from '../src/js/lib/card-mask.js';
import { toCsv } from '../src/js/lib/csv.js';
import { describeTag } from '../src/js/lib/emv-tags.js';
import { hexToBytes } from '../src/js/lib/hex.js';
import { validateIban } from '../src/js/lib/iban.js';
import { creditTransferSummaries, groupHeaderSummary, identifyMessage } from '../src/js/lib/iso20022.js';
import { parseIso8583 } from '../src/js/lib/iso8583.js';
import { ibanReport, iso8583Report, iso8583View, mtReport, tlvReport, tlvView, TVR_READINGS, xmlReport } from '../src/js/lib/report.js';
import { parseMt } from '../src/js/lib/swift-mt.js';
import { flattenTlv, parseTlv } from '../src/js/lib/tlv.js';
import { parseXml } from '../src/js/lib/xml.js';
import { CAMT053, IBANS, ISO8583_ASCII, ISO8583_EMV, MT103, PACS008, TLV_AUTH } from '../src/js/samples.js';

// Everything that can leave the page: the copy (tabs), the CSV and the JSON.
const everything = (report) => [toCsv(report.table.columns, report.table.rows, { delimiter: '\t' }), toCsv(report.table.columns, report.table.rows), JSON.stringify(report.json)].join('\n');

function iso(text, masked) {
  const r = parseIso8583(text);
  const all = r.fields.flatMap((f) => (f.tlv ? flattenTlv(f.tlv.nodes) : []));
  const hide = masked ? { pans: cardNumbers({ fields: r.fields, nodes: all }) } : null;
  const views = iso8583View(r, { hide });
  return { r, all, views, report: iso8583Report(r, views, { encoding: 'test', masked }) };
}

function tlv(hex, masked, profile = 'any') {
  const { nodes, error } = parseTlv(hexToBytes(hex));
  const all = flattenTlv(nodes);
  const views = nodes.map((node) => tlvView(node, { hide: masked ? { pans: cardNumbers({ nodes: all }) } : null, profile }));
  return { nodes, all, views, report: tlvReport(views, { bytes: hex.length / 2, error, masked, profile }) };
}

test('a file saved from a masked result is masked like the page', () => {
  const PAN = '4111111111111111';
  for (const [name, plain, masked] of [
    ['ISO 8583, EMV sample', iso(ISO8583_EMV, false), iso(ISO8583_EMV, true)],
    ['ISO 8583, ASCII sample', iso(ISO8583_ASCII, false), iso(ISO8583_ASCII, true)],
    ['EMV TLV sample', tlv(TLV_AUTH, false), tlv(TLV_AUTH, true)],
  ]) {
    // The sample states the card number, so the check below means something.
    assert.equal(everything(plain.report).includes(PAN), true, name);
    const out = everything(masked.report);
    assert.equal(out.includes(PAN), false, `${name}: the card number in full`);
    assert.match(out, /411111\*{6}1111/, name);
    assert.equal(masked.report.json.masked, true, name);
    assert.match(masked.report.json.note, /^Masking is partial\./, name);
    assert.equal('masked' in plain.report.json, false, name);
    // Row for row the file holds what the page shows, and the page is drawn from the same views.
    assert.equal(masked.report.table.rows.length, plain.report.table.rows.length, name);
  }
  // Track data: nothing beyond the expiry date and the service code. The chip data of field 55 is not
  // repeated in one piece, where it would show the track data and the name again.
  const ascii = iso(ISO8583_ASCII, true);
  const track = ascii.r.fields.find((f) => f.num === 35);
  assert.ok(track, 'the ASCII sample has field 35');
  assert.equal(everything(ascii.report).includes(track.value), false, 'field 35 in full');
  const discretionary = track.value.replace(/^\d+[D=]\d{7}/, '');
  assert.ok(discretionary.length >= 4 && discretionary !== track.value);
  assert.equal(ascii.report.table.rows.find((row) => row.field === '035').value.includes(discretionary), false, 'discretionary data of the track');
  const m = iso(ISO8583_EMV, true);
  const field55 = m.report.table.rows.find((row) => row.field === '055' && row.tag === '');
  assert.match(field55.value, /^\d+ bytes, listed below one data object at a time$/);
  assert.equal(everything(m.report).includes(m.r.fields.find((f) => f.num === 55).value), false);
  for (const node of m.all.filter((n) => ['5A', '57', '5F20', '56', '9F6B'].includes(n.tag))) {
    assert.equal(everything(m.report).includes(node.valueHex), false, `tag ${node.tag} in full`);
  }
  // The same in the EMV decoder: tag 57 keeps the expiry date and the service code, and nothing after them.
  const chip = tlv(TLV_AUTH, true);
  const sensitive = chip.all.filter((n) => ['5A', '57', '5F20', '56', '9F6B'].includes(n.tag));
  assert.ok(sensitive.some((n) => n.tag === '57'), 'the TLV sample has track 2 equivalent data');
  for (const node of sensitive) assert.equal(everything(chip.report).includes(node.valueHex), false, `tag ${node.tag} in full`);
  const rest = chip.all.find((n) => n.tag === '57').valueHex.replace(/^\d+D\d{7}/, '').replace(/F$/, '');
  assert.ok(rest.length >= 4 && /^\d+$/.test(rest));
  assert.equal(everything(chip.report).includes(rest), false, 'discretionary data of tag 57');
});

test('the rows of the ISO 8583 parser list every field, and every data object of field 55 under it', () => {
  const { r, all, report } = iso(ISO8583_EMV, false);
  assert.equal(report.table.rows.length, r.fields.length + all.length);
  assert.deepEqual(report.table.rows.filter((row) => row.tag === '').map((row) => Number(row.field)), r.fields.map((f) => f.num));
  const chip = report.table.rows.filter((row) => row.tag !== '');
  assert.equal(chip.every((row) => row.field === '055'), true);
  assert.deepEqual(chip.map((row) => row.tag), all.map((n) => n.tag));
  assert.equal(chip.find((row) => row.tag === '9F1A').meaning, 'Germany');
  assert.equal(report.json.messageType, '0100');
  assert.equal(report.json.fields.length, r.fields.length);
  assert.equal(report.json.fields.find((f) => f.field === 55).emv.length, all.filter((n) => !all.some((p) => p.children?.includes(n))).length);
  assert.equal('error' in report.json, false);
  // A message that breaks off says so in the file as well.
  const broken = parseIso8583(ISO8583_ASCII.slice(0, 60));
  assert.ok(broken.error);
  assert.equal(iso8583Report(broken, iso8583View(broken), { encoding: 'test' }).json.error, broken.error);
});

test('a template of the EMV decoder is a row, and its data objects name it in the next column', () => {
  const { report, views } = tlv('6F1B8407A0000000031010A510500B5649534120435245444954870101', false);
  assert.deepEqual(report.table.rows.map((row) => [row.tag, row.inside]), [['6F', ''], ['84', '6F'], ['A5', '6F'], ['50', '6F / A5'], ['87', '6F / A5']]);
  assert.equal(report.table.rows[0].value, '');
  assert.equal('value' in report.json.dataObjects[0], false);
  assert.equal(report.json.dataObjects[0].children[1].children[0].meaning[0], '"VISA CREDIT"');
  assert.equal(views[0].constructed, true);
  // Data that breaks off: the file says where, like the page.
  const cut = tlv('9F2608AABB', false);
  assert.match(cut.report.json.error, /^Stopped at byte offset \d+: /);
});

test('a TVR is read as the visitor chose, and only a TVR gets remarks', () => {
  assert.deepEqual(Object.keys(TVR_READINGS), ['any', 'contact', 'kernel2']);
  const tvr = parseTlv(hexToBytes('95050000048004')).nodes[0];
  const lines = (profile) => tlvView(tvr, { profile }).notes;
  assert.equal(lines('any').some((l) => /\(contact chip\) or .* \(contactless Kernel 2\)/.test(l)), true);
  assert.equal(lines('any').some((l) => l.startsWith('Check: ')), false);
  assert.deepEqual(lines('contact').slice(0, 3), ['Byte 3, bit 3: Online CVM captured', 'Byte 4, bit 8: Transaction exceeds floor limit', 'Byte 5, bit 3: CA ECC key missing']);
  assert.equal(lines('contact').some((l) => l.startsWith('Check: An XDA failure is reported')), true);
  assert.equal(lines('kernel2').includes('Byte 3, bit 3: Online PIN entered'), true);
  assert.equal(lines('kernel2').includes('Byte 5, bit 3: Relay resistance time limits exceeded'), true);
  // The two-bit status of Kernel 2 is named as two bits.
  const status = parseTlv(hexToBytes('95050000000002')).nodes[0];
  assert.equal(tlvView(status, { profile: 'kernel2' }).notes.some((l) => /^Byte 5, bits 2–1: /.test(l)), true);
  // With no choice made, the description is the one the decoder has always given.
  assert.deepEqual(describeTag(tvr), describeTag(tvr, { profile: 'any' }));
  assert.equal('remarks' in describeTag(tvr), false);
  // An action code has the layout of a TVR but describes no transaction.
  const iac = parseTlv(hexToBytes('9F0D050000048004')).nodes[0];
  assert.equal('remarks' in describeTag(iac, { profile: 'contact' }), false);
  assert.equal(describeTag(iac, { profile: 'contact' }).bits.some((b) => b.label === 'CA ECC key missing'), true);
  assert.equal(tlv('95050000048004', false, 'kernel2').report.json.tvrReadAs, TVR_READINGS.kernel2);
});

test('the rows of the SWIFT MT parser follow the message: header blocks, the fields, then the trailer', () => {
  const mt = parseMt(MT103);
  const report = mtReport([mt]);
  const blocks = report.table.rows.map((row) => row.block);
  assert.deepEqual(blocks, [...blocks].sort((a, b) => a - b));
  assert.deepEqual(report.table.rows.filter((row) => row.block === 4).map((row) => row.tag), mt.fields.map((f) => f.tag));
  const payer = report.table.rows.find((row) => row.tag === '50K');
  assert.match(payer.content, /^\/NL91ABNA0417164300\nEXAMPLE TRADING B\.V\./);
  assert.match(payer.meaning, /^Account: NL91ABNA0417164300; /);
  assert.equal(report.table.rows.some((row) => row.block === 1 && row.field === 'Sender BIC' && row.content === 'EXMPNL20'), true);
  assert.equal(report.json.messages[0].type, 'MT103');
  assert.equal(report.json.messages[0].fields.find((f) => f.tag === '50K').meaning.Account, 'NL91ABNA0417164300');
  // Two messages are numbered.
  assert.deepEqual([...new Set(mtReport([mt, mt]).table.rows.map((row) => row.message))], [1, 2]);
});

test('the rows of the ISO 20022 viewer give each value with its path, and number elements of one name', () => {
  const root = parseXml(CAMT053);
  const report = xmlReport(root, { message: identifyMessage(root), header: groupHeaderSummary(root), transfers: creditTransferSummaries(root) });
  const paths = report.table.rows.map((row) => row.path);
  assert.equal(new Set(paths).size, paths.length, 'every path is its own');
  assert.equal(paths.includes('Document/BkToCstmrStmt/GrpHdr/MsgId'), true);
  assert.equal(paths.some((p) => p.startsWith('Document/BkToCstmrStmt/Stmt/Ntry[2]/')), true);
  assert.equal(paths.some((p) => /\/Ntry\//.test(p)), false, 'an entry among several is numbered');
  const amount = report.table.rows.find((row) => row.path === 'Document/BkToCstmrStmt/Stmt/Ntry[1]/Amt');
  assert.deepEqual([amount.value, amount.attributes], ['12500.00', 'Ccy=EUR']);
  assert.equal(report.json.message, 'camt.053.001.08');
  assert.equal(report.json.elements.length, report.table.rows.length);
  // A payment: the summaries of the page are in the file under their labels.
  const pay = parseXml(PACS008);
  const payReport = xmlReport(pay, { message: identifyMessage(pay), header: groupHeaderSummary(pay), transfers: creditTransferSummaries(pay) });
  assert.equal(payReport.json.creditTransfers.length, 1);
  assert.equal(payReport.json.creditTransfers[0].Debtor, 'Example Trading B.V. – Amsterdam, NL');
  assert.equal('notCorrectXml' in payReport.json, false);
  // XML that is not correct is marked in the file.
  const bad = parseXml('<Document>\n<Nm>Smith & Sons</Nm>\n</Document>');
  assert.ok(bad.faults.length > 0);
  assert.deepEqual(xmlReport(bad).json.notCorrectXml, bad.faults);
});

test('the rows of the IBAN validator give nothing but the fault for an IBAN that is not valid', () => {
  const results = [...IBANS, 'DE89 3704 0044 0532 0130 01', 'US12 3456 7890'].map(validateIban);
  const report = ibanReport(results);
  assert.deepEqual(report.table.rows.map((row) => row.result), ['Valid', 'Valid', 'Valid', 'Invalid', 'Invalid']);
  assert.deepEqual([report.table.rows[0].country, report.table.rows[0].code, report.table.rows[0].check, report.table.rows[0].bban], ['Netherlands', 'NL', '91', 'ABNA0417164300']);
  for (const row of report.table.rows.slice(3)) {
    assert.deepEqual([row.check, row.bban], ['', '']);
    assert.notEqual(row.problem, '');
  }
  assert.equal(report.json.results[0].electronicFormat, 'NL91ABNA0417164300');
  assert.equal('bban' in report.json.results[3], false);
  assert.ok(report.json.results[3].problems.length > 0);
});

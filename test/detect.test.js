import test from 'node:test';
import assert from 'node:assert/strict';
import { separatorsFor } from '../src/js/lib/csv.js';
import { formatOf, otherTool, TOOL_NAMES } from '../src/js/lib/detect.js';
import { tlvReport } from '../src/js/lib/report.js';
import { parseTlv, statusWordNote } from '../src/js/lib/tlv.js';
import { hexToBytes } from '../src/js/lib/hex.js';
import { CAMT053, IBANS, ISO8583_ASCII, ISO8583_BCD, ISO8583_EMV, MT103, MT940, PACS008, TLV_AUTH, TLV_FCI } from '../src/js/samples.js';
import { tools } from '../site.config.mjs';

const slugs = (text, here) => otherTool(text, here)?.tools.map((t) => t.slug) ?? null;

test('the names of the tools in a pointer are those of the site’s list of tools', () => {
  assert.deepEqual(TOOL_NAMES, Object.fromEntries(tools.map((t) => [t.slug, t.name])));
});

test('a text is named for what it is only by marks that are in it', () => {
  assert.deepEqual(formatOf(MT103), { what: 'a SWIFT MT message (MT103)', tools: ['swift-mt-parser'] });
  assert.deepEqual(formatOf(MT940), { what: 'a SWIFT statement message (MT940)', tools: ['mt940-to-csv', 'swift-mt-parser'] });
  assert.deepEqual(formatOf(CAMT053), { what: 'ISO 20022 XML of type camt.053.001.08', tools: ['camt053-to-csv', 'iso20022-xml-viewer'] });
  assert.deepEqual(formatOf(PACS008), { what: 'ISO 20022 XML of type pacs.008.001.08', tools: ['iso20022-xml-viewer'] });
  assert.deepEqual(formatOf(ISO8583_ASCII), { what: 'an ISO 8583 message of type 0200', tools: ['iso8583-parser', 'iso8583-compare'] });
  assert.deepEqual(formatOf(ISO8583_BCD), { what: 'an ISO 8583 message of type 0210', tools: ['iso8583-parser', 'iso8583-compare'] });
  assert.equal(formatOf(ISO8583_EMV).what, 'an ISO 8583 message of type 0100');
  assert.deepEqual(formatOf(TLV_AUTH), { what: 'EMV data: 25 data objects with known tags (BER-TLV)', tools: ['emv-tlv-decoder'] });
  assert.deepEqual(formatOf(TLV_FCI).tools, ['emv-tlv-decoder']);
  // Without a header a statement is known by its two balances, and another message by its field tags.
  assert.equal(formatOf(MT940.slice(MT940.indexOf(':20:'))).what, 'a SWIFT statement message');
  assert.equal(formatOf(MT103.slice(MT103.indexOf(':20:'))).what, 'a SWIFT MT message');
  assert.equal(formatOf(`\uFEFF  ${CAMT053}`).what, 'ISO 20022 XML of type camt.053.001.08');
});

test('a text that does not say what it is is not named', () => {
  for (const text of [
    '',
    '   ',
    'hello world',
    IBANS[0],
    IBANS.join('\n'),
    '<?xml version="1.0"?><note>no namespace of a payment message</note>',
    '<html><body>urn:iso:std:iso:20022 is named here, with no message type</body></html>',
    ':20: is the tag of a reference',
    // Hex that is no message, a message that breaks off, and data objects with a tag that is not known.
    'A1B2C3D4E5F6',
    '9000',
    ISO8583_BCD.replace(/\s+/g, '').slice(0, 80),
    'DF8129080000000000000000' + '9F2701',
    // Two data objects that read to the last byte, one of them under a tag that is not in the list.
    'DF7F0101' + '9F270180',
    // One data object alone proves little: two bytes of any hex read as one.
    '9A03261215',
  ]) {
    assert.equal(formatOf(text), null, text.slice(0, 40));
  }
});

test('a pointer names another tool, never the tool the visitor is on', () => {
  assert.deepEqual(otherTool(MT103, 'mt940-to-csv'), { what: 'a SWIFT MT message (MT103)', tools: [{ slug: 'swift-mt-parser', name: 'SWIFT MT parser' }] });
  assert.deepEqual(slugs(CAMT053, 'mt940-to-csv'), ['camt053-to-csv', 'iso20022-xml-viewer']);
  assert.deepEqual(slugs(MT940, 'camt053-to-csv'), ['mt940-to-csv', 'swift-mt-parser']);
  assert.deepEqual(slugs(PACS008, 'camt053-to-csv'), ['iso20022-xml-viewer']);
  assert.deepEqual(slugs(CAMT053, 'swift-mt-parser'), ['camt053-to-csv', 'iso20022-xml-viewer']);
  assert.deepEqual(slugs(MT103, 'iso20022-xml-viewer'), ['swift-mt-parser']);
  assert.deepEqual(slugs(MT103, 'iban-validator'), ['swift-mt-parser']);
  assert.deepEqual(slugs(TLV_AUTH, 'iso8583-parser'), ['emv-tlv-decoder']);
  // A single message is sent to the parser, not to the tool that needs two.
  assert.deepEqual(slugs(ISO8583_BCD, 'emv-tlv-decoder'), ['iso8583-parser']);
  assert.deepEqual(slugs(ISO8583_ASCII, 'swift-mt-parser'), ['iso8583-parser']);
  // A tool that reads the format gives no pointer: its own message says what is wrong.
  for (const [text, here] of [
    [MT940, 'mt940-to-csv'], [MT940, 'swift-mt-parser'], [MT103, 'swift-mt-parser'], [CAMT053, 'camt053-to-csv'], [CAMT053, 'iso20022-xml-viewer'],
    [PACS008, 'iso20022-xml-viewer'], [TLV_AUTH, 'emv-tlv-decoder'], [ISO8583_BCD, 'iso8583-parser'], [ISO8583_BCD, 'iso8583-compare'],
  ]) {
    assert.equal(otherTool(text, here), null, here);
  }
  assert.equal(otherTool('hello world', 'iban-validator'), null);
});

test('data that ends with 90 00 keeps its last data object, and a note names both readings', () => {
  const data = TLV_AUTH.replace(/\s+/g, '');
  const read = (hex) => parseTlv(hexToBytes(hex));
  const plain = read(data);
  assert.equal(statusWordNote(plain.nodes, plain.error), null);
  const withWord = read(`${data}9000`);
  assert.equal(withWord.error, null);
  // Nothing is taken out of the result: the two bytes are still there as tag 90 with no value.
  assert.equal(withWord.nodes.length, plain.nodes.length + 1);
  assert.deepEqual([withWord.nodes.at(-1).tag, withWord.nodes.at(-1).length], ['90', 0]);
  const note = statusWordNote(withWord.nodes, withWord.error);
  assert.match(note, /^The data ends with 90 00, which is read here as tag 90 with no value\./);
  assert.match(note, /SW1 SW2 = 90 00/);
  // The note goes into a saved file with the data objects.
  const json = tlvReport([], { bytes: 188, notes: [note] }).json;
  assert.deepEqual(json.notes, [note]);
  assert.equal('notes' in tlvReport([], { bytes: 186 }).json, false);
  // No note where the bytes say something else: a certificate with a value, 90 00 alone, 90 00 at the start.
  for (const hex of [`${data}9002ABCD`, '9000', `9000${data}`]) {
    const r = read(hex);
    assert.equal(r.error, null, hex.slice(0, 12));
    assert.equal(statusWordNote(r.nodes, r.error), null, hex.slice(-12));
  }
  // Data that breaks off: the error is what is said, and nothing is added to it.
  const cut = read(`${data}9F2608AA9000`);
  assert.ok(cut.error);
  assert.equal(statusWordNote(cut.nodes, cut.error), null);
  // The amount 90.00 ends with the same two bytes inside its value: one data object, and no note.
  const amount = read('9F0206000000009000');
  assert.deepEqual([amount.error, amount.nodes.length, amount.nodes[0].tag, amount.nodes[0].length], [null, 1, '9F02', 6]);
  assert.equal(statusWordNote(amount.nodes, amount.error), null);
  // The same amount followed by 90 00: both are kept, and the note names the two readings.
  const amountAndWord = read('9F02060000000090009000');
  assert.deepEqual(amountAndWord.nodes.map((n) => [n.tag, n.length]), [['9F02', 6], ['90', 0]]);
  assert.match(statusWordNote(amountAndWord.nodes, amountAndWord.error), /^The data ends with 90 00, which is read here as tag 90 with no value\..* says nothing about how the payment ended\.$/);
  // 90 00 was read, and what follows it breaks off: the data does not end with it.
  const after = read(`${data}90009F2608AA`);
  assert.ok(after.error);
  assert.deepEqual([after.nodes.at(-1).tag, after.nodes.at(-1).length], ['90', 0]);
  assert.equal(statusWordNote(after.nodes, after.error), null);
});

test('the separators of a CSV file start from the way a language writes its numbers', () => {
  assert.deepEqual(separatorsFor('en-US'), { delimiter: ',', decimal: '.' });
  assert.deepEqual(separatorsFor('en-GB'), { delimiter: ',', decimal: '.' });
  assert.deepEqual(separatorsFor('ja-JP'), { delimiter: ',', decimal: '.' });
  for (const language of ['de-DE', 'fr-FR', 'nl-NL', 'ru-RU', 'es-ES', 'it-IT', 'pl-PL', 'ka-GE']) {
    assert.deepEqual(separatorsFor(language), { delimiter: ';', decimal: ',' }, language);
  }
  // Swiss German writes 1.5 with a dot, and a spreadsheet set to it still parts columns with a semicolon.
  assert.deepEqual(separatorsFor('de-CH'), { delimiter: ';', decimal: '.' });
  // What is no language tag leaves the separators as they are for English.
  for (const language of [undefined, '', 'not a language', 'xx-!!']) {
    assert.deepEqual(separatorsFor(language), { delimiter: ',', decimal: '.' }, String(language));
  }
});

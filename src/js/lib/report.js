// What a tool shows, as plain rows and objects. The page is drawn from these, and so is every copy
// and every saved file, so a file never holds more than the page shows: with card data masked, what
// leaves the page is masked in the same places.
import { maskField, maskNumbersIn, maskTag } from './card-mask.js';
import { describeTag, TVR_PROFILES } from './emv-tags.js';
import { elementName } from './iso20022.js';

const SITE = 'payfiletools.com';
const stamp = (tool) => `${tool} (${SITE})`;
const bitWord = (bit) => (typeof bit === 'number' ? `bit ${bit}` : `bits ${bit}`);

/** What a card tool says about a result in which card data is masked. */
export const MASKED_NOTE =
  'Masking is partial. A card number keeps its first six and last four digits, and track data beyond the expiry date and service code, cardholder names and PIN data are hidden. Fields and data objects whose content only a network or an issuer defines are shown as they are and can still hold sensitive data, so check the whole result before you share it.';

/** How a TVR is read: 'any' when its origin is not known, or one of TVR_PROFILES. */
export const TVR_READINGS = { any: 'Origin not known: both readings', ...TVR_PROFILES };

/**
 * One EMV data object as the page shows it.
 * options.hide is null, or { pans } while card data is masked: the card numbers that the input states.
 * options.profile says how a TVR is read (a key of TVR_READINGS).
 * Returns { tag, name, length, constructed, value, notes, children, childError }.
 */
export function tlvView(node, options = {}) {
  const { hide = null, profile = 'any' } = options;
  const info = describeTag(node, { profile });
  const masked = hide ? maskTag(node) : null;
  const seen = (text) => (hide ? maskNumbersIn(text, hide.pans) : text);
  const notes = [];
  if (masked) {
    notes.push(...masked.lines);
  } else {
    if (info.text) notes.push(seen(info.text));
    if (info.lines) notes.push(...info.lines.map(seen));
    if (info.bits) notes.push(...info.bits.map((b) => `Byte ${b.byte}, ${bitWord(b.bit)}: ${b.label}`));
    if (info.remarks) notes.push(...info.remarks.map((text) => `Check: ${text}`));
  }
  return {
    tag: node.tag,
    name: info.name ?? (node.constructed ? 'Template' : 'Unknown data object'),
    length: node.length,
    constructed: Boolean(node.constructed),
    value: node.constructed ? '' : masked ? masked.hex : seen(node.valueHex),
    notes,
    children: (node.children ?? []).map((child) => tlvView(child, options)),
    childError: node.childError ? `Inside this template, at offset ${node.childError.offset}: ${node.childError.message}` : '',
  };
}

/** The data objects of a tree in reading order, each with the templates it lies in. */
function tlvRows(views, inside = [], extra = {}) {
  return views.flatMap((v) => [
    { ...extra, tag: v.tag, inside: inside.join(' / '), name: v.name, length: v.length, value: v.value, meaning: [...v.notes, v.childError].filter(Boolean).join('; ') },
    ...tlvRows(v.children, [...inside, v.tag], extra),
  ]);
}

const tlvJson = (v) => ({
  tag: v.tag,
  name: v.name,
  length: v.length,
  ...(v.constructed ? {} : { value: v.value }),
  ...(v.notes.length ? { meaning: v.notes } : {}),
  ...(v.childError ? { error: v.childError } : {}),
  ...(v.children.length ? { children: v.children.map(tlvJson) } : {}),
});

/** The result of the EMV TLV decoder. views are the top-level data objects from tlvView(). */
export function tlvReport(views, { bytes, error = null, masked = false, profile = 'any', notes = [] } = {}) {
  return {
    table: {
      columns: [
        { key: 'tag', label: 'Tag' },
        { key: 'inside', label: 'Inside' },
        { key: 'name', label: 'Name' },
        { key: 'length', label: 'Length' },
        { key: 'value', label: 'Value' },
        { key: 'meaning', label: 'Meaning' },
      ],
      rows: tlvRows(views),
    },
    json: {
      tool: stamp('EMV TLV decoder'),
      ...(masked ? { masked: true, note: MASKED_NOTE } : {}),
      bytes,
      tvrReadAs: TVR_READINGS[profile],
      ...(error ? { error: `Stopped at byte offset ${error.offset}: ${error.message}` } : {}),
      ...(notes.length ? { notes } : {}),
      dataObjects: views.map(tlvJson),
    },
  };
}

const TYPE_LABEL = { n: 'numeric', an: 'text', ans: 'text', z: 'track', b: 'binary', xn: 'signed amount' };

/**
 * The fields of a parsed ISO 8583 message as the page shows them. options as for tlvView().
 * Returns [{ num, name, format, value, note, emv, emvError }], where emv is null or the data objects of field 55.
 */
export function iso8583View(r, options = {}) {
  const { hide = null } = options;
  return r.fields.map((f) => {
    let value = f.value;
    if (hide) {
      // The chip data is listed one data object at a time, each masked by its own rule. The bytes in
      // one piece would show the cardholder name and the track data again.
      value = f.tlv ? `${f.value.length / 2} bytes, listed below one data object at a time` : (maskField(f.num, f.value) ?? maskNumbersIn(f.value, hide.pans));
    }
    return {
      num: f.num,
      name: f.name,
      format: `${TYPE_LABEL[f.type]}, ${f.variable ? 'variable length' : 'fixed length'} ${f.length}`,
      value,
      note: f.note ?? '',
      emv: f.tlv ? f.tlv.nodes.map((node) => tlvView(node, options)) : null,
      emvError: f.tlv?.error ? `EMV data is incomplete at offset ${f.tlv.error.offset}: ${f.tlv.error.message}` : '',
    };
  });
}

const fieldNo = (num) => String(num).padStart(3, '0');

/** The result of the ISO 8583 parser. r is what parseIso8583() returned and views come from iso8583View(). */
export function iso8583Report(r, views, { encoding, masked = false, profile = 'any' } = {}) {
  const rows = views.flatMap((f) => [
    { field: fieldNo(f.num), tag: '', inside: '', name: f.name, format: f.format, value: f.value, meaning: [f.note, f.emvError].filter(Boolean).join('; ') },
    ...(f.emv ? tlvRows(f.emv, [], { field: fieldNo(f.num), format: '' }) : []),
  ]);
  return {
    table: {
      columns: [
        { key: 'field', label: 'Field' },
        { key: 'tag', label: 'EMV tag' },
        { key: 'inside', label: 'Inside' },
        { key: 'name', label: 'Name' },
        { key: 'format', label: 'Format' },
        { key: 'value', label: 'Value' },
        { key: 'meaning', label: 'Meaning' },
      ],
      rows,
    },
    json: {
      tool: stamp('ISO 8583 parser'),
      ...(masked ? { masked: true, note: MASKED_NOTE } : {}),
      messageType: r.mti ?? null,
      ...(r.mtiInfo ? { messageTypeMeaning: r.mtiInfo } : {}),
      encoding,
      ...(r.headerHex ? { headerSkipped: r.headerHex } : {}),
      bitmap: r.bitmapHex ?? null,
      lengthBytes: r.byteLength ?? null,
      ...(r.error ? { error: r.error } : {}),
      ...(!r.error && r.trailing > 0 ? { bytesLeftOver: r.trailing } : {}),
      ...(views.some((f) => f.emv) ? { tvrReadAs: TVR_READINGS[profile] } : {}),
      fields: views.map((f) => ({
        field: f.num,
        name: f.name,
        format: f.format,
        value: f.value,
        ...(f.note ? { meaning: f.note } : {}),
        ...(f.emv ? { emv: f.emv.map(tlvJson) } : {}),
        ...(f.emvError ? { emvError: f.emvError } : {}),
      })),
    },
  };
}

const pairs = (rows) => rows.map(([label, value]) => `${label}: ${value}`).join('; ');

/** The result of the SWIFT MT parser. messages are what parseMt() returned, one per message. */
export function mtReport(messages) {
  const rows = messages.flatMap((mt, i) => [
    ...mt.blocks.flatMap((b) => (b.rows ?? []).map(([label, value]) => ({ message: i + 1, block: b.id, tag: '', field: label, content: String(value), meaning: '' }))),
    ...mt.fields.map((f) => ({ message: i + 1, block: 4, tag: f.tag, field: f.name, content: f.value, meaning: f.decoded ? pairs(f.decoded) : '' })),
  ]);
  // Rows in the order of the message: blocks 1 to 3, the text block, then block 5.
  rows.sort((a, b) => a.message - b.message || a.block - b.block);
  return {
    table: {
      columns: [
        { key: 'message', label: 'Message' },
        { key: 'block', label: 'Block' },
        { key: 'tag', label: 'Tag' },
        { key: 'field', label: 'Field' },
        { key: 'content', label: 'Content' },
        { key: 'meaning', label: 'Meaning' },
      ],
      rows,
    },
    json: {
      tool: stamp('SWIFT MT parser'),
      messages: messages.map((mt) => ({
        type: mt.mt ? `MT${mt.mt}` : null,
        ...(mt.title ? { title: mt.title } : {}),
        ...(mt.guessed ? { typeRecognisedFromTheFields: true } : {}),
        ...(mt.warnings.length ? { warnings: mt.warnings } : {}),
        blocks: mt.blocks.filter((b) => b.rows?.length).map((b) => ({ block: b.id, name: b.name, content: Object.fromEntries(b.rows.map(([label, value]) => [label, String(value)])) })),
        fields: mt.fields.map((f) => ({ tag: f.tag, name: f.name, content: f.value, ...(f.decoded ? { meaning: Object.fromEntries(f.decoded.map(([label, value]) => [label, String(value)])) } : {}) })),
      })),
    },
  };
}

const shownAttrs = (node) => Object.entries(node.attrs).filter(([k]) => k !== 'xmlns' && !k.startsWith('xmlns:') && !k.startsWith('xsi:'));

/** Every element of an XML tree that holds a value or an attribute, with the path that leads to it. */
function xmlRows(node, path, out) {
  const attrs = shownAttrs(node);
  const value = node.children.length === 0 ? node.text.trim() : '';
  if (value !== '' || attrs.length > 0) {
    out.push({ path, element: elementName(node.local) ?? '', value, attributes: attrs.map(([k, v]) => `${k}=${v}`).join('; ') });
  }
  // A number in brackets tells apart elements of one name under one parent: Ntry[2] is the second entry.
  const total = {};
  for (const child of node.children) total[child.local] = (total[child.local] ?? 0) + 1;
  const seen = {};
  for (const child of node.children) {
    seen[child.local] = (seen[child.local] ?? 0) + 1;
    xmlRows(child, `${path}/${child.local}${total[child.local] > 1 ? `[${seen[child.local]}]` : ''}`, out);
  }
  return out;
}

/** The result of the ISO 20022 viewer. root is what parseXml() returned. */
export function xmlReport(root, { message = {}, header = [], transfers = [] } = {}) {
  const rows = xmlRows(root, root.local, []);
  return {
    table: {
      columns: [
        { key: 'path', label: 'Path' },
        { key: 'element', label: 'Element' },
        { key: 'value', label: 'Value' },
        { key: 'attributes', label: 'Attributes' },
      ],
      rows,
    },
    json: {
      tool: stamp('ISO 20022 XML viewer'),
      message: message.id ?? null,
      ...(message.title ? { type: message.title } : {}),
      ...(root.faults?.length ? { notCorrectXml: root.faults } : {}),
      ...(header.length ? { groupHeader: Object.fromEntries(header.map(([label, value]) => [label, String(value)])) } : {}),
      ...(transfers.length ? { creditTransfers: transfers.map((t) => Object.fromEntries(t.rows.map(([label, value]) => [label, String(value)]))) } : {}),
      elements: rows.map((row) => ({ path: row.path, ...(row.element ? { element: row.element } : {}), ...(row.value !== '' ? { value: row.value } : {}), ...(row.attributes ? { attributes: row.attributes } : {}) })),
    },
  };
}

/** The result of the IBAN validator. results are what validateIban() returned, one per IBAN. */
export function ibanReport(results) {
  const rows = results.map((r) => ({
    iban: r.formatted,
    result: r.valid ? 'Valid' : 'Invalid',
    country: r.country?.name ?? '',
    code: r.country?.code ?? '',
    check: r.valid ? r.checkDigits : '',
    bban: r.valid ? r.bban : '',
    problem: r.errors.join(' '),
  }));
  return {
    table: {
      columns: [
        { key: 'iban', label: 'IBAN' },
        { key: 'result', label: 'Result' },
        { key: 'country', label: 'Country' },
        { key: 'code', label: 'Country code' },
        { key: 'check', label: 'Check digits' },
        { key: 'bban', label: 'BBAN' },
        { key: 'problem', label: 'Problem' },
      ],
      rows,
    },
    json: {
      tool: stamp('IBAN validator'),
      results: results.map((r) => ({
        iban: r.formatted,
        valid: r.valid,
        ...(r.country ? { country: r.country.name, countryCode: r.country.code } : {}),
        ...(r.valid ? { checkDigits: r.checkDigits, bban: r.bban, electronicFormat: r.iban } : { problems: r.errors }),
      })),
    },
  };
}

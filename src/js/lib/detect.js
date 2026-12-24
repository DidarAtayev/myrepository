// Tells which tool of this site a pasted text belongs to, from marks that are in the text itself:
// a namespace, field tags, a message that reads whole. It is used to point a visitor to another tool
// when the tool on the page cannot read what was pasted. No result is built from it.
import { tagName } from './emv-tags.js';
import { hexToBytes, readHexDump } from './hex.js';
import { isWholeMessage, parseIso8583 } from './iso8583.js';
import { parseTlv } from './tlv.js';

// The names are those of the site's list of tools; a test holds the two lists together.
export const TOOL_NAMES = {
  'mt940-to-csv': 'MT940 to CSV converter',
  'camt053-to-csv': 'camt.053 to CSV converter',
  'swift-mt-parser': 'SWIFT MT parser',
  'iso20022-xml-viewer': 'ISO 20022 XML viewer',
  'iban-validator': 'IBAN validator',
  'emv-tlv-decoder': 'EMV TLV decoder',
  'iso8583-parser': 'ISO 8583 parser',
  'iso8583-compare': 'ISO 8583 message compare',
};

const STATEMENT_TYPES = ['940', '942', '950'];

/** Every data object of a TLV tree, templates and what is in them. */
function everyNode(nodes, out = []) {
  for (const node of nodes) {
    out.push(node);
    if (node.children) everyNode(node.children, out);
  }
  return out;
}

/**
 * What a text is, when it says so itself: { what, tools }, or null.
 * `what` completes the sentence "This text is …", and `tools` are the tools that read it, the most
 * fitting one first. A text that carries none of the marks below is not named: null is no verdict.
 */
export function formatOf(input) {
  const text = String(input).replace(/^\uFEFF/, '').trim();
  if (text === '') return null;

  // ISO 20022: XML that names its message in the namespace.
  if (text.startsWith('<')) {
    const id = /urn:iso:std:iso:20022:tech:xsd:([a-z]{4}\.\d{3}\.\d{3}\.\d{2})/.exec(text)?.[1];
    if (!id) return null;
    const statement = /^camt\.05[234]\./.test(id);
    return { what: `ISO 20022 XML of type ${id}`, tools: statement ? ['camt053-to-csv', 'iso20022-xml-viewer'] : ['iso20022-xml-viewer'] };
  }

  // SWIFT MT: a basic header block, or lines that start with field tags.
  const tags = text.match(/^:\d{2}[A-Z]?:/gm) ?? [];
  if (/\{1:F\d{2}[A-Z0-9]{12}/.test(text) || tags.length >= 2) {
    const type = /\{2:[IO](\d{3})/.exec(text)?.[1];
    // Without a header, a statement is known by its balances: an opening and a closing one.
    const statement = type ? STATEMENT_TYPES.includes(type) : tags.some((t) => /^:60[FM]:$/.test(t)) && tags.some((t) => /^:62[FM]:$/.test(t));
    const named = type ? ` (MT${type})` : '';
    return statement
      ? { what: `a SWIFT statement message${named}`, tools: ['mt940-to-csv', 'swift-mt-parser'] }
      : { what: `a SWIFT MT message${named}`, tools: ['swift-mt-parser'] };
  }

  // ISO 8583: a message that reads from its first byte to its last.
  try {
    const message = parseIso8583(text);
    if (isWholeMessage(message)) return { what: `an ISO 8583 message of type ${message.mti}`, tools: ['iso8583-parser', 'iso8583-compare'] };
  } catch {
    // Not a message; it may still be something else.
  }

  // EMV data: hex that reads as data objects to its last byte, every tag of them a known one.
  try {
    const bytes = readHexDump(text)?.bytes ?? hexToBytes(text);
    const { nodes, error } = parseTlv(bytes);
    const all = everyNode(nodes);
    if (!error && all.length >= 2 && all.every((node) => tagName(node.tag) !== null)) {
      return { what: `EMV data: ${all.length} data objects with known tags (BER-TLV)`, tools: ['emv-tlv-decoder'] };
    }
  } catch {
    // Not hex.
  }
  return null;
}

/**
 * Where to take a text that the tool `here` could not read: { what, tools: [{ slug, name }] }, or
 * null when the text is not named or `here` is itself a tool for it.
 */
export function otherTool(input, here) {
  const format = formatOf(input);
  if (!format || format.tools.includes(here)) return null;
  // A second message is needed for a comparison, so that tool is not where a single text is sent.
  const tools = format.tools.filter((slug) => slug !== 'iso8583-compare');
  return { what: format.what, tools: tools.map((slug) => ({ slug, name: TOOL_NAMES[slug] })) };
}

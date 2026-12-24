// BER-TLV parser as used by EMV (ISO/IEC 8825-1 basic encoding, EMV Book 3 Annex B).
import { bytesToHex } from './hex.js';

const CLASS_NAMES = ['universal', 'application', 'context-specific', 'private'];

/**
 * Parses a byte array into a list of TLV nodes.
 * Node: { tag, tagClass, constructed, length, value (Uint8Array), valueHex, offset, children? }
 * Parsing never throws: on malformed data it returns what was decoded plus an `error`
 * describing where it stopped, because a partial decode is what you want when debugging.
 */
export function parseTlv(bytes, baseOffset = 0, depth = 0) {
  const nodes = [];
  let pos = 0;
  let error = null;

  while (pos < bytes.length) {
    // EMV allows 00 (and in practice FF) padding between data objects.
    if (bytes[pos] === 0x00 || bytes[pos] === 0xff) {
      pos++;
      continue;
    }
    const start = pos;

    // Tag: low five bits all set means more tag bytes follow.
    let tagEnd = pos + 1;
    if ((bytes[pos] & 0x1f) === 0x1f) {
      while (tagEnd < bytes.length && (bytes[tagEnd] & 0x80) === 0x80) tagEnd++;
      tagEnd++;
      if (tagEnd > bytes.length) {
        error = { offset: baseOffset + start, message: 'Tag is cut off at the end of the data.' };
        break;
      }
    }
    const tagBytes = bytes.subarray(pos, tagEnd);
    pos = tagEnd;

    if (pos >= bytes.length) {
      error = {
        offset: baseOffset + start,
        message: `Tag ${bytesToHex(tagBytes)} has no length byte.`,
      };
      break;
    }

    // Length: short form (< 0x80) or long form (0x81..0x84 followed by that many bytes).
    let length = bytes[pos++];
    if (length === 0x80) {
      error = {
        offset: baseOffset + start,
        message: `Tag ${bytesToHex(tagBytes)} uses indefinite length, which EMV does not allow.`,
      };
      break;
    }
    if (length > 0x80) {
      const n = length & 0x7f;
      if (n > 4 || pos + n > bytes.length) {
        error = {
          offset: baseOffset + start,
          message: `Tag ${bytesToHex(tagBytes)} has an invalid length field.`,
        };
        break;
      }
      length = 0;
      for (let i = 0; i < n; i++) length = length * 256 + bytes[pos++];
    }

    if (pos + length > bytes.length) {
      error = {
        offset: baseOffset + start,
        message: `Tag ${bytesToHex(tagBytes)} declares ${length} bytes but only ${bytes.length - pos} remain.`,
      };
      break;
    }

    const value = bytes.subarray(pos, pos + length);
    const node = {
      tag: bytesToHex(tagBytes),
      tagClass: CLASS_NAMES[tagBytes[0] >> 6],
      constructed: (tagBytes[0] & 0x20) === 0x20,
      length,
      value,
      valueHex: bytesToHex(value),
      offset: baseOffset + start,
    };

    if (node.constructed && depth < 16) {
      const inner = parseTlv(value, baseOffset + pos, depth + 1);
      node.children = inner.nodes;
      if (inner.error) node.childError = inner.error;
    }

    nodes.push(node);
    pos += length;
  }

  return { nodes, error };
}

/** Flattens a TLV tree to primitive nodes in document order. */
export function flattenTlv(nodes, out = []) {
  for (const n of nodes) {
    out.push(n);
    if (n.children) flattenTlv(n.children, out);
  }
  return out;
}

/**
 * A note for data that ends with the bytes 90 00, read as tag 90 with no value; otherwise null.
 * A card's answer copied from a trace ends with its status word, SW1 SW2, and 90 00 is the word for a
 * command that was carried out. Whether these two bytes are that word cannot be told from the bytes
 * themselves, so the data object stays in the result and the note names both readings.
 */
export function statusWordNote(nodes, error) {
  const last = nodes.at(-1);
  if (error || nodes.length < 2 || last.tag !== '90' || last.length !== 0) return null;
  return 'The data ends with 90 00, which is read here as tag 90 with no value. If you copied a card’s answer together with its status word, these two bytes are that word (SW1 SW2 = 90 00: the card carried out the command) and not a data object. Leave them out, and the rest reads the same. The status word says nothing about how the payment ended.';
}

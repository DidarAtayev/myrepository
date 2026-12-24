// Sets two parsed ISO 8583 messages side by side.
import { cardNumbers, maskField, maskNumbersIn } from './card-mask.js';
import { MASKED_NOTE, tlvView } from './report.js';
import { flattenTlv } from './tlv.js';

const WORD = { same: 'Same', differs: 'Different', onlyA: 'Only in A', onlyB: 'Only in B' };

/** The words for a result, as the page and a saved file give it. */
export function resultWord(row) {
  return row.hiddenDifference ? 'Different, in the part that is hidden' : WORD[row.status];
}

const status = (a, b) => (a === null ? 'onlyB' : b === null ? 'onlyA' : a === b ? 'same' : 'differs');

/** The data objects of a field 55 that hold a value, each with a key that tells apart a tag that comes twice. */
function chipObjects(field, hide) {
  if (!field?.tlv) return [];
  const seen = {};
  return flattenTlv(field.tlv.nodes)
    .filter((node) => !node.constructed)
    .map((node) => {
      seen[node.tag] = (seen[node.tag] ?? 0) + 1;
      const view = tlvView(node, { hide });
      return { key: `${node.tag}#${seen[node.tag]}`, tag: node.tag, name: view.name, raw: node.valueHex, shown: view.value };
    });
}

/**
 * Compares two messages field by field, and the chip data of field 55 one data object at a time.
 * a and b are what parseIso8583() returned. Each is read by itself, so the same digits count as the
 * same value whether a message carries them as text or packed. With options.mask the values are shown
 * masked, but compared as they are: a row can then differ where nothing on it shows a difference, and
 * says so.
 * Returns { rows, counts, pans }. A row is { field, tag, name, a, b, noteA, noteB, status,
 * hiddenDifference }: field is 'MTI' or a three-digit field number, tag is '' or the tag of a data
 * object in field 55, a and b are the values as shown (null where a message does not have the row),
 * and status is 'same', 'differs', 'onlyA' or 'onlyB'. counts adds up the rows of fields, not of
 * data objects: { same, differs, onlyA, onlyB }.
 */
export function compareIso8583(a, b, { mask = false } = {}) {
  const nodesOf = (r) => r.fields.flatMap((f) => (f.tlv ? flattenTlv(f.tlv.nodes) : []));
  // A card number that one message states is masked in the other as well, wherever it stands there.
  const pans = [...new Set([...cardNumbers({ fields: a.fields, nodes: nodesOf(a) }), ...cardNumbers({ fields: b.fields, nodes: nodesOf(b) })])];
  const hide = mask ? { pans } : null;
  const shown = (f) => {
    if (!f) return null;
    if (!hide) return f.value;
    return f.tlv ? `${f.value.length / 2} bytes, listed below one data object at a time` : (maskField(f.num, f.value) ?? maskNumbersIn(f.value, hide.pans));
  };
  const row = (base, rawA, rawB, shownA, shownB) => {
    const s = status(rawA, rawB);
    return { ...base, a: shownA, b: shownB, status: s, hiddenDifference: s === 'differs' && shownA === shownB };
  };

  const rows = [];
  const counts = { same: 0, differs: 0, onlyA: 0, onlyB: 0 };
  if (a.mti || b.mti) {
    rows.push(row({ field: 'MTI', tag: '', name: 'Message type', noteA: a.mtiInfo ?? '', noteB: b.mtiInfo ?? '' }, a.mti ?? null, b.mti ?? null, a.mti ?? null, b.mti ?? null));
  }
  const byNum = (r) => new Map(r.fields.map((f) => [f.num, f]));
  const fa = byNum(a);
  const fb = byNum(b);
  for (const num of [...new Set([...fa.keys(), ...fb.keys()])].sort((x, y) => x - y)) {
    const x = fa.get(num);
    const y = fb.get(num);
    const fieldRow = row({ field: String(num).padStart(3, '0'), tag: '', name: (x ?? y).name, noteA: x?.note ?? '', noteB: y?.note ?? '' }, x?.value ?? null, y?.value ?? null, shown(x), shown(y));
    rows.push(fieldRow);
    counts[fieldRow.status]++;
    // Chip data: one row for each data object, in the order of message A, then what only B has.
    const ca = chipObjects(x, hide);
    const cb = chipObjects(y, hide);
    if (ca.length === 0 && cb.length === 0) continue;
    const inB = new Map(cb.map((o) => [o.key, o]));
    const inA = new Set(ca.map((o) => o.key));
    for (const o of [...ca, ...cb.filter((p) => !inA.has(p.key))]) {
      const left = inA.has(o.key) ? o : null;
      const right = inB.get(o.key) ?? null;
      rows.push(row({ field: fieldRow.field, tag: o.tag, name: o.name, noteA: '', noteB: '' }, left?.raw ?? null, right?.raw ?? null, left?.shown ?? null, right?.shown ?? null));
    }
  }
  return { rows, counts, pans };
}

/** The comparison as rows and as an object to save: see lib/report.js. sides says how each message was read. */
export function compareReport(result, { a, b, masked = false } = {}) {
  const side = (r, how) => ({ messageType: r.mti ?? null, ...(r.mtiInfo ? { messageTypeMeaning: r.mtiInfo } : {}), readAs: how, ...(r.error ? { error: r.error } : {}) });
  const rows = result.rows.map((row) => ({ field: row.field, tag: row.tag, name: row.name, a: row.a ?? '', b: row.b ?? '', result: resultWord(row) }));
  return {
    table: {
      columns: [
        { key: 'field', label: 'Field' },
        { key: 'tag', label: 'EMV tag' },
        { key: 'name', label: 'Name' },
        { key: 'a', label: 'Message A' },
        { key: 'b', label: 'Message B' },
        { key: 'result', label: 'Result' },
      ],
      rows,
    },
    json: {
      tool: 'ISO 8583 message compare (payfiletools.com)',
      ...(masked ? { masked: true, note: MASKED_NOTE } : {}),
      messageA: side(a.result, a.how),
      messageB: side(b.result, b.how),
      fields: { same: result.counts.same, different: result.counts.differs, onlyInA: result.counts.onlyA, onlyInB: result.counts.onlyB },
      rows: result.rows.map((row) => ({
        field: row.field,
        ...(row.tag ? { emvTag: row.tag } : {}),
        name: row.name,
        ...(row.a !== null ? { messageA: row.a } : {}),
        ...(row.b !== null ? { messageB: row.b } : {}),
        result: resultWord(row),
      })),
    },
  };
}

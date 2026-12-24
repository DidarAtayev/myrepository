// Sets two parsed ISO 8583 messages side by side.
import { cardNumbers, maskField, maskNumbersIn } from './card-mask.js';
import { CURRENCIES } from './codes.js';
import { MASKED_NOTE, tlvView } from './report.js';
import { flattenTlv } from './tlv.js';

const WORD = { same: 'Same', differs: 'Different', onlyA: 'Only in A', onlyB: 'Only in B' };
// The fields shown first. 11, 37 and 41 are the ones that commonly tie a response to its request.
const KEY = ['MTI', '011', '037', '041', '004', '049', '039'];
const TIES = { '011': 'system trace audit number', '037': 'retrieval reference number', '041': 'terminal identification' };

const fieldNo = (num) => String(num).padStart(3, '0');
const listOf = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);
const fieldsWord = (nums) => `${nums.length === 1 ? 'field' : 'fields'} ${listOf(nums.map(String))}`;
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const lower = (text) => text.charAt(0).toLowerCase() + text.slice(1);

/** The words for a result, as the page and a saved file give it. */
export function resultWord(row) {
  if (row.status === 'unread') return `Not read in ${row.gapA === 'unread' && row.gapB === 'unread' ? 'A or B' : row.gapA === 'unread' ? 'A' : 'B'}`;
  return row.hiddenDifference ? 'Different, in the part that is hidden' : WORD[row.status];
}

/**
 * One row. left and right are { raw, shown } for a value that was read, 'absent' where the message
 * does not have the row, or 'unread' where it has it but the value could not be read. A value that
 * was not read is never a difference: there is nothing to compare.
 */
function rowOf(base, left, right) {
  const gapA = typeof left === 'string' ? left : '';
  const gapB = typeof right === 'string' ? right : '';
  let status;
  if (gapA === 'unread' || gapB === 'unread') status = 'unread';
  else if (gapA === 'absent') status = 'onlyB';
  else if (gapB === 'absent') status = 'onlyA';
  else status = left.raw === right.raw ? 'same' : 'differs';
  const a = gapA ? null : left.shown;
  const b = gapB ? null : right.shown;
  return { ...base, a, b, gapA, gapB, status, hiddenDifference: status === 'differs' && a === b, remark: '' };
}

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
 * Where the chip data of a field could not be read as EMV data: at its top level, inside a template,
 * or from its first byte. Returns [{ offset, message, inside? }] in the order of the bytes; inside is
 * the tag of the template that the reading stopped in.
 */
function chipFaults(field) {
  if (!field) return [];
  if (!field.tlv) return field.tlvError ? [field.tlvError] : [];
  const found = field.tlv.error ? [field.tlv.error] : [];
  const walk = (nodes) => {
    for (const node of nodes) {
      if (node.childError) found.push({ ...node.childError, inside: node.tag });
      if (node.children) walk(node.children);
    }
  };
  walk(field.tlv.nodes);
  return found.sort((x, y) => x.offset - y.offset);
}
const placeOf = (e) => `offset ${e.offset}${e.inside ? `, inside template ${e.inside}` : ''}: ${e.message}`;

/**
 * Says whether two message types are a request and its response: the same version and class, and a
 * function digit of 0 answered by 1, or of 2 (advice) answered by 3. Returns null, or which message
 * is which: { request: 'A' | 'B', response: 'A' | 'B' }.
 */
export function pairOf(mtiA, mtiB) {
  if (!/^\d{4}$/.test(mtiA ?? '') || !/^\d{4}$/.test(mtiB ?? '') || mtiA.slice(0, 2) !== mtiB.slice(0, 2)) return null;
  const [x, y] = [Number(mtiA[2]), Number(mtiB[2])];
  if ((x === 0 || x === 2) && y === x + 1) return { request: 'A', response: 'B' };
  if ((y === 0 || y === 2) && x === y + 1) return { request: 'B', response: 'A' };
  return null;
}

/** An amount of field 4 in the currency of field 49, or null when the number of decimals is not known. */
function money(digits, currency) {
  const known = CURRENCIES[currency];
  if (!known || !/^\d+$/.test(digits)) return null;
  const [code, decimals] = known;
  const text = BigInt(digits).toString().padStart(decimals + 1, '0');
  return `${code} ${decimals ? `${text.slice(0, -decimals)}.${text.slice(-decimals)}` : text}`;
}

/** What can be said about field 4 once field 49 is taken into account. Nothing is assumed about the decimals. */
function amountRemark(f4, f49, a, b) {
  if (!f4 || (f4.status !== 'same' && f4.status !== 'differs')) return '';
  const [x, y] = [a.get(4).value, b.get(4).value];
  if (!/^\d+$/.test(x) || !/^\d+$/.test(y)) return '';
  if (!f49 || (f49.status !== 'same' && f49.status !== 'differs')) {
    return f4.status === 'differs' ? 'Field 49 (currency) was not read in both messages, so the difference is not worked out as an amount.' : '';
  }
  const [cx, cy] = [a.get(49).value, b.get(49).value];
  if (cx !== cy) return `Field 49 differs (${cx} in A, ${cy} in B): the two amounts are in different currencies and are not compared as amounts.`;
  const [mx, my] = [money(x, cx), money(y, cy)];
  if (mx === null) return f4.status === 'differs' ? `The number of decimals of currency ${cx} is not known to this tool, so the difference is not worked out as an amount.` : '';
  if (f4.status === 'same') return `${mx} in both.`;
  const gap = BigInt(x) > BigInt(y) ? BigInt(x) - BigInt(y) : BigInt(y) - BigInt(x);
  return `${mx} in A, ${my} in B: field 4 differs by ${money(gap.toString(), cx)}.`;
}

/**
 * Compares two messages field by field, and the chip data of field 55 one data object at a time.
 * a and b are what parseIso8583() returned. Each is read by itself, so the same digits count as the
 * same value whether a message carries them as text or packed. With options.mask the values are shown
 * masked, but compared as they are: a row can then differ where nothing on it shows a difference, and
 * says so.
 *
 * Returns { rows, key, counts, complete, unread, chipErrors, partial, pair, notices, pans }.
 * A row is { field, tag, name, a, b, gapA, gapB, noteA, noteB, status, hiddenDifference, remark }:
 * field is 'MTI' or a three-digit field number, tag is '' or the tag of a data object in field 55,
 * a and b are the values as shown, or null with gapA or gapB saying why: 'absent' when the message
 * does not have the row, 'unread' when its bitmap lists the field but the message ended or went
 * wrong before the value. status is 'same', 'differs', 'onlyA', 'onlyB' or 'unread'.
 * key is the rows shown first. counts adds up the rows of fields, not of data objects.
 * complete says for each message whether it was read to its end with no byte left over, and unread
 * lists the fields that were not read. chipErrors lists, for each message, where chip data that is
 * compared one data object at a time could not be read: [{ field, offset, message, inside? }].
 * partial is true when anything was left unread.
 * pair is what pairOf() says of the two message types.
 * notices are [{ kind: 'warn' | 'info', text }]: what the reader has to know before trusting the rows.
 */
export function compareIso8583(a, b, { mask = false } = {}) {
  const nodesOf = (r) => r.fields.flatMap((f) => (f.tlv ? flattenTlv(f.tlv.nodes) : []));
  // A card number that one message states is masked in the other as well, wherever it stands there.
  const pans = [...new Set([...cardNumbers({ fields: a.fields, nodes: nodesOf(a) }), ...cardNumbers({ fields: b.fields, nodes: nodesOf(b) })])];
  const hide = mask ? { pans } : null;
  const shown = (f) => {
    if (!hide) return f.value;
    return f.tlv ? `${f.value.length / 2} bytes, listed below one data object at a time` : (maskField(f.num, f.value) ?? maskNumbersIn(f.value, hide.pans));
  };
  const read = { A: new Map(a.fields.map((f) => [f.num, f])), B: new Map(b.fields.map((f) => [f.num, f])) };
  // What the bitmap of each message lists. A message that broke off holds fewer fields than that.
  const listed = { A: new Set([...(a.present ?? []), ...read.A.keys()]), B: new Set([...(b.present ?? []), ...read.B.keys()]) };
  const cell = (side, num) => {
    const f = read[side].get(num);
    if (f) return { raw: f.value, shown: shown(f) };
    return listed[side].has(num) ? 'unread' : 'absent';
  };

  const rows = [];
  const counts = { same: 0, differs: 0, onlyA: 0, onlyB: 0, unread: 0 };
  // Where chip data could not be read as EMV data: [{ field, offset, message, inside? }] for each message.
  const chipErrors = { A: [], B: [] };
  const mtiCell = (r) => (r.mti ? { raw: r.mti, shown: r.mti } : 'unread');
  rows.push(rowOf({ field: 'MTI', tag: '', name: 'Message type', noteA: a.mtiInfo ?? '', noteB: b.mtiInfo ?? '' }, mtiCell(a), mtiCell(b)));

  for (const num of [...new Set([...listed.A, ...listed.B])].sort((x, y) => x - y)) {
    const x = read.A.get(num);
    const y = read.B.get(num);
    const [left, right] = [cell('A', num), cell('B', num)];
    const name = (x ?? y)?.name ?? `Field ${num}`;
    const fieldRow = rowOf({ field: fieldNo(num), tag: '', name, noteA: x?.note ?? '', noteB: y?.note ?? '' }, left, right);
    rows.push(fieldRow);
    counts[fieldRow.status]++;
    // Chip data: one row for each data object, in the order of message A, then what only B has.
    const ca = chipObjects(x, hide);
    const cb = chipObjects(y, hide);
    // With no data object on either side the field is compared as a whole, like any other.
    if (ca.length === 0 && cb.length === 0) continue;
    const faults = { A: chipFaults(x), B: chipFaults(y) };
    for (const side of ['A', 'B']) chipErrors[side].push(...faults[side].map((e) => ({ field: num, ...e })));
    // How long the field is on each side: selectRows() gives this in place of the whole field.
    fieldRow.bytes = { a: x ? x.value.length / 2 : null, b: y ? y.value.length / 2 : null };
    // A data object that is missing on one side is absent only if that side's chip data was read whole:
    // otherwise it may lie in the part that was not read, at the top level or inside a template.
    const gap = (side, cell) => (cell === 'absent' ? 'absent' : cell === 'unread' || faults[side].length > 0 ? 'unread' : 'absent');
    const [gapA, gapB] = [gap('A', left), gap('B', right)];
    const inB = new Map(cb.map((o) => [o.key, o]));
    const inA = new Set(ca.map((o) => o.key));
    const objects = [...ca, ...cb.filter((p) => !inA.has(p.key))].map((o) =>
      rowOf({ field: fieldRow.field, tag: o.tag, name: o.name, noteA: '', noteB: '' }, inA.has(o.key) ? o : gapA, inB.get(o.key) ?? gapB),
    );
    rows.push(...objects);
    // Masked, the field is shown as its size on both sides. Where a row below shows what is not the
    // same, the difference is not a hidden one.
    if (objects.some((row) => row.status !== 'same')) fieldRow.hiddenDifference = false;
  }

  const fieldRow = (field) => rows.find((row) => row.field === field && row.tag === '');
  const unread = {
    A: [...listed.A].filter((num) => !read.A.has(num)).sort((x, y) => x - y),
    B: [...listed.B].filter((num) => !read.B.has(num)).sort((x, y) => x - y),
  };
  const complete = { A: !a.error && a.trailing === 0, B: !b.error && b.trailing === 0 };
  const pair = pairOf(a.mti, b.mti);
  const notices = [];

  // A message that broke off, or that leaves bytes over, may have been read wrongly as a whole.
  // What is said then is where the reading stopped, and nothing about the pair.
  const settled = complete.A && complete.B;
  for (const [side, r] of [['A', a], ['B', b]]) {
    if (complete[side]) continue;
    const last = r.fields.at(-1);
    let text;
    if (unread[side].length > 0) {
      text = `Message ${side} ${last ? `was read up to field ${last.num}` : 'ended before its first field'}: ${fieldsWord(unread[side])} of message ${side} could not be read and ${unread[side].length === 1 ? 'is' : 'are'} not counted as a difference.`;
    } else if (r.error) {
      text = `Message ${side} was not read to the end.`;
    } else {
      text = `Message ${side} has ${r.trailing} byte${r.trailing === 1 ? '' : 's'} left over after its last field. It may have been read in the wrong encoding, or it carries a trailer.`;
    }
    notices.push({ kind: 'warn', text: `The comparison is partial. ${text} Nothing is concluded here about whether the two messages belong together.` });
  }

  // Chip data that could not be read in full: the data objects that were read are compared, and one
  // that is missing on that side is not called absent. This says nothing about what a network allows.
  for (const side of ['A', 'B']) {
    for (const field of [...new Set(chipErrors[side].map((e) => e.field))]) {
      const where = chipErrors[side].filter((e) => e.field === field).map((e) => `At ${placeOf(e)}`).join(' ');
      notices.push({
        kind: 'warn',
        text: `Field ${field} of message ${side} could not be read in full as EMV data. ${where} The data objects that were read are compared. One that is missing from message ${side} is marked “Not read” and is not counted as a difference: it may lie in the part that was not read.`,
      });
    }
  }
  const partial = !settled || chipErrors.A.length > 0 || chipErrors.B.length > 0;

  if (settled && pair) {
    const compared = Object.keys(TIES).map(fieldRow).filter((row) => row && (row.status === 'same' || row.status === 'differs'));
    const off = compared.filter((row) => row.status === 'differs');
    const named = (list) => capital(listOf(list.map((row) => `field ${Number(row.field)} (${TIES[row.field]})`)));
    if (off.length > 0) {
      notices.push({
        kind: 'warn',
        text: `${named(off)} ${off.length === 1 ? 'differs' : 'differ'} between the request (message ${pair.request}) and the response (message ${pair.response}). The two messages may belong to different transactions, so do not take the response code as the answer to this request. Which fields a response has to repeat is in the specification of your network.`,
      });
    } else if (compared.length > 0) {
      notices.push({
        kind: 'info',
        text: `${named(compared)} ${compared.length === 1 ? 'is' : 'are'} the same in the request (message ${pair.request}) and the response (message ${pair.response}). That fits a request and its response. It does not prove that the two belong together: such numbers are used again over time.`,
      });
    }
  } else if (settled && a.mti && b.mti) {
    notices.push({
      kind: 'info',
      text: `Message types ${a.mti} and ${b.mti} are not a request and its response, so the fields that tie such a pair together are not checked. The fields are compared one by one.`,
    });
  }

  const f4 = fieldRow('004');
  if (f4 && settled) f4.remark = amountRemark(f4, fieldRow('049'), read.A, read.B);
  const f39 = fieldRow('039');
  if (f39 && (f39.a !== null || f39.b !== null)) {
    const declinedWithoutReason = [read.A.get(39)?.value, read.B.get(39)?.value].includes('05');
    f39.remark = `The meaning given is that of ISO 8583:1987; a network can define its own codes.${declinedWithoutReason ? ' Code 05 is a decline without a reason: only the issuer can explain it.' : ''}`;
  }

  return { rows, key: rows.filter((row) => row.tag === '' && KEY.includes(row.field)), counts, complete, unread, chipErrors, partial, pair, notices, pans };
}

/**
 * The rows that the page shows and that a copied table or a saved file holds: all of them, or only
 * those that are not the same. The page and the files take the same selection, so a file never holds
 * a row that the page left out. In the second case the row of a field with chip data gives the size
 * of the field and not the field itself, which would bring back the data objects that were left out.
 * Rows that could not be read are kept: they are not known to be the same.
 * Returns { rows, leftOut, onlyOther }.
 */
export function selectRows(result, onlyOther = false) {
  if (!onlyOther) return { rows: result.rows, leftOut: 0, onlyOther: false };
  const size = (value, bytes) => (value === null ? null : `${bytes} bytes. The whole field is left out of this view; choose “All fields” to see it.`);
  const rows = result.rows
    .filter((row) => row.status !== 'same')
    .map((row) => (row.bytes ? { ...row, a: size(row.a, row.bytes.a), b: size(row.b, row.bytes.b) } : row));
  return { rows, leftOut: result.rows.length - rows.length, onlyOther: true };
}

/**
 * A summary that is safe to paste into a ticket or a chat: message types, how far each message was
 * read, the numbers of the fields and tags by result, and the response code. It holds no other
 * value: no card data, no identifiers, no amounts, no text of a field and no chip data.
 */
export function compareSummary(result, { a, b }) {
  const lines = ['ISO 8583 comparison (payfiletools.com)'];
  for (const [side, r] of [['A', a], ['B', b]]) {
    const missing = result.unread[side];
    let state = 'read to the end';
    if (missing.length > 0) state = `not read to the end, ${fieldsWord(missing)} not read`;
    else if (r.error) state = 'not read to the end';
    else if (r.trailing > 0) state = `${r.trailing} byte${r.trailing === 1 ? '' : 's'} left over after the last field`;
    lines.push(`Message ${side}: ${/^\d{4}$/.test(r.mti ?? '') ? r.mti : 'message type not read'}, ${state}`);
  }
  const c = result.counts;
  lines.push(`Fields: ${c.same} the same, ${c.differs} different, ${c.onlyA} only in A, ${c.onlyB} only in B, ${c.unread} not read`);
  const by = (rows, status) => rows.filter((row) => row.status === status);
  const fields = result.rows.filter((row) => row.tag === '' && row.field !== 'MTI');
  const tags = result.rows.filter((row) => row.tag !== '');
  for (const [status, label] of [['differs', 'Different'], ['onlyA', 'Only in A'], ['onlyB', 'Only in B'], ['unread', 'Not read']]) {
    const found = by(fields, status);
    if (found.length > 0) lines.push(`${label}: ${found.map((row) => row.field).join(', ')}`);
  }
  for (const [status, label] of [['differs', 'different'], ['onlyA', 'only in A'], ['onlyB', 'only in B'], ['unread', 'not read']]) {
    const found = by(tags, status);
    if (found.length > 0) lines.push(`EMV tags in field 55, ${label}: ${found.map((row) => row.tag).join(', ')}`);
  }
  for (const side of ['A', 'B']) {
    for (const field of [...new Set(result.chipErrors[side].map((e) => e.field))]) lines.push(`Field ${field} of message ${side}: chip data not read in full`);
  }
  if (!(result.complete.A && result.complete.B)) {
    lines.push('The comparison is partial: nothing is concluded about whether the two messages belong together');
  } else if (result.pair) {
    const ties = Object.keys(TIES)
      .map((field) => result.rows.find((row) => row.field === field && row.tag === ''))
      .filter(Boolean)
      .map((row) => `${row.field} ${lower(resultWord(row))}`);
    lines.push(`Request (message ${result.pair.request}) and response (message ${result.pair.response})${ties.length > 0 ? `, fields that tie them: ${ties.join(', ')}` : ''}`);
  } else {
    lines.push('The message types are not a request and its response');
  }
  for (const [side, r] of [['A', a], ['B', b]]) {
    const code = r.fields.find((f) => f.num === 39)?.value;
    // Two letters or digits is all a response code can be. Anything else is not repeated here.
    if (code !== undefined) lines.push(`Response code (field 39) in message ${side}: ${/^[0-9A-Za-z]{2}$/.test(code) ? code : 'not shown'}`);
  }
  lines.push('This summary holds no field values other than the message types and the response code: no card data, no identifiers and no amounts.');
  return lines.join('\n');
}

/**
 * The comparison as rows and as an object to save: see lib/report.js. a and b are { result, how }:
 * what was read and how. selection is what selectRows() returned: the rows of the table and of the
 * object are those, and no others.
 */
export function compareReport(result, { a, b, masked = false, selection = selectRows(result) } = {}) {
  const side = (r, how, chip) => ({
    messageType: r.mti ?? null,
    ...(r.mtiInfo ? { messageTypeMeaning: r.mtiInfo } : {}),
    readAs: how,
    ...(r.error ? { error: r.error } : {}),
    ...(r.trailing > 0 ? { bytesLeftOver: r.trailing } : {}),
    ...(chip.length > 0 ? { chipDataError: chip.map((e) => `Field ${e.field}: EMV data is incomplete at ${placeOf(e)}`).join(' ') } : {}),
  });
  const rows = selection.rows.map((row) => ({ field: row.field, tag: row.tag, name: row.name, a: row.a ?? '', b: row.b ?? '', result: resultWord(row), remark: row.remark }));
  return {
    table: {
      columns: [
        { key: 'field', label: 'Field' },
        { key: 'tag', label: 'EMV tag' },
        { key: 'name', label: 'Name' },
        { key: 'a', label: 'Message A' },
        { key: 'b', label: 'Message B' },
        { key: 'result', label: 'Result' },
        { key: 'remark', label: 'Remark' },
      ],
      rows,
    },
    json: {
      tool: 'ISO 8583 message compare (payfiletools.com)',
      ...(masked ? { masked: true, note: MASKED_NOTE } : {}),
      messageA: side(a.result, a.how, result.chipErrors.A),
      messageB: side(b.result, b.how, result.chipErrors.B),
      ...(result.partial ? { partial: true } : {}),
      fields: { same: result.counts.same, different: result.counts.differs, onlyInA: result.counts.onlyA, onlyInB: result.counts.onlyB, notRead: result.counts.unread },
      notices: result.notices.map((n) => n.text),
      // The figures above are of the whole comparison. The rows below can be a part of it.
      ...(selection.onlyOther ? { rowsIncluded: 'Only the rows that are not the same', rowsLeftOut: selection.leftOut } : {}),
      rows: selection.rows.map((row) => ({
        field: row.field,
        ...(row.tag ? { emvTag: row.tag } : {}),
        name: row.name,
        ...(row.a !== null ? { messageA: row.a } : {}),
        ...(row.b !== null ? { messageB: row.b } : {}),
        result: resultWord(row),
        ...(row.remark ? { remark: row.remark } : {}),
      })),
    },
  };
}

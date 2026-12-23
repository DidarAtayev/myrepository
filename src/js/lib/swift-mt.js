// SWIFT FIN (MT) message parser: block structure, headers, text-block fields,
// plus statement extraction for MT940 / MT942 / MT950.
import { isRealDate } from './dates.js';
import { balanceCheck } from './money.js';

const MT_TITLES = {
  101: 'Request for Transfer',
  103: 'Single Customer Credit Transfer',
  192: 'Request for Cancellation',
  195: 'Queries',
  196: 'Answers',
  199: 'Free Format Message',
  200: 'Financial Institution Transfer for its Own Account',
  202: 'General Financial Institution Transfer',
  205: 'Financial Institution Transfer Execution',
  210: 'Notice to Receive',
  292: 'Request for Cancellation',
  299: 'Free Format Message',
  900: 'Confirmation of Debit',
  910: 'Confirmation of Credit',
  940: 'Customer Statement Message',
  941: 'Balance Report',
  942: 'Interim Transaction Report',
  950: 'Statement Message',
  999: 'Free Format Message',
};

// Field names that are the same in every message type we know about.
const COMMON = {
  '13C': 'Time Indication',
  '13D': 'Date/Time Indication',
  '21': 'Related Reference',
  '23B': 'Bank Operation Code',
  '23E': 'Instruction Code',
  '25': 'Account Identification',
  '25P': 'Account Identification',
  '26T': 'Transaction Type Code',
  '28C': 'Statement Number/Sequence Number',
  '28D': 'Message Index/Total',
  '30': 'Requested Execution Date',
  '32A': 'Value Date, Currency Code, Amount',
  '32B': 'Currency Code, Amount',
  '33B': 'Currency/Instructed Amount',
  '34F': 'Floor Limit Indicator',
  '36': 'Exchange Rate',
  '50A': 'Ordering Customer',
  '50C': 'Instructing Party',
  '50F': 'Ordering Customer',
  '50G': 'Ordering Customer',
  '50H': 'Ordering Customer',
  '50K': 'Ordering Customer',
  '50L': 'Instructing Party',
  '51A': 'Sending Institution',
  '52A': 'Ordering Institution',
  '52C': 'Account Servicing Institution',
  '52D': 'Ordering Institution',
  '53A': "Sender's Correspondent",
  '53B': "Sender's Correspondent",
  '53D': "Sender's Correspondent",
  '54A': "Receiver's Correspondent",
  '54B': "Receiver's Correspondent",
  '54D': "Receiver's Correspondent",
  '55A': 'Third Reimbursement Institution',
  '55B': 'Third Reimbursement Institution',
  '55D': 'Third Reimbursement Institution',
  '56A': 'Intermediary Institution',
  '56C': 'Intermediary Institution',
  '56D': 'Intermediary Institution',
  '57A': 'Account With Institution',
  '57B': 'Account With Institution',
  '57C': 'Account With Institution',
  '57D': 'Account With Institution',
  '58A': 'Beneficiary Institution',
  '58D': 'Beneficiary Institution',
  '59': 'Beneficiary Customer',
  '59A': 'Beneficiary Customer',
  '59F': 'Beneficiary Customer',
  '60F': 'Opening Balance',
  '60M': 'Intermediate Opening Balance',
  '61': 'Statement Line',
  '62F': 'Closing Balance (Booked Funds)',
  '62M': 'Intermediate Closing Balance',
  '64': 'Closing Available Balance (Available Funds)',
  '65': 'Forward Available Balance',
  '70': 'Remittance Information',
  '71A': 'Details of Charges',
  '71F': "Sender's Charges",
  '71G': "Receiver's Charges",
  '72': 'Sender to Receiver Information',
  '77B': 'Regulatory Reporting',
  '77T': 'Envelope Contents',
  '79': 'Narrative',
  '86': 'Information to Account Owner',
  '90C': 'Number and Sum of Entries (Credit)',
  '90D': 'Number and Sum of Entries (Debit)',
};

// Tag 20 is named differently depending on the message type.
function fieldName(tag, mt) {
  if (tag === '20') return mt === '103' || mt === '101' ? "Sender's Reference" : 'Transaction Reference Number';
  if (tag === '21' && mt === '101') return 'Transaction Reference';
  return COMMON[tag] ?? null;
}

const BLOCK_NAMES = {
  1: 'Basic Header',
  2: 'Application Header',
  3: 'User Header',
  4: 'Text',
  5: 'Trailer',
};

const BLOCK3_TAGS = {
  103: 'Service Identifier',
  106: 'Message Input Reference (MIR)',
  108: 'Message User Reference (MUR)',
  111: 'Service Type Identifier',
  113: 'Banking Priority',
  115: 'Addressee Information',
  119: 'Validation Flag',
  121: 'Unique End-to-End Transaction Reference (UETR)',
  165: 'Payment Release Information Receiver',
  423: 'Balance Checkpoint Date and Time',
  424: 'Related Reference',
  433: 'Sanctions Screening Information',
  434: 'Payment Controls Information',
};

const BLOCK5_TAGS = {
  CHK: 'Checksum',
  DLM: 'Delayed Message',
  MAC: 'Message Authentication Code',
  MRF: 'Message Reference',
  PDE: 'Possible Duplicate Emission',
  PDM: 'Possible Duplicate Message',
  SYS: 'System Originated Message',
  TNG: 'Test and Training Message',
};

const CHARGES = {
  OUR: 'all charges are paid by the ordering customer',
  SHA: 'charges are shared',
  BEN: 'all charges are paid by the beneficiary',
};

const BANK_OPERATION = {
  CRED: 'normal credit transfer',
  CRTS: 'test message',
  SPAY: 'SWIFTPay service level',
  SPRI: 'priority service level',
  SSTD: 'standard service level',
};

/** "1234,5" -> "1234.50"-style decimal string with a dot; keeps the original precision. */
export function mtAmount(raw) {
  const s = raw.replace(',', '.');
  if (!/^\d+\.?\d*$/.test(s)) return null;
  return s.endsWith('.') ? s.slice(0, -1) : s;
}

function isoDate(yymmdd) {
  if (!/^\d{6}$/.test(yymmdd)) return null;
  const yy = Number(yymmdd.slice(0, 2));
  // SWIFT convention: 80-99 -> 19xx, 00-79 -> 20xx.
  const year = yy >= 80 ? 1900 + yy : 2000 + yy;
  return `${year}-${yymmdd.slice(2, 4)}-${yymmdd.slice(4, 6)}`;
}

/** A date for the reader of a decoded field: said plainly when the day does not exist. */
function shownDate(iso) {
  return iso && !isRealDate(iso) ? `${iso} – not a real calendar date` : iso;
}

function bicFromLt(lt) {
  // Logical terminal address: BIC8 + terminal code + branch code.
  if (lt.length !== 12) return lt;
  return lt.slice(0, 8) + (lt.slice(9) === 'XXX' ? '' : lt.slice(9));
}

function decodeBlock1(text) {
  const m = text.match(/^([A-Z])(\d{2})([A-Z0-9]{12})(\d{4})(\d{6})$/);
  if (!m) return null;
  return [
    ['Application', { F: 'FIN', A: 'GPA', L: 'Login' }[m[1]] ?? m[1]],
    ['Service', { '01': 'FIN / GPA', '21': 'ACK / NAK' }[m[2]] ?? m[2]],
    ['Logical terminal', m[3]],
    ['Sender BIC', bicFromLt(m[3])],
    ['Session number', m[4]],
    ['Sequence number', m[5]],
  ];
}

function decodeBlock2(text) {
  const priority = { S: 'System', U: 'Urgent', N: 'Normal' };
  let m = text.match(/^I(\d{3})([A-Z0-9]{12})([SUN])?(\d)?(\d{3})?$/);
  if (m) {
    const rows = [
      ['Direction', 'Input (sent to SWIFT)'],
      ['Message type', `MT${m[1]}`],
      ['Receiver logical terminal', m[2]],
      ['Receiver BIC', bicFromLt(m[2])],
    ];
    if (m[3]) rows.push(['Priority', priority[m[3]]]);
    if (m[4]) rows.push(['Delivery monitoring', m[4]]);
    if (m[5]) rows.push(['Obsolescence period', m[5]]);
    return { mt: m[1], direction: 'I', rows };
  }
  m = text.match(/^O(\d{3})(\d{4})(\d{6})([A-Z0-9]{12})(\d{4})(\d{6})(\d{6})(\d{4})([SUN])?$/);
  if (m) {
    const rows = [
      ['Direction', 'Output (delivered by SWIFT)'],
      ['Message type', `MT${m[1]}`],
      ['Input time', `${m[2].slice(0, 2)}:${m[2].slice(2)}`],
      ['Input date', isoDate(m[3])],
      ['Sender logical terminal', m[4]],
      ['Sender BIC', bicFromLt(m[4])],
      ['Session / sequence', `${m[5]} / ${m[6]}`],
      ['Output date', isoDate(m[7])],
      ['Output time', `${m[8].slice(0, 2)}:${m[8].slice(2)}`],
    ];
    if (m[9]) rows.push(['Priority', priority[m[9]]]);
    return { mt: m[1], direction: 'O', rows };
  }
  m = text.match(/^[IO](\d{3})/);
  return m ? { mt: m[1], direction: text[0], rows: [['Message type', `MT${m[1]}`]] } : null;
}

/** Splits "{108:ABC}{121:uuid}" into [[tag, value], ...]. */
function subBlocks(text) {
  return [...text.matchAll(/\{([A-Z0-9]{3}):([^{}]*)\}/g)].map((m) => [m[1], m[2]]);
}

/**
 * Reads the block that opens at `open` ("{1:", "{4:" ...). Returns { id, content, end }, where `end`
 * is the position just after the block, or null when no block opens there.
 */
function blockAt(text, open) {
  const m = /^\{([1-5]):/.exec(text.slice(open, open + 3));
  if (!m) return null;
  const id = Number(m[1]);
  const contentStart = open + m[0].length;
  if (id === 4) {
    // The text block ends with "-}" on its own line; braces can appear inside narrative text.
    const close = text.slice(contentStart).search(/(^|\n)-\}/);
    const end = close === -1 ? text.length : contentStart + close;
    const after = text.indexOf('-}', end);
    return { id, content: text.slice(contentStart, end), end: after === -1 ? text.length : after + 2 };
  }
  let depth = 1;
  let end = contentStart;
  while (end < text.length && depth > 0) {
    if (text[end] === '{') depth++;
    else if (text[end] === '}') depth--;
    end++;
  }
  return { id, content: text.slice(contentStart, depth === 0 ? end - 1 : end), end };
}

/** Reads top-level {n:...} blocks, honouring nested braces. */
function readBlocks(text) {
  const blocks = [];
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf('{', i);
    if (open === -1) break;
    const block = blockAt(text, open);
    if (!block) {
      i = open + 1;
      continue;
    }
    blocks.push({ id: block.id, content: block.content });
    i = block.end;
  }
  return blocks;
}

/** Where the message that starts with "{1:" ends: just after the last of its blocks. */
function envelopeEnd(text) {
  let end = 0;
  for (;;) {
    const gap = /^\s*/.exec(text.slice(end, end + 200))[0].length;
    const block = blockAt(text, end + gap);
    if (!block) return end;
    end = block.end;
  }
}

/** Splits the text block into fields. Continuation lines belong to the field above them. */
function readFields(body) {
  const fields = [];
  for (const line of body.split('\n')) {
    const m = line.match(/^:(\d{2}[A-Z]?):(.*)$/);
    if (m) fields.push({ tag: m[1], lines: [m[2]] });
    else if (fields.length > 0) fields[fields.length - 1].lines.push(line);
    else if (line.trim() !== '') fields.push({ tag: null, lines: [line] });
  }
  for (const f of fields) {
    while (f.lines.length > 1 && f.lines[f.lines.length - 1].trim() === '') f.lines.pop();
    f.value = f.lines.join('\n');
  }
  return fields;
}

/** Parses one :61: statement line (first line plus optional supplementary-details line). */
export function parseStatementLine(value) {
  const [first, ...rest] = value.split('\n');
  const m = first.match(/^(\d{6})(\d{4})?(RC|RD|C|D)([A-Z])?(\d+,\d*)([A-Z][A-Z0-9]{3})(.*)$/);
  if (!m) return null;
  const valueDate = isoDate(m[1]);
  let entryDate = null;
  if (m[2]) {
    // The entry date has no year: take it from the value date, allowing for a year boundary.
    let year = Number(valueDate.slice(0, 4));
    const valueMonth = Number(m[1].slice(2, 4));
    const entryMonth = Number(m[2].slice(0, 2));
    if (valueMonth === 12 && entryMonth === 1) year++;
    else if (valueMonth === 1 && entryMonth === 12) year--;
    entryDate = `${year}-${m[2].slice(0, 2)}-${m[2].slice(2, 4)}`;
  }
  const [customerRef, bankRef = ''] = m[7].split('//');
  return {
    valueDate,
    entryDate,
    mark: m[3],
    reversal: m[3].startsWith('R'),
    // A reversal of a debit is money in; a reversal of a credit is money out.
    credit: m[3] === 'C' || m[3] === 'RD',
    fundsCode: m[4] ?? null,
    amount: mtAmount(m[5]),
    typeCode: m[6],
    customerRef,
    bankRef,
    supplementary: rest.join(' ').trim(),
  };
}

/** Parses a balance field (60F, 62F, 64, 65...): D/C mark, date, currency, amount. */
export function parseBalance(value) {
  const m = value.trim().match(/^([CD])(\d{6})([A-Z]{3})(\d+,\d*)$/);
  if (!m) return null;
  return { credit: m[1] === 'C', date: isoDate(m[2]), currency: m[3], amount: mtAmount(m[4]) };
}

function partyLines(value) {
  const lines = value.split('\n');
  const out = [];
  if (lines[0]?.startsWith('/')) out.push(['Account', lines.shift().replace(/^\/+/, '')]);
  if (lines.length) out.push(['Name and address', lines.join('\n')]);
  return out;
}

/** Returns human-readable [label, value] rows for fields we know how to break down. */
function decodeField(tag, value) {
  switch (tag) {
    case '32A': {
      const m = value.match(/^(\d{6})([A-Z]{3})(\d+,\d*)$/);
      return m && [['Value date', shownDate(isoDate(m[1]))], ['Currency', m[2]], ['Amount', mtAmount(m[3])]];
    }
    case '32B': case '33B': case '71F': case '71G': {
      const m = value.match(/^([A-Z]{3})(\d+,\d*)$/);
      return m && [['Currency', m[1]], ['Amount', mtAmount(m[2])]];
    }
    case '60F': case '60M': case '62F': case '62M': case '64': case '65': {
      const b = parseBalance(value);
      return b && [
        ['Side', b.credit ? 'Credit' : 'Debit'],
        ['Date', shownDate(b.date)],
        ['Currency', b.currency],
        ['Amount', b.amount],
      ];
    }
    case '61': {
      const s = parseStatementLine(value);
      if (!s) return null;
      const rows = [['Value date', shownDate(s.valueDate)]];
      if (s.entryDate) rows.push(['Entry date', shownDate(s.entryDate)]);
      rows.push(
        ['Side', { C: 'Credit', D: 'Debit', RC: 'Reversal of credit', RD: 'Reversal of debit' }[s.mark]],
        ['Amount', s.amount],
        ['Transaction type', s.typeCode],
        ['Reference for the account owner', s.customerRef],
      );
      if (s.bankRef) rows.push(['Account servicing institution reference', s.bankRef]);
      if (s.supplementary) rows.push(['Supplementary details', s.supplementary]);
      return rows;
    }
    case '28C': {
      const m = value.match(/^(\d+)(?:\/(\d+))?$/);
      if (!m) return null;
      const rows = [['Statement number', m[1]]];
      if (m[2]) rows.push(['Sequence number', m[2]]);
      return rows;
    }
    case '71A':
      return CHARGES[value] ? [['Meaning', `${value}: ${CHARGES[value]}`]] : null;
    case '23B':
      return BANK_OPERATION[value] ? [['Meaning', `${value}: ${BANK_OPERATION[value]}`]] : null;
    case '50K': case '59': case '50H':
      return partyLines(value);
    case '50A': case '52A': case '53A': case '54A': case '55A': case '56A': case '57A': case '58A':
    case '59A': case '51A': {
      const lines = value.split('\n');
      const rows = [];
      if (lines[0]?.startsWith('/')) rows.push(['Account / party identifier', lines.shift().replace(/^\/+/, '')]);
      if (lines[0]) rows.push(['BIC', lines[0]]);
      return rows.length ? rows : null;
    }
    case '50F': case '59F': {
      const lines = value.split('\n');
      const rows = [];
      if (lines[0] && !/^\d\//.test(lines[0])) rows.push(['Party identifier / account', lines.shift().replace(/^\//, '')]);
      const labels = {
        1: 'Name', 2: 'Address line', 3: 'Country and town', 4: 'Date of birth',
        5: 'Place of birth', 6: 'Customer identification number', 7: 'National identity number',
        8: 'Additional information',
      };
      for (const line of lines) {
        const m = line.match(/^(\d)\/(.*)$/);
        if (m) rows.push([labels[m[1]] ?? `Line ${m[1]}`, m[2]]);
      }
      return rows.length ? rows : null;
    }
    case '36':
      return mtAmount(value) ? [['Rate', mtAmount(value)]] : null;
    case '13C': {
      const m = value.match(/^\/([A-Z]+)\/(\d{2})(\d{2})([+-])(\d{2})(\d{2})$/);
      return m && [['Code', m[1]], ['Time', `${m[2]}:${m[3]} (UTC${m[4]}${m[5]}:${m[6]})`]];
    }
    default:
      return null;
  }
}

/**
 * Splits pasted text into individual messages (a file can hold several statements). A message is
 * either a FIN message with its header blocks ("{1:...}{2:...}{4:...-}") or a bare list of fields;
 * a file that holds both kinds gives up every one of them, in the order of the file.
 */
export function splitMessages(input) {
  const text = String(input).replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '').replace(/[\u0001\u0003]/g, '');
  // Bare field lists: statements are usually separated by a line holding only "-".
  const bare = (part) =>
    part
      .split(/(?:^|\n)-[ \t]*(?=\n|$)/)
      .map((s) => s.trim())
      .filter((s) => /(^|\n):\d{2}[A-Z]?:/.test(s));
  const messages = [];
  for (const piece of text.split(/(?=\{1:)/)) {
    if (!piece.startsWith('{1:')) {
      messages.push(...bare(piece));
      continue;
    }
    // Text that follows the last block of a FIN message is not part of it. Fields found there are
    // a message of their own, so that a statement placed after a FIN message is not lost.
    const end = envelopeEnd(piece);
    messages.push(piece.slice(0, end).trim(), ...bare(piece.slice(end)));
  }
  return messages;
}

/**
 * Parses a single FIN message (or a bare block-4 field list).
 * Returns { mt, title, blocks: [...], fields: [{tag, name, value, decoded}], warnings }.
 */
export function parseMt(input, { assumeMt = null } = {}) {
  const text = String(input).replace(/\r\n?/g, '\n').trim();
  const out = { mt: assumeMt, title: null, blocks: [], fields: [], warnings: [] };
  if (text === '') throw new Error('Input is empty.');

  let body;
  if (/\{[1-5]:/.test(text)) {
    for (const block of readBlocks(text)) {
      const info = { id: block.id, name: BLOCK_NAMES[block.id], raw: block.content };
      if (block.id === 1) info.rows = decodeBlock1(block.content);
      if (block.id === 2) {
        const b2 = decodeBlock2(block.content);
        if (b2) {
          info.rows = b2.rows;
          out.mt = b2.mt;
          out.direction = b2.direction;
        }
      }
      if (block.id === 3) {
        info.rows = subBlocks(block.content).map(([t, v]) => [`${t} – ${BLOCK3_TAGS[t] ?? 'User header field'}`, v]);
      }
      if (block.id === 5) {
        info.rows = subBlocks(block.content).map(([t, v]) => [`${t} – ${BLOCK5_TAGS[t] ?? 'Trailer'}`, v]);
      }
      if (block.id === 4) body = block.content;
      else if (!info.rows) out.warnings.push(`Block ${block.id} does not have the expected layout.`);
      out.blocks.push(info);
    }
    if (body === undefined) out.warnings.push('No text block ({4:...}) found.');
  } else {
    body = text.replace(/\n-\}?\s*$/, '');
  }

  const fields = body === undefined ? [] : readFields(body.replace(/^\n/, ''));
  if (!out.mt) {
    // No headers: recognise statements and credit transfers from their fields.
    const tags = new Set(fields.map((f) => f.tag));
    if (tags.has('60F') || tags.has('60M')) out.mt = tags.has('86') || tags.has('61') ? '940' : '950';
    else if (tags.has('34F')) out.mt = '942';
    else if (tags.has('23B') && tags.has('32A')) out.mt = '103';
    if (out.mt) out.guessed = true;
  }
  out.title = out.mt ? MT_TITLES[Number(out.mt)] ?? null : null;

  for (const f of fields) {
    if (f.tag === null) {
      out.warnings.push(`Text before the first field tag was ignored: "${f.value.slice(0, 40)}".`);
      continue;
    }
    out.fields.push({
      tag: f.tag,
      name: fieldName(f.tag, out.mt) ?? 'Field',
      value: f.value,
      decoded: decodeField(f.tag, f.value) || null,
    });
  }
  if (out.fields.length === 0) out.warnings.push('No fields found. Field lines look like ":20:REFERENCE".');
  return out;
}

/**
 * Extracts statements from MT940 / MT942 / MT950 text (one or many messages).
 * Returns { statements, warnings, problems, leftOut }:
 * - statements: [{account, statementNumber, currency, opening, closing, available, transactions, check, unchecked}]
 *   where `check` holds the figures of the balance check and `unchecked` says why there is none;
 * - warnings: things the reader should know that leave the rows complete;
 * - problems: lines that are not in the rows, and statements that contradict themselves;
 * - leftOut: how many statement lines could not be read.
 */
export function parseStatements(input) {
  const messages = splitMessages(input);
  if (messages.length === 0) {
    throw new Error('No statement found. An MT940 file contains lines such as ":25:" (account), ":60F:" (opening balance) and ":61:" (statement line).');
  }
  const statements = [];
  const warnings = [];
  const problems = [];

  for (const message of messages) {
    const mt = parseMt(message);
    const fresh = () => ({
      mt: mt.mt,
      reference: null,
      account: null,
      statementNumber: null,
      currency: null,
      opening: null,
      closing: null,
      available: null,
      transactions: [],
      unread: 0,
      seen: new Set(),
    });
    let st = fresh();
    let last = null;
    // The number the statement will have on the page, for the messages about it.
    const name = () => `Statement ${statements.length + 1}`;
    const close = () => {
      if (st.account || st.opening || st.closing || st.transactions.length > 0 || st.unread > 0) statements.push(st);
      st = fresh();
      last = null;
    };
    const checkDate = (what, date, where, inRows = false) => {
      if (!date || isRealDate(date)) return;
      warnings.push(`${name()}: the ${what} ${date} in "${where}" is not a real calendar date.${inRows ? ' The CSV has it as the file does.' : ''}`);
    };

    for (const f of mt.fields) {
      const head = `:${f.tag}:${f.value.split('\n')[0]}`;
      // Each of these three fields opens a statement and occurs once in it. Seeing one again means that
      // the next statement has begun, also when the file puts nothing between the two.
      const opener = { 20: '20', 25: '25', '25P': '25', '60F': '60', '60M': '60' }[f.tag];
      if (opener) {
        if (st.seen.has(opener) || (opener !== '60' && st.seen.has('60'))) close();
        st.seen.add(opener);
      }
      // Only a :86: that comes straight after a :61: describes that line. One that follows a balance
      // (:62F:, :64:, :65:) is a note on the whole statement and belongs to no line.
      if (f.tag !== '61' && f.tag !== '86') last = null;
      switch (f.tag) {
        case '20':
          st.reference = f.value.trim();
          break;
        case '25': case '25P':
          st.account = f.value.split('\n')[0].trim();
          break;
        case '28C':
          st.statementNumber = f.value.trim();
          break;
        case '60F': case '60M':
          st.opening = parseBalance(f.value);
          if (st.opening) st.opening.intermediate = f.tag === '60M';
          if (!st.opening) warnings.push(`${name()}: the opening balance "${head}" could not be read.`);
          else checkDate('date of the opening balance', st.opening.date, head);
          break;
        case '62F': case '62M':
          st.closing = parseBalance(f.value);
          if (st.closing) st.closing.intermediate = f.tag === '62M';
          if (!st.closing) warnings.push(`${name()}: the closing balance "${head}" could not be read.`);
          else checkDate('date of the closing balance', st.closing.date, head);
          break;
        case '64':
          st.available = parseBalance(f.value);
          break;
        case '34F':
          if (!st.floorCurrency) st.floorCurrency = f.value.slice(0, 3);
          break;
        case '61': {
          const line = parseStatementLine(f.value);
          if (!line) {
            st.unread++;
            problems.push(`${name()}: the line "${head}" could not be read and is not in the CSV.`);
            last = null;
            break;
          }
          checkDate('value date', line.valueDate, head, true);
          checkDate('entry date', line.entryDate, head, true);
          line.info = '';
          st.transactions.push(line);
          last = line;
          break;
        }
        case '86':
          if (last) {
            last.info = f.value.replace(/\n/g, ' ').trim();
            last = null;
          }
          break;
        default:
      }
    }
    close();
  }

  if (statements.length === 0) throw new Error('The text has SWIFT fields, but none of them belong to a statement (MT940, MT942 or MT950).');

  // Sanity check that auditors care about: opening + movements = closing.
  // The result travels with the statement, so a page can show the figures next to it.
  statements.forEach((st, i) => {
    const { opening, closing } = st;
    delete st.seen;
    if (opening && closing && opening.currency !== closing.currency) {
      // The lines of a statement carry no currency of their own, so there is none to give them here.
      st.unchecked = `the opening balance is in ${opening.currency} and the closing balance in ${closing.currency}`;
      problems.push(
        `Statement ${i + 1}: ${st.unchecked}. A statement is kept in one currency, so this file contradicts itself. The balance check was not done, and the currency of the entries is left empty.`,
      );
      return;
    }
    st.currency = opening?.currency ?? closing?.currency ?? st.floorCurrency ?? null;
    if (!opening && !closing) st.unchecked = 'the file gives no opening and no closing balance';
    else if (!opening) st.unchecked = 'the file gives no opening balance (:60F:) that can be read';
    else if (!closing) st.unchecked = 'the file gives no closing balance (:62F:) that can be read';
    else {
      const check = balanceCheck(opening, st.transactions, closing);
      if (!check) st.unchecked = 'an amount has more decimal places than the tool can add up';
      else if (check.balanced && st.unread > 0) {
        // A sum that comes out right proves nothing when lines are missing from it.
        st.unchecked = `${st.unread} statement line${st.unread === 1 ? '' : 's'} could not be read`;
      } else {
        st.check = check;
        st.balanced = check.balanced;
      }
    }
  });

  // What only shows when the statements of a file are put next to each other.
  const said = (b) => `${b.credit ? '' : '-'}${b.amount} ${b.currency}`;
  const content = (st) => JSON.stringify([st.opening, st.closing, st.transactions]);
  statements.forEach((st, i) => {
    if (!st.account) warnings.push(`Statement ${i + 1} does not name an account (:25:), so its rows have an empty account.`);
    const before = statements[i - 1];
    // A statement that opens with :60M: carries on from the page before it, so the two must meet.
    if (before && before.account === st.account && st.opening?.intermediate && before.closing && said(before.closing) !== said(st.opening)) {
      problems.push(
        `Statement ${i + 1} opens with ${said(st.opening)} (:60M:, carried over from the page before), but statement ${i}, the page before it in this file, closes with ${said(before.closing)}. A page may be missing or out of order, so do not rely on the total of this account.`,
      );
    }
    if (!st.account || !st.statementNumber) return;
    const twin = statements.findIndex((o) => o.account === st.account && o.statementNumber === st.statementNumber);
    if (twin === i) return;
    warnings.push(
      content(statements[twin]) === content(st)
        ? `Statements ${twin + 1} and ${i + 1} are the same: one account, one statement number (${st.statementNumber}), the same balances and lines. The file seems to hold this statement twice, and the CSV has its rows twice.`
        : `Statements ${twin + 1} and ${i + 1} have the same account and statement number (${st.statementNumber}) but not the same content. Check that each belongs in this file.`,
    );
  });
  return { statements, warnings, problems, leftOut: statements.reduce((sum, st) => sum + st.unread, 0) };
}

/** Flat rows for CSV export: one row per statement line. */
export function statementRows(statements) {
  const rows = [];
  for (const st of statements) {
    for (const t of st.transactions) {
      rows.push({
        account: st.account ?? '',
        statement: st.statementNumber ?? '',
        value_date: t.valueDate ?? '',
        entry_date: t.entryDate ?? '',
        debit_credit: t.credit ? 'CRDT' : 'DBIT',
        amount: (t.credit ? '' : '-') + t.amount,
        currency: st.currency ?? '',
        type: t.typeCode,
        reference: t.customerRef,
        bank_reference: t.bankRef,
        description: [t.supplementary, t.info].filter(Boolean).join(' | '),
      });
    }
  }
  return rows;
}

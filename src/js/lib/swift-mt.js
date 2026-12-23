// SWIFT FIN (MT) message parser: block structure, headers, text-block fields,
// plus statement extraction for MT940 / MT942 / MT950.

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

/** Reads top-level {n:...} blocks, honouring nested braces. */
function readBlocks(text) {
  const blocks = [];
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf('{', i);
    if (open === -1) break;
    const m = text.slice(open).match(/^\{([1-5]):/);
    if (!m) {
      i = open + 1;
      continue;
    }
    const id = Number(m[1]);
    const contentStart = open + m[0].length;
    let end;
    if (id === 4) {
      // The text block ends with "-}" on its own line; braces can appear inside narrative text.
      const close = text.slice(contentStart).search(/(^|\n)-\}/);
      end = close === -1 ? text.length : contentStart + close;
      blocks.push({ id, content: text.slice(contentStart, end) });
      const after = text.indexOf('-}', end);
      i = after === -1 ? text.length : after + 2;
      continue;
    }
    let depth = 1;
    end = contentStart;
    while (end < text.length && depth > 0) {
      if (text[end] === '{') depth++;
      else if (text[end] === '}') depth--;
      end++;
    }
    blocks.push({ id, content: text.slice(contentStart, depth === 0 ? end - 1 : end) });
    i = end;
  }
  return blocks;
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
      return m && [['Value date', isoDate(m[1])], ['Currency', m[2]], ['Amount', mtAmount(m[3])]];
    }
    case '32B': case '33B': case '71F': case '71G': {
      const m = value.match(/^([A-Z]{3})(\d+,\d*)$/);
      return m && [['Currency', m[1]], ['Amount', mtAmount(m[2])]];
    }
    case '60F': case '60M': case '62F': case '62M': case '64': case '65': {
      const b = parseBalance(value);
      return b && [
        ['Side', b.credit ? 'Credit' : 'Debit'],
        ['Date', b.date],
        ['Currency', b.currency],
        ['Amount', b.amount],
      ];
    }
    case '61': {
      const s = parseStatementLine(value);
      if (!s) return null;
      const rows = [['Value date', s.valueDate]];
      if (s.entryDate) rows.push(['Entry date', s.entryDate]);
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

/** Splits pasted text into individual messages (a file can hold several statements). */
export function splitMessages(input) {
  const text = String(input).replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '').replace(/[\u0001\u0003]/g, '');
  if (/\{1:/.test(text)) {
    return text
      .split(/(?=\{1:)/)
      .map((s) => s.trim())
      .filter((s) => s.startsWith('{1:'));
  }
  // Bare field lists: statements are usually separated by a line holding only "-".
  return text
    .split(/\n-\s*(?=\n|$)/)
    .map((s) => s.trim())
    .filter((s) => /(^|\n):\d{2}[A-Z]?:/.test(s));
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
 * Returns { statements: [{account, statementNumber, currency, opening, closing, available, transactions}], warnings }.
 */
export function parseStatements(input) {
  const messages = splitMessages(input);
  if (messages.length === 0) {
    throw new Error('No statement found. An MT940 file contains lines such as ":25:" (account), ":60F:" (opening balance) and ":61:" (statement line).');
  }
  const statements = [];
  const warnings = [];

  messages.forEach((message, index) => {
    const mt = parseMt(message);
    const st = {
      mt: mt.mt,
      reference: null,
      account: null,
      statementNumber: null,
      currency: null,
      opening: null,
      closing: null,
      available: null,
      transactions: [],
    };
    let last = null;
    for (const f of mt.fields) {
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
          if (st.opening) st.currency = st.opening.currency;
          break;
        case '62F': case '62M':
          st.closing = parseBalance(f.value);
          if (st.closing && !st.currency) st.currency = st.closing.currency;
          break;
        case '64':
          st.available = parseBalance(f.value);
          break;
        case '34F':
          if (!st.currency) st.currency = f.value.slice(0, 3);
          break;
        case '61': {
          const line = parseStatementLine(f.value);
          if (!line) {
            warnings.push(`Statement ${index + 1}: could not read statement line ":61:${f.value.split('\n')[0]}".`);
            last = null;
            break;
          }
          line.info = '';
          st.transactions.push(line);
          last = line;
          break;
        }
        case '86':
          // :86: directly after a :61: describes that entry; otherwise it describes the statement.
          if (last) {
            last.info = f.value.replace(/\n/g, ' ').trim();
            last = null;
          }
          break;
        default:
          last = null;
      }
    }
    if (st.account || st.transactions.length > 0 || st.opening) statements.push(st);
  });

  if (statements.length === 0) throw new Error('The text has SWIFT fields, but none of them belong to a statement (MT940, MT942 or MT950).');

  // Sanity check that auditors care about: opening + movements = closing.
  for (const st of statements) {
    if (!st.opening || !st.closing) continue;
    const cents = (s) => {
      const [whole, frac = ''] = s.split('.');
      return BigInt(whole + frac.padEnd(4, '0').slice(0, 4));
    };
    let sum = (st.opening.credit ? 1n : -1n) * cents(st.opening.amount);
    for (const t of st.transactions) sum += (t.credit ? 1n : -1n) * cents(t.amount);
    const closing = (st.closing.credit ? 1n : -1n) * cents(st.closing.amount);
    st.balanced = sum === closing;
    if (!st.balanced) {
      warnings.push(
        `Account ${st.account ?? '?'}, statement ${st.statementNumber ?? '?'}: opening balance plus entries does not equal the closing balance. A statement line may be missing or unreadable.`,
      );
    }
  }
  return { statements, warnings };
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

// ISO 20022 helpers: element names, message identification, account-statement
// extraction (camt.052 / camt.053 / camt.054) and credit-transfer summaries.
import { child, children, descendants, find, parseXml, textAt } from './xml.js';
import { isRealDate } from './dates.js';
import { balanceCheck, toUnits } from './money.js';

const MESSAGE_TITLES = {
  'pacs.002': 'FI to FI Payment Status Report',
  'pacs.003': 'FI to FI Customer Direct Debit',
  'pacs.004': 'Payment Return',
  'pacs.007': 'FI to FI Payment Reversal',
  'pacs.008': 'FI to FI Customer Credit Transfer',
  'pacs.009': 'Financial Institution Credit Transfer',
  'pacs.010': 'Financial Institution Direct Debit',
  'pacs.028': 'FI to FI Payment Status Request',
  'pain.001': 'Customer Credit Transfer Initiation',
  'pain.002': 'Customer Payment Status Report',
  'pain.007': 'Customer Payment Reversal',
  'pain.008': 'Customer Direct Debit Initiation',
  'pain.013': 'Creditor Payment Activation Request',
  'pain.014': 'Creditor Payment Activation Request Status Report',
  'camt.029': 'Resolution of Investigation',
  'camt.052': 'Bank to Customer Account Report',
  'camt.053': 'Bank to Customer Statement',
  'camt.054': 'Bank to Customer Debit Credit Notification',
  'camt.055': 'Customer Payment Cancellation Request',
  'camt.056': 'FI to FI Payment Cancellation Request',
  'camt.057': 'Notification to Receive',
  'camt.060': 'Account Reporting Request',
  'camt.110': 'Investigation Request',
  'camt.111': 'Investigation Response',
  'head.001': 'Business Application Header',
};

// Element abbreviation -> full name. ISO 20022 tags are systematic abbreviations,
// so one dictionary covers payments, statements and initiation messages.
const ELEMENTS = {
  AccptncDtTm: 'Acceptance Date Time', Acct: 'Account', AcctId: 'Account Identification',
  AcctOwnr: 'Account Owner', AcctSvcr: 'Account Servicer', AcctSvcrRef: 'Account Servicer Reference',
  AddtlInf: 'Additional Information', AddtlNtryInf: 'Additional Entry Information',
  AddtlRmtInf: 'Additional Remittance Information', AddtlStmtInf: 'Additional Statement Information',
  AddtlTxInf: 'Additional Transaction Information', AdrLine: 'Address Line', AdrTp: 'Address Type',
  Agt: 'Agent', Amt: 'Amount', AmtDtls: 'Amount Details', AnyBIC: 'Any BIC', AppHdr: 'Business Application Header',
  Authstn: 'Authorisation', Avlbty: 'Availability', BIC: 'BIC', BICFI: 'BIC (Financial Institution)',
  BICOrBEI: 'BIC or BEI', Bal: 'Balance', BizMsgIdr: 'Business Message Identifier',
  BizSvc: 'Business Service', BkTxCd: 'Bank Transaction Code', BldgNb: 'Building Number',
  BldgNm: 'Building Name', BookgDt: 'Booking Date', BrnchId: 'Branch Identification',
  BtchBookg: 'Batch Booking', Btch: 'Batch', BkToCstmrAcctRpt: 'Bank to Customer Account Report',
  BkToCstmrDbtCdtNtfctn: 'Bank to Customer Debit Credit Notification',
  BkToCstmrStmt: 'Bank to Customer Statement', CanclnRsnInf: 'Cancellation Reason Information',
  CcyXchg: 'Currency Exchange', Ccy: 'Currency', Cd: 'Code', CdOrPrtry: 'Code or Proprietary',
  CdtDbtInd: 'Credit Debit Indicator', CdtLine: 'Credit Line', CdtNoteAmt: 'Credit Note Amount',
  Cdtr: 'Creditor', CdtrAcct: 'Creditor Account', CdtrAgt: 'Creditor Agent',
  CdtrAgtAcct: 'Creditor Agent Account', CdtrRefInf: 'Creditor Reference Information',
  CdtrSchmeId: 'Creditor Scheme Identification', CdtTrfTxInf: 'Credit Transfer Transaction Information',
  ChrgBr: 'Charge Bearer', Chrgs: 'Charges', ChrgsInf: 'Charges Information',
  ChqInstr: 'Cheque Instruction', ClrChanl: 'Clearing Channel', ClrSys: 'Clearing System',
  ClrSysId: 'Clearing System Identification', ClrSysMmbId: 'Clearing System Member Identification',
  ClrSysRef: 'Clearing System Reference', CntctDtls: 'Contact Details', CpyDplctInd: 'Copy Duplicate Indicator',
  CreDt: 'Creation Date', CreDtTm: 'Creation Date Time', CstmrCdtTrfInitn: 'Customer Credit Transfer Initiation',
  CstmrDrctDbtInitn: 'Customer Direct Debit Initiation', CstmrPmtStsRpt: 'Customer Payment Status Report',
  Ctry: 'Country', CtryOfRes: 'Country of Residence', CtrySubDvsn: 'Country Sub-Division',
  CtgyPurp: 'Category Purpose', CtrlSum: 'Control Sum', DbtCdtRptgInd: 'Debit Credit Reporting Indicator',
  Dbtr: 'Debtor', DbtrAcct: 'Debtor Account', DbtrAgt: 'Debtor Agent', DbtrAgtAcct: 'Debtor Agent Account',
  Dept: 'Department', DrctDbtTx: 'Direct Debit Transaction', DrctDbtTxInf: 'Direct Debit Transaction Information',
  Document: 'Document', Domn: 'Domain', Dt: 'Date', DtAndPlcOfBirth: 'Date and Place of Birth',
  DtTm: 'Date Time', DtldNbOfTxs: 'Detailed Number of Transactions', ElctrncSeqNb: 'Electronic Sequence Number',
  EmailAdr: 'Email Address', EndToEndId: 'End-to-End Identification', EqvtAmt: 'Equivalent Amount',
  Fmly: 'Family', FIId: 'Financial Institution Identification', FICdtTrf: 'Financial Institution Credit Transfer',
  FIToFICstmrCdtTrf: 'FI to FI Customer Credit Transfer', FIToFIPmtStsRpt: 'FI to FI Payment Status Report',
  FinInstnId: 'Financial Institution Identification', Flr: 'Floor', Fr: 'From', FrDtTm: 'From Date Time',
  FrToDt: 'From To Date', FwdgAgt: 'Forwarding Agent', GrpHdr: 'Group Header', GrpSts: 'Group Status',
  IBAN: 'IBAN', Id: 'Identification', InitgPty: 'Initiating Party', InstdAgt: 'Instructed Agent',
  InstdAmt: 'Instructed Amount', InstgAgt: 'Instructing Agent', InstrForCdtrAgt: 'Instruction for Creditor Agent',
  InstrForDbtrAgt: 'Instruction for Debtor Agent', InstrForNxtAgt: 'Instruction for Next Agent',
  InstrId: 'Instruction Identification', InstrInf: 'Instruction Information', InstrPrty: 'Instruction Priority',
  IntrBkSttlmAmt: 'Interbank Settlement Amount', IntrBkSttlmDt: 'Interbank Settlement Date',
  IntrmyAgt1: 'Intermediary Agent 1', IntrmyAgt1Acct: 'Intermediary Agent 1 Account',
  IntrmyAgt2: 'Intermediary Agent 2', IntrmyAgt3: 'Intermediary Agent 3', Invcr: 'Invoicer', Invcee: 'Invoicee',
  Issr: 'Issuer', LEI: 'Legal Entity Identifier', LclInstrm: 'Local Instrument', LglSeqNb: 'Legal Sequence Number',
  MndtId: 'Mandate Identification', MndtRltdInf: 'Mandate Related Information', MmbId: 'Member Identification',
  MobNb: 'Mobile Number', MsgDefIdr: 'Message Definition Identifier', MsgId: 'Message Identification',
  MsgNmId: 'Message Name Identification', MsgRcpt: 'Message Recipient', Nb: 'Number',
  NbOfNtries: 'Number of Entries', NbOfTxs: 'Number of Transactions', Nm: 'Name', Ntfctn: 'Notification',
  Ntry: 'Entry', NtryDtls: 'Entry Details', NtryRef: 'Entry Reference', OrgId: 'Organisation Identification',
  OrgnlCreDtTm: 'Original Creation Date Time', OrgnlEndToEndId: 'Original End-to-End Identification',
  OrgnlGrpInf: 'Original Group Information', OrgnlGrpInfAndSts: 'Original Group Information and Status',
  OrgnlInstrId: 'Original Instruction Identification', OrgnlMsgId: 'Original Message Identification',
  OrgnlMsgNmId: 'Original Message Name Identification', OrgnlPmtInfAndSts: 'Original Payment Information and Status',
  OrgnlTxId: 'Original Transaction Identification', OrgnlTxRef: 'Original Transaction Reference',
  OrgnlUETR: 'Original UETR', Othr: 'Other', Ownr: 'Owner', PgNb: 'Page Number', LastPgInd: 'Last Page Indicator',
  PhneNb: 'Phone Number', PmtId: 'Payment Identification', PmtInf: 'Payment Information',
  PmtInfId: 'Payment Information Identification', PmtInfSts: 'Payment Information Status',
  PmtMtd: 'Payment Method', PmtTpInf: 'Payment Type Information', PrvtId: 'Private Identification',
  Prtry: 'Proprietary', PstCd: 'Post Code', PstlAdr: 'Postal Address', PstBx: 'Post Box',
  Purp: 'Purpose', Pty: 'Party', RcvgAgt: 'Receiving Agent', Ref: 'Reference', Refs: 'References',
  RfrdDocAmt: 'Referred Document Amount', RfrdDocInf: 'Referred Document Information',
  RgltryRptg: 'Regulatory Reporting', RltdAgts: 'Related Agents', RltdDt: 'Related Date',
  RltdDts: 'Related Dates', RltdPties: 'Related Parties', RltdRmtInf: 'Related Remittance Information',
  RmtInf: 'Remittance Information', RmtdAmt: 'Remitted Amount', Rpt: 'Report', RptgReq: 'Reporting Request',
  ReqdColltnDt: 'Requested Collection Date', ReqdExctnDt: 'Requested Execution Date',
  Rsn: 'Reason', RtrInf: 'Return Information', RvslInd: 'Reversal Indicator', Room: 'Room',
  SchmeNm: 'Scheme Name', SeqTp: 'Sequence Type', SeqNb: 'Sequence Number', SrcCcy: 'Source Currency',
  StmtPgntn: 'Statement Pagination', Stmt: 'Statement', StrtNm: 'Street Name', Strd: 'Structured',
  Sts: 'Status', StsRsnInf: 'Status Reason Information', SttlmAcct: 'Settlement Account',
  SttlmInf: 'Settlement Information', SttlmMtd: 'Settlement Method', SttlmPrty: 'Settlement Priority',
  SttlmTmIndctn: 'Settlement Time Indication', SttlmTmReq: 'Settlement Time Request',
  SubFmlyCd: 'Sub-Family Code', Summry: 'Summary', SvcLvl: 'Service Level', SplmtryData: 'Supplementary Data',
  TaxRmt: 'Tax Remittance', Tax: 'Tax', TrgtCcy: 'Target Currency', TtlAmt: 'Total Amount',
  TtlCdtNtries: 'Total Credit Entries', TtlDbtNtries: 'Total Debit Entries', TtlIntrBkSttlmAmt: 'Total Interbank Settlement Amount',
  TtlNetNtry: 'Total Net Entry', TtlNtries: 'Total Entries', TtlNetNtryAmt: 'Total Net Entry Amount',
  TwnLctnNm: 'Town Location Name', TwnNm: 'Town Name', DstrctNm: 'District Name', To: 'To', ToDtTm: 'To Date Time',
  Tp: 'Type', TxAmt: 'Transaction Amount', TxDtls: 'Transaction Details', TxId: 'Transaction Identification',
  TxInfAndSts: 'Transaction Information and Status', TxSts: 'Transaction Status', TxsSummry: 'Transactions Summary',
  UETR: 'Unique End-to-End Transaction Reference', UltmtCdtr: 'Ultimate Creditor', UltmtDbtr: 'Ultimate Debtor',
  Ustrd: 'Unstructured', ValDt: 'Value Date', XchgRate: 'Exchange Rate', XchgRateInf: 'Exchange Rate Information',
  UndrlygCstmrCdtTrf: 'Underlying Customer Credit Transfer', PrvsInstgAgt1: 'Previous Instructing Agent 1',
  PrvsInstgAgt2: 'Previous Instructing Agent 2', PrvsInstgAgt3: 'Previous Instructing Agent 3',
  RmtLctnDtls: 'Remittance Location Details', CdtrRef: 'Creditor Reference', BirthDt: 'Birth Date',
  CityOfBirth: 'City of Birth', CtryOfBirth: 'Country of Birth', PrvcOfBirth: 'Province of Birth',
  DbtrSchmeId: 'Debtor Scheme Identification', DtOfSgntr: 'Date of Signature', AmdmntInd: 'Amendment Indicator',
  CshDpst: 'Cash Deposit', CardTx: 'Card Transaction', Intrst: 'Interest', Prc: 'Price', Qty: 'Quantity',
  TradgPty: 'Trading Party', MsgPgntn: 'Message Pagination', RptgSeq: 'Reporting Sequence',
  RptgSrc: 'Reporting Source', FrSeq: 'From Sequence', ToSeq: 'To Sequence', OrgtrId: 'Originator Identification',
  Orgtr: 'Originator', Assgnr: 'Assigner', Assgne: 'Assignee', Assgnmt: 'Assignment', Case: 'Case',
  Cretr: 'Creator', Undrlyg: 'Underlying', NmAndAdr: 'Name and Address', Adr: 'Address',
};

const BALANCE_TYPES = {
  OPBD: 'Opening booked', CLBD: 'Closing booked', CLAV: 'Closing available', ITBD: 'Interim booked',
  ITAV: 'Interim available', PRCD: 'Previously closed booked', FWAV: 'Forward available',
  OPAV: 'Opening available', XPCD: 'Expected', INFO: 'Information',
};

const CHARGE_BEARERS = {
  DEBT: 'borne by debtor (OUR)', CRED: 'borne by creditor (BEN)', SHAR: 'shared (SHA)',
  SLEV: 'following service level',
};

export function elementName(local) {
  return ELEMENTS[local] ?? null;
}

export function balanceTypeName(code) {
  return BALANCE_TYPES[code] ?? null;
}

/** Finds the message identifier (e.g. "pacs.008.001.08") from namespaces or the header. */
export function identifyMessage(root) {
  const seen = [];
  const visit = (node, depth) => {
    for (const [k, v] of Object.entries(node.attrs)) {
      if (k === 'xmlns' || k.startsWith('xmlns:')) {
        const m = v.match(/([a-z]{4}\.\d{3}\.\d{3}\.\d{2})/);
        if (m) seen.push(m[1]);
      }
    }
    if (depth < 2) node.children.forEach((c) => visit(c, depth + 1));
  };
  visit(root, 0);
  // Prefer the business message over the header that may wrap it.
  const id = seen.find((s) => !s.startsWith('head.')) ?? seen[0] ?? null;
  if (!id) return { id: null, family: null, title: null };
  const family = id.slice(0, 8);
  return { id, family, title: MESSAGE_TITLES[family] ?? null };
}

/** The <Document> element, whether it is the root or wrapped in an envelope. */
export function documentElement(root) {
  if (root.local === 'Document') return root;
  return descendants(root, 'Document')[0] ?? root;
}

function amountOf(node) {
  return node ? { amount: node.text.trim(), currency: node.attrs.Ccy ?? '' } : null;
}

/** CdtDbtInd as true (credit), false (debit) or null when the file does not say which. */
function creditOf(node) {
  return { CRDT: true, DBIT: false }[textAt(node, 'CdtDbtInd')] ?? null;
}

function dateOf(node) {
  if (!node) return '';
  return (textAt(node, 'Dt') || textAt(node, 'DtTm')).slice(0, 10);
}

function accountId(acct) {
  if (!acct) return '';
  return textAt(acct, 'Id', 'IBAN') || textAt(acct, 'Id', 'Othr', 'Id');
}

/** Party name: newer message versions wrap the party in <Pty>. */
function partyName(parties, role) {
  const p = child(parties, role);
  if (!p) return '';
  return textAt(p, 'Nm') || textAt(p, 'Pty', 'Nm');
}

function bankTransactionCode(node) {
  const btc = child(node, 'BkTxCd');
  if (!btc) return '';
  const domain = [textAt(btc, 'Domn', 'Cd'), textAt(btc, 'Domn', 'Fmly', 'Cd'), textAt(btc, 'Domn', 'Fmly', 'SubFmlyCd')]
    .filter(Boolean)
    .join('/');
  return domain || textAt(btc, 'Prtry', 'Cd');
}

function remittance(tx) {
  const rmt = child(tx, 'RmtInf');
  if (!rmt) return '';
  const parts = children(rmt, 'Ustrd').map((u) => u.text.trim());
  for (const s of children(rmt, 'Strd')) {
    const ref = textAt(s, 'CdtrRefInf', 'Ref');
    if (ref) parts.push(ref);
    for (const doc of children(s, 'RfrdDocInf')) {
      const nb = textAt(doc, 'Nb');
      if (nb) parts.push(nb);
    }
  }
  return parts.filter(Boolean).join(' ');
}

/**
 * Extracts statements from camt.052 (Rpt), camt.053 (Stmt) or camt.054 (Ntfctn).
 * Returns { message, statements, warnings, problems, leftOut }:
 * - statements: [{id, account, currency, owner, balances, entries, check, unchecked}], where `check`
 *   holds the figures of the balance check and `unchecked` says why there is none;
 * - warnings: things the reader should know that leave the rows complete;
 * - problems: entries that are not in the rows because the file does not state their amount or direction;
 * - leftOut: how many entries those are.
 */
export function parseCamt(input) {
  const root = typeof input === 'string' ? parseXml(input) : input;
  const message = identifyMessage(root);
  const doc = documentElement(root);
  const containers = [
    ...descendants(doc, 'Stmt'),
    ...descendants(doc, 'Rpt'),
    ...descendants(doc, 'Ntfctn'),
  ].filter((c) => child(c, 'Acct') || child(c, 'Ntry'));

  if (containers.length === 0) {
    const what = message.id ? `This is ${message.id}${message.title ? ` (${message.title})` : ''}, which` : 'The file';
    throw new Error(`${what} has no statement, report or notification section. Expected camt.052, camt.053 or camt.054.`);
  }

  const warnings = [];
  const problems = [];
  const statements = containers.map((c, index) => {
    const acct = child(c, 'Acct');
    const st = {
      id: textAt(c, 'Id'),
      sequence: textAt(c, 'ElctrncSeqNb') || textAt(c, 'LglSeqNb'),
      created: textAt(c, 'CreDtTm'),
      account: accountId(acct),
      currency: textAt(acct, 'Ccy'),
      owner: textAt(acct, 'Ownr', 'Nm'),
      balances: [],
      entries: [],
      leftOut: 0,
      check: null,
    };
    const name = containers.length > 1 ? `Statement ${st.id || index + 1}: ` : '';
    const say = (list, text) => list.push(name + text.charAt(0).toUpperCase() + text.slice(1));
    const checkDate = (what, date, of, inRows = false) => {
      if (!date || isRealDate(date)) return;
      say(warnings, `the ${what} ${date} of ${of} is not a real calendar date.${inRows ? ' The CSV has it as the file does.' : ''}`);
    };
    // One item per booked entry, whatever its details are split into, for the balance check.
    const booked = [];

    for (const bal of children(c, 'Bal')) {
      const amt = amountOf(child(bal, 'Amt'));
      const balance = {
        type: textAt(bal, 'Tp', 'CdOrPrtry', 'Cd') || textAt(bal, 'Tp', 'CdOrPrtry', 'Prtry'),
        amount: amt?.amount ?? '',
        currency: amt?.currency ?? '',
        credit: creditOf(bal),
        date: dateOf(child(bal, 'Dt')),
      };
      const of = `the ${balanceTypeName(balance.type)?.toLowerCase() ?? balance.type} balance`;
      if (balance.credit === null) say(warnings, `${of} has no credit or debit mark (CdtDbtInd), so the file does not say whether it is positive or negative.`);
      checkDate('date', balance.date, of);
      st.balances.push(balance);
    }
    if (!st.currency) st.currency = st.balances[0]?.currency ?? '';

    children(c, 'Ntry').forEach((ntry, i) => {
      const amt = amountOf(child(ntry, 'Amt'));
      const base = {
        bookingDate: dateOf(child(ntry, 'BookgDt')),
        valueDate: dateOf(child(ntry, 'ValDt')),
        credit: creditOf(ntry),
        reversal: textAt(ntry, 'RvslInd') === 'true',
        status: textAt(ntry, 'Sts', 'Cd') || textAt(ntry, 'Sts'),
        amount: amt?.amount ?? '',
        currency: amt?.currency ?? '',
        bankRef: textAt(ntry, 'AcctSvcrRef'),
        code: bankTransactionCode(ntry),
        entryInfo: textAt(ntry, 'AddtlNtryInf'),
      };
      // "entry 3 (booked 2026-12-15, reference FT123)": enough to find it in the file.
      const called = (...facts) => `entry ${i + 1}${facts.some(Boolean) ? ` (${facts.filter(Boolean).join(', ')})` : ''}`;
      const reference = base.bankRef && `reference ${base.bankRef}`;
      const of = called(base.bookingDate && `booked ${base.bookingDate}`, reference);

      // The tool does not make up what the file leaves out: an entry without an amount or without a
      // direction is named and kept out of the rows, instead of being exported with a guess.
      const mark = textAt(ntry, 'CdtDbtInd');
      const fault =
        base.amount === ''
          ? 'has no amount (Amt)'
          : toUnits(base.amount) === null
            ? `has the amount "${base.amount}", which is not a plain number`
            : base.credit !== null
              ? null
              : mark
                ? `has the credit or debit mark "${mark}", which is neither CRDT nor DBIT`
                : `has no credit or debit mark (CdtDbtInd), so the file does not say whether its ${`${base.amount} ${base.currency}`.trim()} came in or went out`;
      if (fault) {
        st.leftOut++;
        say(problems, `${of} ${fault}. It is not in the CSV.`);
        return;
      }
      checkDate('booking date', base.bookingDate, called(reference), true);
      checkDate('value date', base.valueDate, of, true);

      // Pending and information-only entries are not part of the booked balance.
      if (!base.status || base.status === 'BOOK') booked.push(base);
      const txs = children(ntry, 'NtryDtls').flatMap((d) => children(d, 'TxDtls'));

      const detail = (tx) => {
        const parties = child(tx, 'RltdPties');
        // The counterparty is the other side: the debtor for money in, the creditor for money out.
        const side = base.credit ? 'Dbtr' : 'Cdtr';
        return {
          endToEndId: textAt(tx, 'Refs', 'EndToEndId'),
          txId: textAt(tx, 'Refs', 'TxId') || textAt(tx, 'Refs', 'AcctSvcrRef'),
          counterparty: partyName(parties, side) || partyName(parties, `Ultmt${side}`),
          counterpartyAccount: accountId(child(parties, `${side}Acct`)),
          remittance: remittance(tx),
          txInfo: textAt(tx, 'AddtlTxInf'),
          code: bankTransactionCode(tx),
        };
      };

      if (txs.length <= 1) {
        const d = txs[0] ? detail(txs[0]) : {};
        st.entries.push({ ...base, ...d, code: d.code || base.code, batch: 1 });
        return;
      }
      // A batch entry: one booked amount covering several underlying transactions. It becomes one
      // row per transaction only when those rows say the same as the booking: the same currency,
      // the same direction, and amounts that add up to the booked amount.
      const own = txs.map((tx) => amountOf(child(tx, 'Amt')) ?? amountOf(find(tx, 'AmtDtls', 'TxAmt', 'Amt')));
      const units = own.map((a) => (a ? toUnits(a.amount) : null));
      const why = !units.every((u) => u !== null)
        ? 'without individual amounts'
        : !own.every((a) => (a.currency || base.currency) === base.currency)
          ? 'with amounts in another currency than the booking'
          : !txs.every((tx) => [null, base.credit].includes(creditOf(tx)))
            ? 'that go in different directions'
            : units.reduce((sum, u) => sum + u, 0n) !== toUnits(base.amount)
              ? 'whose amounts do not add up to the booked amount'
              : null;
      if (why === null) {
        txs.forEach((tx, k) => {
          const d = detail(tx);
          st.entries.push({ ...base, ...d, code: d.code || base.code, amount: own[k].amount, batch: txs.length });
        });
        return;
      }
      // One row for the booking as a whole. It names no counterparty, because it has several.
      st.entries.push({ ...base, entryInfo: [base.entryInfo, `Batch of ${txs.length} transactions`].filter(Boolean).join(' | '), batch: txs.length });
      say(warnings, `${of} is a batch of ${txs.length} transactions ${why}. It is exported as one row with the booked amount.`);
    });

    const outcome = bookedBalanceCheck(st.balances, booked);
    if (outcome.check?.balanced && st.leftOut > 0) {
      // A sum that comes out right proves nothing when entries are missing from it.
      st.unchecked = `${st.leftOut} ${st.leftOut === 1 ? 'entry is' : 'entries are'} not in the CSV`;
    } else {
      st.check = outcome.check ?? null;
      if (outcome.unchecked) st.unchecked = outcome.unchecked;
    }
    return st;
  });

  return { message, statements, warnings, problems, leftOut: statements.reduce((sum, st) => sum + st.leftOut, 0) };
}

/**
 * Opening booked balance + booked entries = closing booked balance. Checked only when the statement
 * has exactly one of each balance, both with a sign, and everything is in one currency.
 * Returns { check } with the figures, or { unchecked } with the reason there are none.
 */
function bookedBalanceCheck(balances, booked) {
  const ofType = (type) => balances.filter((b) => b.type === type);
  const opening = ofType('OPBD').length ? ofType('OPBD') : ofType('PRCD');
  const closing = ofType('CLBD');
  const no = (reason) => ({ unchecked: reason });
  if (opening.length === 0 && closing.length === 0) return no('the file gives no opening and no closing booked balance');
  if (opening.length === 0) return no('the file gives no opening booked balance (OPBD)');
  if (closing.length === 0) return no('the file gives no closing booked balance (CLBD)');
  if (opening.length > 1 || closing.length > 1) return no('the file gives more than one opening or closing booked balance');
  const [from] = opening;
  const [to] = closing;
  if (from.credit === null || to.credit === null) return no('a balance has no credit or debit mark (CdtDbtInd)');
  if (from.currency !== to.currency) return no(`the opening balance is in ${from.currency || 'no stated currency'} and the closing balance in ${to.currency || 'no stated currency'}`);
  const other = booked.find((e) => e.currency !== to.currency);
  if (other) return no(`an entry is in ${other.currency || 'no stated currency'}, while the balances are in ${to.currency}`);
  const check = balanceCheck(from, booked, to);
  return check ? { check } : no('a balance amount could not be read');
}

/** Flat rows for CSV export: one row per entry (or per transaction inside a batch). */
export function camtRows(statements) {
  const rows = [];
  for (const st of statements) {
    for (const e of st.entries) {
      // CdtDbtInd already gives the real direction, also for reversals
      // (a reversal booked as CRDT undoes an earlier debit).
      const signPositive = e.credit;
      rows.push({
        account: st.account,
        statement: st.id,
        booking_date: e.bookingDate,
        value_date: e.valueDate,
        debit_credit: e.credit ? 'CRDT' : 'DBIT',
        amount: (signPositive ? '' : '-') + e.amount,
        currency: e.currency || st.currency,
        status: e.status,
        reversal: e.reversal ? 'yes' : '',
        counterparty: e.counterparty ?? '',
        counterparty_account: e.counterpartyAccount ?? '',
        end_to_end_id: e.endToEndId ?? '',
        bank_reference: e.bankRef || e.txId || '',
        transaction_code: e.code ?? '',
        description: [e.remittance, e.txInfo, e.entryInfo].filter(Boolean).join(' | '),
      });
    }
  }
  return rows;
}

function agentBic(node) {
  if (!node) return '';
  const fi = child(node, 'FinInstnId');
  return (
    textAt(fi, 'BICFI') || textAt(fi, 'BIC') || textAt(fi, 'ClrSysMmbId', 'MmbId') || textAt(fi, 'Nm')
  );
}

function partySummary(node) {
  if (!node) return '';
  const name = textAt(node, 'Nm') || agentBic(node);
  const adr = child(node, 'PstlAdr');
  const place = adr ? [textAt(adr, 'TwnNm'), textAt(adr, 'Ctry')].filter(Boolean).join(', ') : '';
  return [name, place].filter(Boolean).join(' – ');
}

/**
 * Key facts of each credit transfer in pacs.008 / pacs.009 / pain.001.
 * Returns [{ rows: [[label, value], ...] }], empty when the message has no credit transfers.
 */
export function creditTransferSummaries(root) {
  const doc = documentElement(root);
  const out = [];
  for (const tx of descendants(doc, 'CdtTrfTxInf')) {
    const rows = [];
    const add = (label, value) => {
      if (value) rows.push([label, value]);
    };
    const amt = amountOf(child(tx, 'IntrBkSttlmAmt')) ?? amountOf(find(tx, 'Amt', 'InstdAmt'));
    if (amt) add('Amount', `${amt.amount} ${amt.currency}`.trim());
    const instd = amountOf(child(tx, 'InstdAmt'));
    if (instd) add('Instructed amount', `${instd.amount} ${instd.currency}`.trim());
    add('Settlement date', textAt(tx, 'IntrBkSttlmDt'));
    add('End-to-end ID', textAt(tx, 'PmtId', 'EndToEndId'));
    add('Instruction ID', textAt(tx, 'PmtId', 'InstrId'));
    add('Transaction ID', textAt(tx, 'PmtId', 'TxId'));
    add('UETR', textAt(tx, 'PmtId', 'UETR'));
    const bearer = textAt(tx, 'ChrgBr');
    add('Charges', bearer ? `${bearer}${CHARGE_BEARERS[bearer] ? ` – ${CHARGE_BEARERS[bearer]}` : ''}` : '');
    add('Debtor', partySummary(child(tx, 'Dbtr')));
    add('Debtor account', accountId(child(tx, 'DbtrAcct')));
    add('Debtor agent', agentBic(child(tx, 'DbtrAgt')));
    add('Intermediary agent', agentBic(child(tx, 'IntrmyAgt1')));
    add('Creditor agent', agentBic(child(tx, 'CdtrAgt')));
    add('Creditor', partySummary(child(tx, 'Cdtr')));
    add('Creditor account', accountId(child(tx, 'CdtrAcct')));
    add('Remittance information', remittance(tx));
    out.push({ rows });
  }
  return out;
}

/** Key facts from the group header, when there is one. */
export function groupHeaderSummary(root) {
  const hdr = descendants(documentElement(root), 'GrpHdr')[0];
  if (!hdr) return [];
  const rows = [];
  const add = (label, value) => {
    if (value) rows.push([label, value]);
  };
  add('Message ID', textAt(hdr, 'MsgId'));
  add('Created', textAt(hdr, 'CreDtTm'));
  add('Number of transactions', textAt(hdr, 'NbOfTxs'));
  add('Control sum', textAt(hdr, 'CtrlSum'));
  const total = amountOf(child(hdr, 'TtlIntrBkSttlmAmt'));
  if (total) add('Total settlement amount', `${total.amount} ${total.currency}`.trim());
  add('Settlement method', textAt(hdr, 'SttlmInf', 'SttlmMtd'));
  add('Instructing agent', agentBic(child(hdr, 'InstgAgt')));
  add('Instructed agent', agentBic(child(hdr, 'InstdAgt')));
  add('Initiating party', textAt(hdr, 'InitgPty', 'Nm'));
  return rows;
}

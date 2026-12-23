// ISO 20022 helpers: element names, message identification, account-statement
// extraction (camt.052 / camt.053 / camt.054) and credit-transfer summaries.
import { child, children, descendants, find, parseXml, textAt } from './xml.js';
import { balanceCheck } from './money.js';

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
 * Returns { message, statements: [{id, account, currency, owner, balances, entries}], warnings }.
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
  const statements = containers.map((c) => {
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
      check: null,
    };
    // One item per booked entry, whatever its details are split into, for the balance check.
    const booked = [];

    for (const bal of children(c, 'Bal')) {
      const amt = amountOf(child(bal, 'Amt'));
      st.balances.push({
        type: textAt(bal, 'Tp', 'CdOrPrtry', 'Cd') || textAt(bal, 'Tp', 'CdOrPrtry', 'Prtry'),
        amount: amt?.amount ?? '',
        currency: amt?.currency ?? '',
        credit: textAt(bal, 'CdtDbtInd') !== 'DBIT',
        date: dateOf(child(bal, 'Dt')),
      });
    }
    if (!st.currency) st.currency = st.balances[0]?.currency ?? '';

    for (const ntry of children(c, 'Ntry')) {
      const amt = amountOf(child(ntry, 'Amt'));
      const base = {
        bookingDate: dateOf(child(ntry, 'BookgDt')),
        valueDate: dateOf(child(ntry, 'ValDt')),
        credit: textAt(ntry, 'CdtDbtInd') === 'CRDT',
        reversal: textAt(ntry, 'RvslInd') === 'true',
        status: textAt(ntry, 'Sts', 'Cd') || textAt(ntry, 'Sts'),
        amount: amt?.amount ?? '',
        currency: amt?.currency ?? '',
        bankRef: textAt(ntry, 'AcctSvcrRef'),
        code: bankTransactionCode(ntry),
        entryInfo: textAt(ntry, 'AddtlNtryInf'),
      };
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
      } else {
        // A batch entry: one booked amount covering several underlying transactions.
        const own = txs.map((tx) => amountOf(child(tx, 'Amt')) ?? amountOf(find(tx, 'AmtDtls', 'TxAmt', 'Amt')));
        if (own.every((a) => a && a.amount)) {
          txs.forEach((tx, i) => {
            const d = detail(tx);
            st.entries.push({ ...base, ...d, code: d.code || base.code, amount: own[i].amount, currency: own[i].currency || base.currency, batch: txs.length });
          });
        } else {
          st.entries.push({ ...base, ...detail(txs[0]), code: base.code, batch: txs.length });
          warnings.push(
            `Entry ${base.bankRef || base.bookingDate} is a batch of ${txs.length} transactions without individual amounts; it is exported as one row.`,
          );
        }
      }
    }
    st.check = bookedBalanceCheck(st.balances, booked);
    return st;
  });

  return { message, statements, warnings };
}

/**
 * Opening booked balance + booked entries = closing booked balance. Checked only when the statement
 * has exactly one of each balance and everything is in one currency; otherwise null (not checked).
 */
function bookedBalanceCheck(balances, booked) {
  const ofType = (type) => balances.filter((b) => b.type === type);
  const opening = ofType('OPBD').length ? ofType('OPBD') : ofType('PRCD');
  const closing = ofType('CLBD');
  if (opening.length !== 1 || closing.length !== 1) return null;
  const currency = closing[0].currency;
  if (opening[0].currency !== currency || booked.some((e) => e.currency !== currency)) return null;
  return balanceCheck(opening[0], booked, closing[0]);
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

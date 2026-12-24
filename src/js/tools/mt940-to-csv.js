import { parseStatements, statementRows } from '../lib/swift-mt.js';
import { MT940 } from '../samples.js';
import { balanceText, setupStatementTool } from './statement-tool.js';

const columns = [
  { key: 'account', label: 'Account', class: 'mono nowrap', fold: true },
  { key: 'statement', label: 'Statement', class: 'nowrap', fold: true },
  { key: 'value_date', label: 'Value date', class: 'nowrap', role: 'date' },
  { key: 'entry_date', label: 'Entry date', class: 'nowrap' },
  { key: 'debit_credit', label: 'Debit/Credit' },
  { key: 'amount', label: 'Amount', numeric: true, role: 'amount' },
  { key: 'currency', label: 'Currency', fold: true },
  { key: 'type', label: 'Type' },
  { key: 'reference', label: 'Reference', class: 'mono nowrap' },
  { key: 'bank_reference', label: 'Bank reference', class: 'mono nowrap' },
  { key: 'description', label: 'Description', class: 'wide', role: 'text' },
];

setupStatementTool({
  samples: { mt940: MT940 },
  columns,
  defaultName: 'statement',
  toolName: 'MT940 to CSV converter',
  slug: 'mt940-to-csv',
  mismatchHint: 'A statement line may be missing or unreadable, or the file was cut off. Compare the :61: lines and the closing balance in :62F: with the bank’s original.',
  convert(text) {
    const { statements, warnings, problems, leftOut } = parseStatements(text);
    return {
      warnings,
      problems,
      leftOut,
      rows: statementRows(statements),
      summaries: statements.map((st) => ({
        items: [
          ['Account', st.account ?? '–'],
          ['Statement', st.statementNumber ?? '–'],
          ['Opening balance', st.opening ? balanceText(st.opening.credit, st.opening.amount, st.opening.currency) : '–', 'money'],
          ['Closing balance', st.closing ? balanceText(st.closing.credit, st.closing.amount, st.closing.currency) : '–', 'money'],
          ['Entries', st.transactions.length],
        ],
        check: st.check,
        unchecked: st.unchecked,
        currency: st.currency,
      })),
    };
  },
});

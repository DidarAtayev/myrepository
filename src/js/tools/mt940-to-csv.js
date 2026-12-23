import { parseStatements, statementRows } from '../lib/swift-mt.js';
import { MT940 } from '../samples.js';
import { balanceText, setupStatementTool } from './statement-tool.js';

const columns = [
  { key: 'account', label: 'Account', class: 'mono nowrap' },
  { key: 'statement', label: 'Statement', class: 'nowrap' },
  { key: 'value_date', label: 'Value date', class: 'nowrap' },
  { key: 'entry_date', label: 'Entry date', class: 'nowrap' },
  { key: 'debit_credit', label: 'Debit/Credit' },
  { key: 'amount', label: 'Amount', numeric: true },
  { key: 'currency', label: 'Currency' },
  { key: 'type', label: 'Type' },
  { key: 'reference', label: 'Reference', class: 'mono nowrap' },
  { key: 'bank_reference', label: 'Bank reference', class: 'mono nowrap' },
  { key: 'description', label: 'Description', class: 'wide' },
];

setupStatementTool({
  samples: { mt940: MT940 },
  columns,
  defaultName: 'statement',
  convert(text) {
    const { statements, warnings } = parseStatements(text);
    return {
      warnings,
      rows: statementRows(statements),
      summaries: statements.map((st) => [
        ['Account', st.account ?? '–'],
        ['Statement', st.statementNumber ?? '–'],
        ['Opening balance', st.opening ? balanceText(st.opening.credit, st.opening.amount, st.opening.currency) : '–'],
        ['Closing balance', st.closing ? balanceText(st.closing.credit, st.closing.amount, st.closing.currency) : '–'],
        ['Entries', st.transactions.length],
        ['Balance check', st.balanced === undefined ? 'not possible' : st.balanced ? 'passed' : 'FAILED'],
      ]),
    };
  },
});

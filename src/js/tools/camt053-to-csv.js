import { balanceTypeName, camtRows, parseCamt } from '../lib/iso20022.js';
import { CAMT053 } from '../samples.js';
import { balanceText, setupStatementTool } from './statement-tool.js';

const columns = [
  { key: 'account', label: 'Account', class: 'mono nowrap', fold: true },
  { key: 'statement', label: 'Statement', class: 'nowrap', fold: true },
  { key: 'booking_date', label: 'Booking date', class: 'nowrap', role: 'date' },
  { key: 'value_date', label: 'Value date', class: 'nowrap' },
  { key: 'debit_credit', label: 'Debit/Credit' },
  { key: 'amount', label: 'Amount', numeric: true, role: 'amount' },
  { key: 'currency', label: 'Currency', fold: true },
  { key: 'status', label: 'Status', fold: true },
  { key: 'reversal', label: 'Reversal', fold: true },
  { key: 'counterparty', label: 'Counterparty', class: 'mid', role: 'title' },
  { key: 'counterparty_account', label: 'Counterparty account', class: 'mono nowrap' },
  { key: 'end_to_end_id', label: 'End-to-end ID', class: 'mono nowrap' },
  { key: 'transaction_id', label: 'Transaction ID', class: 'mono nowrap', fold: true },
  { key: 'bank_reference', label: 'Bank reference', class: 'mono nowrap' },
  { key: 'transaction_code', label: 'Transaction code', class: 'mono nowrap' },
  { key: 'description', label: 'Description', class: 'wide', role: 'text' },
];

setupStatementTool({
  samples: { camt053: CAMT053 },
  columns,
  defaultName: 'statement',
  toolName: 'camt.053 to CSV converter',
  slug: 'camt053-to-csv',
  mismatchHint: 'An entry may be missing, or the file was cut off. Compare the booked entries (Ntry) and the closing booked balance (CLBD) with the bank’s original.',
  convert(text) {
    const { message, statements, warnings, problems, leftOut } = parseCamt(text);
    return {
      warnings,
      problems,
      leftOut,
      rows: camtRows(statements),
      summaries: statements.map((st) => ({
        items: [
          ['Message', message.id ?? 'unknown'],
          ['Account', st.account || '–'],
          ['Statement', st.id || '–'],
          ...st.balances.map((b) => [
            `${balanceTypeName(b.type) ?? b.type} balance`,
            `${balanceText(b.credit, b.amount, b.currency)}${b.date ? ` on ${b.date}` : ''}`,
            'money',
          ]),
          ['Entries', st.entries.length],
        ],
        check: st.check,
        unchecked: st.unchecked,
        currency: st.checkCurrency,
      })),
    };
  },
});

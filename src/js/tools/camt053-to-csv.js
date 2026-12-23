import { balanceTypeName, camtRows, parseCamt } from '../lib/iso20022.js';
import { CAMT053 } from '../samples.js';
import { balanceText, setupStatementTool } from './statement-tool.js';

const columns = [
  { key: 'account', label: 'Account', class: 'mono nowrap' },
  { key: 'statement', label: 'Statement', class: 'nowrap' },
  { key: 'booking_date', label: 'Booking date', class: 'nowrap' },
  { key: 'value_date', label: 'Value date', class: 'nowrap' },
  { key: 'debit_credit', label: 'Debit/Credit' },
  { key: 'amount', label: 'Amount', numeric: true },
  { key: 'currency', label: 'Currency' },
  { key: 'status', label: 'Status' },
  { key: 'reversal', label: 'Reversal' },
  { key: 'counterparty', label: 'Counterparty', class: 'mid' },
  { key: 'counterparty_account', label: 'Counterparty account', class: 'mono nowrap' },
  { key: 'end_to_end_id', label: 'End-to-end ID', class: 'mono nowrap' },
  { key: 'bank_reference', label: 'Bank reference', class: 'mono nowrap' },
  { key: 'transaction_code', label: 'Transaction code', class: 'mono nowrap' },
  { key: 'description', label: 'Description', class: 'wide' },
];

setupStatementTool({
  samples: { camt053: CAMT053 },
  columns,
  defaultName: 'statement',
  convert(text) {
    const { message, statements, warnings } = parseCamt(text);
    return {
      warnings,
      rows: camtRows(statements),
      summaries: statements.map((st) => [
        ['Message', message.id ?? 'unknown'],
        ['Account', st.account || '–'],
        ['Statement', st.id || '–'],
        ...st.balances.map((b) => [
          `${balanceTypeName(b.type) ?? b.type} balance`,
          `${balanceText(b.credit, b.amount, b.currency)}${b.date ? ` on ${b.date}` : ''}`,
        ]),
        ['Entries', st.entries.length],
      ]),
    };
  },
});

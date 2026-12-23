// Shared page logic for the statement converters (MT940 and camt.053).
import { toCsv } from '../lib/csv.js';
import { $, copyText, dataTable, download, h, notice, show, stats, wireInput } from './ui.js';

const PREVIEW_ROWS = 500;

/**
 * convert(text) must return { summaries: [[label, value], ...][], rows, warnings }.
 * columns: [{ key, label, numeric?, class? }]
 */
export function setupStatementTool({ samples, convert, columns, defaultName }) {
  const csvOf = (rows) =>
    toCsv(columns, rows, { delimiter: $('#delimiter').value, decimal: $('#decimal').value });

  const { input } = wireInput({
    samples,
    run(text) {
      if (text.trim() === '') return show();
      let result;
      try {
        result = convert(text);
      } catch (e) {
        return show(notice('error', e.message));
      }
      const { summaries, rows, warnings } = result;
      const base = (input.dataset.filename ?? defaultName).replace(/\.[^.]+$/, '');

      const downloadButton = h(
        'button',
        {
          type: 'button',
          class: 'btn primary',
          // The byte-order mark makes Excel read the file as UTF-8.
          onclick: () => download(`${base}.csv`, `\uFEFF${csvOf(rows)}`, 'text/csv'),
        },
        `Download CSV (${rows.length} row${rows.length === 1 ? '' : 's'})`,
      );
      const copyButton = h('button', { type: 'button', class: 'btn', onclick: (e) => copyText(csvOf(rows), e.currentTarget) }, 'Copy CSV');

      show(
        warnings.map((w) => notice('warn', w)),
        rows.length === 0 ? notice('warn', 'The statement was read, but it contains no entries.') : null,
        summaries.map((items) => stats(items)),
        rows.length ? h('div', { class: 'panel-head' }, h('h2', null, 'Entries'), h('div', { class: 'actions' }, copyButton, downloadButton)) : null,
        rows.length
          ? dataTable(
              columns.map((c) => ({ ...c, class: c.numeric ? 'num' : c.class })),
              rows.slice(0, PREVIEW_ROWS),
              { cellClass: (c, row) => (c.numeric && String(row[c.key]).startsWith('-') ? 'neg' : null) },
            )
          : null,
        rows.length > PREVIEW_ROWS
          ? h('p', { class: 'hint' }, `Showing the first ${PREVIEW_ROWS} of ${rows.length} rows. The CSV file contains all of them.`)
          : null,
      );
    },
  });
}

/** "C 1234.50 EUR" style balance text. */
export function balanceText(credit, amount, currency) {
  return `${credit ? '' : '-'}${amount} ${currency ?? ''}`.trim();
}

// Shared page logic for the statement converters (MT940 and camt.053).
import { separatorsFor, statementMarks, toCsv } from '../lib/csv.js';
import { $, copyText, dataTable, download, elsewhere, encodingDoubt, excelHint, figure, h, notice, show, stats, wireInput } from './ui.js';

const PREVIEW_ROWS = 500;

// Said next to the export when the encoding of the opened file is not certain. The line under the
// input box says it first, but on a phone that line is off screen by the time the result is shown,
// and the balance check passes whatever the letters look like.
function encodingReview() {
  const doubt = encodingDoubt();
  if (!doubt) return null;
  const why = doubt.how === 'assumed'
    ? `${doubt.name} does not say which encoding it uses, and it was read as Windows-1252.`
    : `Some bytes of ${doubt.name} have no meaning in ${doubt.encoding} and are shown as \uFFFD.`;
  return h(
    'div',
    { class: 'notice warn encoding-review' },
    h('strong', null, 'Check the text before you export. '),
    `${why} If names or descriptions look wrong, choose the encoding first. The balance check covers the amounts only.`,
    h('button', { type: 'button', class: 'btn', onclick: doubt.choose }, 'Choose the encoding'),
  );
}

// A broken file can repeat one fault on every line. The first few say what is wrong.
const SHOWN = 5;

/** A list of messages of one kind, cut short when it is long. */
function notices(kind, list) {
  const rest = list.length - SHOWN;
  return [
    list.slice(0, SHOWN).map((text) => notice(kind, text)),
    rest > 0 ? notice(kind, `And ${rest} more message${rest === 1 ? '' : 's'} of this kind.`) : null,
  ];
}

/** The outcome of the balance check, set like the closing line of a statement. */
function verdict(check, currency, mismatchHint, unchecked) {
  // No verdict is not the same as a good one, so the reason is said where the verdict would stand.
  if (!check) return unchecked ? h('p', { class: 'verdict none' }, h('strong', null, 'Balance check not done'), h('span', null, unchecked)) : null;
  const money = (v) => `${v} ${currency ?? ''}`.trim();
  if (check.balanced) {
    // The sum itself, so the reader can see what was compared: opening, then the entries, then closing.
    const down = check.movement.startsWith('-');
    const sum = [figure(check.opening), down ? ' − ' : ' + ', figure(check.movement.replace('-', '')), ' = ', figure(money(check.reported))];
    return h('p', { class: 'verdict ok' }, h('strong', null, 'Balance check passed'), h('span', { title: 'Opening balance, plus or minus the entries, equals the closing balance' }, sum));
  }
  return h(
    'div',
    { class: 'verdict bad', role: 'alert' },
    h('p', null, h('strong', null, 'Balance check failed'), h('span', null, 'difference ', figure(money(check.difference)))),
    stats([
      ['Opening + entries', figure(money(check.expected))],
      ['Statement says', figure(money(check.reported))],
      ['Difference', figure(money(check.difference))],
    ]),
    h('p', { class: 'sub' }, mismatchHint),
  );
}

/**
 * convert(text) must return { summaries, rows, warnings, problems, leftOut }, where each summary is
 * { items: [[label, value, 'money'?], ...], check?: { balanced, expected, reported, difference },
 * unchecked?: the reason there is no check, currency? }. `problems` name what is missing from the rows
 * or contradicts itself in the file, and `leftOut` counts the entries that are not in the rows.
 * An item marked 'money' is an amount, and is shown with its thousands set apart.
 * columns: [{ key, label, numeric?, class?, role?, fold? }]. A column marked `fold` is left out of
 * the table on the page when it has the same value on every row; the CSV always has every column.
 */
export function setupStatementTool({ samples, convert, columns, defaultName, mismatchHint, toolName, slug }) {
  const csvOf = (rows) =>
    toCsv(columns, rows, { delimiter: $('#delimiter').value, decimal: $('#decimal').value });

  // The separators start from the language of the browser, and a line says so: the choice stays the
  // visitor's, and the line goes when they have made it.
  const language = navigator.languages?.[0] ?? navigator.language ?? 'en';
  const fit = separatorsFor(language);
  if (fit.delimiter !== $('#delimiter').value || fit.decimal !== $('#decimal').value) {
    $('#delimiter').value = fit.delimiter;
    $('#decimal').value = fit.decimal;
    const note = h(
      'p',
      { class: 'hint', id: 'separator-note' },
      `Set for the language of your browser (${language}): ${fit.delimiter === ';' ? 'semicolon' : 'comma'} between the columns, decimal ${fit.decimal === ',' ? 'comma' : 'dot'}. Change them if your Excel is set differently.`,
    );
    $('#decimal').closest('.options').after(note);
    for (const id of ['#delimiter', '#decimal']) $(id).addEventListener('change', () => note.remove());
  }

  const { input } = wireInput({
    samples,
    run(text) {
      if (text.trim() === '') return show();
      let result;
      try {
        result = convert(text);
      } catch (e) {
        return show(notice('error', e.message), elsewhere(text, slug));
      }
      const { summaries, rows, warnings, problems = [], leftOut = 0 } = result;
      // The buttons say so themselves when entries are missing: the file may be opened long after this page is closed.
      const what = leftOut > 0 ? 'incomplete CSV' : 'CSV';
      const base = (input.dataset.filename ?? defaultName).replace(/\.[^.]+$/, '');
      // A failed balance check is said in the name of the file as well: the file may be passed on
      // without this page. The rows and the columns stay what they are.
      const marks = statementMarks({ leftOut, summaries });

      const downloadButton = h(
        'button',
        {
          type: 'button',
          class: 'btn primary',
          // The byte-order mark makes Excel read the file as UTF-8.
          // The name of the file says it too, for whoever is sent the file alone.
          onclick: () => download(`${base}${marks.suffix}.csv`, `\uFEFF${csvOf(rows)}`, 'text/csv'),
        },
        `Download ${what} (${rows.length} row${rows.length === 1 ? '' : 's'})`,
      );
      // Tabs between the cells: a paste into a spreadsheet fills one cell for each value, whatever
      // the separator of the file is. The decimal mark is the chosen one.
      const copyButton = h(
        'button',
        { type: 'button', class: 'btn', onclick: (e) => copyText(toCsv(columns, rows, { delimiter: '\t', decimal: $('#decimal').value }), e.currentTarget) },
        leftOut > 0 ? 'Copy incomplete table' : 'Copy as a table',
      );
      // The same rows as JSON, under the names of the columns. Amounts keep the dot as their decimal mark.
      const jsonOf = () =>
        JSON.stringify(
          {
            tool: `${toolName} (payfiletools.com)`,
            ...(leftOut > 0 ? { entriesLeftOut: leftOut } : {}),
            ...(problems.length ? { problems } : {}),
            ...(warnings.length ? { warnings } : {}),
            statements: summaries.map((s) => ({
              ...Object.fromEntries(s.items.map(([label, text]) => [label, String(text)])),
              ...(s.check ? { balanceCheck: s.check.balanced ? 'passed' : 'failed' } : s.unchecked ? { balanceCheck: `not done: ${s.unchecked}` } : {}),
            })),
            entries: rows.map((row) => Object.fromEntries(columns.map((c) => [c.label, String(row[c.key] ?? '')]))),
          },
          null,
          2,
        );
      const jsonButton = h('button', { type: 'button', class: 'btn', onclick: () => download(`${base}${marks.suffix}.json`, `${jsonOf()}\n`, 'application/json') }, leftOut > 0 ? 'Download incomplete JSON' : 'Download JSON');

      const value = (row, c) => String(row[c.key] ?? '');
      const folded = columns.filter((c) => c.fold && rows.length > 0 && rows.every((row) => value(row, c) === value(rows[0], c)));
      const shown = columns.filter((c) => !folded.includes(c));
      // What the summary above already shows (the account, the currency) is named here without its value.
      const above = summaries.flatMap((s) => s.items.map((item) => String(item[1])));
      const same = folded
        .filter((c) => value(rows[0], c) !== '')
        .map((c) => (above.some((text) => text.includes(value(rows[0], c))) ? c.label.toLowerCase() : `${c.label.toLowerCase()} (${value(rows[0], c)})`));

      show(
        leftOut > 0
          ? notice('error', `${leftOut} ${leftOut === 1 ? 'entry of this file is' : 'entries of this file are'} not in the CSV. The tool leaves out what it cannot read for certain; it does not guess.`)
          : null,
        notices('error', problems),
        notices('warn', warnings),
        // No statement came out of the text: it may be meant for another tool.
        summaries.length === 0 ? elsewhere(text, slug) : null,
        rows.length === 0 && leftOut === 0 ? notice('warn', 'The statement was read, but it contains no entries.') : null,
        rows.length ? encodingReview() : null,
        // The download comes first, so it is on screen as soon as the file has been read.
        rows.length ? h('div', { class: 'panel-head' }, h('h2', null, 'Result'), h('div', { class: 'actions' }, copyButton, jsonButton, downloadButton)) : null,
        rows.length && marks.mismatch > 0
          ? h(
              'p',
              { class: 'notice warn export-note' },
              h('strong', null, summaries.length === 1 ? 'The balance check failed.' : `The balance check failed for ${marks.mismatch} of ${summaries.length} statements.`),
              ` The downloaded file is named ${base}${marks.suffix}.csv, so that whoever receives it can see this. A copied table has no such mark. The rows are those of the file: the difference by itself does not say whether an entry is missing or a balance is wrong.`,
            )
          : null,
        rows.length ? excelHint(columns, rows) : null,
        summaries.map((s) => [
          stats(s.items.map(([label, text, kind]) => [label, kind === 'money' ? figure(text) : text])),
          verdict(s.check, s.currency, mismatchHint, s.unchecked),
        ]),
        rows.length ? h('div', { class: 'panel-head' }, h('h2', null, 'Entries')) : null,
        same.length
          ? h('p', { class: 'hint' }, `The CSV has all ${columns.length} columns. The same on every row and not repeated here: ${same.join(', ')}.`)
          : null,
        rows.length
          ? dataTable(
              shown.map((c) => ({ ...c, class: c.numeric ? 'num' : c.class, format: c.numeric ? figure : undefined })),
              rows.slice(0, PREVIEW_ROWS),
              { tableClass: 'entries', cellClass: (c, row) => (c.numeric && String(row[c.key]).startsWith('-') ? 'neg' : null) },
            )
          : null,
        rows.length > PREVIEW_ROWS
          ? h('p', { class: 'hint' }, `Showing the first ${PREVIEW_ROWS} of ${rows.length} rows. The CSV file contains all of them.`)
          : null,
      );
    },
  });
}

/** A balance as text: "-1234.50 EUR" for a debit balance. `credit` is null when the file gives no sign. */
export function balanceText(credit, amount, currency) {
  return `${credit === false ? '-' : ''}${amount} ${currency ?? ''}`.trim() + (credit === null ? ' (sign not stated)' : '');
}

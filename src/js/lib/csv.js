// CSV writer for statement exports.

/**
 * Spreadsheet programs run cells that start with = + - @ as formulas. Bank narrative text is
 * written by third parties, so such cells get a leading apostrophe to keep them as text.
 */
function neutralise(value) {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function quote(value, delimiter) {
  return value.includes('"') || value.includes(delimiter) || /[\r\n]/.test(value)
    ? `"${value.replace(/"/g, '""')}"`
    : value;
}

/**
 * Builds CSV text.
 *  columns: [{ key, label, numeric? }]
 *  options.delimiter: ',' or ';' (semicolon is what Excel expects in most of Europe)
 *  options.decimal: '.' or ',' for numeric columns
 */
export function toCsv(columns, rows, { delimiter = ',', decimal = '.' } = {}) {
  const lines = [columns.map((c) => quote(c.label, delimiter)).join(delimiter)];
  for (const row of rows) {
    lines.push(
      columns
        .map((c) => {
          let v = String(row[c.key] ?? '');
          if (c.numeric) v = decimal === ',' ? v.replace('.', ',') : v;
          else v = neutralise(v);
          return quote(v, delimiter);
        })
        .join(delimiter),
    );
  }
  return lines.join('\r\n') + '\r\n';
}

// Where numbers are written with a dot and a spreadsheet program still parts its columns with a semicolon.
const SEMICOLON_WITH_DOT = /-(?:CH|LI)\b/i;

/**
 * The column separator and the decimal mark that a spreadsheet program is most likely set to where
 * numbers are written the way `language` writes them (a tag such as "de-DE"): a semicolon and a
 * decimal comma where the decimal mark is a comma, a comma and a dot elsewhere. This is where the
 * choice on the page starts. The visitor sees it and can change it: a page cannot read the settings
 * of the program that will open the file.
 */
export function separatorsFor(language) {
  let decimal = '.';
  try {
    const mark = new Intl.NumberFormat(language).formatToParts(1.5).find((part) => part.type === 'decimal')?.value;
    if (mark === ',') decimal = ',';
  } catch {
    // Not a language tag: the separators stay as they are for English.
  }
  return { delimiter: decimal === ',' || SEMICOLON_WITH_DOT.test(String(language)) ? ';' : ',', decimal };
}

/**
 * The marks that the name of an exported statement carries after its base name, for whoever is sent
 * the file alone: "-incomplete" when entries of the file are not in the rows, "-balance-mismatch"
 * when the balances of at least one statement do not add up. A check that could not be done is
 * neither of them: every entry is in the rows, and nothing was found to be wrong.
 * Returns { suffix, mismatch }, where mismatch counts the statements whose check failed.
 */
export function statementMarks({ leftOut = 0, summaries = [] }) {
  const mismatch = summaries.filter((s) => s.check && !s.check.balanced).length;
  return { suffix: `${leftOut > 0 ? '-incomplete' : ''}${mismatch > 0 ? '-balance-mismatch' : ''}`, mismatch };
}

// What Excel does, left to itself, with a cell that it takes for more than text. Microsoft describes
// each of these: leading zeros are removed, a long number keeps its first 15 digits, digits around
// the letter E become a number in scientific notation, and 1/2 or 3-4 becomes a date.
const CHANGED_BY_EXCEL = [
  ['zeros', /^0\d+$/],
  ['digits', /^\d{16,}$/],
  ['exponent', /^\d+E\d+$/i],
  ['date', /^\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?$/],
];

/**
 * The text columns in which Excel would change at least one value when it opens the CSV by itself
 * or takes the pasted table: [{ label, example, why }], with the first such value of each column and
 * `why` one of 'zeros', 'digits', 'exponent', 'date'. Columns marked numeric are meant to become
 * numbers and are not looked at. A date written as 2026-12-15 becomes a date cell and is none of these.
 */
export function changedByExcel(columns, rows) {
  const found = [];
  for (const column of columns) {
    if (column.numeric) continue;
    for (const row of rows) {
      const value = String(row[column.key] ?? '').trim();
      const hit = value === '' ? null : CHANGED_BY_EXCEL.find(([, shape]) => shape.test(value));
      if (hit) {
        found.push({ label: column.label, example: value, why: hit[0] });
        break;
      }
    }
  }
  return found;
}

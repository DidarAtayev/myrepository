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

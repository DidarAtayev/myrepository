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

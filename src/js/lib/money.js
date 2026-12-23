// Exact arithmetic on decimal amounts written as text ("12500.00"), with no floating point.
// Amounts are held as whole numbers of 1/100000, the finest unit ISO 20022 allows.

const SCALE = 5;

// A decimal number as XML Schema writes it: an optional "+", then digits, a point, or both.
// A minus is left out on purpose: the amounts of these files are never negative, their direction
// is a field of its own.
const DECIMAL = /^\+?(\d*)(?:\.(\d*))?$/;

function digitsOf(amount) {
  const m = DECIMAL.exec(String(amount ?? '').trim());
  return m && (m[1] !== '' || (m[2] ?? '') !== '') ? { whole: m[1] || '0', frac: m[2] ?? '' } : null;
}

/** Is the text a decimal number at all, whatever its number of decimals? */
export function isDecimal(amount) {
  return digitsOf(amount) !== null;
}

/**
 * The amount as a spreadsheet reads it: "+100.00" gives "100.00", ".50" gives "0.50" and "100."
 * gives "100". Digits are never added or dropped otherwise. Null when the text is not a decimal number.
 */
export function plainAmount(amount) {
  const d = digitsOf(amount);
  return d && `${d.whole}${d.frac === '' ? '' : `.${d.frac}`}`;
}

/**
 * "1840.50" to a BigInt count of units, or null when the text is not a decimal amount, or has more
 * decimals that count than the scale holds. Zeros at the end do not count: "100.000000" is 100.
 */
export function toUnits(amount) {
  const d = digitsOf(amount);
  if (!d) return null;
  const frac = d.frac.replace(/0+$/, '');
  return frac.length > SCALE ? null : BigInt(d.whole + frac.padEnd(SCALE, '0'));
}

/** Units back to text: at least two decimals, and no needless zeros after them. */
export function fromUnits(units) {
  const digits = (units < 0n ? -units : units).toString().padStart(SCALE + 1, '0');
  const frac = digits.slice(-SCALE).replace(/0{1,3}$/, '');
  return `${units < 0n ? '-' : ''}${digits.slice(0, -SCALE)}.${frac}`;
}

/** The digits of a whole number in groups of three, counted from the right: "12500" gives ["12", "500"]. */
export function groupDigits(digits) {
  const groups = [];
  for (let end = digits.length; end > 0; end -= 3) groups.unshift(digits.slice(Math.max(0, end - 3), end));
  return groups;
}

/**
 * Does opening + movements equal closing? Each argument is { credit, amount }.
 * Returns { balanced, opening, movement, expected, reported, difference } as text amounts,
 * or null when an amount cannot be read.
 */
export function balanceCheck(opening, movements, closing) {
  const signed = (x) => {
    const units = toUnits(x.amount);
    return units === null ? null : x.credit ? units : -units;
  };
  const start = signed(opening);
  const end = signed(closing);
  const moves = movements.map(signed);
  if (start === null || end === null || moves.includes(null)) return null;
  const expected = moves.reduce((sum, m) => sum + m, start);
  const gap = end - expected;
  return {
    balanced: gap === 0n,
    opening: fromUnits(start),
    movement: fromUnits(expected - start),
    expected: fromUnits(expected),
    reported: fromUnits(end),
    difference: fromUnits(gap < 0n ? -gap : gap),
  };
}

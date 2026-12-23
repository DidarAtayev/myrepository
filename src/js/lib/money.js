// Exact arithmetic on decimal amounts written as text ("12500.00"), with no floating point.
// Amounts are held as whole numbers of 1/100000, the finest unit ISO 20022 allows.

const SCALE = 5;

/** "1840.50" to a BigInt count of units, or null when the text is not a plain decimal amount. */
export function toUnits(amount) {
  const m = /^(\d+)(?:\.(\d*))?$/.exec(String(amount ?? '').trim());
  if (!m || (m[2] ?? '').length > SCALE) return null;
  return BigInt(m[1] + (m[2] ?? '').padEnd(SCALE, '0'));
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

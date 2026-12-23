import test from 'node:test';
import assert from 'node:assert/strict';
import { balanceCheck, fromUnits, groupDigits, isDecimal, plainAmount, toUnits } from '../src/js/lib/money.js';

test('reads decimal amounts exactly', () => {
  assert.equal(toUnits('12500.00'), 1250000000n);
  assert.equal(toUnits('100.'), 10000000n);
  assert.equal(toUnits('7'), 700000n);
  assert.equal(toUnits('0.12345'), 12345n);
});

test('refuses text that is not a plain amount', () => {
  for (const bad of ['', 'abc', '-5.00', '1,50', '1.234567', '1e3', '+', '.', '+.', '1.2.3', '++1', undefined]) assert.equal(toUnits(bad), null, String(bad));
});

test('reads the spellings of a decimal number that XML Schema allows', () => {
  assert.equal(toUnits('+100.00'), toUnits('100'));
  assert.equal(toUnits('.50'), toUnits('0.5'));
  // Zeros at the end add nothing, however many there are.
  assert.equal(toUnits('100.000000'), toUnits('100'));
  assert.equal(toUnits('0.1234500'), 12345n);
  assert.deepEqual(['+100.00', '.50', '100.', '100.000000', '007'].map(plainAmount), ['100.00', '0.50', '100', '100.000000', '007']);
  assert.deepEqual(['abc', '-1', '', '.'].map(plainAmount), [null, null, null, null]);
  assert.deepEqual(['1.234567', 'abc', '-1'].map(isDecimal), [true, false, false]);
});

test('writes amounts with at least two decimals', () => {
  assert.equal(fromUnits(toUnits('35945.25')), '35945.25');
  assert.equal(fromUnits(toUnits('100')), '100.00');
  assert.equal(fromUnits(toUnits('0.125')), '0.125');
  assert.equal(fromUnits(-toUnits('1.5')), '-1.50');
  assert.equal(fromUnits(0n), '0.00');
});

test('adds without floating-point error', () => {
  // 0.1 + 0.2 is not 0.3 in floating point; it must be here.
  const check = balanceCheck({ credit: true, amount: '0.10' }, [{ credit: true, amount: '0.20' }], { credit: true, amount: '0.30' });
  assert.deepEqual(check, { balanced: true, opening: '0.10', movement: '0.20', expected: '0.30', reported: '0.30', difference: '0.00' });
});

test('gives the gap when the closing balance is off, whichever way', () => {
  const opening = { credit: true, amount: '100.00' };
  const moves = [{ credit: false, amount: '150.00' }, { credit: true, amount: '20.00' }];
  assert.deepEqual(balanceCheck(opening, moves, { credit: false, amount: '29.00' }), { balanced: false, opening: '100.00', movement: '-130.00', expected: '-30.00', reported: '-29.00', difference: '1.00' });
  assert.deepEqual(balanceCheck(opening, moves, { credit: false, amount: '31.00' }), { balanced: false, opening: '100.00', movement: '-130.00', expected: '-30.00', reported: '-31.00', difference: '1.00' });
});

test('does not guess when an amount cannot be read', () => {
  assert.equal(balanceCheck({ credit: true, amount: '100.00' }, [{ credit: true, amount: 'n/a' }], { credit: true, amount: '100.00' }), null);
});

test('groupDigits sets a whole number in groups of three from the right', () => {
  assert.deepEqual(groupDigits('7'), ['7']);
  assert.deepEqual(groupDigits('999'), ['999']);
  assert.deepEqual(groupDigits('1840'), ['1', '840']);
  assert.deepEqual(groupDigits('12500'), ['12', '500']);
  assert.deepEqual(groupDigits('1234567890'), ['1', '234', '567', '890']);
  assert.equal(groupDigits('35945').join(''), '35945');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { isMonthDay, isRealDate, isTime } from '../src/js/lib/dates.js';

test('tells a real calendar date from an impossible one', () => {
  for (const date of ['2026-01-31', '2026-02-28', '2028-02-29', '2000-02-29', '2026-12-31']) assert.equal(isRealDate(date), true, date);
  for (const date of ['2026-02-30', '2026-02-29', '1900-02-29', '2026-04-31', '2026-13-01', '2026-00-10', '2026-01-00', '2026-1-5', '30.02.2026', '', null]) {
    assert.equal(isRealDate(date), false, String(date));
  }
});

test('tells a day of the year and a time of day from digits that are neither', () => {
  assert.deepEqual(['1215', '0229', '0101'].map(isMonthDay), [true, true, true]);
  assert.deepEqual(['1345', '0230', '0010', '121'].map(isMonthDay), [false, false, false, false]);
  assert.deepEqual(['000000', '235959', '133000'].map(isTime), [true, true, true]);
  assert.deepEqual(['240000', '126000', '120060', '1200'].map(isTime), [false, false, false, false]);
});

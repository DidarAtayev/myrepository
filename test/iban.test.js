import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCheckDigits, listIbanCountries, validateIban } from '../src/js/lib/iban.js';

test('accepts published example IBANs, with or without spaces', () => {
  for (const iban of [
    'GE29 NB00 0000 0101 9049 17',
    'DE89370400440532013000',
    'gb82 west 1234 5698 7654 32',
    'FR1420041010050500013M02606',
    'NO9386011117947',
    'MT84MALT011000012345MTLCAST001S',
  ]) {
    const r = validateIban(iban);
    assert.equal(r.valid, true, `${iban}: ${r.errors.join(' ')}`);
  }
});

test('reports country, check digits and BBAN', () => {
  const r = validateIban('GE29NB0000000101904917');
  assert.equal(r.country.name, 'Georgia');
  assert.equal(r.checkDigits, '29');
  assert.equal(r.bban, 'NB0000000101904917');
  assert.equal(r.formatted, 'GE29 NB00 0000 0101 9049 17');
});

test('explains a mistyped digit with the expected check digits', () => {
  const r = validateIban('DE89370400440532013001');
  assert.equal(r.valid, false);
  assert.match(r.errors[0], /Check digits do not match/);
  assert.equal(r.expectedCheckDigits, computeCheckDigits('DE', '370400440532013001'));
});

test('rejects wrong length, unknown country and wrong character class', () => {
  assert.match(validateIban('DE8937040044053201300').errors[0], /expected 22 characters, got 21/);
  assert.match(validateIban('ZZ89370400440532013000').errors[0], /not a country/);
  assert.match(validateIban('DE89ABCD00440532013000').errors[0], /must be digits/);
  assert.match(validateIban('DE89-3704!').errors[0], /Unexpected character/);
});

test('check-digit calculation matches the registry examples', () => {
  assert.equal(computeCheckDigits('GB', 'WEST12345698765432'), '82');
  assert.equal(computeCheckDigits('GE', 'NB0000000101904917'), '29');
});

test('country table is complete and consistent', () => {
  const all = listIbanCountries();
  assert.ok(all.length >= 80);
  for (const c of all) assert.ok(c.length >= 15 && c.length <= 34, `${c.code} length ${c.length}`);
});

test('follows the registry for Brazil, where the bank code can hold letters', () => {
  // The example of the IBAN registry (release 103): a letter in the bank code, a letter as account type.
  assert.equal(validateIban('BR66 9999 9A03 0000 1000 9795 493C 1').valid, true);
  // An IBAN issued under the earlier, all-digit rule is as valid as before.
  assert.equal(validateIban('BR1800360305000010009795493C1').valid, true);
  assert.equal(validateIban('BR6799999A03000010009795493C1').valid, false);
  assert.equal(listIbanCountries().find((c) => c.code === 'BR').structure, '8!c5!n10!n1!c1!c');
});

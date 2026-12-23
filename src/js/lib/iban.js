// IBAN validation (ISO 13616): country format + mod-97 check digits.
import { IBAN_COUNTRIES } from './iban-data.js';

const TYPE_CLASS = { n: '[0-9]', a: '[A-Z]', c: '[A-Z0-9]' };
const TYPE_WORD = { n: 'digits', a: 'letters', c: 'letters or digits' };

function structureParts(bban) {
  return [...bban.matchAll(/(\d+)!([nac])/g)].map((m) => ({ len: Number(m[1]), type: m[2] }));
}

/** mod 97 of an IBAN-style string where letters stand for 10..35. */
function mod97(str) {
  let rem = 0;
  for (const ch of str) {
    const code = ch.charCodeAt(0);
    const val = code >= 65 ? String(code - 55) : ch;
    for (const d of val) rem = (rem * 10 + (d.charCodeAt(0) - 48)) % 97;
  }
  return rem;
}

export function ibanCountry(code) {
  const entry = IBAN_COUNTRIES[code];
  if (!entry) return null;
  const parts = structureParts(entry[1]);
  return {
    code,
    name: entry[0],
    structure: entry[1],
    parts,
    length: 4 + parts.reduce((n, p) => n + p.len, 0),
  };
}

export function listIbanCountries() {
  return Object.keys(IBAN_COUNTRIES).map(ibanCountry);
}

/** Check digits for a country code + BBAN, as a two-character string. */
export function computeCheckDigits(countryCode, bban) {
  const rem = mod97(bban + countryCode + '00');
  return String(98 - rem).padStart(2, '0');
}

export function formatIban(iban) {
  return iban.replace(/(.{4})/g, '$1 ').trim();
}

/**
 * Validates an IBAN. Returns { valid, iban, formatted, country, checkDigits, bban, errors[] }.
 * Every failed check is listed so the caller can show exactly what is wrong.
 */
export function validateIban(input) {
  const iban = String(input).replace(/[\s\-.]/g, '').toUpperCase().replace(/^IBAN:?/, '');
  const result = { valid: false, iban, formatted: formatIban(iban), errors: [] };

  if (iban.length === 0) {
    result.errors.push('Input is empty.');
    return result;
  }
  const bad = iban.search(/[^A-Z0-9]/);
  if (bad !== -1) {
    result.errors.push(`Unexpected character "${iban[bad]}". An IBAN contains only letters and digits.`);
    return result;
  }
  if (!/^[A-Z]{2}/.test(iban)) {
    result.errors.push('An IBAN starts with a two-letter country code.');
    return result;
  }
  if (!/^[A-Z]{2}[0-9]{2}/.test(iban)) {
    result.errors.push('Characters 3 and 4 must be the two check digits.');
    return result;
  }

  const country = ibanCountry(iban.slice(0, 2));
  result.checkDigits = iban.slice(2, 4);
  result.bban = iban.slice(4);
  if (!country) {
    result.errors.push(`"${iban.slice(0, 2)}" is not a country in the IBAN registry.`);
    return result;
  }
  result.country = country;

  if (iban.length !== country.length) {
    result.errors.push(
      `Wrong length for ${country.name}: expected ${country.length} characters, got ${iban.length}.`,
    );
  } else {
    let pos = 0;
    for (const part of country.parts) {
      const chunk = result.bban.slice(pos, pos + part.len);
      if (!new RegExp(`^${TYPE_CLASS[part.type]}{${part.len}}$`).test(chunk)) {
        result.errors.push(
          part.len === 1
            ? `Character ${pos + 5} ("${chunk}") must be a ${TYPE_WORD[part.type].replaceAll('s', '')} for ${country.name}.`
            : `Characters ${pos + 5}–${pos + 4 + part.len} ("${chunk}") must be ${TYPE_WORD[part.type]} for ${country.name}.`,
        );
      }
      pos += part.len;
    }
  }

  const expected = computeCheckDigits(country.code, result.bban);
  result.expectedCheckDigits = expected;
  if (mod97(iban.slice(4) + iban.slice(0, 4)) !== 1) {
    result.errors.push(
      result.errors.length === 0
        ? `Check digits do not match: got ${result.checkDigits}, expected ${expected}. One of the characters is probably mistyped.`
        : `Check digits do not match (mod-97 check failed).`,
    );
  }

  result.valid = result.errors.length === 0;
  return result;
}

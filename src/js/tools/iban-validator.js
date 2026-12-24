import { validateIban } from '../lib/iban.js';
import { ibanReport } from '../lib/report.js';
import { IBANS } from '../samples.js';
import { elsewhere, exportBar, h, kvTable, notice, show, stats, wireInput } from './ui.js';

const TYPE_WORD = { n: 'digits', a: 'letters', c: 'letters or digits' };

function single(r) {
  if (!r.valid) {
    return [
      notice('error', `Not a valid IBAN: ${r.formatted}`),
      h('ul', null, r.errors.map((e) => h('li', null, e))),
    ];
  }
  return [
    notice('ok', `Valid IBAN: ${r.formatted}`),
    kvTable([
      ['Country', `${r.country.name} (${r.country.code})`],
      ['Check digits', r.checkDigits],
      ['BBAN (domestic part)', r.bban],
      ['Length', `${r.iban.length} characters`],
      ['Layout', r.country.parts.map((p) => `${p.len} ${p.len === 1 ? TYPE_WORD[p.type].replaceAll('s', '') : TYPE_WORD[p.type]}`).join(' + ')],
      ['Electronic format', r.iban],
    ]),
  ];
}

function many(results) {
  const valid = results.filter((r) => r.valid).length;
  return [
    stats([
      ['Checked', results.length],
      ['Valid', valid],
      ['Invalid', results.length - valid],
    ]),
    h(
      'div',
      { class: 'table-wrap' },
      h(
        'table',
        { class: 'stack' },
        h('thead', null, h('tr', null, ['IBAN', 'Country', 'Result', 'Problem'].map((c) => h('th', { scope: 'col' }, c)))),
        h(
          'tbody',
          null,
          results.map((r) =>
            h(
              'tr',
              null,
              h('td', { class: 'mono nowrap' }, r.formatted),
              h('td', null, r.country?.name ?? '–'),
              h('td', { class: r.valid ? null : 'neg' }, r.valid ? 'Valid' : 'Invalid'),
              h('td', null, r.errors.join(' ')),
            ),
          ),
        ),
      ),
    ),
  ];
}

function run(text) {
  const lines = text.split(/[\n;,\t]+/).map((s) => s.trim()).filter(Boolean);
  if (lines.length === 0) return show();
  const results = lines.map(validateIban);
  show(
    // Not one line is an IBAN: the text may be meant for another tool.
    results.every((r) => !r.valid) ? elsewhere(text, 'iban-validator') : null,
    exportBar(ibanReport(results), 'iban-check'),
    results.length === 1 ? single(results[0]) : many(results),
  );
}

wireInput({ samples: { one: IBANS[0], list: [...IBANS, 'DE89 3704 0044 0532 0130 01', 'US12 3456 7890'].join('\n') }, run });

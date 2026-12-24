// Two ISO 8583 messages side by side. Unlike the other tools this page has two boxes, so it wires
// them itself; the rules are those of wireInput() in ui.js.
import { compareIso8583, compareReport, resultWord } from '../lib/iso8583-compare.js';
import { parseIso8583, PRESETS } from '../lib/iso8583.js';
import { ISO8583_PAIR, ISO8583_PAIR_EMV } from '../samples.js';
import { $, debounce, exportBar, h, MASKED_NOTE, maskSwitch, notice, show, stats } from './ui.js';

const boxes = [$('#input'), $('#input-b')];
const SAMPLES = { pair: ISO8583_PAIR, emv: ISO8583_PAIR_EMV };
// Longest input accepted from a link, as in the other tools.
const LINK_INPUT_LIMIT = 100000;

const presetSelect = $('#preset');
for (const [key, preset] of Object.entries(PRESETS)) presetSelect.append(h('option', { value: key }, preset.label));

const masking = maskSwitch(boxes);

const read = (text) =>
  parseIso8583(text, { preset: presetSelect.value, inputMode: $('#mode').value, header: Math.max(0, Number($('#header').value) || 0) });
const howRead = (r) => `${PRESETS[r.preset].label}; input read as ${r.inputMode === 'hex' ? 'a hex dump' : 'plain text'}`;

const ROW_CLASS = { same: 'same', differs: 'differs', onlyA: 'only', onlyB: 'only' };

function valueCell(label, value, note) {
  return h(
    'td',
    { class: 'mono', 'data-label': label },
    value === null ? h('span', { class: 'absent' }, 'not in this message') : h('pre', null, value === '' ? '(empty)' : value),
    note ? h('div', { class: 'sub' }, note) : null,
  );
}

function tableRow(row) {
  return h(
    'tr',
    { class: `${ROW_CLASS[row.status]}${row.tag ? ' chip' : ''}` },
    h('td', { class: 'nowrap' }, h('span', { class: 'tagchip' }, row.tag || row.field)),
    h('td', { class: 'fname', 'data-label': 'Name' }, row.name),
    valueCell('Message A', row.a, row.noteA),
    valueCell('Message B', row.b, row.noteB),
    h('td', { class: 'result', 'data-label': 'Result' }, resultWord(row)),
  );
}

function run() {
  const masked = masking();
  const texts = boxes.map((box) => box.value);
  if (texts.every((t) => t.trim() === '')) return show();
  const empty = texts.findIndex((t) => t.trim() === '');
  if (empty >= 0) return show(h('p', { class: 'hint' }, `Message ${'AB'[empty]} is empty. Paste the second message, and the two are set side by side.`));

  const parsed = [];
  for (const [i, text] of texts.entries()) {
    try {
      parsed.push(read(text));
    } catch (e) {
      return show(notice('error', `Message ${'AB'[i]}: ${e.message}`));
    }
  }
  const [a, b] = parsed;
  const unread = parsed.findIndex((r) => r.fields.length === 0);
  if (unread >= 0) {
    return show(notice('error', `Message ${'AB'[unread]} could not be read: ${parsed[unread].error ?? 'no field was found.'} Try another encoding, or skip a transport header.`));
  }

  const result = compareIso8583(a, b, { mask: masked });
  const report = compareReport(result, { a: { result: a, how: howRead(a) }, b: { result: b, how: howRead(b) }, masked });
  const onlyDifferences = $('#show').value === 'differences';
  const rows = onlyDifferences ? result.rows.filter((row) => row.status !== 'same') : result.rows;
  const leftOver = (r) => !r.error && r.trailing > 0;

  show(
    parsed.map((r, i) => (r.error ? notice('error', `Message ${'AB'[i]}: ${r.error} The fields read before that point are compared below.`) : null)),
    parsed.map((r, i) =>
      leftOver(r) ? notice('warn', `Message ${'AB'[i]}: ${r.trailing} byte${r.trailing === 1 ? '' : 's'} left over after the last field. The encoding may be wrong, or the message carries a trailer.`) : null,
    ),
    // What a saved file holds is what the page shows: masked when the page is, and named for it.
    exportBar(report, `iso8583-compare${masked ? '-masked' : ''}${a.error || b.error ? '-incomplete' : ''}`),
    stats([
      ['Message A', a.mti ?? '–'],
      ['Message B', b.mti ?? '–'],
      ['Same', result.counts.same],
      ['Different', result.counts.differs],
      ['Only in A', result.counts.onlyA],
      ['Only in B', result.counts.onlyB],
    ]),
    parsed.map((r, i) => h('p', { class: 'hint' }, `Message ${'AB'[i]}: ${r.mtiInfo ? `${r.mtiInfo}. ` : ''}${r.autoDetected ? 'Detected encoding' : 'Encoding'}: ${howRead(r)}.`)),
    masked ? h('p', { class: 'hint' }, `${MASKED_NOTE} The values are compared as they are, before they are masked.`) : null,
    rows.length
      ? h(
          'div',
          { class: 'table-wrap full', tabindex: '0', role: 'region', 'aria-label': 'The two messages, field by field' },
          h(
            'table',
            { class: 'cmp stack' },
            h('thead', null, h('tr', null, ['Field', 'Name', 'Message A', 'Message B', 'Result'].map((label) => h('th', { scope: 'col' }, label)))),
            h('tbody', null, rows.map(tableRow)),
          ),
        )
      : h('p', { class: 'hint' }, 'No difference: every field of message A is in message B with the same value, and B has no field that A lacks.'),
    onlyDifferences && rows.length ? h('p', { class: 'hint' }, `${result.rows.length - rows.length} row${result.rows.length - rows.length === 1 ? '' : 's'} with the same value on both sides ${result.rows.length - rows.length === 1 ? 'is' : 'are'} not shown.`) : null,
  );
}

const output = $('#output');
const trigger = () => {
  try {
    run();
  } catch (e) {
    // A bug in the parser must not leave the page silent.
    show(notice('error', `This input could not be processed (${e.message}).`));
  }
  output.removeAttribute('aria-busy');
};
// Between an edit and the comparison that follows it, the result on the page belongs to the texts
// that were in the boxes before: its buttons are switched off at once.
const outdate = () => {
  output.setAttribute('aria-busy', 'true');
  for (const button of output.querySelectorAll('button')) button.disabled = true;
};
const reveal = () => {
  if (output.childElementCount > 0) output.scrollIntoView({ block: 'nearest', behavior: 'auto' });
};

// What the visitor typed or pasted is their own work, and a sample does not replace it without asking.
let own = false;
const fill = (pair) => {
  boxes[0].value = pair[0];
  boxes[1].value = pair[1];
  own = false;
  trigger();
};
const later = debounce(trigger, 250);
for (const box of boxes) {
  box.addEventListener('input', () => {
    own = boxes.some((x) => x.value.trim() !== '');
    outdate();
    later();
  });
}
for (const button of document.querySelectorAll('[data-pair]')) {
  button.addEventListener('click', () => {
    if (own && !window.confirm('Replace the text in both boxes with the sample?')) return;
    fill(SAMPLES[button.dataset.pair]);
    reveal();
  });
}
$('#swap').addEventListener('click', () => {
  [boxes[0].value, boxes[1].value] = [boxes[1].value, boxes[0].value];
  trigger();
});
$('#clear').addEventListener('click', () => {
  fill(['', '']);
  // With masking on, an empty box is back on the page and takes the keyboard.
  boxes[0].focus();
});
for (const control of document.querySelectorAll('.options select, .options input')) control.addEventListener('change', trigger);

// A link can name a sample pair after "#sample=", or hand over both messages as "#a=…&b=…".
// The part of an address after # stays in the browser: it is never sent to a server.
const fromLink = () => {
  const hash = window.location.hash;
  const sample = /^#sample=(.*)$/.exec(hash);
  let pair = null;
  try {
    if (sample) pair = Object.hasOwn(SAMPLES, decodeURIComponent(sample[1])) ? SAMPLES[decodeURIComponent(sample[1])] : null;
    const both = /^#a=([^&]*)&b=([^&]*)$/.exec(hash);
    if (both) pair = [decodeURIComponent(both[1]), decodeURIComponent(both[2])].map((t) => t.slice(0, LINK_INPUT_LIMIT));
  } catch {
    return;
  }
  if (!pair) return;
  fill(pair);
  reveal();
  const at = window.scrollY;
  document.fonts?.ready.then(() => {
    if (window.scrollY === at) reveal();
  });
};
fromLink();
window.addEventListener('hashchange', fromLink);

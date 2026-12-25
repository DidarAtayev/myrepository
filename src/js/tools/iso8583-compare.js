// Two ISO 8583 messages side by side. Unlike the other tools this page has two boxes, so it wires
// them itself; the rules are those of wireInput() in ui.js. What is pasted here is never put into
// the address of the page: a link can only name one of the built-in samples.
import { compareIso8583, compareReport, compareSummary, resultWord, selectRows } from '../lib/iso8583-compare.js';
import { locateIso8583, parseIso8583, PRESETS } from '../lib/iso8583.js';
import { offeredSetting } from '../lib/offered.js';
import { ISO8583_ASCII, ISO8583_BCD, ISO8583_PAIR_EMV, ISO8583_RESPONSES } from '../samples.js';
import { inputWords, offersNotice, partHint } from './locate-view.js';
import { $, copyText, debounce, download, exportBar, h, MASKED_NOTE, maskSwitch, notice, show, stats, settingEvent } from './ui.js';

const SIDES = ['a', 'b'];
const boxes = [$('#input'), $('#input-b')];
const sampleNote = $('#sample-note');

// Each sample is a request as text and a response as a hex dump of packed bytes, or says otherwise.
// `read` holds settings that a sample needs for one of its messages.
const SAMPLES = {
  approved: {
    pair: [ISO8583_ASCII, ISO8583_BCD],
    note: 'Sample: a purchase request (0200) as text and its response (0210) as a hex dump of packed bytes. Each message is read in its own encoding. All data is invented.',
  },
  declined: {
    pair: [ISO8583_ASCII, ISO8583_RESPONSES.declined],
    note: 'Sample: the same request, and a response that declines it with code 05 and has no approval code. All data is invented.',
  },
  trace: {
    pair: [ISO8583_ASCII, ISO8583_RESPONSES.otherTrace],
    note: 'Sample: the same request, and a response with another trace number in field 11, as when the response of another transaction is taken from a log. All data is invented.',
  },
  amount: {
    pair: [ISO8583_ASCII, ISO8583_RESPONSES.otherAmount],
    note: 'Sample: the same request, and a response whose amount in field 4 is 129.50 euro, not 125.00. All data is invented.',
  },
  cut: {
    pair: [ISO8583_ASCII, ISO8583_RESPONSES.cutOff],
    read: { b: { preset: 'bcd', mode: 'hex' } },
    note: 'Sample: the same request, and a response that breaks off inside field 41. Message B is set to be read as packed (BCD) data from a hex dump: cut off like this, its encoding cannot be detected. All data is invented.',
  },
  emv: {
    pair: ISO8583_PAIR_EMV,
    note: 'Sample: an authorisation request (0100) and its response (0110), both with chip data in field 55. All data is invented.',
  },
};

for (const side of SIDES) {
  for (const [key, preset] of Object.entries(PRESETS)) $(`#preset-${side}`).append(h('option', { value: key }, preset.label));
}

const masking = maskSwitch(boxes);

const settings = (side) => ({ preset: $(`#preset-${side}`).value, inputMode: $(`#mode-${side}`).value, header: Math.max(0, Number($(`#header-${side}`).value) || 0) });
// The part of each pasted text that is read, once the visitor has taken an offer to read a message
// that starts further in: { text, from, to, mode } or null. It holds for that text only.
const parts = [null, null];
// A header that an offer set belongs to the text it was offered for. Another text in that box gets
// back what the header box held until then. A value the visitor types is theirs, and stays.
const offered = SIDES.map((side) => offeredSetting($(`#header-${side}`)));
const howRead = (r, i) => `${PRESETS[r.preset].label}; ${inputWords(r, parts[i])}`;

const ROW_CLASS = { same: 'same', differs: 'differs', onlyA: 'only', onlyB: 'only', unread: 'unread' };
const GAP = { absent: 'not in this message', unread: 'not read' };

function valueCell(label, value, gap, note) {
  return h(
    'td',
    { class: 'mono', 'data-label': label },
    value === null ? h('span', { class: 'absent' }, GAP[gap]) : h('pre', null, value === '' ? '(empty)' : value),
    note ? h('div', { class: 'sub' }, note) : null,
  );
}

function tableRow(row) {
  return h(
    'tr',
    { class: `${ROW_CLASS[row.status]}${row.tag ? ' chip' : ''}` },
    h('td', { class: 'nowrap' }, h('span', { class: 'tagchip' }, row.tag || row.field)),
    h('td', { class: 'fname', 'data-label': 'Name' }, row.name),
    valueCell('Message A', row.a, row.gapA, row.noteA),
    valueCell('Message B', row.b, row.gapB, row.noteB),
    h(
      'td',
      { class: 'result', 'data-label': 'Result' },
      h('span', { class: 'word' }, resultWord(row)),
      row.remark
        ? h('div', { class: 'sub' }, row.remark, row.field === '039' ? [' ', h('a', { href: '../guides/iso8583-response-codes/' }, 'Guide to response codes')] : null)
        : null,
    ),
  );
}

function table(rows, label) {
  return h(
    'div',
    { class: 'table-wrap full', tabindex: '0', role: 'region', 'aria-label': label },
    h(
      'table',
      { class: 'cmp stack' },
      h('thead', null, h('tr', null, ['Field', 'Name', 'Message A', 'Message B', 'Result'].map((name) => h('th', { scope: 'col' }, name)))),
      h('tbody', null, rows.map(tableRow)),
    ),
  );
}

/** The short text for a ticket: shown in full, so that what is copied or saved is what was read. */
function summaryBlock(text) {
  const copy = h('button', { type: 'button', class: 'btn', onclick: () => copyText(text, copy) }, 'Copy summary');
  const save = h('button', { type: 'button', class: 'btn', onclick: () => download('iso8583-compare-summary.txt', `${text}\n`) }, 'Save TXT');
  return h(
    'section',
    { class: 'share' },
    h('h3', null, 'Summary without field values'),
    h('pre', { class: 'summary', tabindex: '0', 'aria-label': 'The summary, exactly as it is copied or saved' }, text),
    h('div', { class: 'actions' }, copy, save),
  );
}

function run() {
  const masked = masking();
  const texts = boxes.map((box) => box.value);
  for (const [i, setting] of offered.entries()) setting.readFor(texts[i]);
  if (texts.every((t) => t.trim() === '')) return show();
  const empty = texts.findIndex((t) => t.trim() === '');
  if (empty >= 0) return show(h('p', { class: 'hint' }, `Message ${'AB'[empty]} is empty. Paste the second message, and the two are set side by side.`));

  // A text that is not one message may still hold one, after the start of a log line or after a
  // header. Such a place is offered for that box, and read only when the visitor takes the offer.
  const offers = (i) =>
    parts[i]
      ? null
      : offersNotice(locateIso8583(texts[i], settings(SIDES[i])), {
          masked,
          who: `Message ${'AB'[i]}`,
          onTake(offer) {
            // In a dump the bytes before the message are skipped as a header; elsewhere the text is cut.
            parts[i] = offer.skip > 0 ? null : { text: texts[i], from: offer.from, to: offer.to, mode: offer.mode };
            offered[i].set(texts[i], offer.skip);
            if (offer.skip > 0) $(`#reading-${SIDES[i]}`).open = true;
            sampleSettings = false;
            trigger();
            (offer.skip > 0 ? $(`#header-${SIDES[i]}`) : $(`#output .part-${SIDES[i]} button`))?.focus({ preventScroll: true });
          },
        });
  const back = (i) => {
    if (!parts[i]) return null;
    const line = partHint(parts[i], texts[i], {
      masked,
      who: `message ${'AB'[i]}`,
      onReset() {
        parts[i] = null;
        offered[i].undo();
        trigger();
      },
    });
    line.classList.add(`part-${SIDES[i]}`);
    return line;
  };

  const parsed = [];
  for (const [i, text] of texts.entries()) {
    if (parts[i] && parts[i].text !== text) parts[i] = null;
    try {
      const part = parts[i];
      parsed.push(parseIso8583(part ? text.slice(part.from, part.to) : text, { ...settings(SIDES[i]), ...(part ? { inputMode: part.mode } : {}) }));
    } catch (e) {
      return show(offers(i), notice('error', `Message ${'AB'[i]}: ${e.message}`), back(i));
    }
  }
  const [a, b] = parsed;
  const unread = parsed.findIndex((r) => r.fields.length === 0);
  if (unread >= 0) {
    return show(
      offers(unread),
      notice('error', `Message ${'AB'[unread]} could not be read: ${parsed[unread].error ?? 'no field was found.'} Set its encoding under “How message ${'AB'[unread]} is read”, or use the ISO 8583 parser to look at this message alone.`),
      back(unread),
    );
  }

  const result = compareIso8583(a, b, { mask: masked });
  const sides = { a: { result: a, how: howRead(a, 0) }, b: { result: b, how: howRead(b, 1) } };
  const { partial } = result;
  // One selection for the table on the page, the copied table and both files.
  const onlyOther = $('#show').value === 'differences';
  const selection = selectRows(result, onlyOther);
  const { rows, leftOut } = selection;
  const report = compareReport(result, { ...sides, masked, selection });
  const notRead = rows.some((row) => row.status === 'unread');

  // While a complete message is on offer in a box, the comparison of the texts as they stand is not
  // the result: it is kept, folded away, and nothing of it is copied or saved before the visitor
  // either takes the offer or asks to see it.
  const pending = parsed.map((r, i) => (r.error || r.trailing > 0 ? offers(i) : null));
  const waiting = pending.map((offer, i) => (offer ? 'AB'[i] : null)).filter(Boolean);
  const comparison = [
    parsed.map((r, i) => (r.error ? notice('error', `Message ${'AB'[i]}: ${r.error}`) : null)),
    result.notices.filter((n) => n.kind === 'warn').map((n) => notice('warn', n.text)),
    parsed.map((r, i) =>
      !result.complete['AB'[i]] && r.autoDetected
        ? h('p', { class: 'hint' }, `The encoding of message ${'AB'[i]} was detected, and that can go wrong for a message that is not whole. If you know it, set it under “How message ${'AB'[i]} is read”.`)
        : null,
    ),
    // What a saved file holds is what the table below shows: the same rows, masked when the page is,
    // and named for both. With no row to show there is nothing to save.
    rows.length ? exportBar(report, `iso8583-compare${onlyOther ? '-differences' : ''}${masked ? '-masked' : ''}${partial ? '-incomplete' : ''}`) : null,
    stats([
      ['Message A', a.mti ?? '–'],
      ['Message B', b.mti ?? '–'],
      ['Same', result.counts.same],
      ['Different', result.counts.differs],
      ['Only in A', result.counts.onlyA],
      ['Only in B', result.counts.onlyB],
      ...(result.counts.unread > 0 ? [['Not read', result.counts.unread]] : []),
    ]),
    h('p', { class: 'hint' }, 'The figures count data fields. The message type and the data objects inside field 55 are rows of the table, and are not counted.'),
    parsed.map((r, i) => h('p', { class: 'hint' }, `Message ${'AB'[i]}: ${r.mtiInfo ? `${r.mtiInfo}. ` : ''}${r.autoDetected ? 'Detected encoding' : 'Encoding'}: ${PRESETS[r.preset].label}; ${inputWords(r)}.`)),
    parsed.map((r, i) => back(i)),
    result.notices.filter((n) => n.kind === 'info').map((n) => h('p', { class: 'hint' }, n.text)),
    masked ? h('p', { class: 'hint' }, `${MASKED_NOTE} The values are compared as they are, before they are masked.`) : null,
    h('h3', null, 'Key fields'),
    table(result.key, 'The key fields of the two messages'),
    summaryBlock(compareSummary(result, { a, b })),
    h('h3', null, onlyOther ? 'What is not the same' : 'All fields'),
    rows.length
      ? table(rows, 'The two messages, field by field')
      : h(
          'p',
          { class: 'hint' },
          partial
            ? 'No difference in what was read. The comparison is partial: see the warning above.'
            : 'No difference: every field of message A is in message B with the same value, and B has no field that A lacks.',
        ),
    onlyOther && rows.length
      ? h(
          'p',
          { class: 'hint' },
          `${leftOut} row${leftOut === 1 ? '' : 's'} with the same value on both sides ${leftOut === 1 ? 'is' : 'are'} not shown, and ${leftOut === 1 ? 'is' : 'are'} not in the copied table or the saved files.`,
          notRead ? ' Rows marked “Not read” are listed here as well: they are not differences.' : '',
        )
      : null,
  ];
  show(
    pending,
    waiting.length
      ? h(
          'details',
          { class: 'first-reading' },
          h('summary', null, `Show the comparison with message ${waiting.join(' and message ')} read from ${waiting.length === 1 ? 'its' : 'their'} first character`),
          comparison,
        )
      : comparison,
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
// Settings that a sample brought are taken back with it; settings the visitor chose are kept.
let sampleSettings = false;
const setReading = (side, { preset = 'auto', mode = 'auto', header = 0 } = {}, open = false) => {
  $(`#preset-${side}`).value = preset;
  $(`#mode-${side}`).value = mode;
  $(`#header-${side}`).value = String(header);
  $(`#reading-${side}`).open = open;
};
const forgetSample = () => {
  sampleNote.hidden = true;
  sampleNote.textContent = '';
};

function load(key) {
  const sample = SAMPLES[key];
  for (const side of SIDES) setReading(side, sample.read?.[side], Boolean(sample.read?.[side]));
  for (const setting of offered) setting.release();
  sampleSettings = true;
  [boxes[0].value, boxes[1].value] = sample.pair;
  own = false;
  sampleNote.textContent = sample.note;
  sampleNote.hidden = false;
  trigger();
  reveal();
}
const ask = (key) => {
  if (own && !window.confirm('Replace the text in both boxes with the sample?')) return;
  load(key);
};

const later = debounce(trigger, 250);
for (const box of boxes) {
  box.addEventListener('input', () => {
    own = boxes.some((x) => x.value.trim() !== '');
    forgetSample();
    outdate();
    later();
  });
}
for (const button of document.querySelectorAll('[data-pair]')) button.addEventListener('click', () => ask(button.dataset.pair));
$('#example').addEventListener('change', (event) => {
  const key = event.target.value;
  // The list goes back to its first line, so that the same sample can be chosen again; the line
  // under the boxes says which sample is loaded.
  event.target.value = '';
  if (Object.hasOwn(SAMPLES, key)) ask(key);
});
$('#swap').addEventListener('click', () => {
  [boxes[0].value, boxes[1].value] = [boxes[1].value, boxes[0].value];
  // The way a message is read belongs to the message and moves with it.
  parts.reverse();
  [offered[0].held, offered[1].held] = [offered[1].held, offered[0].held];
  const [ra, rb] = SIDES.map((side) => ({ ...settings(side), open: $(`#reading-${side}`).open }));
  setReading('a', { preset: rb.preset, mode: rb.inputMode, header: rb.header }, rb.open);
  setReading('b', { preset: ra.preset, mode: ra.inputMode, header: ra.header }, ra.open);
  forgetSample();
  trigger();
});
$('#clear').addEventListener('click', () => {
  [boxes[0].value, boxes[1].value] = ['', ''];
  own = false;
  if (sampleSettings) for (const side of SIDES) setReading(side);
  sampleSettings = false;
  forgetSample();
  trigger();
  // With masking on, an empty box is back on the page and takes the keyboard.
  boxes[0].focus();
});
for (const control of document.querySelectorAll('.options select, .options input')) {
  control.addEventListener(settingEvent(control), () => {
    for (const [i, side] of SIDES.entries()) if (control.id === `header-${side}`) offered[i].release();
    if (control.closest('.reading')) sampleSettings = false;
    trigger();
  });
}

// A link can name a built-in sample after "#sample=". It cannot carry a message.
const fromLink = () => {
  const sample = /^#sample=([a-z]+)$/.exec(window.location.hash);
  if (!sample || !Object.hasOwn(SAMPLES, sample[1])) return;
  load(sample[1]);
  const at = window.scrollY;
  document.fonts?.ready.then(() => {
    if (window.scrollY === at) reveal();
  });
};
fromLink();
window.addEventListener('hashchange', fromLink);

// Small DOM helpers shared by the tool pages.
// User-supplied data is always inserted as text nodes, never as HTML.
import { changedByExcel, separatorsFor, toCsv } from '../lib/csv.js';
import { groupDigits } from '../lib/money.js';
import { decodeText, ENCODINGS, readingOf } from '../lib/text.js';

export const $ = (selector, root = document) => root.querySelector(selector);

/** h('td', { class: 'num' }, 'text', childNode, ...) */
export function h(tag, attrs, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === false || value == null) continue;
    if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

export function debounce(fn, ms = 200) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

export function notice(kind, text) {
  return h('p', { class: `notice ${kind}`, role: kind === 'error' ? 'alert' : null }, text);
}

/**
 * A place in the result for a pointer to another tool of the site, for a text that the tool `here`
 * could not read. It stays empty unless the text itself says what it is (lib/detect.js, which is
 * fetched only now: a page that reads its input never needs it). The text is not carried over to the
 * other tool: a link holds no data.
 */
export function elsewhere(text, here) {
  const slot = h('div', { class: 'elsewhere' });
  import('../lib/detect.js')
    .then(({ otherTool }) => {
      const other = otherTool(text, here);
      // A newer result may have replaced the one this slot belongs to.
      if (!other || !slot.isConnected) return;
      const links = other.tools.map(({ slug, name }, i) => [i > 0 ? ' or the ' : '', h('a', { href: `../${slug}/` }, name)]);
      slot.append(h('p', { class: 'notice ok' }, h('strong', null, `This text is ${other.what}.`), ' This tool does not read it. Open the ', links, ' and paste it there.'));
    })
    .catch(() => {});
  return slot;
}

/** Two-column table of [label, value] rows. */
export function kvTable(rows) {
  return h(
    'table',
    { class: 'kv' },
    h('tbody', null, rows.map(([label, value]) => h('tr', null, h('th', { scope: 'row' }, label), h('td', null, value)))),
  );
}

/**
 * An amount set for reading: "12500.00 EUR" is shown as 12 500.00 EUR. The gaps are drawn by the
 * stylesheet and the text itself is unchanged, so an amount copied from the page has no spaces in it.
 */
export function figure(text) {
  const m = /^(-?)(\d{4,})((?:\.\d+)?)(.*)$/s.exec(String(text));
  if (!m) return String(text);
  const [, sign, whole, fraction, rest] = m;
  return [h('span', { class: 'fig' }, sign, groupDigits(whole).map((group) => h('span', null, group)), fraction), rest];
}

/** Row of labelled figures. items: [[label, value], ...] */
export function stats(items) {
  return h('dl', { class: 'stats' }, items.map(([label, value]) => h('div', { class: 'stat' }, h('dt', null, label), h('dd', null, value))));
}

/**
 * Data table. columns: [{ key, label, class?, role?, format? }], rows: objects.
 * Each cell carries its column label and role, which the stylesheet uses to stack a row on a phone.
 * format(value) may return the nodes to show in place of the plain value.
 */
export function dataTable(columns, rows, { cellClass, tableClass } = {}) {
  return h(
    'div',
    { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': 'Results table' },
    h(
      'table',
      { class: tableClass },
      h('thead', null, h('tr', null, columns.map((c) => h('th', { class: c.class, scope: 'col' }, c.label)))),
      h(
        'tbody',
        null,
        rows.map((row) =>
          h(
            'tr',
            null,
            columns.map((c) =>
              h(
                'td',
                {
                  class: [c.class, cellClass?.(c, row)].filter(Boolean).join(' ') || null,
                  'data-label': c.label,
                  'data-role': c.role,
                },
                c.format ? c.format(row[c.key] ?? '') : (row[c.key] ?? ''),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

export function download(filename, text, mime = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  const link = h('a', { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyText(text, button) {
  const original = button.textContent;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = 'Copied';
  } catch {
    button.textContent = 'Copy failed';
  }
  setTimeout(() => (button.textContent = original), 1400);
}

const SEPARATORS = [[',', 'Comma (English Excel)'], [';', 'Semicolon (European Excel)'], ['\t', 'Tab']];
// The separator chosen for one file is offered again for the next result on the page. The first
// one offered is that of the language of the browser.
let separatorChoice = null;

/**
 * The buttons that take a result away: copy it as a table, or save it as JSON or as CSV.
 * report is { table: { columns, rows }, json } from lib/report.js. name is the name of the saved file
 * without its ending, and says what is special about the result ("-masked", "-incomplete"): the file
 * may be opened long after the page is closed. The buttons stand in the result panel, so they are
 * switched off with it while the text in the box is newer than the result.
 */
const EXCEL_WOULD = {
  zeros: (v) => `drop the leading zeros of ${v}`,
  digits: (v) => `keep only the first 15 digits of ${v}`,
  exponent: (v) => `read ${v} as a number with an exponent`,
  date: (v) => `turn ${v} into a date`,
};

/**
 * A line for a table that holds values Excel would change when it opens the file or takes the paste
 * by itself, with the way to keep them; null for a table without such values. The file itself is
 * right, and it is not changed to steer Excel: no value is turned into a formula.
 */
export function excelHint(columns, rows) {
  const changed = changedByExcel(columns, rows);
  if (changed.length === 0) return null;
  const names = changed.map((c) => c.label);
  const listed = names.length > 3 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
  // One example for each kind of change: that of the last column that shows it, which is a column
  // of values more often than a column of numbers of fields.
  const kinds = [...new Map(changed.map((c) => [c.why, c])).values()].slice(0, 2);
  return h(
    'p',
    { class: 'hint excel' },
    h('strong', null, 'Before you open this in Excel: '),
    `set the column${names.length === 1 ? '' : 's'} ${listed} to Text. Otherwise Excel would ${kinds.map((c) => EXCEL_WOULD[c.why](c.example)).join(', and ')}. Format the column as Text before you paste, or import the file with Data → From Text/CSV, press Transform Data and set the column to Text.`,
  );
}

export function exportBar(report, name, { title = 'Result' } = {}) {
  const { columns, rows } = report.table;
  separatorChoice ??= separatorsFor(navigator.languages?.[0] ?? navigator.language ?? 'en').delimiter;
  const separator = h(
    'select',
    { class: 'separator', 'aria-label': 'Column separator of the CSV file' },
    SEPARATORS.map(([value, label]) => h('option', { value, selected: value === separatorChoice }, label)),
  );
  separator.addEventListener('change', () => (separatorChoice = separator.value));
  const count = `${rows.length} row${rows.length === 1 ? '' : 's'}`;
  const bar = h(
    'div',
    { class: 'panel-head export' },
    h('h2', null, title),
    h(
      'div',
      { class: 'actions' },
      // Tabs between the cells: a paste into a spreadsheet fills one cell per value.
      h('button', { type: 'button', class: 'btn', onclick: (e) => copyText(toCsv(columns, rows, { delimiter: '\t' }), e.currentTarget) }, 'Copy as a table'),
      h('button', { type: 'button', class: 'btn', onclick: () => download(`${name}.json`, `${JSON.stringify(report.json, null, 2)}\n`, 'application/json') }, 'Download JSON'),
      h(
        'span',
        { class: 'csv' },
        // The byte-order mark makes Excel read the file as UTF-8.
        h('button', { type: 'button', class: 'btn primary', onclick: () => download(`${name}.csv`, `\uFEFF${toCsv(columns, rows, { delimiter: separator.value })}`, 'text/csv') }, `Download CSV (${count})`),
        separator,
      ),
    ),
  );
  return [bar, excelHint(columns, rows)];
}

/**
 * Wires the standard tool controls:
 *  #input (textarea), [data-sample] buttons, #clear, optional #file (file input).
 * Dropping a file on the textarea loads it. `run` is called whenever the input changes.
 */
// Longest input accepted from a link; far more than an address can usefully carry.
const LINK_INPUT_LIMIT = 100000;

// Set while the text in the box is an opened file whose encoding is not certain.
let doubt = null;

/**
 * Null, or what is uncertain about the encoding of the file in the box: { name, how, encoding, choose }.
 * how is 'assumed' when nothing in the file says how to read it, and 'chosen' when the encoding the
 * visitor chose leaves bytes without a meaning. choose() takes the visitor to the list of encodings.
 */
export function encodingDoubt() {
  return doubt;
}

/**
 * The event at which a setting gives its new value. A box for a number gives it at each key: were
 * it read when the box is left, the result would be redone under the pointer of a visitor who goes
 * from the box straight to a button of the result, and that press would be lost.
 */
export const settingEvent = (control) => (control.type === 'number' ? 'input' : 'change');

/** onSample(name) is called when a built-in sample has been put into the box, before it is read. */
export function wireInput({ samples = {}, run, live = true, onSample }) {
  const input = $('#input');
  const trigger = () => {
    try {
      run(input.value);
    } catch (e) {
      // A bug in a parser must not leave the page silent.
      show(notice('error', `This input could not be processed (${e.message}).`));
    }
    $('#output')?.removeAttribute('aria-busy');
  };
  // Between an edit and the recalculation that follows it, the result on the page still belongs to
  // the text that was in the box before. Its buttons are switched off at once, so that nothing of
  // the old result can be copied or saved while the box already holds another text. The next
  // result is built anew, with its own buttons.
  const outdate = () => {
    const output = $('#output');
    if (!output) return;
    output.setAttribute('aria-busy', 'true');
    for (const button of output.querySelectorAll('button')) button.disabled = true;
  };
  // After a file or a sample is loaded the result is what matters, so it is brought into view.
  // Typing and pasting never move the page.
  const reveal = (atOnce = false) => {
    const output = $('#output');
    if (!output || output.childElementCount === 0) return;
    const calm = atOnce || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    output.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
  };
  // An opened file is decoded here rather than by the browser, which would assume UTF-8. Its bytes
  // are kept so that it can be read again in another encoding, and a line under the box says how it
  // was read. Both go as soon as the text in the box is no longer that file.
  let opened = null;
  const encoding = h('select', { id: 'encoding', 'aria-label': 'Encoding of the opened file' }, h('option', { value: '' }, 'As the file says'), ENCODINGS.map(([label, name]) => h('option', { value: label }, name)));
  const reading = h('span');
  const encodingLine = h('p', { class: 'hint reading' }, reading, ' ', h('label', null, 'Read it as ', encoding));
  encodingLine.hidden = true;
  input.after(encodingLine);
  const fill = () => {
    const result = decodeText(opened.bytes, encoding.value || null);
    input.value = result.text;
    input.dataset.filename = opened.name;
    own = true;
    reading.textContent = readingOf(opened.name, result);
    const unsure = result.how === 'assumed' || result.damaged;
    encodingLine.classList.toggle('unsure', unsure);
    encodingLine.hidden = false;
    doubt = unsure ? { name: opened.name, how: result.how, encoding: result.encoding, choose } : null;
    trigger();
  };
  // Brings the choice of encoding back on screen and puts the keyboard on it.
  const choose = () => {
    encodingLine.scrollIntoView({ block: 'center' });
    encoding.focus({ preventScroll: true });
  };
  // The name of the opened file goes with it: a text that was typed, pasted or edited by hand is
  // not that file any more, and its CSV must not be offered under the file's name.
  const forget = () => {
    opened = null;
    delete input.dataset.filename;
    doubt = null;
    encodingLine.hidden = true;
  };
  encoding.addEventListener('change', () => {
    if (opened) fill();
  });
  const load = async (file) => {
    if (!file) return;
    opened = { bytes: new Uint8Array(await file.arrayBuffer()), name: file.name };
    // Each file is first read by what it says itself: the choice made for the last one is not carried over.
    encoding.value = '';
    fill();
    reveal();
  };

  // A sample replaces what is in the box. What the visitor typed, pasted or opened is their own
  // work, and is not thrown away without asking; a sample or an example from a link is not.
  let own = false;
  input.addEventListener('input', () => {
    own = input.value.trim() !== '';
    forget();
    outdate();
  });
  for (const button of document.querySelectorAll('[data-sample]')) {
    button.addEventListener('click', () => {
      if (own && !window.confirm('Replace the text in the box with the sample?')) return;
      own = false;
      forget();
      input.value = samples[button.dataset.sample] ?? '';
      onSample?.(button.dataset.sample);
      trigger();
      reveal();
    });
  }
  $('#clear')?.addEventListener('click', () => {
    own = false;
    forget();
    input.value = '';
    trigger();
    input.focus();
  });
  $('#file')?.addEventListener('change', (e) => {
    load(e.target.files[0]);
    e.target.value = '';
  });
  input.addEventListener('dragover', (e) => {
    e.preventDefault();
    input.classList.add('dragover');
  });
  input.addEventListener('dragleave', () => input.classList.remove('dragover'));
  input.addEventListener('drop', (e) => {
    const file = e.dataTransfer?.files?.[0];
    input.classList.remove('dragover');
    if (file) {
      e.preventDefault();
      load(file);
    }
  });
  // A link can hand over the input after "#in=", or name one of the samples after "#sample=".
  // Guides use this to open an example in a tool. The part of an address after # stays in the
  // browser: it is never sent to a server.
  const fromLink = () => {
    const m = /^#(in|sample)=(.*)$/s.exec(window.location.hash);
    if (!m) return;
    let value;
    try {
      value = decodeURIComponent(m[2]);
    } catch {
      return;
    }
    const text = m[1] === 'sample' ? (Object.hasOwn(samples, value) ? samples[value] : '') : value;
    if (typeof text !== 'string' || text === '') return;
    input.value = text.slice(0, LINK_INPUT_LIMIT);
    own = false;
    forget();
    if (m[1] === 'sample') onSample?.(value);
    trigger();
    // Whoever follows a link to an example came for its result, which on a phone is below the box.
    // The page is moved once more when the fonts have arrived, unless the visitor has moved it since.
    reveal(true);
    const at = window.scrollY;
    document.fonts?.ready.then(() => {
      if (window.scrollY === at) reveal(true);
    });
  };
  // Not before this function has returned: a tool's run() may use what it returns.
  queueMicrotask(fromLink);
  window.addEventListener('hashchange', fromLink);
  if (live) input.addEventListener('input', debounce(trigger, 250));
  for (const control of document.querySelectorAll('.options select, .options input')) {
    control.addEventListener(settingEvent(control), trigger);
  }
  return { input, trigger };
}

export { MASKED_NOTE } from '../lib/report.js';

/**
 * The "Mask card data" switch of a card tool (#mask). While it is on, the input box is taken off the
 * page as soon as it holds text: off the screen, and out of what a screen reader is told. Text that
 * is only drawn in a transparent colour is not hidden: a system contrast theme draws it in full.
 * The text itself stays in the box, so that the tool can read it and the visitor can edit it after
 * switching masking off. A masked box takes a whole message, by paste, sample or dropped file; it
 * does not take typing, which would show the message while it is typed.
 * inputs are the boxes to mask: the one box of a tool, or both boxes of a tool that takes two messages.
 * Returns a function that brings boxes and notes up to date and says whether the switch is on; a tool
 * calls it on every run.
 */
export function maskSwitch(inputs = [$('#input')]) {
  const box = $('#mask');
  // A page with two boxes masks both: each gets its own note, and each is taken off the page by itself.
  const syncs = inputs.map((input, i) => {
    const note = h('p', { class: 'notice mask-note', id: i === 0 ? 'mask-note' : `mask-note-${i + 1}`, role: 'status' });
    input.after(note);
    const sync = () => {
      const on = box.checked;
      const n = input.value.length;
      const hide = on && n > 0;
      const focused = document.activeElement === input;
      input.hidden = hide;
      note.hidden = !on;
      const text = hide
        ? `Your text is hidden (${n} character${n === 1 ? '' : 's'}). Use Clear to paste another message, or untick “Mask card data” to see and edit this one.`
        : 'Masking is on. Paste a whole message or load a sample: the box takes no typing while it is masked. To type or edit, untick “Mask card data” first.';
      // Written only when it changes, so that a screen reader does not read it again on every run.
      if (on && note.textContent !== text) note.textContent = text;
      // The box is gone from the page, so the keyboard goes to the switch that brings it back.
      if (hide && focused) box.focus({ preventScroll: true });
    };
    // A masked box takes text that arrives in one piece and refuses text typed a character at a time.
    // A paste from the clipboard row of a phone keyboard is not announced as a paste: it arrives as
    // ordinary inserted text, all of it at once, so more than one character at a time is let in.
    input.addEventListener('beforeinput', (event) => {
      if (!box.checked || !event.inputType.startsWith('insert')) return;
      const whole = /Paste|Drop/.test(event.inputType) || (event.inputType === 'insertText' && (event.data ?? '').length > 1);
      if (!whole) event.preventDefault();
    });
    input.addEventListener('input', sync);
    return sync;
  });
  const all = () => {
    for (const sync of syncs) sync();
    return box.checked;
  };
  box.addEventListener('change', all);
  all();
  return all;
}

/** Replaces the content of the output panel. */
export function show(...nodes) {
  $('#output').replaceChildren(...nodes.flat(Infinity).filter(Boolean));
}

// Small DOM helpers shared by the tool pages.
// User-supplied data is always inserted as text nodes, never as HTML.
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

/**
 * Wires the standard tool controls:
 *  #input (textarea), [data-sample] buttons, #clear, optional #file (file input).
 * Dropping a file on the textarea loads it. `run` is called whenever the input changes.
 */
// Longest input accepted from a link; far more than an address can usefully carry.
const LINK_INPUT_LIMIT = 100000;

export function wireInput({ samples = {}, run, live = true }) {
  const input = $('#input');
  const trigger = () => {
    try {
      run(input.value);
    } catch (e) {
      // A bug in a parser must not leave the page silent.
      show(notice('error', `This input could not be processed (${e.message}).`));
    }
  };
  // After a file or a sample is loaded the result is what matters, so it is brought into view.
  // Typing and pasting never move the page.
  const reveal = () => {
    const output = $('#output');
    if (!output || output.childElementCount === 0) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    output.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
  };
  // An opened file is decoded here rather than by the browser, which would assume UTF-8. Its bytes
  // are kept so that it can be read again in another encoding, and a line under the box says how it
  // was read. Both go as soon as the text in the box is no longer that file.
  let opened = null;
  const encoding = h('select', { id: 'encoding' }, h('option', { value: '' }, 'As the file says'), ENCODINGS.map(([label, name]) => h('option', { value: label }, name)));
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
    encodingLine.classList.toggle('unsure', result.how === 'assumed' || result.damaged);
    encodingLine.hidden = false;
    trigger();
  };
  const forget = () => {
    opened = null;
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
  });
  for (const button of document.querySelectorAll('[data-sample]')) {
    button.addEventListener('click', () => {
      if (own && !window.confirm('Replace the text in the box with the sample?')) return;
      own = false;
      forget();
      input.value = samples[button.dataset.sample] ?? '';
      delete input.dataset.filename;
      trigger();
      reveal();
    });
  }
  $('#clear')?.addEventListener('click', () => {
    own = false;
    forget();
    input.value = '';
    delete input.dataset.filename;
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
    delete input.dataset.filename;
    trigger();
  };
  // Not before this function has returned: a tool's run() may use what it returns.
  queueMicrotask(fromLink);
  window.addEventListener('hashchange', fromLink);
  if (live) input.addEventListener('input', debounce(trigger, 250));
  for (const control of document.querySelectorAll('.options select, .options input')) {
    control.addEventListener('change', trigger);
  }
  return { input, trigger };
}

/** What a card tool says above a result in which card data is masked. */
export const MASKED_NOTE =
  'Card data is masked: a card number keeps its first six and last four digits, and track data beyond the expiry date and service code, cardholder names and PIN data are hidden. Fields and data objects whose content only a network or an issuer defines are shown as they are.';

/**
 * The "Mask card data" switch of a card tool (#mask). While it is on, the text in the input box is
 * there but not drawn, and a line under the box says how much it holds. Returns a function that
 * brings box and line up to date and says whether the switch is on; a tool calls it on every run.
 */
export function maskSwitch() {
  const box = $('#mask');
  const input = $('#input');
  const note = h('p', { class: 'hint' });
  input.after(note);
  const sync = () => {
    const on = box.checked;
    const n = input.value.length;
    input.classList.toggle('concealed', on);
    note.hidden = !on;
    note.textContent = `The text in the box is hidden while “Mask card data” is on. It holds ${n} character${n === 1 ? '' : 's'}.`;
    return on;
  };
  box.addEventListener('change', sync);
  input.addEventListener('input', sync);
  sync();
  return sync;
}

/** Replaces the content of the output panel. */
export function show(...nodes) {
  $('#output').replaceChildren(...nodes.flat(Infinity).filter(Boolean));
}

// The small decoder inside the guide to EMV tag 95. It reads a TVR with the same table as the EMV TLV decoder.
import { relayResistanceStatus, tvrBits, tvrWarnings } from '../lib/emv-tags.js';
import { hexToBytes } from '../lib/hex.js';
import { $, debounce, h, notice } from './ui.js';

const input = $('#tvr');
const profile = $('#tvr-profile');
const output = $('#tvr-out');

const chip = (text) => h('span', { class: 'tagchip' }, text);

function render() {
  const text = input.value.trim();
  if (text === '') return output.replaceChildren();
  let bytes;
  try {
    bytes = hexToBytes(text);
  } catch (e) {
    return output.replaceChildren(notice('error', e.message));
  }
  if (bytes.length !== 5) {
    return output.replaceChildren(notice('warn', `A TVR is five bytes, which is ten hex digits. This value has ${bytes.length} byte${bytes.length === 1 ? '' : 's'}.`));
  }
  const kernel2 = profile.value === 'kernel2';
  const reading = kernel2 ? 'kernel2' : 'contact';
  const set = tvrBits(bytes, reading);
  const count = [...bytes].reduce((sum, b) => sum + b.toString(2).replace(/0/g, '').length, 0);
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0').toUpperCase());
  const rows = hex.map((value, i) => {
    const lines = set
      .filter((b) => b.byte === i + 1)
      .map((b) => h('div', null, chip(typeof b.bit === 'number' ? `bit ${b.bit}` : `bits ${b.bit}`), ' ', b.label, b.since44 ? [' ', h('span', { class: 'ver', title: 'In Book 3 since version 4.4' }, '4.4')] : null));
    // The status of Kernel 2 says something at 00 as well, where no bit is set.
    if (kernel2 && i === 4 && (bytes[4] & 0x03) === 0) lines.push(h('div', { class: 'sub' }, `bits 2–1 are 00: ${relayResistanceStatus(bytes[4]).toLowerCase()}`));
    const binary = bytes[i].toString(2).padStart(8, '0').replace(/(....)(....)/, '$1 $2');
    return h(
      'tr',
      null,
      h('td', { class: 'nowrap' }, `Byte ${i + 1}`),
      h('td', { class: 'mono nowrap' }, value),
      h('td', { class: 'mono nowrap' }, binary),
      h('td', null, lines.length ? lines : h('span', { class: 'sub' }, 'nothing set')),
    );
  });
  output.replaceChildren(
    // Remarks on a value that does not fit the chosen reading. The table below still shows every set bit.
    ...tvrWarnings(bytes, reading).map((text) => notice('warn', text)),
    h(
      'div',
      { class: 'table-wrap full', tabindex: '0', role: 'region', 'aria-label': 'Decoded TVR' },
      h(
        'table',
        null,
        h('thead', null, h('tr', null, ['Byte', 'Hex', 'Binary', count ? `Set: ${count} of 40 bits` : 'No bit is set'].map((label) => h('th', { scope: 'col' }, label)))),
        h('tbody', null, rows),
      ),
    ),
    h('p', { class: 'hint' }, 'As a data object this is ', h('code', null, `95 05 ${hex.join('')}`), '. ', h('a', { href: `../../emv-tlv-decoder/#in=9505${hex.join('')}` }, 'Open it in the EMV TLV decoder'), ' to add the other tags around it.'),
  );
}

for (const button of document.querySelectorAll('[data-tvr]')) {
  button.addEventListener('click', () => {
    input.value = button.dataset.tvr;
    render();
  });
}
input.addEventListener('input', debounce(render, 150));
profile.addEventListener('change', render);
render();

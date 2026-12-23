// The small decoder inside the guide to EMV tag 95. It reads a TVR with the same table as the EMV TLV decoder.
import { tvrBits } from '../lib/emv-tags.js';
import { hexToBytes } from '../lib/hex.js';
import { $, debounce, h, notice } from './ui.js';

const input = $('#tvr');
const output = $('#tvr-out');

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
  const set = tvrBits(bytes);
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0').toUpperCase());
  const rows = hex.map((value, i) => {
    const mine = set.filter((b) => b.byte === i + 1);
    const binary = bytes[i].toString(2).padStart(8, '0').replace(/(....)(....)/, '$1 $2');
    return h(
      'tr',
      null,
      h('td', { class: 'nowrap' }, `Byte ${i + 1}`),
      h('td', { class: 'mono nowrap' }, value),
      h('td', { class: 'mono nowrap' }, binary),
      h('td', null, mine.length ? mine.map((b) => h('div', null, h('span', { class: 'tagchip' }, `bit ${b.bit}`), ' ', b.label)) : h('span', { class: 'sub' }, 'nothing set')),
    );
  });
  output.replaceChildren(
    h(
      'div',
      { class: 'table-wrap full', tabindex: '0', role: 'region', 'aria-label': 'Decoded TVR' },
      h(
        'table',
        null,
        h('thead', null, h('tr', null, ['Byte', 'Hex', 'Binary', set.length ? `Set: ${set.length} of 40 bits` : 'No bit is set'].map((label) => h('th', { scope: 'col' }, label)))),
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
render();

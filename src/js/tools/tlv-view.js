// Renders a parsed TLV tree; used by the EMV decoder and by the ISO 8583 parser (field 55).
import { maskNumbersIn, maskTag } from '../lib/card-mask.js';
import { describeTag } from '../lib/emv-tags.js';
import { h } from './ui.js';

// hide is null, or { pans } while card data is masked: the card numbers that the input states.
function nodeItem(node, hide) {
  const info = describeTag(node);
  const masked = hide ? maskTag(node) : null;
  const seen = (text) => (hide ? maskNumbersIn(text, hide.pans) : text);
  const notes = [];
  if (masked) {
    notes.push(...masked.lines);
  } else {
    if (info.text) notes.push(seen(info.text));
    if (info.lines) notes.push(...info.lines.map(seen));
    if (info.bits) notes.push(...info.bits.map((b) => `Byte ${b.byte}, bit ${b.bit}: ${b.label}`));
  }
  const value = masked ? masked.hex : seen(node.valueHex);

  return h(
    'li',
    null,
    h(
      'div',
      { class: 'node-head' },
      h('span', { class: 'tagchip' }, node.tag),
      h('span', { class: 'node-name' }, info.name ?? (node.constructed ? 'Template' : 'Unknown data object')),
      h('span', { class: 'node-meta' }, `${node.length} byte${node.length === 1 ? '' : 's'}`),
    ),
    node.constructed ? null : h('div', { class: 'node-value' }, value || '(empty)'),
    notes.length ? h('ul', { class: 'node-note' }, notes.map((n) => h('li', null, n))) : null,
    node.children?.length ? h('ul', null, node.children.map((child) => nodeItem(child, hide))) : null,
    node.childError ? h('p', { class: 'notice warn' }, `Inside this template, at offset ${node.childError.offset}: ${node.childError.message}`) : null,
  );
}

export function tlvTree(nodes, hide = null) {
  return h('ul', { class: 'tree' }, nodes.map((node) => nodeItem(node, hide)));
}

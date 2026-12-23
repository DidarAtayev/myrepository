// Renders a parsed TLV tree; used by the EMV decoder and by the ISO 8583 parser (field 55).
import { describeTag } from '../lib/emv-tags.js';
import { h } from './ui.js';

function nodeItem(node) {
  const info = describeTag(node);
  const notes = [];
  if (info.text) notes.push(info.text);
  if (info.lines) notes.push(...info.lines);
  if (info.bits) notes.push(...info.bits.map((b) => `Byte ${b.byte}, bit ${b.bit}: ${b.label}`));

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
    node.constructed ? null : h('div', { class: 'node-value' }, node.valueHex || '(empty)'),
    notes.length ? h('ul', { class: 'node-note' }, notes.map((n) => h('li', null, n))) : null,
    node.children?.length ? h('ul', null, node.children.map(nodeItem)) : null,
    node.childError ? h('p', { class: 'notice warn' }, `Inside this template, at offset ${node.childError.offset}: ${node.childError.message}`) : null,
  );
}

export function tlvTree(nodes) {
  return h('ul', { class: 'tree' }, nodes.map(nodeItem));
}

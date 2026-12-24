// Draws a tree of EMV data objects; used by the EMV decoder and by the ISO 8583 parser (field 55).
// It draws what tlvView() in lib/report.js made of each data object, which is also what is saved.
import { h } from './ui.js';

function nodeItem(view) {
  return h(
    'li',
    null,
    h(
      'div',
      { class: 'node-head' },
      h('span', { class: 'tagchip' }, view.tag),
      h('span', { class: 'node-name' }, view.name),
      h('span', { class: 'node-meta' }, `${view.length} byte${view.length === 1 ? '' : 's'}`),
    ),
    view.constructed ? null : h('div', { class: 'node-value' }, view.value || '(empty)'),
    view.notes.length ? h('ul', { class: 'node-note' }, view.notes.map((n) => h('li', null, n))) : null,
    view.children.length ? h('ul', null, view.children.map(nodeItem)) : null,
    view.childError ? h('p', { class: 'notice warn' }, view.childError) : null,
  );
}

/** views are the top-level data objects, each from tlvView(). */
export function tlvTree(views) {
  return h('ul', { class: 'tree' }, views.map(nodeItem));
}

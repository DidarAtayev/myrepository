import { mtReport } from '../lib/report.js';
import { parseMt, splitMessages } from '../lib/swift-mt.js';
import { MT103, MT940 } from '../samples.js';
import { elsewhere, exportBar, h, kvTable, notice, show, wireInput } from './ui.js';

function headerBlocks(mt, pick) {
  return mt.blocks
    .filter((b) => pick(b.id) && b.rows?.length)
    .map((b) => [h('h3', null, `Block ${b.id}: ${b.name}`), kvTable(b.rows)]);
}

function renderMessage(mt, index, total) {
  const title = mt.mt
    ? `MT${mt.mt}${mt.title ? ` – ${mt.title}` : ''}${mt.guessed ? ' (recognised from the fields)' : ''}`
    : 'Message type unknown (no application header)';

  return [
    h('h2', null, total > 1 ? `Message ${index + 1} of ${total}: ${title}` : title),
    mt.warnings.map((w) => notice('warn', w)),
    headerBlocks(mt, (id) => id < 4),
    mt.fields.length
      ? [
          mt.blocks.length ? h('h3', null, 'Block 4: Text') : null,
          h(
            'div',
            { class: 'table-wrap full' },
            h(
              'table',
              { class: 'fields' },
              h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Tag'), h('th', { scope: 'col' }, 'Field'), h('th', { scope: 'col' }, 'Content'), h('th', { scope: 'col' }, 'Meaning'))),
              h(
                'tbody',
                null,
                mt.fields.map((f) =>
                  h(
                    'tr',
                    null,
                    h('td', { class: 'nowrap' }, h('span', { class: 'tagchip' }, f.tag)),
                    h('td', null, f.name),
                    h('td', { class: 'mono' }, h('pre', null, f.value)),
                    h('td', null, f.decoded ? kvTable(f.decoded) : ''),
                  ),
                ),
              ),
            ),
          ),
        ]
      : null,
    headerBlocks(mt, (id) => id > 4),
  ];
}

function run(text) {
  if (text.trim() === '') return show();
  try {
    const parts = splitMessages(text);
    const messages = (parts.length ? parts : [text]).map((m) => parseMt(m));
    // The name of an opened file goes into the names of the files saved from it.
    const base = (input.dataset.filename ?? 'swift-mt').replace(/\.[^.]+$/, '');
    const report = mtReport(messages);
    show(
      report.table.rows.length ? exportBar(report, `${base}-fields`) : null,
      messages.map((mt, i) => renderMessage(mt, i, messages.length)),
      // Not one field was found: the text may be meant for another tool.
      messages.every((mt) => mt.fields.length === 0) ? elsewhere(text, 'swift-mt-parser') : null,
    );
  } catch (e) {
    show(notice('error', e.message), elsewhere(text, 'swift-mt-parser'));
  }
}

const { input } = wireInput({ samples: { mt103: MT103, mt940: MT940 }, run });

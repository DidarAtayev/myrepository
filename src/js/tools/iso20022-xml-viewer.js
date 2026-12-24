import { isRealDate } from '../lib/dates.js';
import { creditTransferSummaries, elementName, groupHeaderSummary, identifyMessage, transactionCountNote } from '../lib/iso20022.js';
import { xmlReport } from '../lib/report.js';
import { parseXml } from '../lib/xml.js';
import { CAMT053, PACS008 } from '../samples.js';
import { elsewhere, exportBar, h, kvTable, notice, show, stats, wireInput } from './ui.js';

const MAX_NODES = 4000;

function countNodes(node) {
  return 1 + node.children.reduce((n, c) => n + countNodes(c), 0);
}

/** A value that is written as a date but names no day of the calendar, such as 2026-02-30. */
function noSuchDay(value) {
  const m = /^(\d{4}-\d{2}-\d{2})(T|Z|[+-]\d{2}:\d{2}|$)/.exec(value);
  return m !== null && !isRealDate(m[1]);
}

function treeItem(node, budget, depth) {
  if (budget.left-- <= 0) return null;
  const name = elementName(node.local);
  const value = node.children.length === 0 ? node.text.trim() : '';
  const attrs = Object.entries(node.attrs).filter(([k]) => k !== 'xmlns' && !k.startsWith('xmlns:') && !k.startsWith('xsi:'));
  const head = h(
    'span',
    { class: 'node-head' },
    h('span', { class: 'node-name' }, name ?? node.local),
    name ? h('span', { class: 'xml-tag' }, `<${node.local}>`) : null,
    value !== '' ? h('span', { class: 'node-value' }, value) : null,
    noSuchDay(value) ? h('span', { class: 'node-flag' }, 'not a real calendar date') : null,
    attrs.map(([k, v]) => h('span', { class: 'tagchip' }, `${k}: ${v}`)),
  );
  if (node.children.length === 0) return h('li', null, head);
  // Deep levels start collapsed so that large statements stay readable.
  return h(
    'li',
    null,
    h(
      'details',
      { class: 'tree-fold', open: depth < 3 },
      h('summary', null, head),
      h('ul', null, node.children.map((c) => treeItem(c, budget, depth + 1))),
    ),
  );
}

function run(text) {
  if (text.trim() === '') return show();
  let root;
  try {
    root = parseXml(text);
  } catch (e) {
    return show(notice('error', e.message), elsewhere(text, 'iso20022-xml-viewer'));
  }
  const message = identifyMessage(root);
  const header = groupHeaderSummary(root);
  const count = transactionCountNote(root);
  const transfers = creditTransferSummaries(root);
  const total = countNodes(root);
  const budget = { left: MAX_NODES };
  const base = (input.dataset.filename ?? 'iso20022').replace(/\.[^.]+$/, '');
  const report = xmlReport(root, { message, header, transfers });

  show(
    // A viewer that shows a tree seems to say that the file is in order, so what is not is said first.
    (root.faults ?? []).map((fault) => notice('error', `This is not correct XML: ${fault} The tree shows the text as it stands, but a system that receives the file can refuse it.`)),
    message.id ? null : notice('warn', 'No ISO 20022 namespace found. The tree is shown, but the message type could not be identified.'),
    count ? notice('warn', count) : null,
    // A file saved from XML that is not correct says so in its name: it may be read without this page.
    exportBar(report, `${base}-elements${root.faults?.length ? '-not-correct-xml' : ''}`),
    stats([
      ['Message', message.id ?? 'unknown'],
      ['Type', message.title ?? '–'],
      ['Elements', total],
    ]),
    header.length ? [h('h2', null, 'Group header'), kvTable(header)] : null,
    transfers.slice(0, 20).map((t, i) => [
      h('h2', null, transfers.length > 1 ? `Credit transfer ${i + 1} of ${transfers.length}` : 'Credit transfer'),
      kvTable(t.rows),
    ]),
    transfers.length > 20 ? h('p', { class: 'hint' }, `Summaries are shown for the first 20 of ${transfers.length} transfers; the tree below has all of them.`) : null,
    h('h2', null, 'Message tree'),
    h('ul', { class: 'tree' }, treeItem(root, budget, 0)),
    total > MAX_NODES ? h('p', { class: 'hint' }, `The tree shows the first ${MAX_NODES} of ${total} elements.`) : null,
  );
}

const { input } = wireInput({ samples: { pacs008: PACS008, camt053: CAMT053 }, run });

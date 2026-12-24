import { cardNumbers } from '../lib/card-mask.js';
import { hexToBytes, readHexDump } from '../lib/hex.js';
import { tlvReport, tlvView, TVR_READINGS } from '../lib/report.js';
import { flattenTlv, parseTlv, statusWordNote } from '../lib/tlv.js';
import { TLV_AUTH, TLV_FCI } from '../samples.js';
import { dumpHint } from './locate-view.js';
import { tlvTree } from './tlv-view.js';
import { $, elsewhere, exportBar, h, MASKED_NOTE, maskSwitch, notice, show, stats, wireInput } from './ui.js';

const profileSelect = $('#profile');
for (const [key, label] of Object.entries(TVR_READINGS)) profileSelect.append(h('option', { value: key }, label));

const masking = maskSwitch();

function run(text) {
  const masked = masking();
  if (text.trim() === '') return show();
  let bytes;
  // A dump with an address column is read without its addresses and its text column.
  const dump = readHexDump(text);
  try {
    bytes = dump ? dump.bytes : hexToBytes(text);
  } catch (e) {
    return show(notice('error', e.message), elsewhere(text, 'emv-tlv-decoder'));
  }
  const { nodes, error } = parseTlv(bytes);
  const statusWord = statusWordNote(nodes, error);
  const all = flattenTlv(nodes);
  const profile = profileSelect.value;
  const views = nodes.map((node) => tlvView(node, { hide: masked ? { pans: cardNumbers({ nodes: all }) } : null, profile }));
  const report = tlvReport(views, { bytes: bytes.length, error, masked, profile, notes: statusWord ? [statusWord] : [] });
  show(
    error
      ? notice('error', `Stopped at byte offset ${error.offset}: ${error.message}${nodes.length ? ' The data objects before that point are shown below.' : ''}`)
      : null,
    error ? elsewhere(text, 'emv-tlv-decoder') : null,
    statusWord ? notice('warn', statusWord) : null,
    // What a saved file holds is what the page shows: masked when the page is, and named for it.
    nodes.length ? exportBar(report, `emv-tlv${masked ? '-masked' : ''}${error ? '-incomplete' : ''}`) : null,
    nodes.length
      ? stats([
          ['Bytes', bytes.length],
          ['Data objects', all.filter((n) => !n.constructed).length],
          ['Templates', all.filter((n) => n.constructed).length],
        ])
      : null,
    nodes.length ? dumpHint({ dump }) : null,
    nodes.length && masked ? h('p', { class: 'hint' }, MASKED_NOTE) : null,
    nodes.length ? tlvTree(views) : null,
  );
}

wireInput({ samples: { auth: TLV_AUTH, fci: TLV_FCI }, run });

import { hexToBytes } from '../lib/hex.js';
import { flattenTlv, parseTlv } from '../lib/tlv.js';
import { TLV_AUTH, TLV_FCI } from '../samples.js';
import { tlvTree } from './tlv-view.js';
import { notice, show, stats, wireInput } from './ui.js';

function run(text) {
  if (text.trim() === '') return show();
  let bytes;
  try {
    bytes = hexToBytes(text);
  } catch (e) {
    return show(notice('error', e.message));
  }
  const { nodes, error } = parseTlv(bytes);
  const all = flattenTlv(nodes);
  show(
    error
      ? notice('error', `Stopped at byte offset ${error.offset}: ${error.message}${nodes.length ? ' The data objects before that point are shown below.' : ''}`)
      : null,
    nodes.length
      ? stats([
          ['Bytes', bytes.length],
          ['Data objects', all.filter((n) => !n.constructed).length],
          ['Templates', all.filter((n) => n.constructed).length],
        ])
      : null,
    nodes.length ? tlvTree(nodes) : null,
  );
}

wireInput({ samples: { auth: TLV_AUTH, fci: TLV_FCI }, run });

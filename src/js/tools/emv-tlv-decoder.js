import { cardNumbers } from '../lib/card-mask.js';
import { hexToBytes } from '../lib/hex.js';
import { flattenTlv, parseTlv } from '../lib/tlv.js';
import { TLV_AUTH, TLV_FCI } from '../samples.js';
import { tlvTree } from './tlv-view.js';
import { h, MASKED_NOTE, maskSwitch, notice, show, stats, wireInput } from './ui.js';

const masking = maskSwitch();

function run(text) {
  const masked = masking();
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
    nodes.length && masked ? h('p', { class: 'hint' }, MASKED_NOTE) : null,
    nodes.length ? tlvTree(nodes, masked ? { pans: cardNumbers({ nodes: all }) } : null) : null,
  );
}

wireInput({ samples: { auth: TLV_AUTH, fci: TLV_FCI }, run });

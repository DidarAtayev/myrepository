import { cardNumbers, maskField, maskNumbersIn } from '../lib/card-mask.js';
import { parseIso8583, PRESETS } from '../lib/iso8583.js';
import { flattenTlv } from '../lib/tlv.js';
import { ISO8583_ASCII, ISO8583_BCD, ISO8583_EMV } from '../samples.js';
import { tlvTree } from './tlv-view.js';
import { $, h, MASKED_NOTE, maskSwitch, notice, show, stats, wireInput } from './ui.js';

const presetSelect = $('#preset');
for (const [key, preset] of Object.entries(PRESETS)) presetSelect.append(h('option', { value: key }, preset.label));

const TYPE_LABEL = { n: 'numeric', an: 'text', ans: 'text', z: 'track', b: 'binary', xn: 'signed amount' };

// hide is null, or { pans } while card data is masked: the card numbers that the message states.
function fieldRow(f, hide) {
  let value = f.value;
  if (hide) {
    // The chip data is listed below one data object at a time, each masked by its own rule. The bytes
    // in one piece would show the cardholder name and the track data again.
    value = f.tlv ? `${f.value.length / 2} bytes, listed below one data object at a time` : (maskField(f.num, f.value) ?? maskNumbersIn(f.value, hide.pans));
  }
  return h(
    'tr',
    null,
    h('td', { class: 'nowrap' }, h('span', { class: 'tagchip' }, String(f.num).padStart(3, '0'))),
    h('td', { class: 'fname' }, f.name, h('div', { class: 'sub' }, `${TYPE_LABEL[f.type]}, ${f.variable ? 'variable length' : 'fixed length'} ${f.length}`)),
    h(
      'td',
      { class: 'mono' },
      h('pre', null, value),
      f.note ? h('div', { class: 'sub' }, f.note) : null,
      f.tlv ? tlvTree(f.tlv.nodes, hide) : null,
      f.tlv?.error ? notice('warn', `EMV data is incomplete at offset ${f.tlv.error.offset}: ${f.tlv.error.message}`) : null,
    ),
  );
}

const masking = maskSwitch();

function run(text) {
  const masked = masking();
  if (text.trim() === '') return show();
  let r;
  try {
    r = parseIso8583(text, {
      preset: presetSelect.value,
      inputMode: $('#mode').value,
      header: Math.max(0, Number($('#header').value) || 0),
    });
  } catch (e) {
    return show(notice('error', e.message));
  }

  const hide = masked ? { pans: cardNumbers({ fields: r.fields, nodes: r.fields.flatMap((f) => (f.tlv ? flattenTlv(f.tlv.nodes) : [])) }) } : null;
  const how = `${PRESETS[r.preset].label}; input read as ${r.inputMode === 'hex' ? 'a hex dump' : 'plain text'}`;
  show(
    r.error
      ? notice('error', `${r.error}${r.fields.length ? ' The fields read before that point are shown below.' : ' Try another encoding, or skip a transport header.'}`)
      : null,
    !r.error && r.trailing > 0
      ? notice('warn', `${r.trailing} byte${r.trailing === 1 ? '' : 's'} left over after the last field. The encoding may be wrong, or the message carries a trailer.`)
      : null,
    r.bitmapHex
      ? stats([
          ['Message type', r.mti],
          ['Fields present', r.present ? r.present.length : 0],
          ['Length', `${r.byteLength} bytes`],
          ['Bitmap', r.bitmapHex ?? '–'],
        ])
      : null,
    r.mtiInfo ? h('p', { class: 'hint' }, r.mtiInfo) : null,
    h('p', { class: 'hint' }, `${r.autoDetected ? 'Detected encoding' : 'Encoding'}: ${how}.`),
    r.headerHex ? h('p', { class: 'hint' }, `Skipped header: ${r.headerHex}`) : null,
    hide && r.fields.length ? h('p', { class: 'hint' }, MASKED_NOTE) : null,
    r.fields.length
      ? h(
          'div',
          { class: 'table-wrap full' },
          h(
            'table',
            { class: 'fields' },
            h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Field'), h('th', { scope: 'col' }, 'Name'), h('th', { scope: 'col' }, 'Value'))),
            h('tbody', null, r.fields.map((f) => fieldRow(f, hide))),
          ),
        )
      : null,
  );
}

wireInput({ samples: { ascii: ISO8583_ASCII, bcd: ISO8583_BCD, emv: ISO8583_EMV }, run });

import { parseIso8583, PRESETS } from '../lib/iso8583.js';
import { ISO8583_ASCII, ISO8583_BCD, ISO8583_EMV } from '../samples.js';
import { tlvTree } from './tlv-view.js';
import { $, h, notice, show, stats, wireInput } from './ui.js';

const presetSelect = $('#preset');
for (const [key, preset] of Object.entries(PRESETS)) presetSelect.append(h('option', { value: key }, preset.label));

const TYPE_LABEL = { n: 'numeric', an: 'text', ans: 'text', z: 'track', b: 'binary', xn: 'signed amount' };

function fieldRow(f) {
  return h(
    'tr',
    null,
    h('td', { class: 'nowrap' }, h('span', { class: 'tagchip' }, String(f.num).padStart(3, '0'))),
    h('td', { class: 'fname' }, f.name, h('div', { class: 'sub' }, `${TYPE_LABEL[f.type]}, ${f.variable ? 'variable length' : 'fixed length'} ${f.length}`)),
    h(
      'td',
      { class: 'mono' },
      h('pre', null, f.value),
      f.note ? h('div', { class: 'sub' }, f.note) : null,
      f.tlv ? tlvTree(f.tlv.nodes) : null,
      f.tlv?.error ? notice('warn', `EMV data is incomplete at offset ${f.tlv.error.offset}: ${f.tlv.error.message}`) : null,
    ),
  );
}

function run(text) {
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
    r.fields.length
      ? h(
          'div',
          { class: 'table-wrap full' },
          h(
            'table',
            { class: 'fields' },
            h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Field'), h('th', { scope: 'col' }, 'Name'), h('th', { scope: 'col' }, 'Value'))),
            h('tbody', null, r.fields.map(fieldRow)),
          ),
        )
      : null,
  );
}

wireInput({ samples: { ascii: ISO8583_ASCII, bcd: ISO8583_BCD, emv: ISO8583_EMV }, run });

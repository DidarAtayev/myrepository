import { cardNumbers } from '../lib/card-mask.js';
import { parseIso8583, PRESETS } from '../lib/iso8583.js';
import { iso8583Report, iso8583View, TVR_READINGS } from '../lib/report.js';
import { flattenTlv } from '../lib/tlv.js';
import { ISO8583_ASCII, ISO8583_BCD, ISO8583_EMV } from '../samples.js';
import { tlvTree } from './tlv-view.js';
import { $, exportBar, h, MASKED_NOTE, maskSwitch, notice, show, stats, wireInput } from './ui.js';

const presetSelect = $('#preset');
for (const [key, preset] of Object.entries(PRESETS)) presetSelect.append(h('option', { value: key }, preset.label));
const profileSelect = $('#profile');
for (const [key, label] of Object.entries(TVR_READINGS)) profileSelect.append(h('option', { value: key }, label));

// f is one field as iso8583View() in lib/report.js made it, which is also what is saved.
function fieldRow(f) {
  return h(
    'tr',
    null,
    h('td', { class: 'nowrap' }, h('span', { class: 'tagchip' }, String(f.num).padStart(3, '0'))),
    h('td', { class: 'fname' }, f.name, h('div', { class: 'sub' }, f.format)),
    h(
      'td',
      { class: 'mono' },
      h('pre', null, f.value),
      f.note ? h('div', { class: 'sub' }, f.note) : null,
      f.emv ? tlvTree(f.emv) : null,
      f.emvError ? notice('warn', f.emvError) : null,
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
  const profile = profileSelect.value;
  const views = iso8583View(r, { hide, profile });
  const report = iso8583Report(r, views, { encoding: how, masked, profile });
  show(
    r.error
      ? notice('error', `${r.error}${r.fields.length ? ' The fields read before that point are shown below.' : ' Try another encoding, or skip a transport header.'}`)
      : null,
    !r.error && r.trailing > 0
      ? notice('warn', `${r.trailing} byte${r.trailing === 1 ? '' : 's'} left over after the last field. The encoding may be wrong, or the message carries a trailer.`)
      : null,
    // What a saved file holds is what the page shows: masked when the page is, and named for it.
    r.fields.length ? exportBar(report, `iso8583-message${masked ? '-masked' : ''}${r.error ? '-incomplete' : ''}`) : null,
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
            h('tbody', null, views.map(fieldRow)),
          ),
        )
      : null,
  );
}

wireInput({ samples: { ascii: ISO8583_ASCII, bcd: ISO8583_BCD, emv: ISO8583_EMV }, run });

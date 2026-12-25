import { cardNumbers } from '../lib/card-mask.js';
import { locateIso8583, parseIso8583, PRESETS } from '../lib/iso8583.js';
import { offeredSetting } from '../lib/offered.js';
import { iso8583Report, iso8583View, TVR_READINGS } from '../lib/report.js';
import { flattenTlv } from '../lib/tlv.js';
import { ISO8583_ASCII, ISO8583_BCD, ISO8583_EMV } from '../samples.js';
import { dumpHint, inputWords, offersNotice, partHint } from './locate-view.js';
import { tlvTree } from './tlv-view.js';
import { $, elsewhere, exportBar, h, MASKED_NOTE, maskSwitch, notice, show, stats, wireInput } from './ui.js';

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

// The part of the pasted text that is read, once the visitor has taken an offer to read a message
// that starts further in: { text, from, to, mode }. It holds for that text only.
let part = null;
let rerun = () => {};
// A header that an offer set belongs to the text it was offered for. Another text gets back what
// the box held until then, so that the skip of one dump is not applied to the next message. A value
// the visitor types is theirs, and stays.
const headerBox = $('#header');
const offered = offeredSetting(headerBox);
headerBox.addEventListener('input', () => offered.release());

function run(text) {
  const masked = masking();
  offered.readFor(text);
  if (text.trim() === '') return show();
  if (part && part.text !== text) part = null;
  const chosen = { preset: presetSelect.value, inputMode: $('#mode').value };

  // A text that is not one message may still hold one: after the start of a log line, or after a
  // header. Such a place is offered, never taken: the result below stays that of the whole text.
  const offers = () =>
    part
      ? null
      : offersNotice(locateIso8583(text, chosen), {
          masked,
          onTake(offer) {
            // In a dump the bytes before the message are skipped as a header; elsewhere the text is cut.
            part = offer.skip > 0 ? null : { text, from: offer.from, to: offer.to, mode: offer.mode };
            offered.set(text, offer.skip);
            rerun();
            (offer.skip > 0 ? $('#header') : $('#output .part button'))?.focus({ preventScroll: true });
          },
        });
  const back = () =>
    part
      ? partHint(part, text, {
          masked,
          onReset() {
            part = null;
            offered.undo();
            rerun();
          },
        })
      : null;

  let r;
  try {
    r = parseIso8583(part ? text.slice(part.from, part.to) : text, {
      preset: chosen.preset,
      inputMode: part ? part.mode : chosen.inputMode,
      header: Math.max(0, Number($('#header').value) || 0),
    });
  } catch (e) {
    return show(notice('error', e.message), offers(), elsewhere(text, 'iso8583-parser'), back());
  }

  const hide = masked ? { pans: cardNumbers({ fields: r.fields, nodes: r.fields.flatMap((f) => (f.tlv ? flattenTlv(f.tlv.nodes) : [])) }) } : null;
  const how = `${PRESETS[r.preset].label}; ${inputWords(r, part)}`;
  const profile = profileSelect.value;
  const views = iso8583View(r, { hide, profile });
  const report = iso8583Report(r, views, { encoding: how, masked, profile });
  const offer = r.error || r.trailing > 0 ? offers() : null;
  const reading = [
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
    // The line under it says which part of the text was read; a saved file says it in one line with the encoding.
    h('p', { class: 'hint' }, `${r.autoDetected ? 'Detected encoding' : 'Encoding'}: ${PRESETS[r.preset].label}; ${inputWords(r)}.`),
    dumpHint(r),
    back(),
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
  ];
  show(
    r.error
      ? notice('error', `${r.error}${offer ? '' : r.fields.length ? ' The fields read before that point are shown below.' : ' Try another encoding, or skip a transport header.'}`)
      : null,
    !r.error && r.trailing > 0
      ? notice('warn', `${r.trailing} byte${r.trailing === 1 ? '' : 's'} left over after the last field. The encoding may be wrong, or the message carries a trailer.`)
      : null,
    offer,
    r.error && !part ? elsewhere(text, 'iso8583-parser') : null,
    // While a complete message is on offer further in, what was read from the first character is
    // kept but folded away: it is not shown as the result until the visitor asks for it.
    offer ? h('details', { class: 'first-reading' }, h('summary', null, 'Show what was read from the first character of the text'), reading) : reading,
  );
}

rerun = wireInput({
  samples: { ascii: ISO8583_ASCII, bcd: ISO8583_BCD, emv: ISO8583_EMV },
  run,
  // A built-in sample is read with the settings that read it: no header to skip, and the encoding
  // worked out from the message. Masking is the visitor's choice and stays as it is.
  onSample() {
    offered.release();
    headerBox.value = '0';
    presetSelect.value = 'auto';
    $('#mode').value = 'auto';
  },
}).trigger;

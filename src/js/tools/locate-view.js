// What the two ISO 8583 pages show when the pasted text is more than one message: a log line around
// it, a header before it, or several lines. The search is locateIso8583() in lib/iso8583.js, which
// offers a place only when a whole message reads from there; here the offer is put to the visitor.
import { h } from './ui.js';

const flat = (text) => text.replace(/\s+/g, ' ');
const ending = (text, limit = 48) => (flat(text).length > limit ? `…${flat(text).slice(-limit)}` : flat(text));
const beginning = (text, limit = 24) => (flat(text).length > limit ? `${flat(text).slice(0, limit)}…` : flat(text));
const bytes = (n) => `${n} byte${n === 1 ? '' : 's'}`;

/** Where the message of an offer starts, in words. */
function placeOf(offer, masked) {
  // What stands around the message is the visitor's text, and is not repeated while it is masked.
  if (offer.skip > 0) return `after the first ${bytes(offer.skip)} of the dump${masked ? '' : ` (${offer.before})`}`;
  return offer.line > 0 ? `in line ${offer.line}, at character ${offer.column}` : `at character ${offer.column}`;
}

// What stands before a packed message, when it is hex digits and nothing else, is so many bytes.
const hexBytes = (text) => (/^(?:[0-9a-f]{2}\s*)+$/i.test(text) ? text.replace(/\s+/g, '').length / 2 : 0);

function offerText(offer, masked) {
  const lead = offer.mode === 'hex' && offer.skip === 0 ? hexBytes(offer.before ?? '') : 0;
  return [
    `A complete message starts ${placeOf(offer, masked)}: type ${offer.mti}, ${offer.fields} fields, ${bytes(offer.bytes)}. Encoding: ${offer.encoding}.`,
    lead > 0 && masked ? ` ${lead === 1 ? 'One byte stands' : `${lead} bytes stand`} before it.` : '',
    offer.skip === 0 && offer.before && !masked ? ` Before it stand${lead > 1 ? '' : 's'} “${ending(offer.before)}”${lead > 0 ? ` (${bytes(lead)})` : ''}.` : '',
    offer.after && !masked ? ` After it stands “${beginning(offer.after)}”.` : '',
    offer.lengthNote ? ` ${offer.lengthNote}` : '',
  ].join('');
}

function buttonText(offer, alone) {
  if (offer.skip > 0) return `Skip ${bytes(offer.skip)} and read it`;
  if (alone) return 'Read that message';
  return offer.line > 0 ? `Read the message of line ${offer.line}` : `Read the message at character ${offer.column}`;
}

/**
 * The offers of locateIso8583() as a block with one button for each, or null when there is none.
 * `who` names the text ("This text", "Message A"); onTake(offer) is called when a button is pressed.
 */
export function offersNotice({ offers, more }, { masked, who = 'This text', onTake }) {
  if (offers.length === 0) return null;
  const alone = offers.length === 1;
  return h(
    'div',
    { class: 'notice ok offers' },
    h(
      'p',
      null,
      h('strong', null, `${who} is not one message from its first character to its last.`),
      alone ? '' : ` ${more ? 'More than ' : ''}${offers.length} complete messages were found in it${more ? `; the first ${offers.length} are listed` : ''}. Choose the one to read.`,
    ),
    offers.map((offer) =>
      h('p', { class: 'offer' }, offerText(offer, masked), h('button', { type: 'button', class: 'btn', onclick: () => onTake(offer) }, buttonText(offer, alone))),
    ),
  );
}

/**
 * The line that says that only a part of the pasted text is read, with the way back.
 * part is { from, to } in `text`; `who` names the text ("the pasted text", "message A").
 */
export function partHint(part, text, { masked, who = 'the pasted text', onReset }) {
  const before = text.slice(0, part.from).trim();
  const after = text.slice(part.to).trim();
  return h(
    'p',
    { class: 'hint part' },
    `Only a part of ${who} is read: characters ${part.from + 1} to ${part.to} of ${text.length}.`,
    before && !masked ? ` Left out before it: “${ending(before)}”.` : '',
    after && !masked ? ` Left out after it: “${beginning(after)}”.` : '',
    ' ',
    h('button', { type: 'button', class: 'btn quiet', onclick: onReset }, 'Read the whole text'),
  );
}

/** How a result was read, for the line under the figures and for a saved file. */
export function inputWords(result, part) {
  const input = result.dump ? 'a hex dump with an address column' : result.inputMode === 'hex' ? 'a hex dump' : 'plain text';
  return `input read as ${input}${part ? `; only characters ${part.from + 1} to ${part.to} of the pasted text were read` : ''}`;
}

/** The line about a dump with addresses, or null. */
export function dumpHint(result, who = 'The input') {
  if (!result.dump) return null;
  const { lines, textColumn } = result.dump;
  return h('p', { class: 'hint' }, `${who} is a hex dump with an address column. Its ${lines} lines were read without the addresses${textColumn ? ' and without the text column' : ''}.`);
}

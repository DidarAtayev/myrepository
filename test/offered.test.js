import test from 'node:test';
import assert from 'node:assert/strict';
import { locateIso8583, parseIso8583 } from '../src/js/lib/iso8583.js';
import { compareIso8583, compareSummary } from '../src/js/lib/iso8583-compare.js';
import { offeredSetting } from '../src/js/lib/offered.js';
import { ISO8583_ASCII, ISO8583_BCD } from '../src/js/samples.js';

const PACKED = ISO8583_BCD.replace(/\s+/g, '');
// A dump with addresses of the packed sample behind a transport header of five bytes.
const DUMP = `6000000000${PACKED}`
  .match(/.{1,32}/g)
  .map((row, i) => `${(i * 16).toString(16).padStart(8, '0')}: ${row.match(/../g).join(' ')}`)
  .join('\n');
const LOG_LINE = `2026-12-24 14:00:00.123 INFO ${ISO8583_ASCII.trim()}`;

test('a header that an offer set is not applied to the next message', () => {
  // Why it matters: the built-in packed sample, read after five bytes that it does not have, comes
  // out as another message with an error. Read from its first byte it is the response it is.
  const offer = locateIso8583(DUMP).offers[0];
  assert.equal(offer.skip, 5);
  const wrong = parseIso8583(ISO8583_BCD, { header: offer.skip });
  assert.equal(wrong.mti, '2380');
  assert.match(wrong.error, /Field 44/);
  const right = parseIso8583(ISO8583_BCD, { header: 0 });
  assert.deepEqual([right.mti, right.fields.length, right.error ?? null], ['0210', 12, null]);

  // The page: the offer sets the box, and the next text gets back what the box held before.
  const box = { value: '0' };
  const setting = offeredSetting(box);
  setting.set(DUMP, offer.skip);
  assert.equal(box.value, '5');
  setting.readFor(DUMP);
  assert.equal(box.value, '5', 'the text of the offer keeps it');
  setting.readFor('');
  assert.equal(box.value, '0', 'Clear takes it back');
  setting.readFor(ISO8583_BCD);
  assert.equal(box.value, '0');

  // The same when the next message is pasted over the dump, without Clear.
  setting.set(DUMP, 5);
  setting.readFor(ISO8583_BCD);
  assert.equal(box.value, '0');
  assert.equal(setting.held, null);
});

test('a header that the visitor set stays, whatever was offered before', () => {
  const box = { value: '0' };
  const setting = offeredSetting(box);
  // The visitor changes the value after the offer: it is theirs.
  setting.set(DUMP, 5);
  box.value = '7';
  setting.release();
  setting.readFor(ISO8583_BCD);
  assert.equal(box.value, '7');
  // An offer that needs what the box already holds changes nothing, and gives nothing back.
  box.value = '5';
  setting.set(DUMP, 5);
  setting.readFor(ISO8583_BCD);
  assert.equal(box.value, '5');
  // An offer that replaces the visitor's value gives that value back for the next text, and also
  // when the visitor takes the offer back.
  setting.set(LOG_LINE, 0);
  assert.equal(box.value, '0');
  setting.readFor(ISO8583_BCD);
  assert.equal(box.value, '5');
  setting.set(LOG_LINE, 0);
  setting.undo();
  assert.equal(box.value, '5');
  setting.undo();
  assert.equal(box.value, '5', 'nothing is given back twice');
  // Two offers for one text in a row: what stood before the first is what comes back.
  setting.set(DUMP, 3);
  setting.set(DUMP, 9);
  setting.readFor('another text');
  assert.equal(box.value, '5');
});

test('an offered header moves with its message when the two change places', () => {
  const boxes = [{ value: '0' }, { value: '2' }];
  const settings = boxes.map((box) => offeredSetting(box));
  settings[0].set(DUMP, 5);
  // Swap: the texts, the header values and what is held change sides.
  [boxes[0].value, boxes[1].value] = [boxes[1].value, boxes[0].value];
  [settings[0].held, settings[1].held] = [settings[1].held, settings[0].held];
  settings[0].readFor(ISO8583_ASCII);
  settings[1].readFor(DUMP);
  assert.deepEqual(boxes.map((box) => box.value), ['2', '5']);
  settings[1].readFor(ISO8583_ASCII);
  assert.deepEqual(boxes.map((box) => box.value), ['2', '0']);
});

test('a log line read from its first character is not the request that it holds', () => {
  // The comparison of the texts as they stand: a message of type 2026 that breaks off, and a
  // trace number that seems to differ. This is what must not be copied or saved as the result
  // while the complete message is on offer.
  const reply = parseIso8583(ISO8583_BCD);
  const asItStands = parseIso8583(LOG_LINE);
  assert.equal(asItStands.mti, '2026');
  assert.ok(asItStands.error);
  const first = compareIso8583(asItStands, reply, { mask: true });
  assert.equal(first.partial, true);
  assert.equal(first.rows.find((row) => row.field === '011').status, 'differs');
  assert.match(compareSummary(first, { a: asItStands, b: reply }), /^Message A: 2026, not read to the end/m);

  // The one offer, and the comparison once it is taken: the request and its response.
  const { offers } = locateIso8583(LOG_LINE);
  assert.equal(offers.length, 1);
  const [offer] = offers;
  assert.deepEqual([offer.column, offer.mti, offer.fields, offer.skip], [30, '0200', 18, 0]);
  const request = parseIso8583(LOG_LINE.slice(offer.from, offer.to), { inputMode: offer.mode });
  const taken = compareIso8583(request, reply, { mask: true });
  assert.equal(taken.partial, false);
  for (const field of ['011', '037', '041']) assert.equal(taken.rows.find((row) => row.field === field).status, 'same', field);
  const summary = compareSummary(taken, { a: request, b: reply });
  assert.match(summary, /^Message A: 0200, read to the end$/m);
  assert.match(summary, /^Message B: 0210, read to the end$/m);
  // Nothing of the log line is in the summary.
  assert.doesNotMatch(summary, /14:00:00|INFO|2026-12-24/);

  // A message that only breaks off has nothing on offer, so its partial comparison stays the result.
  assert.deepEqual(locateIso8583(ISO8583_ASCII.trim().slice(0, 120)).offers, []);
});

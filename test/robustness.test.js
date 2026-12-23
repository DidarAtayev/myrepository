// Parsers are fed whatever people paste. Whatever the input, they must finish quickly and either
// return a result or throw an Error with a message; they must never hang or crash in another way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateIban } from '../src/js/lib/iban.js';
import { hexToBytes } from '../src/js/lib/hex.js';
import { parseTlv, flattenTlv } from '../src/js/lib/tlv.js';
import { describeTag } from '../src/js/lib/emv-tags.js';
import { parseIso8583 } from '../src/js/lib/iso8583.js';
import { parseMt, parseStatements, statementRows } from '../src/js/lib/swift-mt.js';
import { parseXml } from '../src/js/lib/xml.js';
import { camtRows, creditTransferSummaries, groupHeaderSummary, identifyMessage, parseCamt } from '../src/js/lib/iso20022.js';
import * as samples from '../src/js/samples.js';

// Small deterministic generator, so a failure can be reproduced.
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ALPHABET = '0123456789ABCDEFabcdef{}:<>/=,.-\n\r "\'&;?!xyzNTRF';

function mutate(text, random) {
  const pos = Math.floor(random() * text.length);
  const pick = () => ALPHABET[Math.floor(random() * ALPHABET.length)];
  switch (Math.floor(random() * 5)) {
    case 0: return text.slice(0, pos); // cut off
    case 1: return text.slice(pos); // start in the middle
    case 2: return text.slice(0, pos) + pick() + text.slice(pos + 1); // one wrong character
    case 3: return text.slice(0, pos) + text.slice(pos + 1 + Math.floor(random() * 20)); // a piece missing
    default: return text.slice(0, pos) + pick().repeat(1 + Math.floor(random() * 30)) + text.slice(pos); // junk inserted
  }
}

function garbage(random) {
  const length = Math.floor(random() * 400);
  let s = '';
  for (let i = 0; i < length; i++) s += ALPHABET[Math.floor(random() * ALPHABET.length)];
  return s;
}

/** Runs fn and accepts either a normal return or a thrown Error with a message. */
function survives(fn, input) {
  try {
    fn(input);
  } catch (e) {
    assert.ok(e instanceof Error && e.message.length > 0, `threw a non-Error for ${JSON.stringify(input.slice(0, 80))}`);
    assert.ok(
      !(e instanceof TypeError || e instanceof RangeError || e instanceof ReferenceError),
      `${e.constructor.name}: ${e.message} for ${JSON.stringify(input.slice(0, 120))}`,
    );
  }
}

const PARSERS = {
  iban: (s) => validateIban(s),
  tlv: (s) => {
    const { nodes } = parseTlv(hexToBytes(s));
    flattenTlv(nodes).forEach(describeTag);
  },
  iso8583: (s) => parseIso8583(s),
  'swift-mt': (s) => parseMt(s),
  mt940: (s) => statementRows(parseStatements(s).statements),
  xml: (s) => {
    const root = parseXml(s);
    identifyMessage(root);
    groupHeaderSummary(root);
    creditTransferSummaries(root);
  },
  camt: (s) => camtRows(parseCamt(s).statements),
};

const SEEDS = Object.values(samples).flat().filter((v) => typeof v === 'string');

for (const [name, parse] of Object.entries(PARSERS)) {
  test(`${name}: survives damaged samples and random text`, () => {
    const random = rng(20261223);
    for (let i = 0; i < 1500; i++) {
      let input = SEEDS[i % SEEDS.length];
      const rounds = 1 + Math.floor(random() * 3);
      for (let r = 0; r < rounds; r++) input = mutate(input, random);
      survives(parse, input);
    }
    for (let i = 0; i < 500; i++) survives(parse, garbage(random));
    for (const edge of ['', ' ', '\n', '\u0000', '{', '<', ':', '0', '<a', '</a>', '{1:', ':61:', '-}', 'FF', '9F']) survives(parse, edge);
  });
}

test('XML nested absurdly deep is refused instead of overflowing the stack', () => {
  assert.throws(() => parseXml('<a>'.repeat(5000) + '</a>'.repeat(5000)), /nested more than 200 levels/);
});

test('large statements are handled in reasonable time', () => {
  const lines = [':20:X', ':25:ACC', ':28C:1/1', ':60F:C261201EUR0,00'];
  for (let i = 0; i < 20000; i++) lines.push(`:61:2612021202C1,00NTRFREF${i}//B${i}`, `:86:TEXT ${i}`);
  lines.push(':62F:C261202EUR20000,00');
  const started = performance.now();
  const { statements } = parseStatements(lines.join('\n'));
  assert.equal(statements[0].transactions.length, 20000);
  assert.equal(statements[0].balanced, true);
  assert.ok(performance.now() - started < 5000);
});

// Decoding of opened files. Bank files are not always UTF-8: older statement exports are often
// Windows-1252 or, with Cyrillic text, Windows-1251 or CP866, and nothing in such a file says which.
// An XML file names its own encoding in its declaration.

const decode = (label, bytes, fatal = false) => new TextDecoder(label, { fatal }).decode(bytes);

/** The encodings a visitor can choose for an opened file, as [label for TextDecoder, name to show]. */
export const ENCODINGS = [
  ['utf-8', 'UTF-8'],
  ['windows-1251', 'Windows-1251 (Cyrillic)'],
  ['windows-1252', 'Windows-1252 (Western European)'],
  ['windows-1250', 'Windows-1250 (Central European)'],
  ['ibm866', 'CP866 (Cyrillic, DOS)'],
  ['koi8-r', 'KOI8-R (Cyrillic)'],
  ['utf-16le', 'UTF-16'],
];

// What the file itself says, or null. label is a name that TextDecoder knows.
function stated(bytes) {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return { label: 'utf-8', encoding: 'UTF-8', how: 'mark' };
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return { label: 'utf-16le', encoding: 'UTF-16', how: 'mark' };
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return { label: 'utf-16be', encoding: 'UTF-16', how: 'mark' };
  // The declaration is plain ASCII in every encoding handled here.
  const head = decode('windows-1252', bytes.subarray(0, 200));
  const declared = head.match(/^\s*<\?xml[^>]*\bencoding\s*=\s*["']([A-Za-z0-9._-]+)["']/)?.[1];
  if (!declared || /^utf-?8$/i.test(declared)) return null;
  try {
    decode(declared, new Uint8Array(0));
    return { label: declared, encoding: declared.toUpperCase(), how: 'declared' };
  } catch {
    // A name that this browser does not know says nothing it can use.
    return null;
  }
}

/**
 * Turns the bytes of a text file into { text, encoding, how, damaged }.
 * choice is one of the labels of ENCODINGS, or null to go by the file. how says where the encoding
 * comes from:
 *   'chosen'    the visitor chose it
 *   'mark'      the file starts with the byte order mark of that encoding
 *   'declared'  the XML declaration names it
 *   'valid'     the bytes are valid UTF-8
 *   'assumed'   none of these. Nothing in the file says how to read it, and it is shown as
 *               Windows-1252 so that there is something to look at. The caller has to say so.
 * damaged is true when some bytes have no meaning in the encoding and came out as U+FFFD.
 */
export function decodeText(bytes, choice = null) {
  const done = (label, encoding, how) => {
    const text = decode(label, bytes);
    return { text, encoding, how, damaged: text.includes('\uFFFD') };
  };
  if (choice) return done(choice, ENCODINGS.find(([label]) => label === choice)?.[1] ?? choice, 'chosen');
  const says = stated(bytes);
  if (says) return done(says.label, says.encoding, says.how);
  try {
    return { text: decode('utf-8', bytes, true), encoding: 'UTF-8', how: 'valid', damaged: false };
  } catch {
    return done('windows-1252', 'Windows-1252', 'assumed');
  }
}

/** One sentence on how an opened file was read, for the line under the input box. */
export function readingOf(name, { encoding, how, damaged }) {
  const said = {
    chosen: `${name} is read as ${encoding}, as you chose.`,
    mark: `${name} was read as ${encoding}: it starts with the mark of that encoding.`,
    declared: `${name} was read as ${encoding}, the encoding that its XML declaration names.`,
    valid: `${name} was read as UTF-8.`,
    assumed: `${name} is not UTF-8 and does not say which encoding it uses. It is shown as Windows-1252 (Western European). If letters look wrong, choose the encoding the file was saved in.`,
  }[how];
  return damaged ? `${said} Some bytes have no meaning in this encoding and are shown as \uFFFD.` : said;
}

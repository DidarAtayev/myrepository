// Decoding of opened files. Bank files are not always UTF-8: older statement exports are
// often Windows-1252, and an XML file names its own encoding in its declaration.

const decode = (label, bytes, fatal = false) => new TextDecoder(label, { fatal }).decode(bytes);

/** Turns the bytes of a text file into { text, encoding }. */
export function decodeText(bytes) {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return { text: decode('utf-8', bytes), encoding: 'UTF-8' };
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return { text: decode('utf-16le', bytes), encoding: 'UTF-16' };
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return { text: decode('utf-16be', bytes), encoding: 'UTF-16' };

  // The declaration is plain ASCII in every encoding handled below.
  const head = decode('windows-1252', bytes.subarray(0, 200));
  const declared = head.match(/^\s*<\?xml[^>]*\bencoding\s*=\s*["']([A-Za-z0-9._-]+)["']/)?.[1];
  if (declared && !/^utf-?8$/i.test(declared)) {
    try {
      return { text: decode(declared, bytes), encoding: declared.toUpperCase() };
    } catch {
      // An encoding name the browser does not know: fall through to the guess below.
    }
  }

  // Text that is not valid UTF-8 is taken as Windows-1252, the usual alternative for these files.
  try {
    return { text: decode('utf-8', bytes, true), encoding: 'UTF-8' };
  } catch {
    return { text: decode('windows-1252', bytes), encoding: 'Windows-1252' };
  }
}

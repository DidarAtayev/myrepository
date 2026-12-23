// A small, dependency-free XML parser: enough for ISO 20022 messages.
// It builds a plain tree so the same code runs in the browser and in Node tests.

const MAX_DEPTH = 200;
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

// Sticky, so it matches at the current position without copying the rest of the document.
const OPEN_TAG = /<([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/y;

// An "&" opens a reference such as "&amp;" or "&#38;". One that does not is against the rules of
// XML, although it can only mean the sign itself.
const REFERENCE = /&(?:(#x[0-9a-fA-F]+|#\d+|[a-zA-Z][\w.-]*);)?/g;

/** Replaces references by their characters. `bare` is called for an "&" that opens none. */
function decodeEntities(s, bare) {
  if (!s.includes('&')) return s;
  return s.replace(REFERENCE, (whole, name) => {
    if (name === undefined) {
      bare?.();
      return whole;
    }
    if (name[0] === '#') {
      const code = name[1] === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[name] ?? whole;
  });
}

function lineOf(text, pos) {
  return text.slice(0, pos).split('\n').length;
}

/**
 * Parses XML text. Returns the root element:
 * { name, local, prefix, attrs: {}, children: [elements], text: string }
 * Throws an Error with a line number when the document is not well formed. The one fault it reads
 * on is an "&" that is not written as "&amp;": the text is kept as it stands, and the root gets
 * `faults`, a list of sentences that say where.
 */
export function parseXml(input) {
  const text = String(input).replace(/^\uFEFF/, '');
  let pos = 0;
  const stack = [];
  let root = null;

  const fail = (message, at = pos) => {
    throw new Error(`XML error on line ${lineOf(text, at)}: ${message}`);
  };
  const faults = [];
  const bareAt = (at) => () => {
    if (faults.length < 3) faults.push(`line ${lineOf(text, at)} has an "&" that is not written as "&amp;".`);
  };

  while (pos < text.length) {
    const lt = text.indexOf('<', pos);
    const chunk = lt === -1 ? text.slice(pos) : text.slice(pos, lt);
    if (stack.length > 0) stack[stack.length - 1].text += decodeEntities(chunk, bareAt(pos + Math.max(0, chunk.indexOf('&'))));
    else if (chunk.trim() !== '') fail(root ? 'text after the closing root tag.' : 'text before the first tag.');
    if (lt === -1) break;
    pos = lt;

    if (text.startsWith('<!--', pos)) {
      const end = text.indexOf('-->', pos);
      if (end === -1) fail('comment is not closed.');
      pos = end + 3;
    } else if (text.startsWith('<![CDATA[', pos)) {
      const end = text.indexOf(']]>', pos);
      if (end === -1) fail('CDATA section is not closed.');
      if (stack.length > 0) stack[stack.length - 1].text += text.slice(pos + 9, end);
      pos = end + 3;
    } else if (text.startsWith('<?', pos)) {
      const end = text.indexOf('?>', pos);
      if (end === -1) fail('processing instruction is not closed.');
      pos = end + 2;
    } else if (text.startsWith('<!', pos)) {
      const end = text.indexOf('>', pos);
      if (end === -1) fail('declaration is not closed.');
      pos = end + 1;
    } else if (text.startsWith('</', pos)) {
      const end = text.indexOf('>', pos);
      if (end === -1) fail('closing tag is not finished.');
      const name = text.slice(pos + 2, end).trim();
      const open = stack.pop();
      if (!open) fail(`closing tag </${name}> has no matching opening tag.`);
      if (open.name !== name) fail(`expected </${open.name}> but found </${name}>.`);
      open.text = open.children.length > 0 ? open.text.trim() : open.text;
      pos = end + 1;
    } else {
      OPEN_TAG.lastIndex = pos;
      const m = OPEN_TAG.exec(text);
      if (!m) fail('malformed tag.');
      if (root && stack.length === 0) fail('a second root element was found.');
      const name = m[1];
      const colon = name.indexOf(':');
      const node = {
        name,
        local: colon === -1 ? name : name.slice(colon + 1),
        prefix: colon === -1 ? '' : name.slice(0, colon),
        attrs: {},
        children: [],
        text: '',
      };
      for (const a of m[2].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
        // Two values for one attribute leave no way to tell which one is meant.
        if (Object.hasOwn(node.attrs, a[1])) fail(`the attribute ${a[1]} is given twice in <${name}>.`);
        node.attrs[a[1]] = decodeEntities(a[2] ?? a[3], bareAt(pos));
      }
      if (stack.length > 0) stack[stack.length - 1].children.push(node);
      else root = node;
      // Real messages nest a few dozen levels at most; a limit keeps tree walks safe.
      if (stack.length >= MAX_DEPTH) fail(`elements are nested more than ${MAX_DEPTH} levels deep.`);
      if (!m[3]) stack.push(node);
      pos += m[0].length;
    }
  }

  if (stack.length > 0) fail(`<${stack[stack.length - 1].name}> is never closed.`, text.length);
  if (!root) fail('no XML element found.', 0);
  if (faults.length > 0) root.faults = faults;
  return root;
}

/** First child with the given local name. */
export function child(node, local) {
  return node?.children.find((c) => c.local === local) ?? null;
}

/** All children with the given local name. */
export function children(node, local) {
  return node ? node.children.filter((c) => c.local === local) : [];
}

/** Follows a path of local names, e.g. find(entry, 'Amt') or find(tx, 'Refs', 'EndToEndId'). */
export function find(node, ...path) {
  let cur = node;
  for (const step of path) {
    cur = child(cur, step);
    if (!cur) return null;
  }
  return cur;
}

/** Text of the element at the path, trimmed, or '' when it does not exist. */
export function textAt(node, ...path) {
  const n = find(node, ...path);
  return n ? n.text.trim() : '';
}

/** Depth-first search for all descendants with the given local name. */
export function descendants(node, local, out = []) {
  for (const c of node.children) {
    if (c.local === local) out.push(c);
    descendants(c, local, out);
  }
  return out;
}

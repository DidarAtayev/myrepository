// Checks the built site as a whole: every page has what a page needs, and no link is broken.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { guides, mark, pages as sitePages, site, tools, updates } from '../site.config.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');

const build = (drafts) =>
  execFileSync(process.execPath, ['build.mjs'], { cwd: ROOT, env: { ...process.env, SITE_URL: 'https://example.test', DRAFTS: drafts } });

// The site as it is published, to see what it leaves out. Then the site with its drafts, which
// the tests below read, so that a draft is checked like any other page.
build('');
const published = {
  sitemap: readFileSync(join(DIST, 'sitemap.xml'), 'utf8'),
  home: readFileSync(join(DIST, 'index.html'), 'utf8'),
  guides: readFileSync(join(DIST, 'guides', 'index.html'), 'utf8'),
  has: Object.fromEntries(guides.map((g) => [g.slug, existsSync(join(DIST, 'guides', g.slug, 'index.html'))])),
};
build('1');

function htmlFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return htmlFiles(path);
    return name.endsWith('.html') ? [path] : [];
  });
}

const pages = htmlFiles(DIST).map((path) => ({ path, name: relative(DIST, path), html: readFileSync(path, 'utf8') }));

test('a draft guide is built only on request, and is never in the sitemap', () => {
  for (const guide of guides) {
    const address = `guides/${guide.slug}/`;
    const withDrafts = readFileSync(join(DIST, 'sitemap.xml'), 'utf8');
    if (guide.draft) {
      assert.equal(published.has[guide.slug], false, `${guide.slug}: no page in the published site`);
      for (const text of [published.sitemap, published.home, published.guides, withDrafts]) assert.equal(text.includes(address), false, `${guide.slug}: not linked`);
      assert.match(readFileSync(join(DIST, 'guides', guide.slug, 'index.html'), 'utf8'), /<meta name="robots" content="noindex">/);
    } else {
      assert.equal(published.has[guide.slug], true, `${guide.slug}: published`);
      assert.equal(published.sitemap.includes(address), true, `${guide.slug}: in the sitemap`);
    }
  }
});

test('every page has a title, a description and exactly one main heading', () => {
  for (const page of pages) {
    assert.match(page.html, /<title>[^<]{10,}<\/title>/, `${page.name}: title`);
    assert.match(page.html, /<meta name="description" content="[^"]{20,}">/, `${page.name}: description`);
    assert.equal((page.html.match(/<h1[\s>]/g) ?? []).length, 1, `${page.name}: one h1`);
    assert.equal(page.html.includes('{{'), false, `${page.name}: unfilled placeholder`);
  }
});

test('titles and descriptions are not repeated between pages', () => {
  for (const pattern of [/<title>([^<]+)<\/title>/, /<meta name="description" content="([^"]+)">/]) {
    const seen = new Map();
    for (const page of pages) {
      const value = page.html.match(pattern)[1];
      assert.equal(seen.has(value), false, `${page.name} repeats ${seen.get(value)}: ${value}`);
      seen.set(value, page.name);
    }
  }
});

test('every internal link and file reference leads to a file that exists', () => {
  for (const page of pages) {
    for (const [, target] of page.html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
      if (/^(https?:|mailto:|#)/.test(target)) continue;
      const clean = target.split('#')[0];
      const file = resolve(dirname(page.path), clean);
      const real = clean === '' || clean.endsWith('/') ? join(file, 'index.html') : file;
      assert.equal(real.startsWith(DIST), true, `${page.name}: ${target} leaves the site`);
      assert.equal(existsSync(real), true, `${page.name}: broken link ${target}`);
    }
  }
});

test('the sitemap lists every page once, at the canonical address', () => {
  const sitemap = readFileSync(join(DIST, 'sitemap.xml'), 'utf8');
  const listed = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  // Pages that search engines are told to leave alone, the error page and drafts, are not listed.
  const indexed = pages.filter((p) => !p.html.includes('<meta name="robots" content="noindex">'));
  assert.equal(pages.length - indexed.length, 1 + guides.filter((g) => g.draft).length);
  const expected = indexed.map((p) => `https://example.test/${p.name.replace(/index\.html$/, '')}`);
  assert.deepEqual([...listed].sort(), [...expected].sort());
  for (const page of pages.filter((p) => p.name !== '404.html')) {
    const url = `https://example.test/${page.name.replace(/index\.html$/, '')}`;
    assert.equal(page.html.includes(`<link rel="canonical" href="${url}">`), true, `${page.name}: canonical`);
  }
});

test('every guide leads to its tools, and every tool it names shows the guide', () => {
  assert.equal(new Set(guides.map((g) => g.slug)).size, guides.length);
  for (const guide of guides) {
    const html = readFileSync(join(DIST, 'guides', guide.slug, 'index.html'), 'utf8');
    // The button may hand an example over to the tool after a #.
    assert.match(html, new RegExp(`class="btn primary big" href="\\.\\./\\.\\./${guide.tools[0]}/(#[^"]*)?"`), `${guide.slug}: button to its main tool`);
    for (const slug of guide.tools) {
      assert.ok(tools.some((t) => t.slug === slug), `${guide.slug}: unknown tool ${slug}`);
      const toolHtml = readFileSync(join(DIST, slug, 'index.html'), 'utf8');
      assert.equal(toolHtml.includes(`href="../guides/${guide.slug}/"`), true, `${slug}: link to ${guide.slug}`);
    }
  }
});

test('the default address of the site is its own domain', () => {
  assert.match(site.url, /^https:\/\/[a-z0-9.-]+$/);
});

test('the guide to EMV tag 95 names every TVR bit as the decoder does', async () => {
  const { TVR_PROFILES, relayResistanceStatus, tvrBits } = await import('../src/js/lib/emv-tags.js');
  const { readFile } = await import('node:fs/promises');
  const guide = await readFile(new URL('../src/guides/emv-tag-95-tvr.html', import.meta.url), 'utf8');
  const hexOf = (bit) => (1 << (bit - 1)).toString(16).padStart(2, '0').toUpperCase();
  const all = new Uint8Array([0xff, 0xff, 0xff, 0xff, 0xff]);

  // Contact chip: one row for each of the 40 bits, with the decoder's name for it.
  const contact = tvrBits(all, 'contact');
  assert.equal(contact.filter((b) => !b.label.startsWith('Reserved')).length, 37);
  for (const { byte, bit, label, since44 } of contact) {
    const row = new RegExp(`<td>${bit}</td><td>${hexOf(bit)}</td><td>${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</td><td>(<span class="ver">4\\.4</span> )?`, 'g');
    const found = [...guide.matchAll(row)];
    assert.equal(found.length >= 1, true, `byte ${byte} bit ${bit}: ${label}`);
    // The mark for a bit that is new in version 4.4 is on exactly those rows.
    if (!label.startsWith('Reserved')) assert.equal(found.length === 1 && Boolean(found[0][1]) === Boolean(since44), true, `byte ${byte} bit ${bit}: 4.4 mark`);
  }

  // Contactless Kernel 2: the two flags and the four values of the status.
  const kernel2 = tvrBits(new Uint8Array([0, 0, 0, 0, 0x0c]), 'kernel2').map((b) => b.label);
  for (const label of [...kernel2, ...[0, 1, 2].map(relayResistanceStatus)]) assert.equal(guide.includes(`<td>${label}</td>`), true, label);
  // And the places in bytes 1 to 4 where it differs: the table of differences has a row for every one of them.
  const differs = tvrBits(new Uint8Array([0xff, 0xff, 0xff, 0xff, 0]), 'kernel2').filter((b, i) => b.label !== contact[i].label);
  assert.deepEqual(differs.map((b) => `${b.byte}.${b.bit}`), ['1.2', '1.1', '2.2', '2.1', '3.3', '3.2', '3.1', '4.3', '4.2', '4.1']);
  for (const where of ['Byte 1, bits 2–1', 'Byte 2, bits 3–1', 'Byte 3, bit 3', 'Byte 3, bits 2–1', 'Byte 4, bits 3–1', 'Byte 5, bits 4–1']) assert.equal(guide.includes(`<td class="nowrap">${where}</td>`), true, where);
  assert.equal(guide.includes('<td data-label="Kernel 2">Online PIN entered</td>'), true);
  // Every value on a button is explained in the table of values to try.
  const buttons = [...guide.matchAll(/data-tvr="([0-9A-F]{10})"/g)].map((m) => m[1]);
  assert.equal(buttons.length >= 4, true);
  for (const value of buttons) assert.equal(guide.includes(`<td class="mono nowrap">${value}</td>`), true, value);

  // The switch in the article offers the readings the decoder knows, under the same names.
  for (const [value, name] of Object.entries(TVR_PROFILES)) assert.equal(guide.includes(`<option value="${value}">${name}</option>`), true, name);
});

test('every page shows a picture when its link is shared, and has the icons', () => {
  for (const page of pages) {
    // The number in the address goes up with the picture: sites that show links keep the old one by its address.
    assert.match(page.html, /<meta property="og:image" content="https:\/\/example\.test\/assets\/og\.png\?v=\d+">/, `${page.name}: picture`);
    assert.match(page.html, /<meta property="og:image:alt" content="Pay File Tools: Convert bank statements\. Decode payment messages\. Files stay in your browser\.">/, `${page.name}: what the picture shows`);
    assert.equal(page.html.includes('<meta name="twitter:card" content="summary_large_image">'), true, `${page.name}: large picture`);
    for (const rel of ['icon', 'apple-touch-icon', 'manifest']) assert.match(page.html, new RegExp(`<link rel="${rel}" href="[^"]+"`), `${page.name}: ${rel}`);
  }
  // A PNG file begins with its width and height, which have to be the ones the pages announce.
  const size = (name) => {
    const data = readFileSync(join(DIST, 'assets', name));
    assert.equal(data.subarray(1, 4).toString('latin1'), 'PNG', name);
    return [data.readUInt32BE(16), data.readUInt32BE(20)];
  };
  assert.deepEqual(size('og.png'), [1200, 630]);
  assert.deepEqual(size('apple-touch-icon.png'), [180, 180]);
  const manifest = JSON.parse(readFileSync(join(DIST, 'site.webmanifest'), 'utf8'));
  assert.equal(manifest.name, site.name);
  for (const icon of manifest.icons) assert.deepEqual(size(icon.src.replace('assets/', '')), icon.sizes.split('x').map(Number), icon.src);
  assert.equal(existsSync(join(DIST, 'favicon.ico')), true);
});

test('the footer of every page lists the tools, the published guides and the pages about the site', () => {
  for (const page of pages) {
    const footer = page.html.slice(page.html.indexOf('<footer'));
    const root = page.html.match(/<a class="brand" href="([^"]*)"/)[1].replace(/^\.\/$/, '');
    for (const tool of tools) assert.equal(footer.includes(`href="${root}${tool.slug}/"`), true, `${page.name}: ${tool.slug}`);
    for (const guide of guides) assert.equal(footer.includes(`href="${root}guides/${guide.slug}/"`), !guide.draft, `${page.name}: ${guide.slug}`);
    for (const about of sitePages) assert.equal(footer.includes(`href="${root}${about.slug}/">${about.name}</a>`), true, `${page.name}: ${about.slug}`);
    assert.match(footer, new RegExp(`© ${site.since}(–\\d{4})? ${site.name}`), `${page.name}: copyright line`);
  }
});

test('the list of updates is newest first, and the footer shows the number and date of the latest one', () => {
  const dates = updates.map((u) => u.date);
  for (const date of dates) assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(dates, [...dates].sort().reverse());
  // Two releases can share a day, so each has a number: counted from 1, with none left out.
  assert.deepEqual(updates.map((u) => u.release), updates.map((_, i) => updates.length - i));
  const page = pages.find((p) => p.name === join('updates', 'index.html'));
  for (const update of updates) {
    assert.equal(page.html.includes(`<h2>Release ${update.release} · <time datetime="${update.date}">`), true, `release ${update.release}`);
    for (const item of update.items) assert.equal(page.html.includes(`<li>${item.replaceAll('&', '&amp;')}</li>`), true, item);
  }
  for (const other of pages) {
    assert.equal(other.html.includes(`Release ${updates[0].release} · <time datetime="${dates[0]}">`), true, `${other.name}: number and date of the latest release`);
  }
});

test('the page on testing says no more than the tests and the publishing steps do', () => {
  const html = readFileSync(join(DIST, 'how-we-test', 'index.html'), 'utf8');
  // "More than N automated tests": counted here as the tests written out in the test files.
  const claimed = Number(/More than (\d+) automated tests/.exec(html)?.[1]);
  const written = readdirSync(join(ROOT, 'test'))
    .filter((name) => name.endsWith('.test.js'))
    .reduce((sum, name) => sum + readFileSync(join(ROOT, 'test', name), 'utf8').split('\n').filter((line) => line.startsWith('test(')).length, 0);
  assert.ok(claimed > 0 && written > claimed, `the page says more than ${claimed}, the test files hold ${written}`);
  // "Publication is a separate step that starts only after all of them have passed."
  const workflow = readFileSync(join(ROOT, '.github', 'workflows', 'site.yml'), 'utf8');
  assert.match(workflow, /\n  test:\n[\s\S]*?- run: npm test\n/);
  assert.match(workflow, /\n  build:\n    needs: test\n/);
  assert.match(workflow, /\n  publish:\n    needs: build\n/);
  // The encodings and the kernel that the page names are the ones the tools offer.
  assert.match(html, /as text, as packed digits and in EBCDIC/);
  assert.match(html, /Book C-2 \(Kernel 2\), version 2\.10/);
});

test('every tool page says where the data stays before its input box, and how to report a wrong result after its result', () => {
  for (const tool of tools) {
    const html = readFileSync(join(DIST, tool.slug, 'index.html'), 'utf8');
    const local = html.indexOf('<p class="local"><strong>Runs in your browser.</strong> What you paste or open here is read on your device and is not uploaded.');
    const input = html.indexOf('<textarea id="input"');
    const output = html.indexOf('<div class="panel output" id="output" aria-live="polite"></div>');
    const report = html.indexOf('<p class="hint report">Is something in this result wrong or missing? <a href="../contact/">Tell us</a>');
    assert.ok(local > html.indexOf('<p class="lead">') && local < input, `${tool.slug}: the line stands between the lead and the box`);
    // The line under the result follows the empty panel directly: the stylesheet hides it by that until there is a result.
    assert.equal(html.slice(output, report).trim(), '<div class="panel output" id="output" aria-live="polite"></div>', tool.slug);
    assert.equal(html.split('class="hint report"').length, 2, tool.slug);
    // A lead does not say again what the line under it says.
    assert.doesNotMatch(tool.lead, /upload|on your device/i, tool.slug);
  }
  const css = readFileSync(join(ROOT, 'src', 'assets', 'style.css'), 'utf8');
  assert.match(css, /#output:empty \+ \.report \{ display: none; \}/);
});

test('every guide starts with a worked sample in one of its tools and the way to its main tool, before its text', () => {
  for (const guide of guides) {
    const html = readFileSync(join(DIST, 'guides', guide.slug, 'index.html'), 'utf8');
    const main = tools.find((t) => t.slug === guide.tools[0]);
    const { tool, sample, label } = guide.example;
    assert.ok(guide.tools.includes(tool), `${guide.slug}: the sample is in one of its tools`);
    const line = `<p class="guide-tools"><a class="btn primary" href="../../${tool}/#sample=${sample}">${label}</a> <a class="btn" href="../../${main.slug}/">Open the ${main.name}</a> <span>`;
    const at = html.indexOf(line);
    assert.ok(at > html.indexOf('<p class="lead">') && at < html.indexOf('<article class="prose guide">'), guide.slug);
    // The link names a sample that the tool has, and carries nothing else.
    const page = readFileSync(join(DIST, tool, 'index.html'), 'utf8');
    assert.ok(
      page.includes(`data-sample="${sample}"`) || page.includes(`data-pair="${sample}"`) || page.includes(`<option value="${sample}">`),
      `${guide.slug}: ${tool} has the sample ${sample}`,
    );
  }
});

test('the contact address is the one in the configuration, and is given on the contact page only', () => {
  assert.match(site.contact, new RegExp(`^[a-z]+@${new URL('https://payfiletools.com').host.replace('.', '\\.')}$`));
  for (const page of pages) {
    const links = [...page.html.matchAll(/href="mailto:([^"]+)"/g)].map((m) => m[1]);
    if (page.name === join('contact', 'index.html')) assert.deepEqual(links, [site.contact]);
    else assert.deepEqual(links, [], page.name);
  }
});

test('every list of tools or guides names its columns, also where the names are not shown', () => {
  for (const page of pages) {
    for (const [table] of page.html.matchAll(/<table class="index">[\s\S]*?<\/table>/g)) {
      assert.match(table, /<thead( class="unseen")?><tr>(<th scope="col"[^>]*>[^<]+<\/th>){4}<\/tr><\/thead>/, page.name);
    }
  }
});

test('a masked input box is taken off the page, not hidden by its colour', async () => {
  const { readFile } = await import('node:fs/promises');
  const css = await readFile(new URL('../src/assets/style.css', import.meta.url), 'utf8');
  const ui = await readFile(new URL('../src/js/tools/ui.js', import.meta.url), 'utf8');
  // A system contrast theme draws transparent text in full, and a screen reader reads it out.
  assert.equal(/textarea[^{]*\{[^}]*[^-]color:\s*transparent/.test(css), false);
  assert.equal(css.includes('concealed'), false);
  assert.match(css, /textarea\[hidden\][^{]*\{\s*display:\s*none/);
  assert.match(ui, /input\.hidden = hide;/);
  // Both card tools tell the visitor that masking is partial, on the page and in the answers.
  for (const slug of ['iso8583-parser', 'emv-tlv-decoder']) {
    const page = await readFile(new URL(`../src/pages/${slug}.html`, import.meta.url), 'utf8');
    assert.match(page, /Use test data\. “Mask card data” hides the text you pasted and masks selected card fields/, slug);
    assert.match(page, /id="mask"/, slug);
  }
});

test('a result that no longer belongs to the text in the box cannot be exported', async () => {
  const { readFile } = await import('node:fs/promises');
  const ui = await readFile(new URL('../src/js/tools/ui.js', import.meta.url), 'utf8');
  const css = await readFile(new URL('../src/assets/style.css', import.meta.url), 'utf8');
  const body = (name) => ui.slice(ui.indexOf(`const ${name} = (`), ui.indexOf('\n  };', ui.indexOf(`const ${name} = (`)));
  // Every button of the old result is switched off, whatever the result panel looks like.
  assert.match(body('outdate'), /output\.querySelectorAll\('button'\)\) button\.disabled = true;/);
  assert.match(body('outdate'), /setAttribute\('aria-busy', 'true'\)/);
  assert.match(body('trigger'), /removeAttribute\('aria-busy'\)/);
  // An edit by hand outdates the result and forgets the opened file together with its name.
  const onInput = ui.slice(ui.indexOf("input.addEventListener('input', () => {\n    own ="));
  assert.match(onInput.slice(0, onInput.indexOf('});')), /forget\(\);\s+outdate\(\);/);
  assert.match(body('forget'), /delete input\.dataset\.filename;/);
  assert.equal(ui.split('input.dataset.filename').length - 1, 2, 'the name is set where a file is read and dropped in forget(), nowhere else');
  // A disabled button looks disabled, and a file name of one long word wraps inside its notice.
  assert.match(css, /\.btn\[disabled\][^{]*\{[^}]*opacity/);
  assert.match(css, /\.reading, \.encoding-review \{ overflow-wrap: anywhere; \}/);
  // A link to an example brings the result on screen; typing and pasting do not move the page.
  const fromLink = body('fromLink');
  assert.match(fromLink, /reveal\(true\)/);
  assert.equal(/reveal\(/.test(onInput.slice(0, onInput.indexOf('});'))), false);
});

test('the top of the home page shows the figures of the sample that its link loads', async () => {
  const { parseStatements } = await import('../src/js/lib/swift-mt.js');
  const { MT940 } = await import('../src/js/samples.js');
  const [statement] = parseStatements(MT940).statements;
  const home = pages.find((p) => p.name === 'index.html').html;
  const top = home.slice(home.indexOf('<section class="hero">'), home.indexOf('<div id="tools">'));
  assert.match(top, /<a class="hero-try" href="mt940-to-csv\/#sample=mt940">/);
  const spaced = (amount) => amount.replace(/\B(?=(\d{3})+\.)/g, ' ');
  assert.equal(top.includes(`<strong>${spaced(statement.opening.amount)}</strong>`), true, 'opening balance');
  assert.equal(top.includes(`<strong>${spaced(statement.closing.amount)}</strong>`), true, 'closing balance');
  assert.equal(top.includes(`${statement.transactions.length} ENTRIES · ${statement.currency}`), true, 'entries and currency');
  // One heading, and all the tools still listed below it.
  assert.equal(home.match(/<h1[ >]/g).length, 1);
  for (const tool of tools) assert.equal(home.includes(`href="${tool.slug}/"`), true, tool.slug);
});

test('a reading that waits for the visitor’s choice is not what the compare page exports', async () => {
  const { readFile } = await import('node:fs/promises');
  const compare = await readFile(new URL('../src/js/tools/iso8583-compare.js', import.meta.url), 'utf8');
  const parser = await readFile(new URL('../src/js/tools/iso8583-parser.js', import.meta.url), 'utf8');
  // Everything that can be copied or saved is one block: the buttons, the tables and the summary.
  const start = compare.indexOf('  const comparison = [');
  const end = compare.lastIndexOf('\n  show(\n');
  assert.ok(start > 0 && end > start);
  const comparison = compare.slice(start, end);
  for (const part of ['exportBar(', 'summaryBlock(', 'stats([', 'table(result.key', 'table(rows']) assert.ok(comparison.includes(part), part);
  // Each of them is made in that one place only.
  for (const part of ['exportBar(', 'summaryBlock(compareSummary(', 'table(result.key', '? table(rows,']) assert.equal(compare.split(part).length - 1, 1, part);
  // While a complete message is on offer for either box, the offers come first and that block is
  // folded away. Outside it, nothing of the comparison is put on the page.
  const shown = compare.slice(end, compare.indexOf('\n}\n', end));
  assert.match(shown, /^\n  show\(\n    pending,\n    waiting\.length\n      \? h\(\n\s+'details',\n\s+\{ class: 'first-reading' \},/);
  assert.match(shown, /\n\s+comparison,\n\s+\)\n      : comparison,\n  \);$/);
  for (const part of ['exportBar(', 'summaryBlock(', 'table(']) assert.equal(shown.includes(part), false, part);
  assert.match(compare, /const pending = parsed\.map\(\(r, i\) => \(r\.error \|\| r\.trailing > 0 \? offers\(i\) : null\)\);/);
  // Where a text cannot be read at all, the offer stands above the error.
  assert.match(compare, /return show\(offers\(i\), notice\('error', `Message \$\{'AB'\[i\]\}: \$\{e\.message\}`\), back\(i\)\);/);

  // A header that an offer set is given back before another text is read, on both pages, and a
  // header box that the visitor changes is theirs.
  assert.match(parser, /function run\(text\) \{\n  const masked = masking\(\);\n  offered\.readFor\(text\);\n/);
  assert.match(parser, /headerBox\.addEventListener\('input', \(\) => offered\.release\(\)\);/);
  assert.match(parser, /offered\.set\(text, offer\.skip\);/);
  assert.match(compare, /for \(const \[i, setting\] of offered\.entries\(\)\) setting\.readFor\(texts\[i\]\);\n  if \(texts\.every/);
  assert.match(compare, /offered\[i\]\.set\(texts\[i\], offer\.skip\);/);
  assert.match(compare, /if \(control\.id === `header-\$\{side\}`\) offered\[i\]\.release\(\);/);
  // A built-in sample of the parser is read with the settings that read it.
  assert.match(parser, /onSample\(\) \{\n    offered\.release\(\);\n    headerBox\.value = '0';\n    presetSelect\.value = 'auto';\n    \$\('#mode'\)\.value = 'auto';\n  \},/);
  const ui = await readFile(new URL('../src/js/tools/ui.js', import.meta.url), 'utf8');
  assert.match(ui, /input\.value = samples\[button\.dataset\.sample\] \?\? '';\n\s+onSample\?\.\(button\.dataset\.sample\);\n\s+trigger\(\);/);
  assert.match(ui, /if \(m\[1\] === 'sample'\) onSample\?\.\(value\);\n\s+trigger\(\);/);
});

test('the menu marks the page or the part of the site that is open', () => {
  const marked = (name) => {
    const html = pages.find((p) => p.name === name).html;
    const nav = html.slice(html.indexOf('<nav aria-label="Main">'), html.indexOf('</nav>'));
    return [...nav.matchAll(/<a href="[^"]*" aria-current="(\w+)">([^<]+)<\/a>/g)].map((m) => `${m[2]}=${m[1]}`).join(',');
  };
  assert.equal(marked('index.html'), 'All tools=page');
  assert.equal(marked(join('guides', 'index.html')), 'Guides=page');
  assert.equal(marked(join('guides', guides.find((g) => !g.draft).slug, 'index.html')), 'Guides=true');
  assert.equal(marked(join('about', 'index.html')), 'About=page');
  assert.equal(marked(join('privacy', 'index.html')), 'Privacy=page');
  assert.equal(marked(join(tools[0].slug, 'index.html')), '');
});

test('the mark in the page header and the icon of a browser tab are the outlines in the site config', () => {
  for (const page of pages) {
    assert.equal(page.html.includes(`<path fill-rule="evenodd" d="${mark.full}"/>`), true, page.name);
    // The name of the site is written once next to the mark, and the mark itself is not read out.
    assert.match(page.html, /<a class="brand" href="[^"]*"><svg class="mark" aria-hidden="true"[^>]*>.*?<\/svg>Pay File Tools<\/a>/s, page.name);
  }
  const icon = readFileSync(join(ROOT, 'src', 'assets', 'icon.svg'), 'utf8');
  assert.equal(icon.includes(`d="${mark.small}"`), true);
  assert.equal(icon.includes(mark.blue) && icon.includes(mark.blueOnDark), true);
});

test('every example that a guide opens in a tool is read by that tool, and reads as the guide says', async () => {
  const { parseIso8583 } = await import('../src/js/lib/iso8583.js');
  const { parseTlv, flattenTlv } = await import('../src/js/lib/tlv.js');
  const { describeTag } = await import('../src/js/lib/emv-tags.js');
  const bytes = (hex) => Uint8Array.from(hex.match(/../g), (b) => parseInt(b, 16));
  const tlv = (hex) => {
    const parsed = parseTlv(bytes(hex));
    assert.equal(parsed.error ?? null, null, `EMV data ${hex.slice(0, 16)}… is read to its end`);
    return flattenTlv(parsed.nodes);
  };
  const source = (slug) => readFileSync(join(ROOT, 'src', 'guides', `${slug}.html`), 'utf8');
  const examples = (html) => [...html.matchAll(/\{\{root\}\}([a-z0-9-]+)\/#in=([^"]+)">([^<]+)</g)].map(([, tool, input, text]) => ({ tool, input: decodeURIComponent(input), text }));

  let seen = 0;
  for (const guide of guides) {
    for (const { tool, input, text } of examples(source(guide.slug))) {
      seen += 1;
      if (tool === 'iso8583-parser') {
        const r = parseIso8583(input);
        assert.equal(r.error, null, `${guide.slug}: “${text}” is read without an error`);
        assert.equal(r.trailing, 0, `${guide.slug}: “${text}” leaves nothing over`);
        // A link that begins with a message type opens a message of that type, and one that names a response code carries it.
        const type = /^(\d{4})\b/.exec(text);
        if (type) assert.equal(r.mti, type[1], `${guide.slug}: “${text}”`);
        const code = /\bcode (\w\w)\b/.exec(text);
        if (code) assert.equal(r.fields.find((f) => f.num === 39)?.value, code[1], `${guide.slug}: “${text}”`);
        const chip = r.fields.find((f) => f.num === 55);
        if (chip) assert.equal(chip.tlv?.error ?? null, null, `${guide.slug}: field 55 of “${text}” is read to its end`);
      } else {
        assert.equal(tool, 'emv-tlv-decoder', `${guide.slug}: “${text}” opens a tool that takes an example`);
        tlv(input);
      }
    }
  }
  assert.ok(seen >= 20, 'the guides hand examples over to the tools');

  // Field 55: the table is the content of the example, row by row, in the message and in the decoder link.
  const field55 = source('iso8583-field-55-emv-data');
  const rows = [...field55.matchAll(/<tr><td class="mono nowrap">([0-9A-F]+)<\/td><td data-label="Length">(\d+)<\/td><td class="mono" data-label="Value">([0-9A-F]+)<\/td>/g)].map(([, tag, length, value]) => ({ tag, length: Number(length), value }));
  assert.equal(rows.length, 15);
  const linked = examples(field55);
  const inDecoder = tlv(linked.find((e) => e.tool === 'emv-tlv-decoder').input).map((n) => ({ tag: n.tag, length: n.length, value: n.valueHex }));
  assert.deepEqual(inDecoder, rows);
  const inMessage = parseIso8583(linked.find((e) => /^The authorisation request/.test(e.text)).input).fields.find((f) => f.num === 55);
  assert.deepEqual(flattenTlv(inMessage.tlv.nodes).map((n) => ({ tag: n.tag, length: n.length, value: n.valueHex })), rows);
  assert.equal(inMessage.length, 91);

  // CVM Results: the value shown is the value handed over, and the decoder knows its method, condition and result.
  const cvm = source('emv-tag-9f34-cvm-results');
  const reading = (value) => describeTag(tlv(`9F3403${value}`)[0]).lines.join(' / ');
  for (const { input, text } of examples(cvm)) {
    assert.equal(input, `9F3403${text}`);
    assert.doesNotMatch(reading(text), /Unknown or|RFU|not recognised/i, `${text}: ${reading(text)}`);
    assert.match(reading(text), /Result: (Unknown|Failed|Successful)$/, `${text}: ${reading(text)}`);
  }
  // The second value of a row is the first with bit 7 of byte 1 turned, and reads the same apart from that bit.
  const pairs = [...cvm.matchAll(/">([0-9A-F]{6})<\/a>, ([0-9A-F]{6})<\/td>/g)];
  assert.equal(pairs.length, 6);
  const rule = / \((apply next rule|fail) if unsuccessful\)/;
  for (const [, first, second] of pairs) {
    assert.equal(parseInt(first.slice(0, 2), 16) ^ parseInt(second.slice(0, 2), 16), 0x40, `${first} and ${second}`);
    assert.equal(first.slice(2), second.slice(2));
    assert.equal(reading(second).replace(rule, ''), reading(first).replace(rule, ''));
    assert.notEqual(reading(second), reading(first));
  }
});

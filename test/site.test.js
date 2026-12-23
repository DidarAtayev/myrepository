// Checks the built site as a whole: every page has what a page needs, and no link is broken.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { guides, site, tools } from '../site.config.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');

execFileSync(process.execPath, ['build.mjs'], { cwd: ROOT, env: { ...process.env, SITE_URL: 'https://example.test' } });

function htmlFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return htmlFiles(path);
    return name.endsWith('.html') ? [path] : [];
  });
}

const pages = htmlFiles(DIST).map((path) => ({ path, name: relative(DIST, path), html: readFileSync(path, 'utf8') }));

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
  const expected = pages
    .filter((p) => p.name !== '404.html')
    .map((p) => `https://example.test/${p.name.replace(/index\.html$/, '')}`);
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
  const { tvrBits } = await import('../src/js/lib/emv-tags.js');
  const { readFile } = await import('node:fs/promises');
  const guide = await readFile(new URL('../src/guides/emv-tag-95-tvr.html', import.meta.url), 'utf8');
  const named = tvrBits(new Uint8Array([0xff, 0xff, 0xff, 0xff, 0xff])).filter((b) => !b.label.startsWith('Reserved'));
  assert.equal(named.length, 27);
  for (const { byte, bit, label } of named) {
    const hex = (1 << (bit - 1)).toString(16).padStart(2, '0').toUpperCase();
    assert.equal(guide.includes(`<td>${bit}</td><td>${hex}</td><td>${label}</td>`), true, `byte ${byte} bit ${bit}: ${label}`);
  }
});

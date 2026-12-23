// Draws the picture files of the site from its own mark, fonts and tagline:
//   src/assets/og.png                the picture shown when a link to the site is shared
//   src/assets/apple-touch-icon.png  the icon for a phone's home screen
//   src/assets/icon-192.png, icon-512.png, favicon.ico
// The results are kept in the repository, so the site builds without this script. Run it again
// only when the mark, the name or the tagline changes: `node scripts/make-images.mjs`.
// It needs Playwright with Chromium, which is not a dependency of the site.
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { site } from '../site.config.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const ASSETS = new URL('../src/assets/', import.meta.url);
const font = (name) => new URL(`fonts/${name}.woff2`, ASSETS).href;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

const MARK = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="#111418"/><path d="M6 9h20" stroke="#fff" stroke-width="3"/><path d="M6 13h20M6 18h13M6 23h17" stroke="#fff" stroke-width="1.6"/></svg>';

const FACTS = [
  ['Runs on', 'your device'],
  ['Uploads', 'none'],
  ['Account', 'not needed'],
  ['Price', 'free'],
];
const FORMATS = ['MT940', 'camt.053', 'MT103', 'pacs.008', 'IBAN', 'EMV TLV', 'ISO 8583'];

const og = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Plex; font-weight: 400; src: url('${font('ibm-plex-sans-latin-400-normal')}'); }
@font-face { font-family: Plex; font-weight: 600; src: url('${font('ibm-plex-sans-latin-600-normal')}'); }
@font-face { font-family: PlexMono; font-weight: 400; src: url('${font('ibm-plex-mono-latin-400-normal')}'); }
@font-face { font-family: PlexMono; font-weight: 500; src: url('${font('ibm-plex-mono-latin-500-normal')}'); }
* { box-sizing: border-box; margin: 0; }
body { width: 1200px; height: 630px; background: #fff; color: #111418; font-family: Plex, sans-serif; }
.sheet { height: 100%; padding: 52px 72px 50px; display: flex; flex-direction: column; }
.head { display: flex; align-items: center; justify-content: space-between; }
.brand { display: flex; align-items: center; gap: 18px; font-size: 32px; font-weight: 600; }
.brand svg { width: 42px; height: 42px; }
.site { font-family: PlexMono, monospace; font-size: 24px; color: #1a3fd0; }
.rule { margin-top: 24px; height: 7px; border-top: 5px solid #111418; border-bottom: 1px solid #111418; }
h1 { margin-top: 44px; font-size: 62px; line-height: 1.08; font-weight: 600; letter-spacing: -0.015em; max-width: 1010px; text-wrap: balance; }
.formats { margin-top: 30px; font-family: PlexMono, monospace; font-size: 24px; color: #41474f; }
.formats span + span::before { content: '·'; margin: 0 14px; color: #8a9098; }
.facts { margin-top: auto; display: grid; grid-template-columns: repeat(4, 1fr); border-top: 1px solid #111418; border-bottom: 1px solid #111418; font-family: PlexMono, monospace; }
.facts div { padding: 16px 0 15px; }
.facts div + div { padding-left: 26px; border-left: 1px solid #d5d8dc; }
.facts dt { font-size: 17px; letter-spacing: 0.08em; text-transform: uppercase; color: #5b626b; }
.facts dd { margin-top: 3px; font-size: 26px; font-weight: 500; }
</style>
<div class="sheet">
  <div class="head"><div class="brand">${MARK}${esc(site.name)}</div><div class="site">${esc(new URL(site.url).host)}</div></div>
  <div class="rule"></div>
  <h1>${esc(site.tagline)}</h1>
  <p class="formats">${FORMATS.map((f) => `<span>${esc(f)}</span>`).join('')}</p>
  <dl class="facts">${FACTS.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
</div>`;

// An .ico file is a small directory followed by the pictures, which may be PNG files as they are.
function ico(pngs) {
  const header = Buffer.alloc(6 + 16 * pngs.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach(({ size, data }, i) => {
    const at = 6 + 16 * i;
    header.writeUInt8(size, at);
    header.writeUInt8(size, at + 1);
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(data.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...pngs.map((p) => p.data)]);
}

const dir = await mkdtemp(join(tmpdir(), 'site-images-'));
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  const file = join(dir, 'og.html');
  await writeFile(file, og);
  await page.goto(pathToFileURL(file).href);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: fileURLToPath(new URL('og.png', ASSETS)) });

  const icon = async (size) => {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<style>* { margin: 0 } svg { display: block; width: ${size}px; height: ${size}px }</style>${MARK}`);
    return page.screenshot({ clip: { x: 0, y: 0, width: size, height: size } });
  };
  await writeFile(new URL('apple-touch-icon.png', ASSETS), await icon(180));
  await writeFile(new URL('icon-192.png', ASSETS), await icon(192));
  await writeFile(new URL('icon-512.png', ASSETS), await icon(512));
  const small = [];
  for (const size of [16, 32, 48]) small.push({ size, data: await icon(size) });
  await writeFile(new URL('favicon.ico', ASSETS), ico(small));
} finally {
  await browser.close();
  await rm(dir, { recursive: true, force: true });
}
for (const name of ['og.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'favicon.ico']) {
  console.log(name, (await readFile(new URL(name, ASSETS))).length, 'bytes');
}

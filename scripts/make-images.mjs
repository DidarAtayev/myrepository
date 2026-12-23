// Draws the picture files of the site from its own mark, fonts and home page heading:
//   src/assets/og.png                the picture shown when a link to the site is shared
//   src/assets/apple-touch-icon.png  the icon for a phone's home screen
//   src/assets/icon-192.png, icon-512.png, favicon.ico
// The results are kept in the repository, so the site builds without this script. Run it again
// only when the mark, the name or the heading changes: `node scripts/make-images.mjs`.
// It needs Playwright with Chromium, which is not a dependency of the site.
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mark, site } from '../site.config.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const ASSETS = new URL('../src/assets/', import.meta.url);
const font = (name) => new URL(`fonts/${name}.woff2`, ASSETS).href;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

const svg = (path, box, fill) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${box} ${box}"><path fill="${fill}" fill-rule="evenodd" d="${path}"/></svg>`;

const og = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: Plex; font-weight: 400; src: url('${font('ibm-plex-sans-latin-400-normal')}'); }
@font-face { font-family: Plex; font-weight: 600; src: url('${font('ibm-plex-sans-latin-600-normal')}'); }
@font-face { font-family: PlexMono; font-weight: 500; src: url('${font('ibm-plex-mono-latin-500-normal')}'); }
* { box-sizing: border-box; margin: 0; }
body { width: 1200px; height: 630px; padding: 55px 70px 56px; display: flex; flex-direction: column; justify-content: space-between; background: #fff; color: #111418; font-family: Plex, sans-serif; }
.head, .foot { display: flex; align-items: center; justify-content: space-between; }
.head { padding-bottom: 24px; border-bottom: 3px solid #111418; }
.brand { display: flex; align-items: center; gap: 18px; font-size: 42px; font-weight: 600; letter-spacing: -0.03em; }
.brand svg { width: 72px; height: 72px; }
.site, .formats { font-family: PlexMono, monospace; font-weight: 500; color: ${mark.blue}; }
.site { font-size: 25px; }
h1 { font-size: 81px; line-height: 1.08; font-weight: 600; letter-spacing: -0.045em; white-space: nowrap; }
h1 span { display: block; }
.foot { padding-top: 28px; border-top: 2px solid #111418; font-size: 31px; color: #41474f; }
.formats { font-size: 23px; }
</style>
<div class="head"><div class="brand">${svg(mark.full, 64, mark.blue)}${esc(site.name)}</div><div class="site">${esc(new URL(site.url).host)}</div></div>
<h1>${site.headline.map((line) => `<span>${esc(line)}</span>`).join('')}</h1>
<div class="foot">Files stay in your browser.<span class="formats">MT940 · ISO 20022 · SWIFT · EMV</span></div>`;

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

  // An icon for a home screen: the mark in white on a blue square. A phone may cut the square to a
  // circle or round its corners, so the mark keeps to the middle of it.
  const tile = async (size) => {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<style>* { margin: 0 } body { width: ${size}px; height: ${size}px; display: grid; place-items: center; background: ${mark.blue} } svg { width: 62.5%; height: 62.5% }</style>${svg(mark.full, 64, '#fff')}`,
    );
    return page.screenshot({ clip: { x: 0, y: 0, width: size, height: size } });
  };
  // An icon for a browser tab: the plainer mark in blue, with nothing behind it.
  const tab = async (size) => {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<style>* { margin: 0 } svg { display: block; width: ${size}px; height: ${size}px }</style>${svg(mark.small, 32, mark.blue)}`);
    return page.screenshot({ clip: { x: 0, y: 0, width: size, height: size }, omitBackground: true });
  };
  await writeFile(new URL('apple-touch-icon.png', ASSETS), await tile(180));
  await writeFile(new URL('icon-192.png', ASSETS), await tile(192));
  await writeFile(new URL('icon-512.png', ASSETS), await tile(512));
  const small = [];
  for (const size of [16, 32, 48]) small.push({ size, data: await tab(size) });
  await writeFile(new URL('favicon.ico', ASSETS), ico(small));
} finally {
  await browser.close();
  await rm(dir, { recursive: true, force: true });
}
for (const name of ['og.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'favicon.ico']) {
  console.log(name, (await readFile(new URL(name, ASSETS))).length, 'bytes');
}

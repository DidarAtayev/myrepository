// Static site generator: turns site.config.mjs + src/ into dist/.
// No dependencies; run with `node build.mjs` (set SITE_URL for canonical links and a sitemap).
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { groups, pages, site, tools } from './site.config.mjs';
import { listIbanCountries } from './src/js/lib/iban.js';

const SRC = new URL('./src/', import.meta.url);
const DIST = new URL('./dist/', import.meta.url);

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Inline <script type="application/ld+json"> content must not be able to close the tag.
const jsonLd = (data) => JSON.stringify(data).replace(/</g, '\\u003c');

function layout({ path, root, title, description, body, script, structured = [] }) {
  const canonical = site.url ? `${site.url}/${path}` : null;
  return `<!doctype html>
<html lang="${site.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
${canonical ? `<link rel="canonical" href="${esc(canonical)}">\n` : ''}<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="website">
${canonical ? `<meta property="og:url" content="${esc(canonical)}">\n` : ''}<link rel="icon" href="${root}assets/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${root}assets/style.css">
${structured.map((d) => `<script type="application/ld+json">${jsonLd(d)}</script>`).join('\n')}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site-header">
  <div class="wrap">
    <a class="brand" href="${root || './'}">
      <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true"><rect width="32" height="32" rx="7" fill="currentColor"/><path d="M8 11h16M8 16h10M8 21h13"/></svg>
      <span>${esc(site.name)}</span>
    </a>
    <nav aria-label="Main">
      <a href="${root || './'}#tools">All tools</a>
      <a href="${root}privacy/">Privacy</a>
    </nav>
  </div>
</header>
<main id="main" class="wrap">
${body}
</main>
<footer class="site-footer">
  <div class="wrap">
    <p><strong>Your data stays with you.</strong> Every tool on this site runs in your browser. Nothing you paste or open is uploaded. <a href="${root}privacy/">How this works</a></p>
    <p class="small">The tools explain and convert messages; they do not certify them. Check results against the official specifications before relying on them. This site is independent and is not affiliated with SWIFT, ISO, EMVCo or any card scheme; their names are used only to describe the formats.</p>
  </div>
</footer>
${script ? `<script type="module" src="${root}js/tools/${script}"></script>\n` : ''}</body>
</html>
`;
}

// Content generated at build time so that it is in the HTML for search engines.
const PLACEHOLDERS = {
  'iban-formats': () =>
    listIbanCountries()
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(
        (c) =>
          `        <tr><td>${esc(c.name)}</td><td class="mono">${c.code}</td><td class="num">${c.length}</td><td class="mono">${esc(c.structure)}</td></tr>`,
      )
      .join('\n'),
};

function fill(fragment, root) {
  return fragment
    .replaceAll('{{root}}', root)
    .replace(/\{\{([a-z-]+)\}\}/g, (whole, key) => (PLACEHOLDERS[key] ? PLACEHOLDERS[key]() : whole));
}

function toolCard(tool, root) {
  return `<a class="card" href="${root}${tool.slug}/">
  <h3>${esc(tool.name)}</h3>
  <p>${esc(tool.blurb)}</p>
</a>`;
}

function homePage() {
  const sections = groups
    .map((group) => {
      const items = tools.filter((t) => t.group === group.id);
      return `<section class="group">
  <h2>${esc(group.title)}</h2>
  <p class="group-intro">${esc(group.intro)}</p>
  <div class="cards">
${items.map((t) => toolCard(t, '')).join('\n')}
  </div>
</section>`;
    })
    .join('\n');

  const body = `<section class="hero">
  <h1>${esc(site.tagline)}</h1>
  <p class="lead">Free tools for people who work with payments: bank statements to spreadsheets, SWIFT and ISO 20022 messages in plain words, card messages decoded field by field.</p>
  <p class="pledge"><span class="dot" aria-hidden="true"></span>Everything runs on your device. No upload, no account.</p>
</section>
<div id="tools">
${sections}
</div>`;

  return layout({
    path: '',
    root: '',
    title: `${site.name} – SWIFT, ISO 20022, bank statement and card message tools`,
    description: site.description,
    body,
    structured: [
      {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: site.name,
        description: site.description,
        ...(site.url ? { url: `${site.url}/` } : {}),
      },
    ],
  });
}

async function toolPage(tool) {
  const fragment = await readFile(new URL(`pages/${tool.slug}.html`, SRC), 'utf8');
  const related = tools.filter((t) => t.slug !== tool.slug && t.group === tool.group);
  const others = related.length > 0 ? related : tools.filter((t) => t.slug !== tool.slug).slice(0, 3);

  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="../">All tools</a> <span aria-hidden="true">/</span> <span>${esc(tool.name)}</span></nav>
<h1>${esc(tool.h1)}</h1>
<p class="lead">${esc(tool.lead)}</p>
${fill(fragment, '../')}
<section class="faq">
  <h2>Questions and answers</h2>
${tool.faqs.map(([q, a]) => `  <details>\n    <summary>${esc(q)}</summary>\n    <p>${esc(a)}</p>\n  </details>`).join('\n')}
</section>
<section class="related">
  <h2>Related tools</h2>
  <div class="cards">
${others.map((t) => toolCard(t, '../')).join('\n')}
  </div>
</section>`;

  return layout({
    path: `${tool.slug}/`,
    root: '../',
    title: tool.title,
    description: tool.description,
    body,
    script: `${tool.slug}.js`,
    structured: [
      {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: tool.name,
        description: tool.description,
        applicationCategory: 'FinanceApplication',
        operatingSystem: 'Any',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        ...(site.url ? { url: `${site.url}/${tool.slug}/` } : {}),
      },
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: tool.faqs.map(([q, a]) => ({
          '@type': 'Question',
          name: q,
          acceptedAnswer: { '@type': 'Answer', text: a },
        })),
      },
    ],
  });
}

async function plainPage(page) {
  const fragment = await readFile(new URL(`pages/${page.slug}.html`, SRC), 'utf8');
  return layout({
    path: `${page.slug}/`,
    root: '../',
    title: `${page.title} – ${site.name}`,
    description: page.description,
    body: `<h1>${esc(page.h1)}</h1>\n${fill(fragment, '../')}`,
  });
}

async function write(path, content) {
  const url = new URL(path, DIST);
  await mkdir(new URL('./', url), { recursive: true });
  await writeFile(url, content);
}

await rm(DIST, { recursive: true, force: true });
await mkdir(DIST, { recursive: true });
await cp(new URL('assets/', SRC), new URL('assets/', DIST), { recursive: true });
await cp(new URL('js/', SRC), new URL('js/', DIST), { recursive: true });

await write('index.html', homePage());
for (const tool of tools) await write(`${tool.slug}/index.html`, await toolPage(tool));
for (const page of pages) await write(`${page.slug}/index.html`, await plainPage(page));
await write(
  '404.html',
  layout({
    path: '404.html',
    root: '',
    title: `Page not found – ${site.name}`,
    description: 'This page does not exist.',
    body: '<h1>Page not found</h1>\n<p class="lead">That address does not exist. <a href="./">See all tools</a>.</p>',
  }).replace('<meta name="description"', '<meta name="robots" content="noindex">\n<meta name="description"'),
);

if (site.url) {
  const urls = ['', ...tools.map((t) => `${t.slug}/`), ...pages.map((p) => `${p.slug}/`)];
  await write(
    'sitemap.xml',
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map((u) => `  <url><loc>${esc(`${site.url}/${u}`)}</loc></url>`)
      .join('\n')}\n</urlset>\n`,
  );
  await write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${site.url}/sitemap.xml\n`);
} else {
  await write('robots.txt', 'User-agent: *\nAllow: /\n');
  console.log('Note: SITE_URL is not set, so canonical links and sitemap.xml were skipped.');
}

console.log(`Built ${tools.length + pages.length + 2} pages into dist/`);

// Static site generator: turns site.config.mjs + src/ into dist/.
// No dependencies; run with `node build.mjs` (SITE_URL overrides the address in site.config.mjs).
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { groups, guides as allGuides, mark, pages, site, tools, updates } from './site.config.mjs';
import { listIbanCountries } from './src/js/lib/iban.js';
import { groupDigits } from './src/js/lib/money.js';
import { parseStatements } from './src/js/lib/swift-mt.js';
import { MT940 } from './src/js/samples.js';

// A guide marked `draft: true` is not part of the site: no page, no entry in a list, no line in
// the sitemap. DRAFTS=1 builds it as well, for reading it before it is published.
const guides = allGuides.filter((g) => !g.draft || process.env.DRAFTS === '1');

const SRC = new URL('./src/', import.meta.url);
const DIST = new URL('./dist/', import.meta.url);

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Inline <script type="application/ld+json"> content must not be able to close the tag.
const jsonLd = (data) => JSON.stringify(data).replace(/</g, '\\u003c');

const longDate = (iso) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

// The copyright line runs from the year the site opened to the year of its latest update.
const LAST_YEAR = Number(updates[0].date.slice(0, 4));
const COPYRIGHT_YEARS = LAST_YEAR > site.since ? `${site.since}–${LAST_YEAR}` : String(site.since);

// The site mark, drawn in the colour of the text around it. Its outline is in site.config.mjs.
const MARK = `<svg class="mark" aria-hidden="true" focusable="false" width="32" height="32" viewBox="0 0 64 64"><path fill-rule="evenodd" d="${mark.full}"/></svg>`;

// The picture shown when a link to the site is shared. Sites that show links keep a copy of the
// picture by its address, so the number goes up when the picture changes.
const COVER = 'assets/og.png?v=2';
const COVER_ALT = `${site.name}: ${site.headline.join(' ')} Files stay in your browser.`;

// Which entry of the main menu a page belongs to, from its path. The value is what aria-current
// says: "page" on the entry's own page, "true" on a page below it.
function menuState(path) {
  const at = (prefix) => (path === prefix ? 'page' : path.startsWith(prefix) ? 'true' : null);
  return { tools: path === '' ? 'page' : null, guides: at('guides/'), about: at('about/'), privacy: at('privacy/') };
}
const current = (state) => (state ? ` aria-current="${state}"` : '');

function layout({ path, root, title, description, body, script, structured = [], type = 'website' }) {
  const menu = menuState(path);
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
<meta property="og:type" content="${type}">
${canonical ? `<meta property="og:url" content="${esc(canonical)}">\n` : ''}<meta property="og:site_name" content="${esc(site.name)}">
${site.url ? `<meta property="og:image" content="${esc(site.url)}/${COVER}">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta property="og:image:alt" content="${esc(COVER_ALT)}">\n<meta name="twitter:image:alt" content="${esc(COVER_ALT)}">\n<meta name="twitter:card" content="summary_large_image">\n` : ''}<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#101317" media="(prefers-color-scheme: dark)">
<link rel="icon" href="${root}favicon.ico" sizes="32x32">
<link rel="icon" href="${root}assets/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${root}assets/apple-touch-icon.png">
<link rel="manifest" href="${root}site.webmanifest">
<link rel="preload" href="${root}assets/fonts/ibm-plex-sans-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${root}assets/fonts/ibm-plex-sans-latin-600-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${root}assets/style.css">
${structured.map((d) => `<script type="application/ld+json">${jsonLd(d)}</script>`).join('\n')}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site-header">
  <div class="wrap">
    <a class="brand" href="${root || './'}">${MARK}${esc(site.name)}</a>
    <nav aria-label="Main">
      <a href="${root || './'}#tools"${current(menu.tools)}>All tools</a>
      <a href="${root}guides/"${current(menu.guides)}>Guides</a>
      <a href="${root}about/"${current(menu.about)}>About</a>
      <a href="${root}privacy/"${current(menu.privacy)}>Privacy</a>
    </nav>
  </div>
</header>
<main id="main" class="wrap">
${body}
</main>
<footer class="site-footer">
  <div class="wrap">
    <p class="promise"><strong>Your data stays with you.</strong> Every tool on this site runs in your browser. Nothing you paste or open is uploaded. <a href="${root}privacy/">How this works</a></p>
    <nav class="footer-nav" aria-label="Site map">
      <div>
        <h2 class="label">Tools</h2>
        <ul>
${tools.map((t) => `          <li><a href="${root}${t.slug}/">${esc(t.name)}</a></li>`).join('\n')}
        </ul>
      </div>
      <div>
        <h2 class="label">Guides</h2>
        <ul>
${guides.filter((g) => !g.draft).map((g) => `          <li><a href="${root}guides/${g.slug}/">${esc(g.short ?? g.title)}</a></li>`).join('\n')}
        </ul>
      </div>
      <div>
        <h2 class="label">This site</h2>
        <ul>
${pages.map((p) => `          <li><a href="${root}${p.slug}/">${esc(p.name)}</a></li>`).join('\n')}
        </ul>
      </div>
    </nav>
    <p class="small">The tools explain and convert messages; they do not certify them. Check results against the official specifications before relying on them. This site is independent and is not affiliated with SWIFT, ISO, EMVCo or any card scheme; their names are used only to describe the formats.</p>
    <p class="small colophon"><span>© ${COPYRIGHT_YEARS} ${esc(site.name)}</span><span>Release ${updates[0].release} · <time datetime="${updates[0].date}">${longDate(updates[0].date)}</time> · <a href="${root}updates/">What’s new</a></span></p>
  </div>
</footer>
${script ? `<script type="module" src="${root}js/tools/${script}"></script>\n` : ''}</body>
</html>
`;
}

// Content generated at build time so that it is in the HTML for search engines.
const PLACEHOLDERS = {
  contact: () => esc(site.contact),
  updates: () =>
    updates
      .map(
        (u) =>
          `  <section>\n    <h2>Release ${u.release} · <time datetime="${u.date}">${longDate(u.date)}</time></h2>\n    <p><strong>${esc(u.title)}</strong></p>\n    <ul>\n${u.items.map((item) => `      <li>${esc(item)}</li>`).join('\n')}\n    </ul>\n  </section>`,
      )
      .join('\n'),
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

// The list of tools is set as a ledger: number, tool, what it reads, what it gives back.
function toolTable(items, root, { head = false } = {}) {
  const row = (t) =>
    `<tr><td class="no">${String(tools.indexOf(t) + 1).padStart(2, '0')}</td><th scope="row" class="tool"><a href="${root}${t.slug}/">${esc(t.name)}</a></th><td class="reads">${esc(t.reads)}</td><td class="gives">${esc(t.gives)}</td></tr>`;
  const thead = `<thead${head ? '' : ' class="unseen"'}><tr><th scope="col" class="no">No.</th><th scope="col" class="tool">Tool</th><th scope="col" class="reads">Reads</th><th scope="col" class="gives">Gives you</th></tr></thead>\n`;
  return `<table class="index">
${thead}<tbody>
${items.map(row).join('\n')}
</tbody>
</table>`;
}

// The list of guides uses the same ledger: number, guide, what it is about, what it answers.
function guideTable(items, root, { head = false } = {}) {
  const row = (g) =>
    `<tr><td class="no">${String(guides.indexOf(g) + 1).padStart(2, '0')}</td><th scope="row" class="tool"><a href="${root}guides/${g.slug}/">${esc(g.title)}</a></th><td class="reads">${esc(g.about)}</td><td class="gives">${esc(g.answers)}</td></tr>`;
  const thead = `<thead${head ? '' : ' class="unseen"'}><tr><th scope="col" class="no">No.</th><th scope="col" class="tool">Guide</th><th scope="col" class="reads">About</th><th scope="col" class="gives">Answers</th></tr></thead>\n`;
  return `<table class="index">
${thead}<tbody>
${items.map(row).join('\n')}
</tbody>
</table>`;
}

// A worked example for the home page. The figures match the MT940 sample of the converter.
const SAMPLE = `<section class="sample">
  <div class="sample-head">
    <div>
      <h2>A statement, converted</h2>
      <p>Paste an MT940 file and get the entries as rows. Opening balance plus entries must equal the closing balance, and the tool checks that for you.</p>
    </div>
    <div class="actions">
      <a class="btn primary big" href="mt940-to-csv/">Convert an MT940 statement</a>
      <a class="btn big" href="camt053-to-csv/">Convert camt.053</a>
    </div>
  </div>
  <p class="keyline"><span><span>ACCOUNT </span>NL91ABNA0417164300</span><span><span>STATEMENT </span>00245/001</span><span><span>OPENING </span>25 000.00 EUR</span></p>
  <div class="table-wrap full" tabindex="0" role="region" aria-label="Example statement">
    <table class="entries">
      <thead><tr><th scope="col">Value date</th><th scope="col">Type</th><th scope="col">Reference</th><th scope="col">Description</th><th scope="col" class="num">Debit</th><th scope="col" class="num">Credit</th></tr></thead>
      <tbody>
        <tr><td class="mono" data-role="date">2026-12-15</td><td class="mono" data-label="Type">NTRF</td><td class="mono" data-label="Reference">INV-2026-1187</td><td data-role="text">Muster GmbH, invoice 2026-1187</td><td class="num" data-role="amount"></td><td class="num" data-role="amount">12 500.00</td></tr>
        <tr><td class="mono" data-role="date">2026-12-15</td><td class="mono" data-label="Type">NTRF</td><td class="mono" data-label="Reference">SUP-88213</td><td data-role="text">Acme Supplies Ltd, order 88213</td><td class="num neg" data-role="amount">1 840.50</td><td class="num" data-role="amount"></td></tr>
        <tr><td class="mono" data-role="date">2026-12-15</td><td class="mono" data-label="Type">NCHG</td><td class="mono" data-label="Reference">NONREF</td><td data-role="text">Monthly account fee</td><td class="num neg" data-role="amount">35.00</td><td class="num" data-role="amount"></td></tr>
        <tr><td class="mono" data-role="date">2026-12-16</td><td class="mono" data-label="Type">NTRF</td><td class="mono" data-label="Reference">REFUND-4471</td><td data-role="text">Northwind SARL, refund 4471</td><td class="num" data-role="amount"></td><td class="num" data-role="amount">320.75</td></tr>
      </tbody>
      <tfoot><tr><td></td><td></td><td></td><th scope="row">Turnover</th><td class="num neg" data-role="amount">1 875.50</td><td class="num" data-role="amount">12 820.75</td></tr></tfoot>
    </table>
  </div>
  <p class="closing"><span class="check"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke-width="2"><path d="M2.5 8.5l3.5 3.5 7.5-8"/></svg>Balance check passed</span><span><span>CLOSING </span><b>35 945.25 EUR</b></span></p>
</section>`;

function homePage() {
  const sections = groups
    .map((group, i) => {
      const items = tools.filter((t) => t.group === group.id);
      return `<section class="group">
  <h2 class="label${i === 0 ? '' : ' ruled'}">${esc(group.title)}</h2>
${toolTable(items, '', { head: i === 0 })}
</section>`;
    })
    .join('\n');

  // The figures in the top block are read from the sample that its link loads, so the two cannot differ.
  const [statement] = parseStatements(MT940).statements;
  const money = (amount) => `${groupDigits(amount.split('.')[0]).join(' ')}.${amount.split('.')[1]}`;
  const entries = statement.transactions.length;

  const body = `<section class="hero">
  <div class="hero-text">
    <h1>${site.headline.map((line) => `<span>${esc(line)}</span>`).join(' ')}</h1>
    <p class="lead">${esc(site.promise)}</p>
  </div>
  <a class="hero-try" href="mt940-to-csv/#sample=mt940">
    <span class="hero-figures" aria-hidden="true">
      <span><b>MT${esc(statement.mt)}</b><b>${entries} ${entries === 1 ? 'ENTRY' : 'ENTRIES'} · ${esc(statement.currency)}</b></span>
      <span>Opening balance <strong>${esc(money(statement.opening.amount))}</strong></span>
      <span>Closing balance <strong>${esc(money(statement.closing.amount))}</strong></span>
    </span>
    <span class="hero-action">Try a sample statement <span aria-hidden="true">→</span></span>
  </a>
</section>
<div id="tools">
${sections}
</div>
${SAMPLE}
<section class="guides">
  <h2>Guides</h2>
  <p>Short explanations of the formats, for when you have a file in front of you and a job to finish.</p>
${guideTable(guides, '', { head: true })}
</section>`;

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
      {
        '@context': 'https://schema.org',
        '@type': 'Organization',
        name: site.name,
        email: site.contact,
        ...(site.url ? { url: `${site.url}/`, logo: `${site.url}/assets/icon-512.png` } : {}),
      },
    ],
  });
}

// The empty panel that a tool fills with its result. The line after it is shown once it holds one.
const OUTPUT_PANEL = '<div class="panel output" id="output" aria-live="polite"></div>';

/** Puts the way to report a wrong result under the result panel of a tool page. The address itself stands on the contact page only. */
function withReportLine(html, tool) {
  if (html.split(OUTPUT_PANEL).length !== 2) throw new Error(`Tool page ${tool.slug} must have exactly one result panel: ${OUTPUT_PANEL}`);
  return html.replace(
    OUTPUT_PANEL,
    `${OUTPUT_PANEL}
<p class="hint report">Is something in this result wrong or missing? <a href="../contact/">Tell us</a> what you expected to see. Please describe it with invented data, not with real card or account data.</p>`,
  );
}

async function toolPage(tool) {
  const fragment = await readFile(new URL(`pages/${tool.slug}.html`, SRC), 'utf8');
  const related = tools.filter((t) => t.slug !== tool.slug && t.group === tool.group);
  const others = related.length > 0 ? related : tools.filter((t) => t.slug !== tool.slug).slice(0, 3);
  const toolGuides = guides.filter((g) => g.tools.includes(tool.slug));

  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="../">All tools</a> <span aria-hidden="true">/</span> <span>${esc(tool.name)}</span></nav>
<h1>${esc(tool.h1)}</h1>
<p class="lead">${esc(tool.lead)}</p>
<p class="local"><strong>Runs in your browser.</strong> What you paste or open here is read on your device and is not uploaded. <a href="../privacy/">How this works</a></p>
${withReportLine(fill(fragment, '../'), tool)}
<section class="faq">
  <h2>Questions and answers</h2>
${tool.faqs.map(([q, a]) => `  <details>\n    <summary>${esc(q)}</summary>\n    <p>${esc(a)}</p>\n  </details>`).join('\n')}
</section>
${
  toolGuides.length > 0
    ? `<section class="related">\n  <h2 class="label ruled">Guides</h2>\n${guideTable(toolGuides, '../')}\n</section>\n`
    : ''
}<section class="related">
  <h2 class="label ruled">Related tools</h2>
${toolTable(others, '../')}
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

async function guidePage(guide) {
  const root = '../../';
  const fragment = await readFile(new URL(`guides/${guide.slug}.html`, SRC), 'utf8');
  const guideTools = guide.tools.map((slug) => {
    const tool = tools.find((t) => t.slug === slug);
    if (!tool) throw new Error(`Guide ${guide.slug} names an unknown tool: ${slug}`);
    return tool;
  });
  // The first button of a guide opens a worked sample in one of its tools. The link names a sample
  // that is built into the tool, and carries no data.
  const example = guide.example;
  if (!example || !guide.tools.includes(example.tool) || !/^[a-z0-9]+$/.test(example.sample)) {
    throw new Error(`Guide ${guide.slug} needs an example: a sample of one of its tools.`);
  }
  const others = guides.filter((g) => g !== guide);
  // The table lists them in the order of the site's own list of tools.
  const listedTools = [...guideTools].sort((a, b) => tools.indexOf(a) - tools.indexOf(b));

  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="${root}">All tools</a> <span aria-hidden="true">/</span> <a href="../">Guides</a> <span aria-hidden="true">/</span> <span>${esc(guide.title)}</span></nav>
<h1>${esc(guide.title)}</h1>
<p class="lead">${esc(guide.lead)}</p>
${guide.draft ? '<p class="notice warn">Draft. This page is not published.</p>\n' : ''}<p class="guide-tools"><a class="btn primary" href="${root}${example.tool}/#sample=${example.sample}">${esc(example.label)}</a> <a class="btn" href="${root}${guideTools[0].slug}/">Open the ${esc(guideTools[0].name)}</a> <span>Free. Runs in your browser, nothing is uploaded.</span></p>
<article class="prose guide">
${fill(fragment, root)}
  <p class="sub">Last updated ${longDate(guide.updated ?? guide.published)}. ${esc(guide.caveat ?? 'Banks differ in the details, so treat your own bank’s documentation as the last word.')}</p>
</article>
<section class="related">
  <h2 class="label ruled">Tools for this</h2>
${toolTable(listedTools, root)}
</section>
<section class="related">
  <h2 class="label ruled">More guides</h2>
${guideTable(others, root)}
</section>`;

  const html = layout({
    path: `guides/${guide.slug}/`,
    root,
    title: `${guide.title} – ${site.name}`,
    description: guide.description,
    body,
    script: guide.script ? `${guide.script}.js` : undefined,
    type: 'article',
    structured: [
      {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: guide.title,
        description: guide.description,
        datePublished: guide.published,
        dateModified: guide.updated ?? guide.published,
        author: { '@type': 'Organization', name: site.name },
        publisher: { '@type': 'Organization', name: site.name },
        ...(site.url ? { url: `${site.url}/guides/${guide.slug}/`, mainEntityOfPage: `${site.url}/guides/${guide.slug}/` } : {}),
      },
    ],
  });
  return guide.draft ? html.replace('<meta name="description"', '<meta name="robots" content="noindex">\n<meta name="description"') : html;
}

function guidesIndex() {
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="../">All tools</a> <span aria-hidden="true">/</span> <span>Guides</span></nav>
<h1>Guides</h1>
<p class="lead">Short explanations of payment and statement formats, for when you have a file in front of you and a job to finish. Each one ends at a tool that does the work.</p>
${guideTable(guides, '../', { head: true })}`;

  return layout({
    path: 'guides/',
    root: '../',
    title: `Guides to MT940, camt.053 and SWIFT MT messages – ${site.name}`,
    description:
      'Plain-language guides to bank statement and payment message formats: opening MT940 and camt.053 files in Excel, MT940 and MT103 field by field, and camt.053 compared with MT940.',
    body,
  });
}

async function plainPage(page) {
  const fragment = await readFile(new URL(`pages/${page.slug}.html`, SRC), 'utf8');
  return layout({
    path: `${page.slug}/`,
    root: '../',
    title: `${page.title} – ${site.name}`,
    description: page.description,
    body: `<nav class="crumbs" aria-label="Breadcrumb"><a href="../">All tools</a> <span aria-hidden="true">/</span> <span>${esc(page.name)}</span></nav>
<h1>${esc(page.h1)}</h1>
${fill(fragment, '../')}${page.updated ? `\n<p class="sub updated">Last updated <time datetime="${page.updated}">${longDate(page.updated)}</time>.</p>` : ''}`,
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
// Browsers and crawlers that ignore the icon links ask for this address.
await cp(new URL('assets/favicon.ico', SRC), new URL('favicon.ico', DIST));
await write(
  'site.webmanifest',
  `${JSON.stringify(
    {
      name: site.name,
      short_name: site.name,
      description: site.tagline,
      start_url: './',
      display: 'browser',
      background_color: '#ffffff',
      theme_color: '#111418',
      icons: [192, 512].map((size) => ({ src: `assets/icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png' })),
    },
    null,
    2,
  )}\n`,
);

await write('index.html', homePage());
for (const tool of tools) await write(`${tool.slug}/index.html`, await toolPage(tool));
for (const page of pages) await write(`${page.slug}/index.html`, await plainPage(page));
await write('guides/index.html', guidesIndex());
for (const guide of guides) await write(`guides/${guide.slug}/index.html`, await guidePage(guide));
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
  const urls = [
    '',
    ...tools.map((t) => `${t.slug}/`),
    'guides/',
    ...guides.filter((g) => !g.draft).map((g) => `guides/${g.slug}/`),
    ...pages.map((p) => `${p.slug}/`),
  ];
  await write(
    'sitemap.xml',
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map((u) => `  <url><loc>${esc(`${site.url}/${u}`)}</loc></url>`)
      .join('\n')}\n</urlset>\n`,
  );
  await write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${site.url}/sitemap.xml\n`);
} else {
  await write('robots.txt', 'User-agent: *\nAllow: /\n');
  console.log('Note: the site has no address, so canonical links and sitemap.xml were skipped.');
}

console.log(`Built ${tools.length + guides.length + pages.length + 3} pages into dist/`);

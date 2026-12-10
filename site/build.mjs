#!/usr/bin/env node
// Builds telloffice.com into ./dist: the landing page, the documentation rendered from /docs,
// the roadmap rendered from ROADMAP.md, a search index, a sitemap and llms.txt.
// Run `node build.mjs`, or `node build.mjs --serve` to build and then serve ./dist on port 4320.
import { Marked } from 'marked';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const out = path.join(here, 'dist');
const docsDir = path.join(root, 'docs');
const SITE = 'https://telloffice.com';
const REPO = 'https://github.com/mvplab-ai/telloffice';
const SECTIONS = ['Start here', 'Get started', 'Use TellOffice', 'Models', 'Run it for a team', 'Reference', 'Contribute', 'Help'];
const SKIP_DIRS = new Set(['decisions', 'screenshots']);

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const plain = html => html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
// The same rule as GitHub, so a link to a heading works on both: keep letters, digits, hyphens and underscores; a space becomes a hyphen.
const slug = s => plain(s).trim().toLowerCase().replace(/[^\p{L}\p{N}_\- ]/gu, '').replace(/ /g, '-') || 'section';
const read = p => fs.readFileSync(p, 'utf8');
const write = (rel, data) => { const p = path.join(out, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, data); };
const problems = [];

/* ---------- front matter ---------- */
function frontMatter(src, file) {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(src);
  if (!m) { problems.push(`${file}: no front matter`); return { data: {}, body: src }; }
  const data = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) data[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  }
  return { data, body: src.slice(m[0].length) };
}

/* ---------- addresses ---------- */
// docs/get-started/install.md -> /docs/get-started/install/ ; docs/index.md -> /docs/
const docUrl = rel => '/docs/' + rel.replace(/\\/g, '/').replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '/');
const ROOT_PAGES = { 'ROADMAP.md': '/roadmap/' };

function rewriteLink(href, fromRel) {
  if (/^(https?:|mailto:|#)/.test(href)) return href;
  const [target, hash = ''] = href.split('#');
  const abs = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), target)); // relative to the repository root
  const tail = hash ? '#' + hash : '';
  if (ROOT_PAGES[abs]) return ROOT_PAGES[abs] + tail;
  if (abs.startsWith('docs/') && abs.endsWith('.md') && !abs.startsWith('docs/decisions/')) return docUrl(abs.slice(5)) + tail;
  if (abs.startsWith('..')) { problems.push(`${fromRel}: link leaves the repository: ${href}`); return href; }
  return `${REPO}/blob/main/${abs}${tail}`; // any other file of the repository
}

/* ---------- Markdown ---------- */
const copiedImages = new Map();
function render(md, fromRel) {
  const toc = [], seen = new Map();
  const marked = new Marked({ gfm: true });
  marked.use({
    renderer: {
      heading({ tokens, depth }) {
        const inner = this.parser.parseInline(tokens);
        let id = slug(inner);
        const n = seen.get(id) ?? 0; seen.set(id, n + 1); if (n) id += '-' + (n + 1);
        if (depth === 2 || depth === 3) toc.push({ depth, id, text: plain(inner) });
        const d = Math.min(depth + 0, 6);
        return `<h${d} id="${id}"><a class="anchor" href="#${id}" aria-label="Link to this section">#</a>${inner}</h${d}>\n`;
      },
      link({ href, title, tokens }) {
        const inner = this.parser.parseInline(tokens), to = rewriteLink(href, fromRel), ext = /^https?:/.test(to) && !to.startsWith(SITE);
        return `<a href="${esc(to)}"${title ? ` title="${esc(title)}"` : ''}${ext ? ' rel="noopener"' : ''}>${inner}</a>`;
      },
      image({ href, title, text }) {
        if (/^https?:/.test(href)) return `<img src="${esc(href)}" alt="${esc(text)}" loading="lazy">`;
        const abs = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), href));
        const file = path.join(root, abs);
        if (!fs.existsSync(file)) { problems.push(`${fromRel}: picture not found: ${href}`); return ''; }
        const name = abs.replace(/^docs\//, '').replace(/[^\w.-]+/g, '-');
        copiedImages.set(name, file);
        return `<figure><img src="/docs/_img/${name}" alt="${esc(text)}" loading="lazy">${title ? `<figcaption>${esc(title)}</figcaption>` : ''}</figure>`;
      },
      code({ text, lang }) {
        const l = (lang || 'text').replace(/[^\w-]/g, '');
        return `<div class="code" data-lang="${l}"><pre><code class="language-${l}">${esc(text)}</code></pre></div>\n`;
      },
      table(token) {
        const cell = (c, tag) => `<${tag}${c.align ? ` class="a-${c.align}"` : ''}>${this.parser.parseInline(c.tokens)}</${tag}>`;
        const head = `<tr>${token.header.map(c => cell(c, 'th')).join('')}</tr>`;
        const body = token.rows.map(r => `<tr>${r.map(c => cell(c, 'td')).join('')}</tr>`).join('\n');
        return `<div class="table"><table><thead>${head}</thead><tbody>${body}</tbody></table></div>\n`;
      },
      blockquote({ tokens }) {
        const inner = this.parser.parse(tokens);
        const m = /^<p><strong>(Note|Caution|Warning):<\/strong>\s*/.exec(inner);
        if (!m) return `<blockquote>${inner}</blockquote>\n`;
        const kind = m[1].toLowerCase();
        return `<aside class="callout ${kind}"><p><strong class="callout-label">${m[1]}</strong> ${inner.slice(m[0].length)}</aside>\n`;
      },
      html({ text }) { return /^\s*<!--/.test(text) ? '' : text; }, // notes for the people who write the docs
    },
  });
  const html = marked.parse(md);
  return { html, toc };
}

/* ---------- shared page parts ---------- */
const hash = buf => createHash('sha256').update(buf).digest('hex').slice(0, 10);
const assets = {};
function asset(rel) { // src/<rel> -> /assets/<rel>?v=hash
  if (!assets[rel]) { const buf = fs.readFileSync(path.join(here, 'src', rel)); write('assets/' + rel, buf); assets[rel] = `/assets/${rel}?v=${hash(buf)}`; }
  return assets[rel];
}
const mark = read(path.join(root, 'brand', 'telloffice-mark.svg')).replace('<svg ', '<svg class="mark" aria-hidden="true" ').replace(' role="img" aria-label="TellOffice"', '');
const gh = '<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z"/></svg>';

function shell({ title, description, url, body, css = [], js = [], kind = 'page', noindex = false }) {
  const full = title.includes('TellOffice') ? title : `${title} · TellOffice`;
  const links = ['base.css', ...css].map(c => `<link rel="stylesheet" href="${asset('css/' + c)}">`).join('\n');
  const scripts = ['site.js', ...js].map(j => `<script src="${asset('js/' + j)}" defer></script>`).join('\n');
  const nav = [['/#how', 'How it works'], ['/#today', 'What it does'], ['/#models', 'Models'], ['/docs/', 'Docs'], ['/roadmap/', 'Roadmap']];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(full)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${SITE}${url}">
${noindex ? '<meta name="robots" content="noindex">' : ''}
<meta property="og:type" content="website">
<meta property="og:site_name" content="TellOffice">
<meta property="og:title" content="${esc(full)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${SITE}${url}">
<meta property="og:image" content="${SITE}/og.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="color-scheme" content="light">
<meta name="theme-color" content="#FAF9F5">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" href="/fonts/figtree-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/newsreader-latin-opsz-normal.woff2" as="font" type="font/woff2" crossorigin>
${links}
${scripts}
</head>
<body class="k-${kind}">
<a class="skip" href="#main">Skip to the content</a>
<header class="top">
  <div class="top-in">
    <a class="brand" href="/" aria-label="TellOffice, home">${mark}<span>TellOffice</span></a>
    <nav class="top-nav" aria-label="Main">${nav.map(([h, t]) => `<a href="${h}"${url.startsWith(h) && h !== '/' && !h.includes('#') ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
    <div class="top-end">
      <a class="btn quiet" href="${REPO}" rel="noopener">${gh}<span>GitHub</span></a>
      <a class="btn ink" href="/docs/get-started/install/">Install</a>
      <button class="menu" type="button" aria-expanded="false" aria-controls="drawer" aria-label="Menu"><span></span><span></span></button>
    </div>
  </div>
  <div class="drawer" id="drawer" hidden>${nav.map(([h, t]) => `<a href="${h}">${t}</a>`).join('')}<a href="${REPO}" rel="noopener">GitHub</a></div>
</header>
<main id="main">
${body}
</main>
<footer class="foot">
  <div class="foot-in">
    <div class="foot-brand">
      <a class="brand" href="/">${mark}<span>TellOffice</span></a>
      <p>An open-source office suite that you tell what to do. Apache-2.0.</p>
    </div>
    <nav aria-label="Product"><h2>Product</h2><a href="/#how">How it works</a><a href="/#today">What it does today</a><a href="/#models">Models</a><a href="/roadmap/">Roadmap</a><a href="/#hosted">Hosted version</a></nav>
    <nav aria-label="Documentation"><h2>Documentation</h2><a href="/docs/get-started/install/">Install</a><a href="/docs/get-started/your-first-doc/">Your first doc</a><a href="/docs/get-started/your-first-sheet/">Your first sheet</a><a href="/docs/self-host/run-on-a-server/">Run it for a team</a><a href="/docs/faq/">Questions</a></nav>
    <nav aria-label="Project"><h2>Project</h2><a href="${REPO}" rel="noopener">Source code</a><a href="${REPO}/issues" rel="noopener">Issues</a><a href="${REPO}/blob/main/CONTRIBUTING.md" rel="noopener">Contribute</a><a href="${REPO}/blob/main/SECURITY.md" rel="noopener">Security</a><a href="${REPO}/blob/main/LICENSE" rel="noopener">Licence</a></nav>
  </div>
  <p class="foot-note">TellOffice is an independent open-source project. Word, Excel, PowerPoint, Google Docs, ChatGPT, Claude and the other names on this site belong to their owners.</p>
</footer>
</body>
</html>
`;
}

/* ---------- documentation ---------- */
function collectDocs() {
  const pages = [];
  const walk = dir => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (!(dir === docsDir && SKIP_DIRS.has(e.name))) walk(p); continue; }
      if (!e.name.endsWith('.md')) continue;
      const rel = path.relative(docsDir, p).replace(/\\/g, '/');
      const { data, body } = frontMatter(read(p), 'docs/' + rel);
      if (!data.title) problems.push(`docs/${rel}: no title`);
      if (!SECTIONS.includes(data.section)) problems.push(`docs/${rel}: unknown section "${data.section}"`);
      pages.push({ rel, url: docUrl(rel), title: data.title ?? rel, description: data.description ?? '', section: data.section ?? 'Help', order: Number(data.order ?? 99), body });
    }
  };
  walk(docsDir);
  pages.sort((a, b) => SECTIONS.indexOf(a.section) - SECTIONS.indexOf(b.section) || a.order - b.order || a.title.localeCompare(b.title));
  return pages;
}

function sidebar(pages, current) {
  const groups = SECTIONS.map(s => [s, pages.filter(p => p.section === s)]).filter(([, ps]) => ps.length);
  return groups.map(([s, ps]) => s === 'Start here'
    ? ps.map(p => `<a class="side-top" href="${p.url}"${p === current ? ' aria-current="page"' : ''}>${esc(p.title)}</a>`).join('')
    : `<div class="side-group"><h2>${esc(s)}</h2>${ps.map(p => `<a href="${p.url}"${p === current ? ' aria-current="page"' : ''}>${esc(p.title)}</a>`).join('')}</div>`).join('\n');
}

function docPage(page, pages, index) {
  const { html, toc } = render(page.body, 'docs/' + page.rel);
  const i = pages.indexOf(page), prev = pages[i - 1], next = pages[i + 1];
  index.push({ u: page.url, t: page.title, s: page.section, d: page.description, h: toc.map(t => t.text), x: plain(html.replace(/<a class="anchor"[^>]*>#<\/a>/g, '').replace(/<div class="code"[\s\S]*?<\/div>/g, ' ').replace(/<\/(p|li|h\d|td|th|tr|pre|div)>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, 6000) });
  const body = `<div class="docs">
  <aside class="side" aria-label="Documentation">
    <button class="side-toggle" type="button" aria-expanded="false">Documentation menu</button>
    <div class="side-in">
      <div class="search" role="search">
        <label class="vh" for="q">Search the documentation</label>
        <input id="q" type="search" placeholder="Search the docs" autocomplete="off" spellcheck="false">
        <kbd>/</kbd>
        <div class="hits" id="hits" hidden></div>
      </div>
      <nav class="side-list" aria-label="Pages">${sidebar(pages, page)}</nav>
    </div>
  </aside>
  <article class="doc">
    <p class="crumb">${page.section === 'Start here' ? 'Documentation' : `<a href="/docs/">Documentation</a><span aria-hidden="true">/</span>${esc(page.section)}`}</p>
    <h1>${esc(page.title)}</h1>
    ${page.description ? `<p class="lede">${esc(page.description)}</p>` : ''}
    <div class="prose">
${html}
    </div>
    <nav class="pager" aria-label="More pages">
      ${prev ? `<a class="prev" href="${prev.url}"><small>Before this</small><span>${esc(prev.title)}</span></a>` : '<span></span>'}
      ${next ? `<a class="next" href="${next.url}"><small>After this</small><span>${esc(next.title)}</span></a>` : '<span></span>'}
    </nav>
    <p class="edit"><a href="${REPO}/edit/main/docs/${page.rel}" rel="noopener">Change this page on GitHub</a></p>
  </article>
  <aside class="toc" aria-label="On this page">${toc.filter(t => t.depth === 2).length > 1 ? `<h2>On this page</h2>${toc.map(t => `<a class="d${t.depth}" href="#${t.id}">${esc(t.text)}</a>`).join('')}` : ''}</aside>
</div>`;
  write(page.url.slice(1) + 'index.html', shell({ title: page.title, description: page.description || `${page.title}: TellOffice documentation.`, url: page.url, body, css: ['docs.css'], js: ['docs.js'], kind: 'docs' }));
}

/* ---------- roadmap ---------- */
function roadmapPage() {
  const src = read(path.join(root, 'ROADMAP.md')).replace(/^# .*\n/, '');
  const { html, toc } = render(src, 'ROADMAP.md');
  const body = `<div class="docs one">
  <article class="doc wide">
    <p class="crumb">Project</p>
    <h1>Roadmap</h1>
    <p class="lede">What TellOffice does today, what comes next, and what comes later. Each row is an issue that you can pick up.</p>
    <div class="prose">${html}</div>
    <p class="edit"><a href="${REPO}/blob/main/ROADMAP.md" rel="noopener">Read the roadmap on GitHub</a></p>
  </article>
  <aside class="toc" aria-label="On this page"><h2>On this page</h2>${toc.filter(t => t.depth === 2).map(t => `<a class="d2" href="#${t.id}">${esc(t.text)}</a>`).join('')}</aside>
</div>`;
  write('roadmap/index.html', shell({ title: 'Roadmap', description: 'What TellOffice does today, what comes next and what comes later: Docs, Sheets, the agent, Slides, Motion for video, Whiteboard, Design, Data, teams and the hosted service.', url: '/roadmap/', body, css: ['docs.css'], js: ['docs.js'], kind: 'docs' }));
}

/* ---------- build ---------- */
function build() {
  const t0 = Date.now();
  problems.length = 0; copiedImages.clear(); for (const k of Object.keys(assets)) delete assets[k];
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });

  // files copied as they are
  fs.cpSync(path.join(here, 'public'), out, { recursive: true });
  for (const f of ['favicon.svg', 'favicon-32.png', 'favicon-16.png', 'apple-touch-icon.png']) fs.copyFileSync(path.join(root, 'brand', f), path.join(out, f));
  const require = createRequire(import.meta.url);
  for (const [pkg, files] of Object.entries({
    newsreader: ['newsreader-latin-opsz-normal.woff2', 'newsreader-latin-opsz-italic.woff2'],
    figtree: ['figtree-latin-wght-normal.woff2', 'figtree-latin-wght-italic.woff2'],
    'geist-mono': ['geist-mono-latin-wght-normal.woff2'],
  })) {
    const dir = path.join(path.dirname(require.resolve(`@fontsource-variable/${pkg}/package.json`)), 'files');
    for (const f of files) write('fonts/' + f, fs.readFileSync(path.join(dir, f)));
  }

  // landing page
  const home = read(path.join(here, 'src', 'home.html')).replaceAll('{{REPO}}', REPO);
  write('index.html', shell({
    title: 'TellOffice: the office suite that you tell what to do',
    description: 'Write an instruction. An AI agent does the work in a live document or spreadsheet while you watch. Keep the result or undo it with one click. Open source, runs on your computer, works with the model you select.',
    url: '/', body: home, css: ['home.css'], js: ['replay.js'], kind: 'home',
  }).replace('</head>', `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'TellOffice', applicationCategory: 'BusinessApplication', operatingSystem: 'macOS, Windows, Linux', description: 'An open-source office suite in which an AI agent edits live documents and spreadsheets from your instructions.', url: SITE, license: 'https://www.apache.org/licenses/LICENSE-2.0', offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' } })}</script>\n</head>`));

  // documentation, roadmap, search
  const pages = collectDocs(), index = [];
  for (const p of pages) docPage(p, pages, index);
  roadmapPage();
  for (const [name, file] of copiedImages) write('docs/_img/' + name, fs.readFileSync(file));
  write('docs/search.json', JSON.stringify(index));

  // 404, sitemap, robots, llms.txt
  write('404.html', shell({ title: 'Page not found', description: 'This page does not exist.', url: '/404', noindex: true, kind: 'lost', body: `<section class="lost"><h1>This page does not exist.</h1><p>The address is wrong, or the page moved.</p><p><a class="btn ink" href="/">Go to the home page</a> <a class="btn" href="/docs/">Open the documentation</a></p></section>` }));
  const urls = ['/', '/roadmap/', ...pages.map(p => p.url)];
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `  <url><loc>${SITE}${u}</loc></url>`).join('\n')}\n</urlset>\n`);
  write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
  write('llms.txt', `# TellOffice\n\n> An open-source, self-hosted office suite. You write an instruction and an AI agent does the work in a live document or spreadsheet. Docs and Sheets are built. It works with any model.\n\nSource code: ${REPO}\n\n${SECTIONS.map(s => { const ps = pages.filter(p => p.section === s); return ps.length ? `## ${s}\n\n${ps.map(p => `- [${p.title}](${SITE}${p.url})${p.description ? ': ' + p.description : ''}`).join('\n')}` : ''; }).filter(Boolean).join('\n\n')}\n\n## Project\n\n- [Roadmap](${SITE}/roadmap/): what is built and what comes next\n`);

  // every link inside the site must lead to a page that exists
  const files = new Set();
  const list = dir => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); e.isDirectory() ? list(p) : files.add('/' + path.relative(out, p).replace(/\\/g, '/')); } };
  list(out);
  const exists = u => files.has(u) || files.has(u.replace(/\/$/, '') + '/index.html') || files.has(u + 'index.html');
  for (const f of files) {
    if (!f.endsWith('.html')) continue;
    const html = read(path.join(out, f)), ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
    for (const m of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
      const h = m[1].replace(/&amp;/g, '&');
      if (/^(https?:|mailto:|data:)/.test(h)) continue;
      const [p, frag] = h.split('#'), clean = p.split('?')[0];
      if (clean && !exists(clean)) problems.push(`${f}: broken link ${h}`);
      if (!clean && frag && !ids.has(frag)) problems.push(`${f}: no section #${frag}`);
    }
  }
  console.log(`Built ${pages.length} documentation pages, ${files.size} files, in ${Date.now() - t0} ms.`);
  if (problems.length) { console.error(`\n${problems.length} problem(s):\n` + [...new Set(problems)].map(p => '  ' + p).join('\n')); return false; }
  return true;
}

const ok = build();
if (process.argv.includes('--serve')) {
  const types = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', woff2: 'font/woff2', xml: 'application/xml', txt: 'text/plain; charset=utf-8' };
  http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = path.join(out, p);
    if (!file.startsWith(out)) { res.writeHead(403).end(); return; }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    const found = fs.existsSync(file);
    if (!found) file = path.join(out, '404.html');
    res.writeHead(found ? 200 : 404, { 'content-type': types[path.extname(file).slice(1)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  }).listen(4320, '127.0.0.1', () => console.log('Serving ./dist at http://127.0.0.1:4320'));
} else if (!ok) process.exit(1);

import { createHash } from 'node:crypto';
// Puts the pieces together: one process, one port, one data folder.
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Server as HttpServer } from 'node:http';
import type { LanguageModel } from 'ai';
import type { Provider } from '@telloffice/kernel';
import { languageModel, chatgptModel } from '@telloffice/agent';
import * as Y from 'yjs';
import { kitFor, saved } from './formats.ts';
import { bindChartReader, bindRangeReader, bindTabCheck, chartNotice, LINK_COLS, LINK_ROWS } from '@telloffice/format-slides';
import { calcFor, chartSummary, drawChart, findSheet, parseRange, readChart, sceneSvg, shown } from '@telloffice/format-sheet';
import { openDb } from './db.ts';
import { Vault } from './secret.ts';
import { Store } from './store.ts';
import { attachSync, createSync } from './sync.ts';
import { RunManager, slidesTab } from './runs.ts';
import { Assets } from './assets.ts';
import { Connect, type ConnectUrls } from './connect.ts';
import { createApp } from './app.ts';
import { knownHosts } from './hosts.ts';
import { demoModel } from './demo-model.ts';

export const VERSION = '0.2.0';
export interface ServerOptions { /** Where the sign-in services are, for tests. */ connect?: Partial<ConnectUrls>; dataDir: string; port?: number; host?: string; webDir?: string | null; demo?: boolean; /** TELLOFFICE_PASSWORD: when set, the browser asks for it before anything opens. */ password?: string | null; /** TELLOFFICE_ALLOWED_ORIGINS: websites whose pages can call the API from a browser. */ origins?: string[]; /** Read the document of an assistant that asks to sign in, for tests. */ clientDocument?: (url: URL) => Promise<unknown>; /** TELLOFFICE_ALLOWED_HOSTS: names of this server besides localhost and its addresses, for a server with no password. */ hosts?: string[]; modelFor?: (p: Provider) => LanguageModel }
export interface Running { url: string; port: number; store: Store; runs: RunManager; close(): Promise<void> }

export async function startServer(o: ServerOptions): Promise<Running> {
  const dataDir = resolve(o.dataDir);
  const db = openDb(dataDir);
  const store = new Store(db, new Vault(dataDir));
  store.failInterruptedRuns();
  store.keepDirectRuns();
  const demo = !!o.demo;
  const connect = new Connect(store, dataDir, o.connect);
  const modelFor = o.modelFor ?? ((p: Provider) => (p.kind === 'mock' ? demoModel() : p.kind === 'chatgpt' ? chatgptModel(p.model, connect.access(p.id)) : languageModel({ kind: p.kind, baseUrl: p.baseUrl, model: p.model, effort: p.effort, apiKey: store.providerKey(p.id) })));
  const sync = createSync(store);
  const runs = new RunManager(store, sync, modelFor);
  // The page names its script and style files by their contents, so it changes whenever the browser app is rebuilt.
  const index = o.webDir && existsSync(join(o.webDir, 'index.html')) ? readFileSync(join(o.webDir, 'index.html'), 'utf8') : null;
  const build = index ? createHash('sha1').update(index).digest('hex').slice(0, 12) : 'dev';
  const loadDoc = (tabId: string): Y.Doc | null => {
    const live = sync.documents.get(tabId);
    if (live) return live;
    const state = store.loadDocument(tabId);
    if (!state) return null;
    const doc = new Y.Doc(); Y.applyUpdate(doc, state);
    return doc;
  };
  const docFor = (tabId: string): Y.Doc | null => { slidesTab.enterWith(tabId); return loadDoc(tabId); };
  const sameFileSheet = (tab: string) => {
    const here = slidesTab.getStore(), a = here && store.getTab(here), b = store.getTab(tab);
    return !!(a && b && b.format === 'sheet' && a.fileId === b.fileId);
  };
  bindTabCheck(sameFileSheet);
  bindRangeReader(from => {
    if (!sameFileSheet(from.tab)) return [['This sheet tab is missing.']];
    const book = loadDoc(from.tab);
    if (!book) return [['This sheet tab is missing.']];
    const id = findSheet(book, from.sheet || null);
    if (!id) return [['This sheet is missing.']];
    const rect = parseRange(from.range);
    if (!rect || !Number.isFinite(rect.r1) || !Number.isFinite(rect.c1)) return [['This range is not valid.']];
    const calc = calcFor(book), rows: string[][] = [], r1 = Math.min(rect.r1, rect.r0 + LINK_ROWS - 1), c1 = Math.min(rect.c1, rect.c0 + LINK_COLS - 1);
    for (let r = rect.r0; r <= r1; r++) { const row: string[] = []; for (let c = rect.c0; c <= c1; c++) row.push(shown(book, id, c, r, calc)); rows.push(row); }
    if (rows.every(r => r.every(c => c === ''))) return [['This range is empty.']];
    if (rect.r1 > r1 || rect.c1 > c1) rows.push([`A table shows ${LINK_ROWS} rows and ${LINK_COLS} columns at most.`]);
    return rows;
  });
  bindChartReader((from, type, _slides, w, h) => {
    const box = { w: Math.max(120, Math.round(w)), h: Math.max(90, Math.round(h)) };
    const miss = (text: string) => ({ svg: chartNotice(text, box.w, box.h), summary: text });
    if (!sameFileSheet(from.tab)) return miss('This sheet tab is missing.');
    const book = loadDoc(from.tab);
    if (!book) return miss('This sheet tab is missing.');
    const id = findSheet(book, from.sheet || null);
    if (!id) return miss('This sheet is missing.');
    if (!parseRange(from.range)) return miss('This range is not valid.');
    const d = { type, range: from.range, x: 0, y: 0, w: box.w, h: box.h };
    const read = readChart(book, id, d, calcFor(book));
    let svg = sceneSvg(drawChart(d, read, box));
    if (read.notes.length) svg = svg.replace('</svg>', `<text x="8" y="${box.h - 6}" font-size="10" fill="#6B6A63">${read.notes.join('; ').replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text></svg>`);
    const values = read.problem ? '' : ` ${read.series.map(s => `${s.name}: ${s.values.map((v, i) => `${read.categories[i]}=${v ?? ''}`).join(', ')}`).join('; ')}`;
    return { svg, summary: `${chartSummary(d, read)}${values}` };
  });
  for (const id of store.tabsWithoutThumb()) {
    const tab = store.getTab(id), kit = tab && kitFor(tab.format), state = store.loadDocument(id);
    if (!kit || !state) continue;
    const doc = new Y.Doc(); Y.applyUpdate(doc, state);
    slidesTab.run(id, () => store.setThumb(id, saved(kit, doc).thumb));
  }
  const app = createApp({ store, runs, modelFor, demo, version: VERSION, build, assets: new Assets(dataDir), connect, docFor, password: o.password, origins: o.origins, hosts: o.hosts, clientDocument: o.clientDocument });

  if (o.webDir && index) {
    app.use('*', async (c, next) => {
      await next();
      if (!c.req.path.startsWith('/api/')) c.header('Cache-Control', c.req.path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    });
    app.use('/assets/*', serveStatic({ root: o.webDir }));
    app.use('/*', serveStatic({ root: o.webDir }));
    app.get('*', c => c.html(index)); // the browser app handles its own page addresses
  } else {
    app.get('/', c => c.text('TellOffice server is running. The browser app has not been built yet: run "pnpm build".'));
  }

  const host = o.host ?? '127.0.0.1';
  const http = await new Promise<HttpServer>((ok, fail) => {
    const s = serve({ fetch: app.fetch, port: o.port ?? 4300, hostname: host }, () => ok(s as HttpServer));
    (s as HttpServer).once('error', fail);
  });
  const wss = attachSync(http, sync, o.password, knownHosts(o.hosts));
  const address = http.address();
  const port = typeof address === 'object' && address ? address.port : (o.port ?? 4300);
  connect.port = port;
  return {
    url: `http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`, port, store, runs,
    async close() {
      await runs.close();
      for (const ws of wss.clients) ws.terminate();
      wss.close();
      await new Promise<void>(r => http.close(() => r()));
      db.close();
    },
  };
}

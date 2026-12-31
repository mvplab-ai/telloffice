// The HTTP API. Everything the browser does that is not live typing goes through these routes.
import { createHash } from 'node:crypto';
import { Hono, type MiddlewareHandler } from 'hono';
import { streamSSE } from 'hono/streaming';
import { z } from 'zod';
import * as Y from 'yjs';
import { FORMATS, PROVIDER_PRESETS, type ApiKey, type Format, type Provider, type Run } from '@telloffice/kernel';
import { fromTemplate, type FileContext } from '@telloffice/kernel/kit';
import type { Assets } from './assets.ts';
import { ConnectError, type Connect } from './connect.ts';
import { KITS, TEMPLATES, kitFor, saved, seed, templateCards } from './formats.ts';
import { COPILOT_INSTALL, chatgptModels, copilotModels, copilotStatus, errorText, listModels, runCopilot, testModel } from '@telloffice/agent';
import type { LanguageModel } from 'ai';
import type { Store } from './store.ts';
import type { RunManager } from './runs.ts';
import { crossSite } from './sync.ts';
import { ASK, OPEN_PATHS, passwordOk } from './password.ts';
import { bearer, refusal } from './keys.ts';
import { contentRoutes } from './content.ts';
import { fill, fillText } from './fill.ts';
import { createMcp } from './mcp.ts';
import { hostOk, knownHosts, publicOrigin, unknownHost } from './hosts.ts';
import { SIGN_IN_PATHS, challenge, oauthRoutes } from './oauth.ts';

export interface AppDeps { store: Store; runs: RunManager; modelFor: (p: Provider) => LanguageModel; demo: boolean; version: string; build?: string; assets: Assets; connect: Connect; /** A tab's document as it is right now: the live copy when it is open, else the saved one. */ docFor(tabId: string): Y.Doc | null; /** When set, every request but the health check needs it, or an API key. */ password?: string | null; /** Websites whose pages can call the API from a browser. All others are refused. */ origins?: string[]; /** Names of this server besides localhost and its addresses, for a server with no password. */ hosts?: string[]; /** Read the document of an assistant that asks to sign in. Tests give their own. */ clientDocument?: (url: URL) => Promise<unknown> }
type Env = { Variables: { key?: ApiKey } };

const MAX_IMPORT = 30 * 1024 * 1024;
/** A download's name, safe in a header whatever the file is called. */
const attachment = (name: string) => `attachment; filename="${name.replace(/[^\x20-\x7E]|["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`;
/** What each format can be opened from and saved as, for the browser's menus. */
const fileKinds = () => Object.fromEntries(Object.entries(KITS).map(([format, kit]) => [format, { exports: (kit.exports ?? []).map(e => ({ ext: e.ext, label: e.label })), imports: (kit.imports ?? []).map(i => ({ ext: i.ext, label: i.label })) }]));

const kinds = z.enum(['anthropic', 'openai', 'openai-compatible', 'mock']);
const efforts = z.enum(['default', 'low', 'none']);
const formats = z.enum(FORMATS.filter(f => f.ready).map(f => f.id) as [Format, ...Format[]]);
const fileName = (prompt: string) => {
  const words = prompt.replace(/\s+/g, ' ').trim().split(' ').slice(0, 7).join(' ');
  const name = words.length > 60 ? `${words.slice(0, 57)}…` : words;
  return name ? name[0]!.toUpperCase() + name.slice(1).replace(/[.,;:!?]+$/, '') : 'Untitled';
};

/** Pictures of a file that is only passing through: kept in memory, so that a conversion leaves nothing on the server. */
const passing = (stored: FileContext): FileContext => {
  const kept = new Map<string, { bytes: Uint8Array; mime: string }>();
  return { asset: async url => kept.get(url) ?? stored.asset(url), saveAsset: async (bytes, mime) => { const url = `/api/assets/m_${kept.size}`; kept.set(url, { bytes, mime }); return url; } };
};

export function createApp({ store, runs, modelFor, demo, version, build = 'dev', assets, connect, docFor, password, origins = [], hosts = [], clientDocument }: AppDeps) {
  const app = new Hono<Env>();
  const api = new Hono<Env>();

  // With no password, a request must name the server in a way that another website cannot fake. The health check stays open for a host that asks by name.
  const known = knownHosts(hosts);
  if (!password) app.use('*', async (c, next) => {
    if (OPEN_PATHS.has(c.req.path) || hostOk(c.req.header('host'), known)) return next();
    return c.req.path.startsWith('/api/') || c.req.path === '/mcp' ? c.json({ error: unknownHost(c.req.header('host')) }, 403) : c.text(unknownHost(c.req.header('host')), 403);
  });

  // A page of another website can call the API only when the server lists that website. This comes before the password,
  // because the question a browser asks first (OPTIONS) carries no password.
  const friends = new Set(origins.map(o => o.trim().replace(/\/+$/, '').toLowerCase()).filter(Boolean));
  const guest: MiddlewareHandler<Env> = async (c, next) => {
    const origin = c.req.header('origin');
    if (!crossSite(origin, c.req.header('host'))) return next();
    if (!friends.has(origin!.toLowerCase())) return c.json({ error: 'Requests from other sites are not allowed.' }, 403);
    if (c.req.method === 'OPTIONS') return c.body(null, 204, { 'access-control-allow-origin': origin!, vary: 'Origin', 'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE', 'access-control-allow-headers': c.req.path === '/mcp' ? c.req.header('access-control-request-headers') ?? 'authorization, content-type' : 'authorization, content-type, idempotency-key, x-file-name', 'access-control-max-age': '600' });
    await next();
    c.header('access-control-allow-origin', origin!);
    c.header('vary', 'Origin');
    c.header('access-control-expose-headers', 'x-next-cursor, idempotent-replay, content-disposition, x-missing-fields');
  };
  app.use('/api/*', guest);
  app.use('/mcp', guest);

  // A program shows an access key. A person shows the password of the server, when it has one.
  app.use('*', async (c, next) => {
    const path = c.req.path, mcp = path === '/mcp';
    const secret = path.startsWith('/api/') || mcp ? bearer(c.req.header('authorization')) : null;
    if (secret) {
      const key = store.keyFor(secret);
      // On /mcp the refusal also tells an assistant where to sign in again, for a token whose hour has ended.
      if (!key) return c.json({ error: 'That access key is not valid, or its time has ended.' }, 401, mcp && password ? { 'WWW-Authenticate': challenge(publicOrigin(c.req.raw), true) } : {});
      c.set('key', key);
      return next();
    }
    if (!password || OPEN_PATHS.has(path) || SIGN_IN_PATHS.has(path) || path.startsWith('/.well-known/') || passwordOk(c.req.header('authorization'), password)) return next();
    if (mcp) return c.json({ error: 'This TellOffice server needs a sign-in or an access key.' }, 401, { 'WWW-Authenticate': challenge(publicOrigin(c.req.raw)) });
    return c.text('TellOffice needs the password of this server.', 401, ASK);
  });

  api.use('*', async (c, next) => {
    const key = c.get('key'), no = key && refusal(key, c.req.method, c.req.path.replace(/^\/api/, ''), store);
    return no ? c.json({ error: no }, 403) : next();
  });

  // A request that carries an idempotency key is done once. The same request again gets the first answer back.
  const working = new Map<string, Promise<void>>();
  api.use('*', async (c, next) => {
    const given = c.req.header('idempotency-key');
    // The answer that holds a new API key is never kept: the key is shown once and stored nowhere.
    if (!given || ['GET', 'HEAD', 'OPTIONS'].includes(c.req.method) || /^\/api\/keys(\/|$)/.test(c.req.path)) return next();
    if (given.length > 200) return c.json({ error: 'An idempotency key has 200 characters at most.' }, 400);
    const name = `${c.get('key')?.id ?? 'owner'}:${given}`, url = new URL(c.req.url);
    const request = createHash('sha256').update(`${c.req.method} ${url.pathname}${url.search}\n`).update(new Uint8Array(await c.req.arrayBuffer())).digest('hex');
    await working.get(name);
    const had = store.repeatOf(name);
    if (had) return had.request === request ? new Response(had.body, { status: had.status, headers: { 'content-type': 'application/json', 'idempotent-replay': 'true' } }) : c.json({ error: 'That idempotency key was used for a different request.' }, 422);
    let done = () => {};
    working.set(name, new Promise<void>(r => { done = r; }));
    try {
      await next();
      // Only an answer in JSON is kept. A file that comes back is made again when the request is repeated.
      if (c.res.status < 500 && (c.res.headers.get('content-type') ?? '').includes('application/json')) store.saveRepeat(name, request, c.res.status, await c.res.clone().text());
    } finally { working.delete(name); done(); }
  });

  /** A list in pages. With no `limit` and no `cursor` the whole list comes back, as it always did. The cursor of the next page is in a header, so the body stays a plain list. */
  const paged = <T extends { id: string }>(c: { req: { query(name: string): string | undefined }; header(name: string, value: string): void; json(body: unknown, status?: 200 | 400): Response }, items: T[]) => {
    const limit = c.req.query('limit'), cursor = c.req.query('cursor');
    if (limit === undefined && cursor === undefined) return c.json(items);
    const size = z.coerce.number().int().min(1).max(500).parse(limit ?? 100), from = cursor ? items.findIndex(i => i.id === cursor) + 1 : 0;
    if (cursor && !from) return c.json({ error: 'That cursor is not in the list now. Start again without a cursor.' }, 400);
    const page = items.slice(from, from + size);
    if (from + size < items.length) c.header('x-next-cursor', page[page.length - 1]!.id);
    return c.json(page);
  };
  api.onError((e, c) => c.json({ error: e instanceof z.ZodError ? e.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ') : errorText(e) }, e instanceof z.ZodError ? 400 : 500));

  api.get('/health', c => c.json({ ok: true, name: 'TellOffice', version, build }));
  api.get('/meta', c => c.json({ version, build, formats: FORMATS, presets: PROVIDER_PRESETS, demo, files: fileKinds(), password: !!password }));

  // ----- files
  api.get('/files', c => { const only = c.get('key')?.files; return paged(c, only ? store.listFiles().filter(f => only.includes(f.id)) : store.listFiles()); });
  api.post('/files', async c => {
    const body = z.object({ name: z.string().max(200).optional(), prompt: z.string().max(20_000).optional(), format: formats.default('doc'), template: z.string().max(80).optional() }).parse(await c.req.json());
    const template = body.template ? TEMPLATES.find(t => t.id === body.template) : null;
    if (body.template && !template) return c.json({ error: 'That template does not exist.' }, 404);
    const format = template?.format ?? body.format, kit = kitFor(format);
    if (!kit) return c.json({ error: 'That format is not built yet.' }, 400);
    const first = seed(kit, template ?? null); // made before the file, so a template that fails leaves nothing behind
    const file = store.createFile(body.name?.trim() || template?.name || fileName(body.prompt ?? ''), format);
    store.saveDocument(file.tabs[0]!.id, first);
    return c.json(file, 201);
  });
  api.get('/templates', c => paged(c, templateCards()));

  // ----- files from and for other programs
  api.post('/import', async c => {
    const given = decodeURIComponent(c.req.header('x-file-name') ?? '').trim().slice(0, 200);
    const dot = given.lastIndexOf('.'), ext = dot > 0 ? given.slice(dot + 1).toLowerCase() : '';
    const found = Object.values(KITS).flatMap(kit => (kit.imports ?? []).map(i => ({ kit, i }))).find(x => x.i.ext === ext);
    if (!found) return c.json({ error: `TellOffice cannot open ${ext ? `.${ext}` : 'that kind of'} files yet.` }, 400);
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    if (!bytes.byteLength) return c.json({ error: 'That file is empty.' }, 400);
    if (bytes.byteLength > MAX_IMPORT) return c.json({ error: 'That file is larger than 30 MB.' }, 400);
    const doc = new Y.Doc();
    try { await found.i.read(bytes, doc, assets); }
    catch (e) { return c.json({ error: `That file could not be opened: ${errorText(e)}` }, 400); }
    doc.transact(() => found.kit.prepare?.(doc), 'telloffice-system');
    const file = store.createFile(given.slice(0, dot).trim() || 'Untitled', found.kit.format);
    store.saveDocument(file.tabs[0]!.id, saved(found.kit, doc));
    return c.json(store.getFile(file.id), 201);
  });
  api.get('/tabs/:id/export/:ext', async c => {
    const tab = store.getTab(c.req.param('id')), kit = tab && kitFor(tab.format), file = tab && store.getFile(tab.fileId);
    const how = kit?.exports?.find(e => e.ext === c.req.param('ext').toLowerCase());
    const doc = tab && docFor(tab.id);
    if (!tab || !file || !how || !doc) return c.json({ error: 'That download is not available.' }, 404);
    let bytes: Uint8Array;
    try { bytes = await how.make(doc, assets, c.req.query('sheet')); } catch (e) { if (c.req.query('sheet') === undefined) throw e; return c.json({ error: errorText(e) }, 404); }
    const name = `${file.tabs.length > 1 ? `${file.name} - ${tab.title}` : file.name}.${how.ext}`.replace(/[\\/:*?"<>|\n\r]+/g, ' ');
    return c.body(bytes as Uint8Array<ArrayBuffer>, 200, { 'content-type': how.mime, 'content-disposition': attachment(name), 'cache-control': 'no-store' });
  });

  // A file goes in and comes back as a different type. Nothing of it is saved: no file, no tab, no picture.
  api.post('/convert', async c => {
    const given = decodeURIComponent(c.req.header('x-file-name') ?? '').trim().slice(0, 200), to = (c.req.query('to') ?? '').toLowerCase().replace(/^\./, '');
    const dot = given.lastIndexOf('.'), ext = dot > 0 ? given.slice(dot + 1).toLowerCase() : '';
    const found = Object.values(KITS).flatMap(kit => (kit.imports ?? []).map(i => ({ kit, i }))).find(x => x.i.ext === ext);
    if (!found) return c.json({ error: `TellOffice cannot open ${ext ? `.${ext}` : 'that kind of'} files yet. Give the name of the file in the header x-file-name.` }, 400);
    const how = found.kit.exports?.find(e => e.ext === to);
    if (!how) return c.json({ error: `A .${ext} file can become: ${(found.kit.exports ?? []).map(e => e.ext).join(', ')}. Give one of them as ?to=.` }, 400);
    const bytes = new Uint8Array(await c.req.arrayBuffer());
    if (!bytes.byteLength) return c.json({ error: 'That file is empty.' }, 400);
    if (bytes.byteLength > MAX_IMPORT) return c.json({ error: 'That file is larger than 30 MB.' }, 400);
    const doc = new Y.Doc(), pictures = passing(assets);
    try { await found.i.read(bytes, doc, pictures); }
    catch (e) { return c.json({ error: `That file could not be opened: ${errorText(e)}` }, 400); }
    doc.transact(() => found.kit.prepare?.(doc), 'telloffice-system');
    const out = await how.make(doc, pictures, c.req.query('sheet'));
    return c.body(out as Uint8Array<ArrayBuffer>, 200, { 'content-type': how.mime, 'content-disposition': attachment(`${given.slice(0, dot).trim() || 'Untitled'}.${how.ext}`), 'cache-control': 'no-store' });
  });

  // Each {{field}} of a template gets its value from the data. The template is a file of this server, or a ready-made template.
  api.post('/fill', async c => {
    const record = z.record(z.string(), z.unknown());
    const b = z.object({ template: z.string().min(1).max(80), data: z.union([record, z.array(record).min(1).max(500)]), name: z.string().trim().min(1).max(200).optional(), download: z.string().max(10).optional() }).parse(await c.req.json());
    const items = Array.isArray(b.data) ? b.data : [b.data];
    const file = store.getFile(b.template), ready = file ? null : TEMPLATES.find(t => t.id === b.template);
    if (!file && !ready) return c.json({ error: 'That template does not exist. Give the id of a file, or the id of a template from GET /api/templates.' }, 404);
    const source = file
      ? file.tabs.filter(t => kitFor(t.format)).map(t => ({ format: t.format, title: t.title as string | undefined, state: Y.encodeStateAsUpdate(docFor(t.id) ?? new Y.Doc()) }))
      : [{ format: ready!.format, title: undefined as string | undefined, state: Y.encodeStateAsUpdate(fromTemplate(kitFor(ready!.format)!, ready!)) }];
    if (!source.length) return c.json({ error: 'That file has no tab that can be filled.' }, 400);
    const base = file?.name ?? ready!.name, missing = new Set<string>();
    const filled = (data: unknown) => source.map(s => { const doc = new Y.Doc(); Y.applyUpdate(doc, s.state); fill(s.format, doc, data, missing); return { ...s, doc }; });
    if (b.download) {
      if (items.length !== 1) return c.json({ error: 'A download holds one file. Give one object as "data", or leave out "download" to make a file for each item.' }, 400);
      const ext = b.download.toLowerCase().replace(/^\./, '');
      const hit = filled(items[0]).map(t => ({ t, how: kitFor(t.format)!.exports?.find(e => e.ext === ext) })).find(x => x.how);
      if (!hit?.how) return c.json({ error: `That template cannot be downloaded as .${ext}.` }, 400);
      const bytes = await hit.how.make(hit.t.doc, assets);
      const name = `${fillText(b.name ?? base, items[0], missing)}.${ext}`.replace(/[\\/:*?"<>|\n\r]+/g, ' ');
      return c.body(bytes as Uint8Array<ArrayBuffer>, 200, { 'content-type': hit.how.mime, 'content-disposition': attachment(name), 'cache-control': 'no-store', 'x-missing-fields': [...missing].join(',') });
    }
    const made = items.map((data, i) => {
      const tabs = filled(data), name = b.name ? fillText(b.name, data, missing) : items.length > 1 ? `${base} ${i + 1}` : base;
      const f = store.createFile(name.slice(0, 200), tabs[0]!.format);
      tabs.forEach((t, j) => {
        const tab = j ? store.addTab(f.id, t.format, t.title) : f.tabs[0]!;
        if (!j && t.title) store.renameTab(tab.id, t.title);
        store.saveDocument(tab.id, saved(kitFor(t.format)!, t.doc));
      });
      return store.getFile(f.id)!;
    });
    return c.json({ files: made, missing: [...missing] }, 201);
  });

  // ----- pictures
  api.post('/assets', async c => {
    const r = assets.save(new Uint8Array(await c.req.arrayBuffer()), c.req.header('content-type') ?? '');
    return 'error' in r ? c.json(r, 400) : c.json(r, 201);
  });
  api.get('/assets/:name', c => {
    const a = assets.read(c.req.param('name'));
    if (!a) return c.json({ error: 'That picture does not exist.' }, 404);
    // A picture is only ever shown as a picture: opened on its own it may not run scripts or load anything.
    return c.body(a.bytes as Uint8Array<ArrayBuffer>, 200, { 'content-type': a.mime, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" });
  });

  // ----- tabs: one file can hold several formats side by side
  api.post('/files/:id/tabs', async c => {
    const file = store.getFile(c.req.param('id'));
    if (!file) return c.json({ error: 'That file does not exist.' }, 404);
    const body = z.object({ format: formats.optional(), template: z.string().max(80).optional(), title: z.string().trim().min(1).max(80).optional() }).parse(await c.req.json());
    const template = body.template ? TEMPLATES.find(t => t.id === body.template) : null;
    if (body.template && !template) return c.json({ error: 'That template does not exist.' }, 404);
    const format = template?.format ?? body.format ?? 'doc', kit = kitFor(format);
    if (!kit) return c.json({ error: 'That format is not built yet.' }, 400);
    if (file.tabs.length >= 20) return c.json({ error: 'A file can hold at most 20 tabs.' }, 400);
    const first = seed(kit, template ?? null);
    const tab = store.addTab(file.id, format, body.title);
    store.saveDocument(tab.id, first);
    return c.json({ file: store.getFile(file.id), tab }, 201);
  });
  api.patch('/tabs/:id', async c => {
    const tab = store.getTab(c.req.param('id'));
    if (!tab) return c.json({ error: 'That tab does not exist.' }, 404);
    store.renameTab(tab.id, z.object({ title: z.string().trim().min(1).max(80) }).parse(await c.req.json()).title);
    return c.json(store.getFile(tab.fileId));
  });
  api.delete('/tabs/:id', c => {
    const tab = store.getTab(c.req.param('id'));
    if (!tab) return c.json({ error: 'That tab does not exist.' }, 404);
    if (store.getFile(tab.fileId)!.tabs.length < 2) return c.json({ error: 'A file needs at least one tab. Delete the file instead.' }, 400);
    store.deleteTab(tab.id);
    return c.json(store.getFile(tab.fileId));
  });
  api.post('/tabs/:id/deck-from-doc', async c => {
    const tab = store.getTab(c.req.param('id'));
    if (!tab) return c.json({ error: 'That tab does not exist.' }, 404);
    const body = z.object({ from_tab: z.string().max(40).optional(), into_tab: z.string().max(40).optional() }).parse(await c.req.json().catch(() => ({})));
    const r = await runs.deckFromDoc(tab.id, body);
    return r.ok ? c.json({ file: r.file, tab: r.tab, message: r.message }, 201) : c.json({ error: r.message }, r.status);
  });
  api.get('/files/:id', c => { const f = store.getFile(c.req.param('id')); return f ? c.json(f) : c.json({ error: 'That file does not exist.' }, 404); });
  api.patch('/files/:id', async c => {
    const { name } = z.object({ name: z.string().trim().min(1).max(200) }).parse(await c.req.json());
    if (!store.getFile(c.req.param('id'))) return c.json({ error: 'That file does not exist.' }, 404);
    store.renameFile(c.req.param('id'), name);
    return c.json(store.getFile(c.req.param('id')));
  });
  api.delete('/files/:id', c => {
    if (!store.getFile(c.req.param('id'))) return c.json({ error: 'That file does not exist.' }, 404);
    store.deleteFile(c.req.param('id'));
    return c.json({ ok: true });
  });

  // ----- agent runs
  api.get('/tabs/:id/runs', c => paged(c, c.req.query('limit') === undefined && c.req.query('cursor') === undefined ? runs.list(c.req.param('id')) : runs.list(c.req.param('id'), true)));
  api.post('/tabs/:id/runs', async c => {
    const tab = store.getTab(c.req.param('id'));
    if (!tab) return c.json({ error: 'That tab does not exist.' }, 404);
    const body = z.object({ instruction: z.string().trim().min(1).max(20_000), providerId: z.string().optional(),
      scope: z.object({ label: z.string().max(200), blockIds: z.array(z.string()).max(500), text: z.string().max(4000).nullish() }).nullish(), where: z.string().max(300).nullish(), thread: z.string().max(40).nullish() }).parse(await c.req.json());
    const provider = body.providerId ? store.getProvider(body.providerId) : store.defaultProvider();
    if (!provider) return c.json({ error: 'No model is connected yet. Add one on the Models screen first.', code: 'no-model' }, 409);
    return c.json(runs.start(tab.id, body.instruction, body.scope ?? null, provider, body.where ?? null, body.thread ?? null), 202);
  });
  const act = (name: 'keep' | 'undo' | 'restore') => api.post(`/runs/:id/${name}`, async c => {
    try { const run = await runs[name](c.req.param('id')); return run ? c.json(run) : c.json({ error: 'That run does not exist.' }, 404); }
    catch (e) { return c.json({ error: errorText(e) }, 409); }
  });
  act('keep'); act('undo'); act('restore');
  api.post('/runs/:id/stop', c => { runs.stop(c.req.param('id')); return c.json({ ok: true }); });
  api.get('/runs/:id', c => { const run = runs.get(c.req.param('id')); return run ? c.json(run) : c.json({ error: 'That run does not exist.' }, 404); });
  // A run as a stream of events: its state each time that changes, then `end`. For a program that has no live connection.
  api.get('/runs/:id/events', c => {
    const id = c.req.param('id'), first = runs.get(id);
    if (!first) return c.json({ error: 'That run does not exist.' }, 404);
    return streamSSE(c, async stream => {
      const queue: Run[] = [first];
      let wake = () => {}, last = '';
      const stop = runs.watch(id, run => { queue.push(run); wake(); });
      stream.onAbort(() => { stop(); wake(); });
      try {
        while (!stream.aborted) {
          while (queue.length) {
            const run = queue.shift()!, data = JSON.stringify(run);
            if (data !== last) { last = data; await stream.writeSSE({ event: 'run', data }); }
            if (run.finishedAt) { await stream.writeSSE({ event: 'end', data: JSON.stringify({ id, status: run.status }) }); return; }
          }
          const told = await new Promise<boolean>(r => { const t = setTimeout(() => r(false), 10_000); wake = () => { clearTimeout(t); r(true); }; });
          if (told || stream.aborted) continue;
          // Quiet for a while: look at the run itself, in case it ended with nobody to announce it, and keep the connection open.
          const now = runs.get(id);
          if (now) queue.push(now);
          await stream.write(': still working\n\n');
        }
      } finally { stop(); }
    });
  });

  // ----- keys for programs. The key itself is in the answer once, when it is made.
  api.get('/keys', c => paged(c, store.listKeys()));
  api.post('/keys', async c => {
    const b = z.object({ name: z.string().trim().min(1).max(80), access: z.enum(['read', 'write']).default('read'), files: z.array(z.string().max(40)).min(1).max(500).nullish(), expiresAt: z.number().int().positive().nullish(), days: z.number().positive().max(3650).optional() }).parse(await c.req.json());
    const gone = b.files?.find(id => !store.getFile(id));
    if (gone) return c.json({ error: `There is no file with the id ${gone}.` }, 404);
    const expiresAt = b.expiresAt ?? (b.days ? Date.now() + Math.round(b.days * 86_400_000) : null);
    if (expiresAt !== null && expiresAt <= Date.now()) return c.json({ error: 'The end date of a key must be in the future.' }, 400);
    const { key, secret } = store.createKey({ name: b.name, access: b.access, files: b.files ?? null, expiresAt });
    return c.json({ ...key, key: secret }, 201);
  });
  api.delete('/keys/:id', c => (store.deleteKey(c.req.param('id')) ? c.json({ ok: true }) : c.json({ error: 'That key does not exist.' }, 404)));

  // ----- model providers. Keys go in, and never come back out.
  api.get('/providers', c => c.json(store.listProviders()));
  api.post('/providers', async c => {
    const b = z.object({ kind: kinds, label: z.string().trim().min(1).max(80), baseUrl: z.string().trim().max(500).nullish(), model: z.string().trim().min(1).max(200), apiKey: z.string().trim().max(500).nullish(), effort: efforts.optional() }).parse(await c.req.json());
    if (b.kind === 'mock' && !demo) return c.json({ error: 'The demo model is not enabled on this server.' }, 400);
    return c.json(store.createProvider({ kind: b.kind, label: b.label, baseUrl: b.baseUrl || null, model: b.model, apiKey: b.apiKey || null, effort: b.effort }), 201);
  });
  api.patch('/providers/:id', async c => {
    if (!store.getProvider(c.req.param('id'))) return c.json({ error: 'That provider does not exist.' }, 404);
    const b = z.object({ label: z.string().trim().min(1).max(80).optional(), model: z.string().trim().min(1).max(200).optional(), baseUrl: z.string().trim().max(500).nullish(), apiKey: z.string().trim().min(1).max(500).optional(), isDefault: z.literal(true).optional(), effort: efforts.optional() }).parse(await c.req.json());
    store.updateProvider(c.req.param('id'), { ...b, baseUrl: b.baseUrl === undefined ? undefined : b.baseUrl || null });
    return c.json(store.getProvider(c.req.param('id')));
  });
  api.delete('/providers/:id', async c => {
    const p = store.getProvider(c.req.param('id'));
    // A ChatGPT sign-in is ended at OpenAI too, so the tokens being deleted here stop working everywhere.
    const revoked = p?.kind === 'chatgpt' ? await connect.signOut(p.id) : true;
    store.deleteProvider(c.req.param('id'));
    return c.json({ ok: true, revoked });
  });
  api.post('/providers/:id/test', async c => {
    const p = store.getProvider(c.req.param('id'));
    if (!p) return c.json({ error: 'That provider does not exist.' }, 404);
    if (p.kind === 'copilot') {
      // One short request, with no tools, proves the plan answers for the chosen model.
      try { const r = await runCopilot({ model: p.model, instructions: 'Reply with the single word: ready', prompt: 'Say ready.', tools: [], maxSteps: 1, abortSignal: AbortSignal.timeout(60_000) }); return c.json({ ok: true, reply: r.text.trim().slice(0, 80) }); }
      catch (e) { return c.json({ ok: false, error: errorText(e) }); }
    }
    try { return c.json(await testModel(modelFor(p))); } catch (e) { return c.json({ ok: false, error: errorText(e) }); }
  });
  /** List the models a key can use: for a saved provider, or for details typed into the form before saving. */
  api.post('/providers/models', async c => {
    const b = z.object({ providerId: z.string().optional(), kind: kinds.optional(), baseUrl: z.string().trim().nullish(), apiKey: z.string().trim().nullish() }).parse(await c.req.json());
    const saved = b.providerId ? store.getProvider(b.providerId) : null;
    const kind = saved?.kind ?? b.kind;
    if (!kind) return c.json({ error: 'Choose a provider first.' }, 400);
    if (kind === 'mock') return c.json({ models: ['scripted'] });
    if (kind === 'copilot') { try { return c.json({ models: await copilotModels() }); } catch (e) { return c.json({ error: errorText(e) }, 502); } }
    if (kind === 'chatgpt') {
      if (!saved) return c.json({ error: 'Sign in with ChatGPT first.' }, 400);
      try { return c.json({ models: (await chatgptModels(connect.access(saved.id))).map(m => m.id) }); } catch (e) { return c.json({ error: errorText(e) }, 502); }
    }
    try { return c.json({ models: await listModels({ kind, baseUrl: b.baseUrl ?? saved?.baseUrl ?? null, apiKey: b.apiKey || (saved ? store.providerKey(saved.id) : null) }) }); }
    catch (e) { return c.json({ error: errorText(e) }, 502); }
  });

  // ----- signing in to a provider instead of pasting a key
  const back = (c: { redirect(to: string): Response }, r: Promise<{ id: string }>) => r.then(p => c.redirect(`/models?connected=${p.id}`), e => c.redirect(`/models?connect_error=${encodeURIComponent(e instanceof ConnectError ? e.message : `The sign-in did not finish: ${errorText(e)}`)}`));
  const told = async <T,>(c: { json(body: unknown, status?: 200 | 400): Response }, r: () => T | Promise<T>) => { try { return c.json(await r()); } catch (e) { return c.json({ error: e instanceof ConnectError ? e.message : `The sign-in did not finish: ${errorText(e)}` }, 400); } };
  const local = (origin: string) => { try { const h = new URL(origin).hostname; return h === 'localhost' || h === '127.0.0.1' || h === '[::1]'; } catch { return false; } };
  api.post('/connect/openrouter/start', async c => { const b = z.object({ origin: z.string().max(300) }).parse(await c.req.json()); return told(c, () => connect.openrouterStart(b.origin)); });
  api.post('/connect/openrouter/finish', async c => { const b = z.object({ code: z.string().trim().min(1).max(500), state: z.string().max(200) }).parse(await c.req.json()); return told(c, () => connect.openrouterFinish(b.code, b.state)); });
  app.get('/auth/openrouter', c => back(c, connect.openrouterFinish(c.req.query('code') ?? null, c.req.query('state') ?? null)));
  // ChatGPT sends the browser back to this machine. When TellOffice is open from another machine that page cannot load,
  // so the person pastes its address instead (`paste`).
  api.post('/connect/chatgpt/start', async c => { const b = z.object({ origin: z.string().max(300), providerId: z.string().max(40).optional() }).parse(await c.req.json()); return told(c, () => { const here = local(b.origin), u = here ? new URL(b.origin) : null; return { ...connect.chatgptStart(b.providerId, u ? Number(u.port) || (u.protocol === 'https:' ? 443 : 80) : undefined), paste: !here }; }); });
  api.post('/connect/chatgpt/finish', async c => {
    const b = z.object({ url: z.string().trim().min(1).max(4000) }).parse(await c.req.json());
    return told(c, () => { let q: URLSearchParams; try { q = new URL(b.url).searchParams; } catch { throw new ConnectError('That is not a whole address. Copy everything in the address bar, starting with http://127.0.0.1'); } return connect.chatgptFinish(q); });
  });
  // GitHub Copilot has no sign-in of its own here: it uses the GitHub account this server's machine is signed in to.
  api.get('/connect/copilot', async c => c.json({ ...(await copilotStatus()), install: COPILOT_INSTALL }));
  api.post('/connect/copilot', async c => {
    const s = await copilotStatus();
    if (!s.ok) return c.json({ error: s.message }, 400);
    const had = store.listProviders().find(p => p.kind === 'copilot');
    return c.json(had ?? store.createProvider({ kind: 'copilot', label: s.login ? `GitHub Copilot · ${s.login}` : 'GitHub Copilot', baseUrl: null, model: 'auto', apiKey: null }));
  });
  app.get('/auth/callback', c => back(c, connect.chatgptFinish(new URL(c.req.url).searchParams)));

  contentRoutes(api, { store, runs, docFor });

  app.route('/api', api);

  // Other agents come in here. Each of their tools is a request to the routes above, with the caller's own password or key.
  const mcp = createMcp({ version, fetch: request => app.fetch(request) });
  app.all('/mcp', c => mcp.fetch(c.req.raw));

  // Sign-in for assistants that cannot send a fixed key. A server with no password has nothing to sign in to.
  if (password) oauthRoutes(app, { store, password, clientDocument });
  app.all('/.well-known/*', c => c.json({ error: 'This server has nothing at that address.' }, 404));
  return app;
}

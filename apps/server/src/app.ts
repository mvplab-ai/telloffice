// The HTTP API. Everything the browser does that is not live typing goes through these routes.
import { Hono } from 'hono';
import { z } from 'zod';
import * as Y from 'yjs';
import { FORMATS, PROVIDER_PRESETS, type Format, type Provider } from '@telloffice/kernel';
import type { Assets } from './assets.ts';
import { ConnectError, type Connect } from './connect.ts';
import { KITS, TEMPLATES, kitFor, saved, seed, templateCards } from './formats.ts';
import { COPILOT_INSTALL, chatgptModels, copilotModels, copilotStatus, errorText, listModels, runCopilot, testModel } from '@telloffice/agent';
import type { LanguageModel } from 'ai';
import type { Store } from './store.ts';
import type { RunManager } from './runs.ts';
import { crossSite } from './sync.ts';
import { ASK, OPEN_PATHS, passwordOk } from './password.ts';

export interface AppDeps { store: Store; runs: RunManager; modelFor: (p: Provider) => LanguageModel; demo: boolean; version: string; build?: string; assets: Assets; connect: Connect; /** A tab's document as it is right now: the live copy when it is open, else the saved one. */ docFor(tabId: string): Y.Doc | null; /** When set, every request but the health check needs it. */ password?: string | null }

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

export function createApp({ store, runs, modelFor, demo, version, build = 'dev', assets, connect, docFor, password }: AppDeps) {
  const app = new Hono();
  const api = new Hono();

  if (password) app.use('*', async (c, next) => {
    if (OPEN_PATHS.has(c.req.path) || passwordOk(c.req.header('authorization'), password)) return next();
    return c.text('TellOffice needs the password of this server.', 401, ASK);
  });

  api.use('*', async (c, next) => {
    if (crossSite(c.req.header('origin'), c.req.header('host'))) return c.json({ error: 'Requests from other sites are not allowed.' }, 403);
    await next();
  });
  api.onError((e, c) => c.json({ error: e instanceof z.ZodError ? e.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ') : errorText(e) }, e instanceof z.ZodError ? 400 : 500));

  api.get('/health', c => c.json({ ok: true, name: 'TellOffice', version, build }));
  api.get('/meta', c => c.json({ version, build, formats: FORMATS, presets: PROVIDER_PRESETS, demo, files: fileKinds() }));

  // ----- files
  api.get('/files', c => c.json(store.listFiles()));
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
  api.get('/templates', c => c.json(templateCards()));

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
    const bytes = await how.make(doc, assets);
    const name = `${file.tabs.length > 1 ? `${file.name} - ${tab.title}` : file.name}.${how.ext}`.replace(/[\\/:*?"<>|\n\r]+/g, ' ');
    return c.body(bytes as Uint8Array<ArrayBuffer>, 200, { 'content-type': how.mime, 'content-disposition': attachment(name), 'cache-control': 'no-store' });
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
  api.get('/tabs/:id/runs', c => c.json(runs.list(c.req.param('id'))));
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

  app.route('/api', api);
  return app;
}

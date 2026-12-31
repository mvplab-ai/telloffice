import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Y from 'yjs';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { MockLanguageModelV4 } from 'ai/test';
import { fragment, listBlocks, buildBlock } from '@telloffice/format-doc';
import { calcFor, cellsOf, freezeOf, mergesOf, parseCell, rulesOf, sheetIds } from '@telloffice/format-sheet';
import { contentOf, getSlides, themeId } from '@telloffice/format-slides';
import { listThreads, startThread } from '@telloffice/kernel/comments';
import type { FileSummary, Provider, Run } from '@telloffice/kernel';
import { startServer, type Running } from '../src/server.ts';

const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 1, text: 1, reasoning: undefined } };
const call = (id: string, toolName: string, input: unknown) => ({ content: [{ type: 'tool-call' as const, toolCallId: id, toolName, input: JSON.stringify(input) }], finishReason: { unified: 'tool-calls' as const, raw: undefined }, usage, warnings: [] });
const say = (text: string) => ({ content: [{ type: 'text' as const, text }], finishReason: { unified: 'stop' as const, raw: undefined }, usage, warnings: [] });
/** A model that replays a fixed list of answers, pausing before each so a person can "type" meanwhile. */
const scripted = (steps: ReturnType<typeof call | typeof say>[], pause = 60) => { let i = 0; return new MockLanguageModelV4({ doGenerate: async () => { await new Promise(r => setTimeout(r, pause)); return steps[i++] ?? say('Done.'); } }); };

let dir: string, server: Running, script: ReturnType<typeof scripted>, seen: unknown[] = [];
const api = async <T>(path: string, init?: RequestInit & { json?: unknown }): Promise<{ status: number; body: T }> => {
  const res = await fetch(`${server.url}/api${path}`, { ...init, headers: { 'content-type': 'application/json', ...init?.headers }, body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body });
  return { status: res.status, body: (await res.json()) as T };
};
const open = (tabId: string) => new Promise<{ doc: Y.Doc; provider: HocuspocusProvider; events: Run[] }>(done => {
  const doc = new Y.Doc(), events: Run[] = [];
  const provider = new HocuspocusProvider({ url: `${server.url.replace('http', 'ws')}/sync`, name: tabId, document: doc,
    onStateless: ({ payload }) => { const e = JSON.parse(payload); if (e.type === 'run') events.push(e.run); }, onSynced: () => done({ doc, provider, events }) });
});
const settle = (ms = 250) => new Promise(r => setTimeout(r, ms));
const start = () => startServer({ dataDir: dir, port: 0, modelFor: () => { seen.push(1); return script; } });

beforeAll(async () => { dir = mkdtempSync(join(tmpdir(), 'telloffice-')); server = await start(); });
afterAll(async () => { await server.close(); rmSync(dir, { recursive: true, force: true }); });

describe('server', () => {
  it('answers a health check', async () => {
    expect((await api<{ ok: boolean }>('/health')).body.ok).toBe(true);
  });

  it('tells an open tab when the browser app has been rebuilt, and never lets the page itself go stale', async () => {
    const data = mkdtempSync(join(tmpdir(), 'telloffice-web-')), web = join(data, 'web');
    mkdirSync(join(web, 'assets'), { recursive: true });
    writeFileSync(join(web, 'assets', 'app-1.js'), 'console.log(1)');
    const boot = async (page: string) => { writeFileSync(join(web, 'index.html'), page); return startServer({ dataDir: data, port: 0, webDir: web }); };
    const build = async (s: Running) => ((await (await fetch(`${s.url}/api/health`)).json()) as { build: string }).build;

    const first = await boot('<!doctype html><script src="/assets/app-1.js"></script>');
    const one = await build(first);
    expect(one).toMatch(/^[0-9a-f]{12}$/);
    expect((await fetch(`${first.url}/`)).headers.get('cache-control')).toBe('no-cache');
    expect((await fetch(`${first.url}/f/anything`)).headers.get('cache-control')).toBe('no-cache');
    expect((await fetch(`${first.url}/assets/app-1.js`)).headers.get('cache-control')).toContain('immutable');
    await first.close();

    const second = await boot('<!doctype html><script src="/assets/app-2.js"></script>');
    expect(await build(second)).not.toBe(one);
    await second.close();
    rmSync(data, { recursive: true, force: true });
  });

  it('refuses to run without a model, and refuses requests from other sites', async () => {
    const file = (await api<FileSummary>('/files', { method: 'POST', json: { prompt: 'a quick note' } })).body;
    expect(file.name).toBe('A quick note');
    const r = await api<{ code: string }>(`/tabs/${file.tabs[0]!.id}/runs`, { method: 'POST', json: { instruction: 'Write' } });
    expect(r.status).toBe(409);
    expect(r.body.code).toBe('no-model');
    expect((await api('/files', { headers: { origin: 'https://evil.example' } })).status).toBe(403);
  });

  it('stores a provider key encrypted and never sends it back', async () => {
    const secret = 'sk-test-THIS-MUST-NOT-LEAK-123456';
    const made = (await api<Provider & { apiKey?: string }>('/providers', { method: 'POST', json: { kind: 'openai-compatible', label: 'Test', baseUrl: 'http://localhost:1/v1', model: 'm', apiKey: secret } })).body;
    expect(made.hasKey).toBe(true);
    expect(made.isDefault).toBe(true);
    expect(JSON.stringify(made)).not.toContain(secret);
    expect(JSON.stringify((await api('/providers')).body)).not.toContain(secret);
    expect(server.store.providerKey(made.id)).toBe(secret);
    const raw = Buffer.concat([readFileSync(join(dir, 'telloffice.db')), ...(['-wal'] as const).map(s => { try { return readFileSync(join(dir, `telloffice.db${s}`)); } catch { return Buffer.alloc(0); } })]);
    expect(raw.includes(Buffer.from(secret))).toBe(false);
  });

  it('lets the agent edit a live document while a person types, then undoes the run as one step', async () => {
    const file = (await api<FileSummary>('/files', { method: 'POST', json: { name: 'Launch plan' } })).body;
    const tabId = file.tabs[0]!.id;
    const person = await open(tabId), watcher = await open(tabId);
    const mine = buildBlock({ type: 'paragraph', text: 'Notes ' }, 'b_person');
    fragment(person.doc).insert(0, [mine]);
    await settle();

    script = scripted([
      call('1', 'insert_blocks', { after: 'end', blocks: [{ type: 'heading', level: 1, text: 'Launch plan' }, { type: 'paragraph', text: 'We launch in **March**.' }] }),
      call('2', 'edit_text', { id: 'b_person', find: 'zzzz-not-there', replace: 'x' }),
      call('3', 'insert_blocks', { after: 'end', blocks: [{ type: 'bullet_list', items: ['Photography', 'Print run'] }] }),
      say('Added a title, an opening line and a list of tasks.'),
    ]);
    let typed = 'Notes ', typing = true;
    const typist = (async () => { const t = mine.get(0) as Y.XmlText; let i = 0;
      while (typing) { const ch = String.fromCharCode(97 + (i++ % 26)); t.insert(t.length, ch); typed += ch; await new Promise(r => setTimeout(r, 8)); } })();

    const started = await api<Run>(`/tabs/${tabId}/runs`, { method: 'POST', json: { instruction: 'Draft the launch plan' } });
    expect(started.status).toBe(202);
    expect(started.body.status).toBe('running');
    await server.runs.wait(started.body.id);
    typing = false; await typist; await settle(400);

    const run = (await api<Run[]>(`/tabs/${tabId}/runs`)).body[0]!;
    expect(run).toMatchObject({ status: 'done', decision: 'pending', canUndo: true, summary: 'Added a title, an opening line and a list of tasks.' });
    expect(run.changed).toHaveLength(3);
    const after = listBlocks(watcher.doc);
    expect(after.map(b => b.type)).toEqual(['paragraph', 'heading', 'paragraph', 'bullet_list']);
    expect(after[0]!.text).toBe(typed);
    expect(typed.length).toBeGreaterThan(10);
    expect(after[2]!.text).toBe('We launch in **March**.');
    expect(watcher.events.at(-1)).toMatchObject({ id: run.id, status: 'done' });
    expect(watcher.events.some(e => e.activity === 'Writing')).toBe(true);

    // the person keeps working after the run, then removes the run in one step
    (mine.get(0) as Y.XmlText).insert(0, 'Later: ');
    await settle();
    const undone = await api<Run>(`/runs/${run.id}/undo`, { method: 'POST' });
    expect(undone.body).toMatchObject({ decision: 'undone', canUndo: false });
    await settle(400);
    for (const d of [watcher.doc, person.doc]) expect(listBlocks(d)).toEqual([{ id: 'b_person', type: 'paragraph', text: `Later: ${typed}` }]);
    expect((await api(`/runs/${run.id}/undo`, { method: 'POST' })).status).toBe(409);

    person.provider.destroy(); watcher.provider.destroy();
    await settle(300);
  });

  it('keeps a run, saves the document, and still has both after a restart', async () => {
    const file = (await api<FileSummary>('/files', { method: 'POST', json: { name: 'Kept' } })).body;
    const tabId = file.tabs[0]!.id;
    script = scripted([call('1', 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'Saved text.' }] }), say('Wrote one line.')], 5);
    const { body: started } = await api<Run>(`/tabs/${tabId}/runs`, { method: 'POST', json: { instruction: 'Write a line' } });
    await server.runs.wait(started.id);
    expect((await api<Run>(`/runs/${started.id}/keep`, { method: 'POST' })).body.decision).toBe('kept');
    await server.close();
    server = await start();
    const again = await open(tabId);
    expect(listBlocks(again.doc).map(b => b.text)).toEqual(['Saved text.']);
    const runs = (await api<Run[]>(`/tabs/${tabId}/runs`)).body;
    expect(runs[0]).toMatchObject({ decision: 'kept', canUndo: false });
    expect((await api<(FileSummary & { preview: string })[]>('/files')).body.find(f => f.id === file.id)!.preview).toBe('Saved text.');
    again.provider.destroy();
  });

  it('restores the version from before a run when its own undo is gone', async () => {
    const file = (await api<FileSummary>('/files', { method: 'POST', json: { name: 'Restore' } })).body;
    const tabId = file.tabs[0]!.id;
    const person = await open(tabId);
    fragment(person.doc).insert(0, [buildBlock({ type: 'paragraph', text: 'Original.' }, 'b_orig')]);
    await settle();
    script = scripted([call('1', 'replace_block', { id: 'b_orig', block: { type: 'paragraph', text: 'Rewritten.' } }), say('Rewrote it.')], 5);
    const { body: started } = await api<Run>(`/tabs/${tabId}/runs`, { method: 'POST', json: { instruction: 'Rewrite', scope: { label: 'Selection', blockIds: ['b_orig'] } } });
    await server.runs.wait(started.id);
    await settle();
    expect(listBlocks(person.doc)[0]!.text).toBe('Rewritten.');
    person.provider.destroy(); await settle(300);
    await server.close(); server = await start();           // the in-memory undo step is lost here
    const back = await open(tabId);
    const run = (await api<Run[]>(`/tabs/${tabId}/runs`)).body[0]!;
    expect(run).toMatchObject({ canUndo: false, decision: 'pending', scopeLabel: 'Selection' });
    await api(`/runs/${run.id}/restore`, { method: 'POST' });
    await settle(400);
    expect(listBlocks(back.doc).map(b => b.text)).toEqual(['Original.']);
    back.provider.destroy();
  });

  it('reports a failed run in plain words', async () => {
    const file = (await api<FileSummary>('/files', { method: 'POST', json: { name: 'Fails' } })).body;
    script = new MockLanguageModelV4({ doGenerate: async () => { throw new Error('The key was rejected'); } }) as never;
    const { body: started } = await api<Run>(`/tabs/${file.tabs[0]!.id}/runs`, { method: 'POST', json: { instruction: 'Try' } });
    await server.runs.wait(started.id);
    const run = (await api<Run[]>(`/tabs/${file.tabs[0]!.id}/runs`)).body[0]!;
    expect(run.status).toBe('failed');
    expect(run.error).toContain('The key was rejected');
    expect(run.canUndo).toBe(false);
  });
  it('starts a file from a template, with its miniature, and refuses a template that does not exist', async () => {
    const cards = (await api<{ id: string; format: string; name: string; thumb: unknown }[]>('/templates')).body;
    expect(cards.length).toBeGreaterThanOrEqual(8);
    const brief = cards.find(c => c.id === 'doc-brief')!;
    expect(Array.isArray(brief.thumb)).toBe(true);
    const made = await api<FileSummary>('/files', { method: 'POST', json: { template: 'doc-brief' } });
    expect(made.status).toBe(201);
    expect(made.body.name).toBe('One-page brief');
    const live = await open(made.body.tabs[0]!.id);
    expect(listBlocks(live.doc)[0]!.text).toBe('Brief: spring campaign');
    live.provider.destroy();
    const listed = (await api<FileSummary[]>('/files')).body.find(f => f.id === made.body.id)!;
    expect(JSON.stringify(listed.thumb)).toContain('spring campaign');
    expect((await api('/files', { method: 'POST', json: { template: 'doc-nope' } })).status).toBe(404);
    expect((await api('/files', { method: 'POST', json: { format: 'design' } })).status).toBe(400);
  });

  it('adds, renames and deletes tabs, keeps the last one, and lets the agent read a sibling tab', async () => {
    const file = (await api<FileSummary>('/files', { method: 'POST', json: { template: 'doc-brief' } })).body;
    const added = await api<{ file: FileSummary; tab: { id: string; title: string; format: string } }>(`/files/${file.id}/tabs`, { method: 'POST', json: { format: 'doc', title: 'Notes' } });
    expect(added.status).toBe(201);
    expect(added.body.file.tabs.map(t => t.title)).toEqual(['Doc', 'Notes']);
    const second = added.body.tab.id;
    expect((await api<FileSummary>(`/tabs/${second}`, { method: 'PATCH', json: { title: 'Summary' } })).body.tabs[1]!.title).toBe('Summary');

    // From the second tab, the agent reads the first and writes what it found.
    await api('/providers', { method: 'POST', json: { kind: 'ollama', label: 'Test', model: 'm', baseUrl: 'http://127.0.0.1:1/v1' } });
    const prompts: string[] = [];
    script = scripted([call('1', 'read_other_tab', { tab: file.tabs[0]!.id }), call('2', 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'Read it.' }] }), say('Summarised the brief.')], 10);
    const original = script.doGenerate.bind(script);
    script.doGenerate = async (o: Parameters<typeof original>[0]) => { prompts.push(JSON.stringify(o.prompt)); return original(o); };
    const live = await open(second);
    const run = (await api<Run>(`/tabs/${second}/runs`, { method: 'POST', json: { instruction: 'Summarise the other tab' } })).body;
    for (let i = 0; i < 40 && !live.events.some(e => e.id === run.id && e.status !== 'running'); i++) await settle(50);
    expect(live.events.at(-1)!.status).toBe('done');
    expect(prompts[0]).toContain(file.tabs[0]!.id);
    expect(prompts[1]).toContain('Brief: spring campaign'); // what read_other_tab returned
    expect(listBlocks(live.doc).map(b => b.text)).toEqual(['Read it.']);
    live.provider.destroy();

    expect((await api<FileSummary>(`/tabs/${second}`, { method: 'DELETE' })).body.tabs.length).toBe(1);
    expect((await api(`/tabs/${file.tabs[0]!.id}`, { method: 'DELETE' })).status).toBe(400);
    expect((await api(`/files/${file.id}`, { method: 'DELETE' })).status).toBe(200);
    const gone = await api<{ error: string }>(`/files/${file.id}`, { method: 'DELETE' });
    expect(gone.status).toBe(404);
    expect(gone.body.error).toBe('That file does not exist.');
  });
  it('runs the agent on a sheet with the same loop, tells it where the person is, and undoes it', async () => {
    const cards = (await api<{ id: string; format: string }[]>('/templates')).body;
    expect(cards.filter(c => c.format === 'sheet').length).toBeGreaterThanOrEqual(6);
    const file = (await api<FileSummary>('/files', { method: 'POST', json: { format: 'sheet' } })).body;
    expect(file.tabs[0]!.format).toBe('sheet');
    const tab = file.tabs[0]!.id, live = await open(tab);
    const prompts: string[] = [];
    script = scripted([call('1', 'set_cells', { start: 'A1', rows: [['Tea', 4], ['Milk', 2.5], ['Total', '=SUM(B1:B2)']] }), say('Added the list and a total.')], 10);
    const original = script.doGenerate.bind(script);
    script.doGenerate = async (o: Parameters<typeof original>[0]) => { prompts.push(JSON.stringify(o.prompt)); return original(o); };
    const run = (await api<Run>(`/tabs/${tab}/runs`, { method: 'POST', json: { instruction: 'List tea and milk with a total', where: 'on the sheet "Sheet 1", with cell C3 selected' } })).body;
    for (let i = 0; i < 40 && !live.events.some(e => e.id === run.id && e.status !== 'running'); i++) await settle(50);
    expect(live.events.at(-1)!.status).toBe('done');
    expect(prompts[0]).toContain('with cell C3 selected');
    const id = sheetIds(live.doc)[0]!;
    expect(calcFor(live.doc).value(id, 1, 2)).toBe(6.5);
    await settle(1200); // past the pause before a save
    const listed = (await api<FileSummary[]>('/files')).body.find(f => f.id === file.id)!;
    expect(JSON.stringify(listed.thumb)).toContain('Tea');
    expect((await api<Run>(`/runs/${run.id}/undo`, { method: 'POST' })).status).toBe(200);
    await settle();
    expect(calcFor(live.doc).value(id, 1, 2)).toBeNull();
    live.provider.destroy();
  });
  it('runs the agent on a deck of slides with the same loop, limits it to a selection, and undoes it', async () => {
    const cards = (await api<{ id: string; format: string; thumb: { slide: unknown } }[]>('/templates')).body.filter(c => c.format === 'slides');
    expect(cards).toHaveLength(8);
    expect(cards[0]!.thumb.slide).toBeTruthy();
    const file = (await api<FileSummary>('/files', { method: 'POST', json: { format: 'slides', name: 'Plan' } })).body;
    expect(file.tabs[0]!).toMatchObject({ format: 'slides', title: 'Slides' });
    const tab = file.tabs[0]!.id, live = await open(tab);
    const prompts: string[] = [];
    script = scripted([call('1', 'set_theme', { theme: 'forest' }), call('2', 'add_slide', { layout: 'title', title: 'Spring plan', subtitle: 'Team garden' }), call('3', 'add_slide', { layout: 'content', title: 'Goals', body: '- Plant\n- Water', notes: 'Say why.' }), say('Made two slides.')], 10);
    const original = script.doGenerate.bind(script);
    script.doGenerate = async (o: Parameters<typeof original>[0]) => { prompts.push(JSON.stringify(o.prompt)); return original(o); };
    const run = (await api<Run>(`/tabs/${tab}/runs`, { method: 'POST', json: { instruction: 'Make a short deck for the spring plan' } })).body;
    for (let i = 0; i < 60 && !live.events.some(e => e.id === run.id && e.status !== 'running'); i++) await settle(50);
    const done = live.events.at(-1)!;
    expect(done).toMatchObject({ status: 'done', summary: 'Made two slides.' });
    expect(prompts[0]).toContain('You work in a deck of slides');
    expect(prompts[0]).toContain('The deck is empty');
    const slides = getSlides(live.doc);
    expect(slides.map(s => s.layout)).toEqual(['title', 'content']);
    expect(themeId(live.doc)).toBe('forest');
    expect(contentOf(slides[1]!)).toEqual({ title: 'Goals', body: '- Plant\n- Water' });
    expect(done.changed).toEqual(expect.arrayContaining(slides.map(s => s.id)));
    await settle(1200); // past the pause before a save
    const listed = (await api<FileSummary[]>('/files')).body.find(f => f.id === file.id)!;
    expect(listed.preview).toContain('Spring plan');
    expect(JSON.stringify(listed.thumb)).toContain('Spring plan');

    // A second run, on one selected slide: the prompt holds the agent to it, and the deck as it is now.
    script = scripted([call('1', 'set_slide', { slide: slides[1]!.id, title: 'Our goals' }), say('Renamed it.')], 10);
    const second = script.doGenerate.bind(script);
    script.doGenerate = async (o: Parameters<typeof second>[0]) => { prompts.push(JSON.stringify(o.prompt)); return second(o); };
    const again = (await api<Run>(`/tabs/${tab}/runs`, { method: 'POST', json: { instruction: 'Make this title friendlier', scope: { label: 'slide 2', blockIds: [slides[1]!.id] } } })).body;
    for (let i = 0; i < 60 && !live.events.some(e => e.id === again.id && e.status !== 'running'); i++) await settle(50);
    expect(prompts.at(-2)).toContain('The person has selected slide 2');
    expect(prompts.at(-2)).toContain(`2. [${slides[1]!.id}] layout: content`);
    expect(contentOf(getSlides(live.doc)[1]!).title).toBe('Our goals');
    expect((await api<Run>(`/runs/${again.id}/undo`, { method: 'POST' })).status).toBe(200);
    await settle();
    expect(contentOf(getSlides(live.doc)[1]!).title).toBe('Goals');
    expect((await api<Run>(`/runs/${run.id}/undo`, { method: 'POST' })).status).toBe(200);
    await settle();
    expect(getSlides(live.doc)).toEqual([]);
    live.provider.destroy();
  });

  it('answers a comment in its thread, and keeps the thread when the run is undone', async () => {
    const file = (await api<FileSummary>('/files', { method: 'POST', json: { template: 'doc-brief' } })).body;
    const tab = file.tabs[0]!.id, live = await open(tab);
    const first = listBlocks(live.doc)[0]!;
    const thread = startThread(live.doc, { blockIds: [first.id], text: 'spring campaign', label: 'one selected block', chip: 'spring campaign' }, { by: 'person', name: 'Dana', body: 'Make this title shorter' });
    const prompts: string[] = [];
    script = scripted([call('1', 'replace_block', { id: first.id, block: { type: 'heading', level: 1, text: 'Spring brief' } }), say('Shortened the title to “Spring brief”.')], 10);
    const original = script.doGenerate.bind(script);
    script.doGenerate = async (o: Parameters<typeof original>[0]) => { prompts.push(JSON.stringify(o.prompt)); return original(o); };
    const run = (await api<Run>(`/tabs/${tab}/runs`, { method: 'POST', json: { instruction: 'Make this title shorter', scope: { label: thread.label, blockIds: thread.blockIds, text: thread.text }, thread: thread.id } })).body;
    for (let i = 0; i < 40 && !live.events.some(e => e.id === run.id && e.status !== 'running'); i++) await settle(50);
    await settle();
    expect(prompts[0]).toContain('left as a comment');
    expect(listBlocks(live.doc)[0]!.text).toBe('Spring brief');
    const after = listThreads(live.doc)[0]!;
    expect(after.messages.map(m => [m.by, m.body])).toEqual([['person', 'Make this title shorter'], ['agent', 'Shortened the title to “Spring brief”.']]);
    expect(after.messages[1]!.runId).toBe(run.id);
    await api(`/runs/${run.id}/undo`, { method: 'POST' });
    await settle();
    expect(listBlocks(live.doc)[0]!.text).toBe('Brief: spring campaign');
    expect(listThreads(live.doc)[0]!.messages.length).toBe(2);
    live.provider.destroy();
  });

  it('stores pictures in the data folder, serves them locked down, and refuses what is not a picture', async () => {
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), ch => ch.charCodeAt(0));
    const made = await fetch(`${server.url}/api/assets`, { method: 'POST', headers: { 'content-type': 'image/png' }, body: png });
    expect(made.status).toBe(201);
    const { url } = await made.json() as { url: string };
    expect(url).toMatch(/^\/api\/assets\/a_[0-9a-f]{24}\.png$/);
    const got = await fetch(server.url + url);
    expect(got.headers.get('content-type')).toBe('image/png');
    expect(got.headers.get('content-security-policy')).toContain('sandbox');
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(png);
    expect((await fetch(`${server.url}/api/assets`, { method: 'POST', headers: { 'content-type': 'text/html' }, body: '<script>1</script>' })).status).toBe(400);
    expect((await fetch(`${server.url}/api/assets/..%2Ftelloffice.db`)).status).toBe(404);
    expect((await fetch(`${server.url}/api/assets/a_000000000000000000000000.png`)).status).toBe(404);
  });

  it('downloads a sheet as Excel and opens it again with its formulas, formats and layout', async () => {
    const send = (name: string, body: Uint8Array | string) => fetch(`${server.url}/api/import`, { method: 'POST', headers: { 'x-file-name': encodeURIComponent(name), 'content-type': 'application/octet-stream' }, body: body as BodyInit });
    const kinds = (await api<{ files: { format: string; exports: string[]; imports: string[] }[] }>('/meta')).body.files;
    expect(JSON.stringify(kinds)).toContain('xlsx');
    expect(JSON.stringify(kinds)).toContain('csv');
    expect(JSON.stringify(kinds)).toContain('docx');

    const file = (await api<FileSummary>('/files', { method: 'POST', json: { template: 'sheet-project-tracker', name: 'Tracker' } })).body;
    const out = await fetch(`${server.url}/api/tabs/${file.tabs[0]!.id}/export/xlsx`);
    expect(out.status).toBe(200);
    expect(out.headers.get('content-type')).toContain('spreadsheetml');
    expect(out.headers.get('content-disposition')).toContain('Tracker.xlsx');
    const bytes = new Uint8Array(await out.arrayBuffer());
    expect([bytes[0], bytes[1]]).toEqual([0x50, 0x4b]);

    const made = await send('Tracker copy.xlsx', bytes);
    expect(made.status).toBe(201);
    const copy = await made.json() as FileSummary;
    expect(copy).toMatchObject({ name: 'Tracker copy', tabs: [{ format: 'sheet' }] });
    const a = await open(file.tabs[0]!.id), b = await open(copy.tabs[0]!.id);
    const seenIn = (doc: Y.Doc) => { const id = sheetIds(doc)[0]!, calc = calcFor(doc), cells: Record<string, unknown> = {}; cellsOf(doc, id).forEach((d, k) => { const p = parseCell(k)!, v = calc.value(id, p.c, p.r); cells[k] = [d.f, typeof v === 'object' ? String(v) : v, d.s]; }); return { cells, merges: mergesOf(doc, id), freeze: freezeOf(doc, id), rules: rulesOf(doc, id).map(r => [r.range, r.kind, r.value, r.look]) }; };
    expect(Object.keys(seenIn(a.doc).cells).length).toBeGreaterThan(20);
    expect(seenIn(b.doc)).toEqual(seenIn(a.doc));
    a.provider.destroy(); b.provider.destroy();

    const csv = await send('prices.csv', 'Item,Price\nTea,2.50\nCoffee,3\nTotal,=B2+B3\n');
    expect(csv.status).toBe(201);
    const c = await open((await csv.json() as FileSummary).tabs[0]!.id), id = sheetIds(c.doc)[0]!;
    expect(calcFor(c.doc).value(id, 1, 3)).toBe(5.5);
    c.provider.destroy();

    const bad = await send('notes.xlsx', 'just some text');
    expect(bad.status).toBe(400);
    expect((await bad.json() as { error: string }).error).toMatch(/could not be opened.*not an Excel workbook/);
  });

  it('lists a custom page setup beside an array thumbnail, including a thumb written without page info', async () => {
    const file = (await api<FileSummary>('/files', { method: 'POST', json: { name: 'Paged thumb', format: 'doc' } })).body;
    const tab = file.tabs[0]!.id;
    expect((await api(`/tabs/${tab}/changes`, { method: 'POST', json: { changes: [{ tool: 'insert_blocks', input: { after: 'end', blocks: [{ type: 'paragraph', text: 'Paged' }] } }, { tool: 'set_page', input: { size: 'A4', orientation: 'portrait', margin: 0.75 } }] } })).status).toBe(200);
    await settle(1200);
    const listed = (await api<FileSummary[]>('/files')).body.find(f => f.id === file.id)!;
    expect(Array.isArray(listed.thumb)).toBe(true);
    expect(listed.page).toEqual({ size: 'a4', orientation: 'portrait', top: 0.75, right: 0.75, bottom: 0.75, left: 0.75 });
    const db = new DatabaseSync(join(dir, 'telloffice.db'));
    db.prepare('UPDATE documents SET thumb = ? WHERE tab_id = ?').run(JSON.stringify([{ t: 'paragraph', text: 'Old thumb' }]), tab);
    db.close();
    const again = (await api<FileSummary[]>('/files')).body.find(f => f.id === file.id)!;
    expect(Array.isArray(again.thumb)).toBe(true);
    expect(again.thumb).toEqual([{ t: 'paragraph', text: 'Old thumb' }]);
    expect(again.page).toEqual({ size: 'a4', orientation: 'portrait', top: 0.75, right: 0.75, bottom: 0.75, left: 0.75 });
    const rewrite = new DatabaseSync(join(dir, 'telloffice.db'));
    rewrite.prepare('UPDATE documents SET thumb = ? WHERE tab_id = ?').run(JSON.stringify({ lines: [{ t: 'paragraph', text: 'Old thumb' }], page: { size: 'a4' } }), tab);
    rewrite.close();
    const repaired = (await api<FileSummary[]>('/files')).body.find(f => f.id === file.id)!;
    expect(Array.isArray(repaired.thumb)).toBe(true);
    expect(repaired.page).toMatchObject({ size: 'a4', orientation: 'portrait' });
  });

  it('lists every file when one doc has unreadable state', async () => {
    const letter = (await api<FileSummary>('/files', { method: 'POST', json: { name: 'Letter listing', format: 'doc' } })).body;
    const a4 = (await api<FileSummary>('/files', { method: 'POST', json: { name: 'A4 listing', format: 'doc' } })).body;
    const bad = (await api<FileSummary>('/files', { method: 'POST', json: { name: 'Corrupt listing', format: 'doc' } })).body;
    expect((await api(`/tabs/${a4.tabs[0]!.id}/changes`, { method: 'POST', json: { changes: [{ tool: 'set_page', input: { size: 'A4' } }] } })).status).toBe(200);
    await settle(1200);
    const db = new DatabaseSync(join(dir, 'telloffice.db'));
    db.prepare('UPDATE documents SET state = ?, thumb = ? WHERE tab_id = ?').run(new Uint8Array([1, 2, 3, 4]), JSON.stringify({ lines: [] }), bad.tabs[0]!.id);
    db.close();
    const res = await fetch(`${server.url}/api/files`);
    expect(res.status).toBe(200);
    const listed = await res.json() as FileSummary[];
    expect(listed.map(f => f.id)).toEqual(expect.arrayContaining([letter.id, a4.id, bad.id]));
    expect(listed.find(f => f.id === bad.id)?.page).toBeUndefined();
    expect(listed.find(f => f.id === a4.id)?.page).toMatchObject({ size: 'a4', orientation: 'portrait' });
  });

  it('says plainly when a file or a download is of a kind it does not know', async () => {
    const res = await fetch(`${server.url}/api/import`, { method: 'POST', headers: { 'x-file-name': encodeURIComponent('holiday.xyz') }, body: 'hello' });
    expect(res.status).toBe(400);
    expect((await res.json() as { error: string }).error).toContain('.xyz');
    const file = (await api<FileSummary>('/files', { method: 'POST', json: {} })).body;
    expect((await fetch(`${server.url}/api/tabs/${file.tabs[0]!.id}/export/xyz`)).status).toBe(404);
  });
});

// The API for programs: content read and written directly, templates, conversion, keys, events, repeats and pages.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Y from 'yjs';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { MockLanguageModelV4 } from 'ai/test';
import { listBlocks } from '@telloffice/format-doc';
import { cellsOf, sheetIds } from '@telloffice/format-sheet';
import type { ApiKey, FileSummary, Run } from '@telloffice/kernel';
import { startServer, type Running } from '../src/server.ts';

const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 1, text: 1, reasoning: undefined } };
const call = (id: string, toolName: string, input: unknown) => ({ content: [{ type: 'tool-call' as const, toolCallId: id, toolName, input: JSON.stringify(input) }], finishReason: { unified: 'tool-calls' as const, raw: undefined }, usage, warnings: [] });
const say = (text: string) => ({ content: [{ type: 'text' as const, text }], finishReason: { unified: 'stop' as const, raw: undefined }, usage, warnings: [] });
const scripted = (steps: ReturnType<typeof call | typeof say>[], pause = 40) => { let i = 0; return new MockLanguageModelV4({ doGenerate: async () => { await new Promise(r => setTimeout(r, pause)); return steps[i++] ?? say('Done.'); } }); };

type Answer<T> = { status: number; body: T; headers: Headers };
const caller = (base: () => string) => async <T>(path: string, init?: RequestInit & { json?: unknown }): Promise<Answer<T>> => {
  const res = await fetch(`${base()}/api${path}`, { ...init, headers: { ...(init?.json !== undefined ? { 'content-type': 'application/json' } : {}), ...init?.headers }, body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body });
  const type = res.headers.get('content-type') ?? '';
  return { status: res.status, headers: res.headers, body: (type.includes('json') ? await res.json() : type.startsWith('text/') ? await res.text() : new Uint8Array(await res.arrayBuffer())) as T };
};

let dir: string, server: Running, script = scripted([]);
const api = caller(() => server.url);
const open = (tabId: string) => new Promise<{ doc: Y.Doc; provider: HocuspocusProvider }>(done => {
  const doc = new Y.Doc();
  const provider = new HocuspocusProvider({ url: `${server.url.replace('http', 'ws')}/sync`, name: tabId, document: doc, onSynced: () => done({ doc, provider }) });
});
const settle = (ms = 200) => new Promise(r => setTimeout(r, ms));
const newFile = async (format: 'doc' | 'sheet', name = 'Test') => (await api<FileSummary>('/files', { method: 'POST', json: { name, format } })).body;
type Wrote = { run: Run; changed: string[]; message: string; start?: string };
type Cells = { sheet: { id: string; name: string }; range: string; rows: unknown[][] };
type Part = { id: string; type: string; text: string; level?: number; rows?: string[][] };

beforeAll(async () => { dir = mkdtempSync(join(tmpdir(), 'telloffice-api-')); server = await startServer({ dataDir: dir, port: 0, modelFor: () => script }); });
afterAll(async () => { await server.close(); rmSync(dir, { recursive: true, force: true }); });

describe('cells through the API', () => {
  it('writes a range, reads it as values, formulas and text, and adds rows below the table', async () => {
    const tab = (await newFile('sheet')).tabs[0]!.id;
    const put = await api<Wrote>(`/tabs/${tab}/cells`, { method: 'PUT', json: { start: 'A1', rows: [['Item', 'Price'], ['Tea', 4.5], ['Cake', '$3.00'], ['Total', '=SUM(B2:B3)']] } });
    expect(put.status).toBe(200);
    expect(put.body.run).toMatchObject({ model: 'API', status: 'done', decision: 'pending', canUndo: true });

    const values = await api<Cells>(`/tabs/${tab}/cells`);
    expect(values.body.range).toBe('A1:B4');
    expect(values.body.rows).toEqual([['Item', 'Price'], ['Tea', 4.5], ['Cake', 3], ['Total', 7.5]]);
    expect((await api<Cells>(`/tabs/${tab}/cells?range=B3:B4&as=formulas`)).body.rows).toEqual([[3], ['=SUM(B2:B3)']]);
    expect((await api<Cells>(`/tabs/${tab}/cells?range=B3&as=text`)).body.rows).toEqual([['$3.00']]);

    const more = await api<Wrote>(`/tabs/${tab}/rows`, { method: 'POST', json: { rows: [['Scone', 2], ['Jam', 1]] } });
    expect(more.body.start).toBe('A5');
    expect((await api<Cells>(`/tabs/${tab}/cells?range=A5:B6`)).body.rows).toEqual([['Scone', 2], ['Jam', 1]]);

    const sheets = await api<{ name: string; rows: number; cols: number }[]>(`/tabs/${tab}/sheets`);
    expect(sheets.body).toMatchObject([{ rows: 6, cols: 2 }]);

    expect((await api<Wrote>(`/tabs/${tab}/cells?range=A5:B6`, { method: 'DELETE' })).status).toBe(200);
    expect((await api<Cells>(`/tabs/${tab}/cells`)).body.range).toBe('A1:B4');
  });

  it('shows a write in an open browser, and one undo takes exactly that write away', async () => {
    const tab = (await newFile('sheet')).tabs[0]!.id, browser = await open(tab);
    const first = await api<Wrote>(`/tabs/${tab}/cells`, { method: 'PUT', json: { start: 'A1', rows: [['kept']] } });
    const second = await api<Wrote>(`/tabs/${tab}/cells`, { method: 'PUT', json: { start: 'B1', rows: [['gone', 1, 2]] } });
    await settle();
    const id = sheetIds(browser.doc)[0]!;
    expect(cellsOf(browser.doc, id).get('C1')).toEqual({ v: 1 });
    expect((await api<Run>(`/runs/${second.body.run.id}/undo`, { method: 'POST' })).body.decision).toBe('undone');
    await settle();
    expect(cellsOf(browser.doc, id).get('A1')).toEqual({ v: 'kept' });
    expect(cellsOf(browser.doc, id).has('B1')).toBe(false);
    expect((await api<Run>(`/runs/${first.body.run.id}/keep`, { method: 'POST' })).body.decision).toBe('kept');
    const runs = await api<Run[]>(`/tabs/${tab}/runs`);
    expect(runs.body.map(r => r.model)).toEqual(['API', 'API']);
    browser.provider.destroy();
  });

  it('says what is wrong with a range, a sheet or a tab of the other format', async () => {
    const sheet = (await newFile('sheet')).tabs[0]!.id, doc = (await newFile('doc')).tabs[0]!.id;
    expect((await api(`/tabs/${sheet}/cells?range=nonsense`)).status).toBe(400);
    expect((await api(`/tabs/${sheet}/cells?sheet=Nowhere`)).status).toBe(404);
    expect((await api<{ error: string }>(`/tabs/${doc}/cells`)).body.error).toContain('this route is for a sheet');
    expect((await api(`/tabs/t_missing/cells`)).status).toBe(404);
    expect((await api<{ error: string }>(`/tabs/${sheet}/cells`, { method: 'PUT', json: { start: 'not a cell', rows: [[1]] } })).status).toBe(400);
  });

  it('keeps only the latest writes ready to undo', async () => {
    const tab = (await newFile('sheet')).tabs[0]!.id, ids: string[] = [];
    for (let i = 0; i < 22; i++) ids.push((await api<Wrote>(`/tabs/${tab}/cells`, { method: 'PUT', json: { start: `A${i + 1}`, rows: [[i]] } })).body.run.id);
    expect((await api<Run>(`/runs/${ids[0]}`)).body).toMatchObject({ decision: 'kept', canUndo: false });
    expect((await api<Run>(`/runs/${ids[21]}`)).body).toMatchObject({ decision: 'pending', canUndo: true });
  });
});

describe('a sheet as a calculator', () => {
  it('works out results for inputs and leaves the saved sheet as it was', async () => {
    const tab = (await newFile('sheet')).tabs[0]!.id;
    await api(`/tabs/${tab}/cells`, { method: 'PUT', json: { start: 'A1', rows: [['Price', 100], ['Rate', '10%'], ['Tax', '=B1*B2'], ['Total', '=B1+B3']] } });
    const r = await api<{ results: Record<string, unknown> }>(`/tabs/${tab}/calculate`, { method: 'POST', json: { set: { B1: 250, B2: '20%' }, get: ['B4', 'B3:B4', 'B9'] } });
    expect(r.body.results).toEqual({ B4: 300, 'B3:B4': [[50], [300]], B9: null });
    expect((await api<Cells>(`/tabs/${tab}/cells?range=B4`)).body.rows).toEqual([[110]]);
    expect((await api<Run[]>(`/tabs/${tab}/runs`)).body).toHaveLength(1);
    expect((await api(`/tabs/${tab}/calculate`, { method: 'POST', json: { set: { 'B1:B2': 1 }, get: ['B4'] } })).status).toBe(400);
    const divided = await api<{ results: Record<string, unknown> }>(`/tabs/${tab}/calculate`, { method: 'POST', json: { set: { D1: '=1/0' }, get: ['D1'] } });
    expect(divided.body.results.D1).toBe('#DIV/0!');
  });
});

describe('parts of a doc through the API', () => {
  it('adds parts as JSON and as Markdown, replaces one, removes one, and undoes a write', async () => {
    const tab = (await newFile('doc')).tabs[0]!.id;
    const added = await api<Wrote>(`/tabs/${tab}/parts`, { method: 'POST', json: { parts: [{ type: 'heading', level: 1, text: 'Report' }, { type: 'paragraph', text: 'First **draft**.' }] } });
    expect(added.status).toBe(200);
    expect(added.body.changed).toHaveLength(2);
    const [heading, para] = added.body.changed as [string, string];
    const md = await api<Wrote>(`/tabs/${tab}/parts`, { method: 'POST', json: { after: heading, markdown: '## Costs\n\n| Item | Cost |\n| --- | --- |\n| Design | 1200 |\n\n- one\n- two' } });
    expect(md.body.changed).toHaveLength(3);

    let parts = (await api<{ parts: Part[] }>(`/tabs/${tab}/parts`)).body.parts.filter(p => p.text || p.type !== 'paragraph');
    expect(parts.map(p => p.type)).toEqual(['heading', 'heading', 'table', 'bullet_list', 'paragraph']);
    expect(parts[2]!.rows).toEqual([['Item', 'Cost'], ['Design', '1200']]);
    expect((await api<Part>(`/tabs/${tab}/parts/${para}`)).body.text).toBe('First **draft**.');

    expect((await api<Wrote>(`/tabs/${tab}/parts/${para}`, { method: 'PUT', json: { part: { type: 'quote', text: 'Final.' } } })).status).toBe(200);
    expect((await api<Part>(`/tabs/${tab}/parts/${para}`)).body).toMatchObject({ id: para, type: 'quote', text: 'Final.' });
    const two = await api<Wrote>(`/tabs/${tab}/parts/${para}`, { method: 'PUT', json: { markdown: 'Line one.\n\nLine two.' } });
    expect(two.body.changed).toHaveLength(2);

    const gone = await api<Wrote>(`/tabs/${tab}/parts/${heading}`, { method: 'DELETE' });
    expect(gone.status).toBe(200);
    expect((await api(`/tabs/${tab}/parts/${heading}`)).status).toBe(404);
    await api(`/runs/${gone.body.run.id}/undo`, { method: 'POST' });
    expect((await api<Part>(`/tabs/${tab}/parts/${heading}`)).body.text).toBe('Report');

    expect((await api(`/tabs/${tab}/parts/b_nothing`, { method: 'DELETE' })).status).toBe(404);
    expect((await api<{ error: string }>(`/tabs/${tab}/parts`, { method: 'POST', json: { after: 'b_nothing', parts: [{ type: 'paragraph', text: 'x' }] } })).status).toBe(400);
    expect((await api(`/tabs/${tab}/parts`, { method: 'POST', json: {} })).status).toBe(400);
    parts = (await api<{ parts: Part[] }>(`/tabs/${tab}/parts`)).body.parts;
    expect(parts.some(p => p.text === 'Line two.')).toBe(true);
  });
});

describe('many changes in one request', () => {
  it('does all of them as one undo step, or none of them', async () => {
    const tab = (await newFile('sheet')).tabs[0]!.id, browser = await open(tab);
    const id = sheetIds(browser.doc)[0]!;
    const bad = await api<{ error: string; at: number }>(`/tabs/${tab}/changes`, { method: 'POST', json: { changes: [{ tool: 'set_cells', input: { start: 'A1', rows: [['x']] } }, { tool: 'sort_range', input: { range: 'nonsense' } }] } });
    expect(bad.status).toBe(400);
    expect(bad.body.at).toBe(1);
    await settle();
    expect(cellsOf(browser.doc, id).size).toBe(0);
    expect((await api<Run[]>(`/tabs/${tab}/runs`)).body).toHaveLength(0);

    const good = await api<{ run: Run; results: { message: string }[] }>(`/tabs/${tab}/changes`, { method: 'POST', json: { title: 'Budget from a script', changes: [
      { tool: 'set_cells', input: { start: 'A1', rows: [['Item', 'Cost'], ['Design', 1200], ['Build', 3400]] } },
      { tool: 'format_cells', input: { range: 'A1:B1', bold: true } },
      { tool: 'set_cells', input: { start: 'A4', rows: [['Total', '=SUM(B2:B3)']] } },
    ] } });
    expect(good.status).toBe(200);
    expect(good.body.results).toHaveLength(3);
    expect(good.body.run.instruction).toBe('Budget from a script');
    await settle();
    expect(cellsOf(browser.doc, id).get('A1')).toMatchObject({ v: 'Item', s: { bold: true } });
    await api(`/runs/${good.body.run.id}/undo`, { method: 'POST' });
    await settle();
    expect(cellsOf(browser.doc, id).size).toBe(0);
    expect((await api<{ error: string }>(`/tabs/${tab}/changes`, { method: 'POST', json: { changes: [{ tool: 'no_such_tool', input: {} }] } })).body.error).toContain('no tool called');
    browser.provider.destroy();
  });

  it('lists the tools of a format with the shape of their input', async () => {
    const tools = (await api<{ name: string; description: string; input: { type?: string; properties?: Record<string, unknown> } }[]>('/tools?format=sheet')).body;
    const set = tools.find(t => t.name === 'set_cells')!;
    expect(set.input.type).toBe('object');
    expect(Object.keys(set.input.properties ?? {})).toEqual(expect.arrayContaining(['start', 'rows']));
    expect((await api<{ name: string }[]>('/tools')).body.some(t => t.name === 'insert_blocks')).toBe(true);
    expect((await api<{ name: string }[]>('/tools?format=slides')).body.map(t => t.name)).toContain('add_slide');
    expect((await api('/tools?format=design')).status).toBe(400);
  });
});

describe('fill a template with data', () => {
  it('makes one file for each item, with fields filled in the doc and the sheet of the template', async () => {
    const template = await newFile('doc', 'Invoice');
    const docTab = template.tabs[0]!.id;
    const sheetTab = (await api<{ tab: { id: string } }>(`/files/${template.id}/tabs`, { method: 'POST', json: { format: 'sheet', title: 'Lines' } })).body.tab.id;
    await api(`/tabs/${docTab}/parts`, { method: 'POST', json: { parts: [{ type: 'heading', level: 1, text: 'Invoice {{number}}' }, { type: 'paragraph', text: 'For **{{customer.name}}**, due {{ due }}. Ref {{nothing}}.' }, { type: 'table', rows: [['Total'], ['{{total}}']] }] } });
    await api(`/tabs/${sheetTab}/cells`, { method: 'PUT', json: { start: 'A1', rows: [['Customer', "'{{customer.name}}"], ['Amount', "'{{total}}"], ['With tax', "'=B2*{{rate}}"], ['Note', "'Paid by {{customer.name}}"]] } });
    // A formula that holds a field is entered as a formula.
    await api(`/tabs/${sheetTab}/changes`, { method: 'POST', json: { changes: [{ tool: 'set_cells', input: { start: 'B3', rows: [['=B2*{{rate}}']] } }] } });

    const made = await api<{ files: FileSummary[]; missing: string[] }>('/fill', { method: 'POST', json: { template: template.id, name: 'Invoice {{number}}', data: [
      { number: 'A-1', customer: { name: 'Acme' }, due: '1 March', total: 1200, rate: 1.2 },
      { number: 'A-2', customer: { name: '=HYPERLINK("x")' }, due: '2 March', total: 80, rate: 1.2 },
    ] } });
    expect(made.status).toBe(201);
    expect(made.body.files.map(f => f.name)).toEqual(['Invoice A-1', 'Invoice A-2']);
    expect(made.body.missing).toEqual(['nothing']);
    const [one, two] = made.body.files as [FileSummary, FileSummary];
    expect(one.tabs.map(t => t.title)).toEqual(['Doc', 'Lines']);

    const parts = (await api<{ parts: Part[] }>(`/tabs/${one.tabs[0]!.id}/parts`)).body.parts;
    expect(parts[0]!.text).toBe('Invoice A-1');
    expect(parts[1]!.text).toBe('For **Acme**, due 1 March. Ref {{nothing}}.');
    expect(parts[2]!.rows).toEqual([['Total'], ['1200']]);
    const cells = (await api<Cells>(`/tabs/${one.tabs[1]!.id}/cells`)).body.rows;
    expect(cells).toEqual([['Customer', 'Acme'], ['Amount', 1200], ['With tax', 1440], ['Note', 'Paid by Acme']]);
    // Text from the data is never read as a formula.
    expect((await api<Cells>(`/tabs/${two.tabs[1]!.id}/cells?range=B1&as=formulas`)).body.rows).toEqual([['=HYPERLINK("x")']]);
    expect((await api<Cells>(`/tabs/${two.tabs[1]!.id}/cells?range=B1`)).body.rows).toEqual([['=HYPERLINK("x")']]);
    // The template itself is as it was.
    expect((await api<{ parts: Part[] }>(`/tabs/${docTab}/parts`)).body.parts[0]!.text).toBe('Invoice {{number}}');
  });

  it('gives one filled file as a download with nothing saved, and fills a ready-made template', async () => {
    const template = await newFile('doc', 'Letter');
    await api(`/tabs/${template.tabs[0]!.id}/parts`, { method: 'POST', json: { markdown: 'Dear {{name}},\n\nThank you.' } });
    const before = (await api<FileSummary[]>('/files')).body.length;
    const md = await api<string>('/fill', { method: 'POST', json: { template: template.id, data: { name: 'Ada' }, download: 'md', name: 'Letter to {{name}}' } });
    expect(md.status).toBe(200);
    expect(md.body).toContain('Dear Ada,');
    expect(md.headers.get('content-disposition')).toContain('Letter to Ada.md');
    const docx = await api<Uint8Array>('/fill', { method: 'POST', json: { template: template.id, data: { name: 'Ada' }, download: 'docx' } });
    expect(String.fromCharCode(...docx.body.slice(0, 2))).toBe('PK');
    expect((await api<FileSummary[]>('/files')).body.length).toBe(before);

    const cards = (await api<{ id: string; name: string }[]>('/templates')).body;
    const ready = await api<{ files: FileSummary[] }>('/fill', { method: 'POST', json: { template: cards[0]!.id, data: {} } });
    expect(ready.body.files[0]!.name).toBe(cards[0]!.name);
    expect((await api('/fill', { method: 'POST', json: { template: 'f_nothing', data: {} } })).status).toBe(404);
    expect((await api('/fill', { method: 'POST', json: { template: template.id, data: [{}, {}], download: 'md' } })).status).toBe(400);
  });
});

describe('convert a file', () => {
  it('turns one type into another and saves nothing on the server', async () => {
    const before = (await api<FileSummary[]>('/files')).body.length, pictures = () => (existsSync(join(dir, 'assets')) ? readdirSync(join(dir, 'assets')).length : 0), had = pictures();
    const csv = 'Item,Price\r\nTea,4.5\r\nCake,3\r\n';
    const xlsx = await api<Uint8Array>('/convert?to=xlsx', { method: 'POST', body: csv, headers: { 'x-file-name': 'prices.csv' } });
    expect(xlsx.status).toBe(200);
    expect(String.fromCharCode(...xlsx.body.slice(0, 2))).toBe('PK');
    expect(xlsx.headers.get('content-disposition')).toContain('prices.xlsx');
    const back = await api<string>('/convert?to=csv', { method: 'POST', body: xlsx.body as Uint8Array<ArrayBuffer>, headers: { 'x-file-name': 'prices.xlsx' } });
    expect(back.body.replace('﻿', '')).toBe('Item,Price\r\nTea,4.5\r\nCake,3');

    // A picture written into the Markdown is carried through in memory, not stored.
    const dot = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    const docx = await api<Uint8Array>('/convert?to=docx', { method: 'POST', body: `# Title\n\nSome *words*.\n\n![dot](data:image/png;base64,${dot})\n`, headers: { 'x-file-name': 'note.md' } });
    expect(docx.status).toBe(200);
    expect(String.fromCharCode(...docx.body.slice(0, 2))).toBe('PK');
    const text = await api<string>('/convert?to=txt', { method: 'POST', body: '# Title\n\nSome *words*.\n', headers: { 'x-file-name': 'note.md' } });
    expect(text.body).toBe('Title\nSome words.\n');

    expect((await api<FileSummary[]>('/files')).body.length).toBe(before);
    expect(pictures()).toBe(had);
    expect((await api<{ error: string }>('/convert?to=xlsx', { method: 'POST', body: '# x', headers: { 'x-file-name': 'note.md' } })).body.error).toContain('can become: docx, md, txt');
    expect((await api('/convert?to=docx', { method: 'POST', body: 'x', headers: { 'x-file-name': 'note.pages' } })).status).toBe(400);
  });

  it('gives Markdown, text and CSV of a tab as downloads', async () => {
    const doc = (await newFile('doc', 'Notes')).tabs[0]!.id, sheet = (await newFile('sheet', 'Numbers')).tabs[0]!.id;
    await api(`/tabs/${doc}/parts`, { method: 'POST', json: { markdown: '# Plan\n\nShip it.' } });
    await api(`/tabs/${sheet}/cells`, { method: 'PUT', json: { start: 'A1', rows: [['a', 'b, c'], [1, '50%']] } });
    expect((await api<string>(`/tabs/${doc}/export/md`)).body).toContain('# Plan\n\nShip it.');
    expect((await api<string>(`/tabs/${doc}/export/txt`)).body).toContain('Plan\nShip it.');
    const csv = await api<string>(`/tabs/${sheet}/export/csv`);
    expect(csv.body.replace('﻿', '')).toBe('a,"b, c"\r\n1,50%');
    expect(csv.headers.get('content-disposition')).toContain('Numbers.csv');
    expect((await api(`/tabs/${sheet}/export/csv?sheet=Nowhere`)).status).toBe(404);
  });
});

describe('follow a run', () => {
  it('streams each step of a run and then the end', async () => {
    const tab = (await newFile('doc')).tabs[0]!.id;
    await api('/providers', { method: 'POST', json: { kind: 'openai', label: 'Test', model: 'test', apiKey: 'k' } });
    script = scripted([call('1', 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'Hello.' }] }), say('Wrote a line.')]);
    const run = (await api<Run>(`/tabs/${tab}/runs`, { method: 'POST', json: { instruction: 'Write a line' } })).body;
    const res = await fetch(`${server.url}/api/runs/${run.id}/events`);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const text = await res.text(); // the server closes the stream after `end`
    const events = text.split('\n\n').filter(Boolean).map(block => ({ event: /^event: (.*)$/m.exec(block)?.[1], data: JSON.parse(/^data: (.*)$/m.exec(block)?.[1] ?? 'null') }));
    expect(events[0]).toMatchObject({ event: 'run', data: { id: run.id, status: 'running' } });
    expect(events.some(e => e.event === 'run' && e.data.activity === 'Writing')).toBe(true);
    expect(events.at(-2)).toMatchObject({ event: 'run', data: { status: 'done', summary: 'Wrote a line.' } });
    expect(events.at(-2)!.data.changed).toHaveLength(1);
    expect(events.at(-1)).toEqual({ event: 'end', data: { id: run.id, status: 'done' } });

    // A run that ended before anybody listened gives its last state and the end.
    const late = await (await fetch(`${server.url}/api/runs/${run.id}/events`)).text();
    expect(late.match(/^event: /gm)).toEqual(['event: ', 'event: ']);
    expect((await api(`/runs/r_nothing/events`)).status).toBe(404);
    expect((await api<Run>(`/runs/${run.id}`)).body.status).toBe('done');
    await api(`/runs/${run.id}/keep`, { method: 'POST' });
  });
});

describe('safe repeats and pages', () => {
  it('does a request with an idempotency key once', async () => {
    const send = (name: string, key = 'make-file-1') => api<FileSummary & { error?: string }>('/files', { method: 'POST', json: { name }, headers: { 'idempotency-key': key } });
    const first = await send('Once'), again = await send('Once');
    expect(first.status).toBe(201);
    expect(again.status).toBe(201);
    expect(again.body.id).toBe(first.body.id);
    expect(again.headers.get('idempotent-replay')).toBe('true');
    expect(first.headers.get('idempotent-replay')).toBeNull();
    expect((await api<FileSummary[]>('/files')).body.filter(f => f.name === 'Once')).toHaveLength(1);
    const other = await send('A different request');
    expect(other.status).toBe(422);
    expect((await send('Once', 'make-file-2')).body.id).not.toBe(first.body.id);

    // Two copies that arrive at the same moment are still one request.
    const tab = first.body.tabs[0]!.id;
    const both = await Promise.all([1, 2].map(() => api<Wrote>(`/tabs/${tab}/parts`, { method: 'POST', json: { markdown: 'Only once.' }, headers: { 'idempotency-key': 'add-part-1' } })));
    expect(both[0]!.body.run.id).toBe(both[1]!.body.run.id);
    expect((await api<{ parts: Part[] }>(`/tabs/${tab}/parts`)).body.parts.filter(p => p.text === 'Only once.')).toHaveLength(1);
    expect((await api('/files', { method: 'POST', json: { name: 'x' }, headers: { 'idempotency-key': 'k'.repeat(201) } })).status).toBe(400);
  });

  it('gives a list in pages, with the cursor of the next page in a header', async () => {
    const data = mkdtempSync(join(tmpdir(), 'telloffice-pages-')), s = await startServer({ dataDir: data, port: 0 }), get = caller(() => s.url);
    for (let i = 0; i < 5; i++) await get('/files', { method: 'POST', json: { name: `File ${i}` } });
    const all = (await get<FileSummary[]>('/files')).body;
    expect(all).toHaveLength(5);
    const seen: string[] = [];
    let cursor: string | null = null, pages = 0;
    do {
      const page: Answer<FileSummary[]> = await get<FileSummary[]>(`/files?limit=2${cursor ? `&cursor=${cursor}` : ''}`);
      seen.push(...page.body.map(f => f.id));
      cursor = page.headers.get('x-next-cursor');
      pages++;
    } while (cursor);
    expect(pages).toBe(3);
    expect(seen).toEqual(all.map(f => f.id));
    expect((await get('/files?cursor=f_nothing')).status).toBe(400);
    expect((await get('/files?limit=0')).status).toBe(400);

    const tab = all[0]!.tabs[0]!.id;
    for (let i = 0; i < 3; i++) await get(`/tabs/${tab}/parts`, { method: 'POST', json: { markdown: `Line ${i}` } });
    const runs = await get<Run[]>(`/tabs/${tab}/runs?limit=2`);
    expect(runs.body).toHaveLength(2);
    expect((await get<Run[]>(`/tabs/${tab}/runs?limit=2&cursor=${runs.headers.get('x-next-cursor')}`)).body).toHaveLength(1);
    expect((await get<unknown[]>('/templates?limit=1')).body).toHaveLength(1);
    await s.close(); rmSync(data, { recursive: true, force: true });
  });
});

describe('keys with limits', () => {
  it('lets a program in with a key, and holds it to its files, its access and its end date', async () => {
    const data = mkdtempSync(join(tmpdir(), 'telloffice-keys-')), s = await startServer({ dataDir: data, port: 0, password: 'the-password' });
    const basic = { authorization: `Basic ${Buffer.from('me:the-password').toString('base64')}` };
    const raw = caller(() => s.url);
    const owner = <T>(path: string, init?: RequestInit & { json?: unknown }) => raw<T>(path, { ...init, headers: { ...init?.headers, ...basic } });
    const withKey = (key: string) => <T>(path: string, init?: RequestInit & { json?: unknown }) => raw<T>(path, { ...init, headers: { ...init?.headers, authorization: `Bearer ${key}` } });
    type Made = ApiKey & { key: string };

    expect((await raw('/files')).status).toBe(401);
    const mine = (await owner<FileSummary>('/files', { method: 'POST', json: { name: 'Mine', format: 'sheet' } })).body;
    const other = (await owner<FileSummary>('/files', { method: 'POST', json: { name: 'Other', format: 'sheet' } })).body;

    const reader = (await owner<Made>('/keys', { method: 'POST', json: { name: 'Report reader', files: [mine.id] } })).body;
    expect(reader).toMatchObject({ name: 'Report reader', access: 'read', files: [mine.id], lastUsedAt: null });
    expect(reader.key).toMatch(/^tello_[\w-]{40}$/);
    expect(reader.hint).toBe(reader.key.slice(-4));
    const read = withKey(reader.key);
    expect((await read<FileSummary[]>('/files')).body.map(f => f.id)).toEqual([mine.id]);
    expect((await read<Cells>(`/tabs/${mine.tabs[0]!.id}/cells`)).body.rows).toEqual([[null]]);
    expect((await read(`/files/${other.id}`)).status).toBe(403);
    expect((await read(`/tabs/${other.tabs[0]!.id}/cells`)).status).toBe(403);
    expect((await read<{ error: string }>(`/tabs/${mine.tabs[0]!.id}/cells`, { method: 'PUT', json: { start: 'A1', rows: [[1]] } })).body.error).toContain('can only read');
    expect((await read(`/tabs/${mine.tabs[0]!.id}/calculate`, { method: 'POST', json: { set: { A1: 2 }, get: ['A1'] } })).status).toBe(200);
    expect((await read('/files', { method: 'POST', json: { name: 'x' } })).status).toBe(403);
    expect((await read('/keys')).status).toBe(403);
    expect((await read('/providers', { method: 'POST', json: { kind: 'openai', label: 'x', model: 'x' } })).status).toBe(403);
    expect((await read('/files/f_nothing')).status).toBe(404);

    const writer = (await owner<Made>('/keys', { method: 'POST', json: { name: 'Importer', access: 'write', files: [mine.id], days: 30 } })).body;
    expect(writer.expiresAt).toBeGreaterThan(Date.now() + 29 * 86_400_000);
    const write = withKey(writer.key);
    const put = await write<Wrote>(`/tabs/${mine.tabs[0]!.id}/cells`, { method: 'PUT', json: { start: 'A1', rows: [[1]] } });
    expect(put.status).toBe(200);
    expect((await write(`/runs/${put.body.run.id}/keep`, { method: 'POST' })).status).toBe(200);
    expect((await write(`/tabs/${other.tabs[0]!.id}/cells`, { method: 'PUT', json: { start: 'A1', rows: [[1]] } })).status).toBe(403);
    expect((await write('/import', { method: 'POST', body: 'a,b', headers: { 'x-file-name': 'x.csv' } })).status).toBe(403);
    expect((await write(`/files/${mine.id}`, { method: 'DELETE' })).status).toBe(200);

    const full = (await owner<Made>('/keys', { method: 'POST', json: { name: 'All files', access: 'write' } })).body;
    expect((await withKey(full.key)<FileSummary>('/files', { method: 'POST', json: { name: 'By a key' } })).status).toBe(201);
    expect((await withKey(full.key)('/keys', { method: 'POST', json: { name: 'More keys' } })).status).toBe(403);

    const listed = (await owner<ApiKey[]>('/keys')).body;
    expect(listed.map(k => k.name).sort()).toEqual(['All files', 'Importer', 'Report reader']);
    expect(listed.every(k => !('key' in k) && !('hash' in k))).toBe(true);
    expect(listed.find(k => k.id === reader.id)!.lastUsedAt).toBeGreaterThan(0);

    expect((await owner('/keys', { method: 'POST', json: { name: 'Past', expiresAt: Date.now() - 1000 } })).status).toBe(400);
    // A new key is in its answer once. A repeat of the request makes another key; the first answer is not kept anywhere.
    const k1 = await owner<Made>('/keys', { method: 'POST', json: { name: 'Twice' }, headers: { 'idempotency-key': 'new-key' } }), k2 = await owner<Made>('/keys', { method: 'POST', json: { name: 'Twice' }, headers: { 'idempotency-key': 'new-key' } });
    expect(k2.body.key).not.toBe(k1.body.key);
    for (const k of [k1, k2]) await owner(`/keys/${k.body.id}`, { method: 'DELETE' });
    expect((await owner('/keys', { method: 'POST', json: { name: 'Lost file', files: ['f_nothing'] } })).status).toBe(404);
    const brief = (await owner<Made>('/keys', { method: 'POST', json: { name: 'Brief', expiresAt: Date.now() + 150 } })).body;
    expect((await withKey(brief.key)('/files')).status).toBe(200);
    await settle(200);
    expect((await withKey(brief.key)('/files')).status).toBe(401);

    expect((await owner(`/keys/${reader.id}`, { method: 'DELETE' })).status).toBe(200);
    expect((await read('/files')).status).toBe(401);
    expect((await owner(`/keys/${reader.id}`, { method: 'DELETE' })).status).toBe(404);
    expect((await withKey('tello_not-a-real-key')('/files')).status).toBe(401);
    // The health check stays open, and a key opens nothing outside the API.
    expect((await raw('/health')).status).toBe(200);
    expect((await fetch(`${s.url}/`, { headers: { authorization: `Bearer ${full.key}` } })).status).toBe(401);
    await s.close(); rmSync(data, { recursive: true, force: true });
  });
});

describe('allowed websites', () => {
  it('answers a page of a listed website and refuses every other one', async () => {
    const data = mkdtempSync(join(tmpdir(), 'telloffice-origins-')), s = await startServer({ dataDir: data, port: 0, password: 'pw', origins: ['https://app.example.com/', 'http://localhost:5173'] });
    const basic = `Basic ${Buffer.from('me:pw').toString('base64')}`;
    const ask = await fetch(`${s.url}/api/files`, { method: 'OPTIONS', headers: { origin: 'https://app.example.com', 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization, content-type' } });
    expect(ask.status).toBe(204);
    expect(ask.headers.get('access-control-allow-origin')).toBe('https://app.example.com');
    expect(ask.headers.get('access-control-allow-headers')).toContain('authorization');
    expect(ask.headers.get('access-control-allow-credentials')).toBeNull();
    const ok = await fetch(`${s.url}/api/files`, { headers: { origin: 'https://app.example.com', authorization: basic } });
    expect(ok.status).toBe(200);
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://app.example.com');
    expect(ok.headers.get('vary')).toContain('Origin');
    // The password is still needed, and the refusal can be read by the page.
    expect((await fetch(`${s.url}/api/files`, { headers: { origin: 'https://app.example.com' } })).status).toBe(401);
    for (const origin of ['https://evil.example.com', 'https://app.example.com.evil.com', 'null']) {
      const no = await fetch(`${s.url}/api/files`, { headers: { origin, authorization: basic } });
      expect(no.status).toBe(403);
      expect(no.headers.get('access-control-allow-origin')).toBeNull();
      expect((await fetch(`${s.url}/api/files`, { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'POST' } })).status).toBe(403);
    }
    // The server's own page is not another website.
    expect((await fetch(`${s.url}/api/files`, { headers: { origin: s.url, authorization: basic } })).status).toBe(200);
    await s.close(); rmSync(data, { recursive: true, force: true });
  });
});

describe('a deck from a doc', () => {
  it('builds slides by the tool, leaves the doc alone, and refuses another file', async () => {
    const file = (await api<FileSummary>('/files', { method: 'POST', json: { name: 'Garden', format: 'doc' } })).body;
    const tab = file.tabs[0]!.id;
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), ch => ch.charCodeAt(0));
    const pic = await (await fetch(`${server.url}/api/assets`, { method: 'POST', headers: { 'content-type': 'image/png' }, body: png })).json() as { url: string };
    await api(`/tabs/${tab}/parts`, { method: 'POST', json: { parts: [{ type: 'heading', level: 1, text: 'Spring plan' }, { type: 'heading', level: 1, text: 'Goals' }, { type: 'paragraph', text: 'Plant more' }, { type: 'bullet_list', items: ['Water', '  Daily'] }, { type: 'image', url: pic.url, alt: 'Beds', caption: 'North beds' }, { type: 'table', rows: [['Item', 'Cost'], ['Tea', '4']], header: true }] } });
    const before = (await api<{ parts: Part[] }>(`/tabs/${tab}/parts`)).body.parts;
    const made = await api<{ file: FileSummary; tab: { id: string }; message: string }>(`/tabs/${tab}/deck-from-doc`, { method: 'POST', json: {} });
    expect(made.status).toBe(201);
    expect(made.body.message).toBe('Made 4 slides from the doc "Doc" on the tab "Doc".');
    const deck = (await api<{ slides: { layout: string; parts: { role?: string; text?: string; kind: string; url?: string; rows?: string[][] }[] }[] }>(`/tabs/${made.body.tab.id}/slides`)).body.slides;
    expect(deck.map(s => s.layout)).toEqual(['title', 'content', 'picture', 'table']);
    expect(deck.map(s => s.parts.find(p => p.role === 'title')?.text)).toEqual(['Spring plan', 'Goals', 'Goals', 'Goals']);
    expect(deck[1]!.parts.find(p => p.role === 'body')?.text).toBe('- Plant more\n- Water\n  - Daily');
    expect(deck[2]!.parts.find(p => p.kind === 'image')?.url).toBe(pic.url);
    expect(deck[3]!.parts.find(p => p.kind === 'table')?.rows).toEqual([['Item', 'Cost'], ['Tea', '4']]);
    expect((await api<{ parts: Part[] }>(`/tabs/${tab}/parts`)).body.parts).toEqual(before);

    const again = await api<{ file: FileSummary; tab: { id: string } }>(`/tabs/${tab}/deck-from-doc`, { method: 'POST', json: {} });
    expect(again.body.file.tabs.filter(t => t.format === 'slides')).toHaveLength(2);
    expect((await api<{ slides: unknown[] }>(`/tabs/${made.body.tab.id}/slides`)).body.slides).toHaveLength(4);
    const appended = await api<{ tab: { id: string } }>(`/tabs/${tab}/deck-from-doc`, { method: 'POST', json: { into_tab: made.body.tab.id } });
    expect(appended.status).toBe(201);
    expect((await api<{ slides: unknown[] }>(`/tabs/${made.body.tab.id}/slides`)).body.slides).toHaveLength(8);

    const empty = (await api<FileSummary>('/files', { method: 'POST', json: { name: 'Empty', format: 'doc' } })).body;
    const none = await api<{ error: string }>(`/tabs/${empty.tabs[0]!.id}/deck-from-doc`, { method: 'POST', json: {} });
    expect(none.status).toBe(400);
    expect(none.body.error).toBe('This doc is empty. There is nothing to put on slides.');
    expect((await api<FileSummary>(`/files/${empty.id}`)).body.tabs).toHaveLength(1);

    const other = (await api<FileSummary>('/files', { method: 'POST', json: { name: 'Secret', format: 'doc' } })).body;
    await api(`/tabs/${other.tabs[0]!.id}/parts`, { method: 'POST', json: { parts: [{ type: 'paragraph', text: 'TOP-SECRET-DOC' }] } });
    const key = (await api<ApiKey & { key: string }>('/keys', { method: 'POST', json: { name: 'One file', access: 'write', files: [file.id] } })).body.key;
    const sneak = await api<{ error: string }>(`/tabs/${tab}/deck-from-doc`, { method: 'POST', json: { from_tab: other.tabs[0]!.id }, headers: { authorization: `Bearer ${key}` } });
    expect(sneak.status).toBe(400);
    expect(sneak.body.error).toBe('A deck can only be made from a doc tab of this file.');
    expect(JSON.stringify(sneak.body)).not.toContain('TOP-SECRET-DOC');

    await api('/providers', { method: 'POST', json: { kind: 'openai', label: 'Test', model: 'test', apiKey: 'k' } });
    script = scripted([call('1', 'deck_from_doc', {}), say('Made a deck from the doc.')]);
    const run = (await api<Run>(`/tabs/${tab}/runs`, { method: 'POST', json: { instruction: 'Make a deck from this doc' } })).body;
    for (let i = 0; i < 40 && (await api<Run>(`/runs/${run.id}`)).body.status === 'running'; i++) await settle(50);
    expect((await api<Run>(`/runs/${run.id}`)).body).toMatchObject({ status: 'done', summary: 'Made a deck from the doc.' });
    expect((await api<FileSummary>(`/files/${file.id}`)).body.tabs.filter(t => t.format === 'slides').length).toBeGreaterThanOrEqual(3);
  });
  it('lets the demo model make a deck from a doc without writing into the doc', async () => {
    const data = mkdtempSync(join(tmpdir(), 'telloffice-demo-deck-')), s = await startServer({ dataDir: data, port: 0, demo: true }), get = caller(() => s.url);
    await get('/providers', { method: 'POST', json: { kind: 'mock', label: 'Demo', model: 'scripted' } });
    const file = (await get<FileSummary>('/files', { method: 'POST', json: { name: 'Demo deck', format: 'doc' } })).body, tab = file.tabs[0]!.id;
    await get(`/tabs/${tab}/parts`, { method: 'POST', json: { parts: [{ type: 'heading', level: 1, text: 'Spring plan' }, { type: 'paragraph', text: 'Plant more' }] } });
    const before = (await get<{ parts: Part[] }>(`/tabs/${tab}/parts`)).body.parts;
    const run = (await get<Run>(`/tabs/${tab}/runs`, { method: 'POST', json: { instruction: 'make a deck from this doc' } })).body;
    for (let i = 0; i < 40 && (await get<Run>(`/runs/${run.id}`)).body.status === 'running'; i++) await settle(50);
    expect((await get<Run>(`/runs/${run.id}`)).body.status).toBe('done');
    expect((await get<{ parts: Part[] }>(`/tabs/${tab}/parts`)).body.parts).toEqual(before);
    const decks = (await get<FileSummary>(`/files/${file.id}`)).body.tabs.filter(t => t.format === 'slides');
    expect(decks).toHaveLength(1);
    expect((await get<{ slides: unknown[] }>(`/tabs/${decks[0]!.id}/slides`)).body.slides.length).toBeGreaterThan(0);
    await s.close(); rmSync(data, { recursive: true, force: true });
  });
});

describe('what the document holds after API writes', () => {
  it('is saved, so a server that starts again still has it', async () => {
    const data = mkdtempSync(join(tmpdir(), 'telloffice-saved-'));
    let s = await startServer({ dataDir: data, port: 0 });
    const get = caller(() => s.url);
    const file = (await get<FileSummary>('/files', { method: 'POST', json: { name: 'Kept' } })).body, tab = file.tabs[0]!.id;
    await get(`/tabs/${tab}/parts`, { method: 'POST', json: { markdown: 'Still here.' } });
    // On disk as soon as the request is answered, with the run still waiting for Keep or Undo.
    const now = new Y.Doc();
    Y.applyUpdate(now, s.store.loadDocument(tab)!);
    expect(listBlocks(now).some(b => b.text === 'Still here.')).toBe(true);
    await s.close();
    s = await startServer({ dataDir: data, port: 0 });
    // The undo of the write did not outlive the server, and it has no saved version to restore: the run is kept.
    expect((await get<Run[]>(`/tabs/${tab}/runs`)).body[0]).toMatchObject({ model: 'API', instruction: 'Add 1 part', decision: 'kept', canUndo: false });
    const state = s.store.loadDocument(tab)!, doc = new Y.Doc();
    Y.applyUpdate(doc, state);
    expect(listBlocks(doc).some(b => b.text === 'Still here.')).toBe(true);
    await s.close(); rmSync(data, { recursive: true, force: true });
  });
});

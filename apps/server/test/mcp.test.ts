// TellOffice as an MCP server, tested with the official MCP client: both the stateless protocol of 2026 and the handshake of 2025.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { MockLanguageModelV4 } from 'ai/test';
import { startServer, type Running } from '../src/server.ts';

const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 1, text: 1, reasoning: undefined } };
const call = (id: string, toolName: string, input: unknown) => ({ content: [{ type: 'tool-call' as const, toolCallId: id, toolName, input: JSON.stringify(input) }], finishReason: { unified: 'tool-calls' as const, raw: undefined }, usage, warnings: [] });
const say = (text: string) => ({ content: [{ type: 'text' as const, text }], finishReason: { unified: 'stop' as const, raw: undefined }, usage, warnings: [] });
const scripted = (steps: ReturnType<typeof call | typeof say>[]) => { let i = 0; return new MockLanguageModelV4({ doGenerate: async () => { await new Promise(r => setTimeout(r, 30)); return steps[i++] ?? say('Done.'); } }); };

type Mode = 'legacy' | { pin: string };
const MODERN = '2026-07-28';
const connect = async (url: string, mode: Mode = { pin: MODERN }, headers: Record<string, string> = {}) => {
  const client = new Client({ name: 'telloffice-test', version: '1.0.0' }, { versionNegotiation: { mode } });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`), { requestInit: { headers } }));
  return client;
};
/** Call a tool and give what it answered: the parsed JSON, or the text when it is not JSON. */
const use = async <T = any>(client: Client, name: string, args: Record<string, unknown> = {}): Promise<{ ok: boolean; data: T }> => {
  const r = await client.callTool({ name, arguments: args }) as { content: { type: string; text: string }[]; isError?: boolean };
  const text = r.content.map(c => c.text).join('');
  let data: unknown = text;
  try { data = JSON.parse(text); } catch { /* plain text, as Markdown and CSV are */ }
  return { ok: !r.isError, data: data as T };
};

let dir: string, server: Running, script = scripted([]);
beforeAll(async () => { dir = mkdtempSync(join(tmpdir(), 'telloffice-mcp-')); server = await startServer({ dataDir: dir, port: 0, modelFor: () => script }); });
afterAll(async () => { await server.close(); rmSync(dir, { recursive: true, force: true }); });

describe('the MCP endpoint', () => {
  it.each([['the stateless protocol of 2026', { pin: MODERN } as Mode, MODERN], ['the handshake of 2025', 'legacy' as Mode, '2025-11-25']])('speaks %s', async (_name, mode, version) => {
    const client = await connect(server.url, mode);
    expect(client.getNegotiatedProtocolVersion()).toBe(version);
    expect(client.getServerVersion()).toMatchObject({ name: 'telloffice', title: 'TellOffice' });
    expect(client.getInstructions()).toContain('Each write is one step in the Activity list');
    const { tools } = await client.listTools();
    expect(tools.map(t => t.name)).toEqual(['list_files', 'get_file', 'create_file', 'rename_file', 'add_tab', 'list_templates', 'import_file', 'export_tab', 'fill_template', 'list_sheets', 'read_cells', 'write_cells', 'append_rows', 'clear_cells', 'calculate', 'read_doc', 'add_to_doc', 'replace_part', 'remove_part', 'read_deck', 'list_edit_tools', 'apply_changes', 'list_changes', 'undo_change', 'ask_agent', 'get_run']);
    for (const t of tools) { expect(t.description!.length).toBeGreaterThan(20); expect(t.inputSchema.type).toBe('object'); expect(t.annotations?.readOnlyHint).toBeTypeOf('boolean'); }
    expect(tools.find(t => t.name === 'read_cells')!.annotations).toMatchObject({ readOnlyHint: true });
    expect(tools.find(t => t.name === 'apply_changes')!.description).toContain('add_chart');
    const made = await use(client, 'create_file', { name: `By ${version}`, format: 'sheet' });
    expect(made.data.url).toBe(`${server.url}/f/${made.data.id}`);
    await client.close();
  });

  it('answers a browser page of another website with 403, and has no stream to open', async () => {
    const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const evil = await fetch(`${server.url}/mcp`, { method: 'POST', headers: { origin: 'https://evil.example.com', 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body });
    expect(evil.status).toBe(403);
    expect((await fetch(`${server.url}/mcp`)).status).toBe(405);
  });
});

describe('an agent that works in a sheet', () => {
  it('writes, reads, formats, adds a chart, asks what-if, and undoes one step', async () => {
    const client = await connect(server.url);
    const file = (await use(client, 'create_file', { name: 'Budget', format: 'sheet' })).data, tab = file.tabs[0].id;
    expect(file.tabs[0]).toMatchObject({ format: 'sheet' });

    const wrote = await use(client, 'write_cells', { tab_id: tab, start: 'A1', rows: [['Item', 'Cost'], ['Design', 1200], ['Build', 3400], ['Total', '=SUM(B2:B3)']], note: 'First numbers' });
    expect(wrote.ok).toBe(true);
    expect(wrote.data.run_id).toMatch(/^r_/);
    expect(wrote.data.done).toContain('A1:B4');
    expect((await use(client, 'read_cells', { tab_id: tab })).data.rows).toEqual([['Item', 'Cost'], ['Design', 1200], ['Build', 3400], ['Total', 4600]]);
    expect((await use(client, 'read_cells', { tab_id: tab, range: 'B4', as: 'formulas' })).data.rows).toEqual([['=SUM(B2:B3)']]);

    const tools = (await use<{ name: string; input: { properties?: object } }[]>(client, 'list_edit_tools', { format: 'sheet' })).data;
    expect(tools.find(t => t.name === 'add_chart')!.input.properties).toBeTruthy();
    const styled = await use(client, 'apply_changes', { tab_id: tab, note: 'Header and chart', changes: [{ tool: 'format_cells', input: { range: 'A1:B1', bold: true } }, { tool: 'add_chart', input: { type: 'column', range: 'A1:B3', title: 'Costs' } }] });
    expect(styled.ok).toBe(true);
    expect(styled.data.done.split('\n')).toHaveLength(2);

    const bad = await use(client, 'apply_changes', { tab_id: tab, changes: [{ tool: 'set_cells', input: { start: 'D1', rows: [['x']] } }, { tool: 'sort_range', input: { range: 'nonsense' } }] });
    expect(bad.ok).toBe(false);
    expect(bad.data.failed_change).toBe(1);
    expect((await use(client, 'read_cells', { tab_id: tab, range: 'D1' })).data.rows).toEqual([[null]]);

    const more = await use(client, 'append_rows', { tab_id: tab, rows: [['Hosting', 90]] });
    expect(more.data.start).toBe('A5');
    expect((await use(client, 'calculate', { tab_id: tab, set: { B2: 2000 }, get: ['B4'] })).data).toEqual({ B4: 5400 });
    expect((await use(client, 'read_cells', { tab_id: tab, range: 'B4' })).data.rows).toEqual([[4600]]);

    const changes = (await use<{ run_id: string; what: string; by: string; can_undo: boolean }[]>(client, 'list_changes', { tab_id: tab })).data;
    expect(changes.map(c => c.what)).toEqual(['Add 1 row at A5', 'Header and chart', 'First numbers']);
    expect(changes[0]).toMatchObject({ by: 'MCP', can_undo: true });
    expect((await use(client, 'undo_change', { run_id: more.data.run_id })).data).toMatchObject({ decision: 'undone' });
    expect((await use(client, 'read_cells', { tab_id: tab, range: 'A5:B5' })).data.rows).toEqual([[null, null]]);
    expect((await use(client, 'clear_cells', { tab_id: tab, range: 'A2:B3' })).ok).toBe(true);
    expect((await use<{ name: string; rows: number }[]>(client, 'list_sheets', { tab_id: tab })).data[0]).toMatchObject({ rows: 4 });

    const csv = await use<string>(client, 'export_tab', { tab_id: tab, as: 'csv' });
    expect(csv.data.replace('﻿', '')).toBe('Item,Cost\r\n,\r\n,\r\nTotal,0');
    const xlsx = (await use(client, 'export_tab', { tab_id: tab, as: 'xlsx' })).data;
    expect(xlsx.download).toBe(`${server.url}/api/tabs/${tab}/export/xlsx`);
    expect(String.fromCharCode(...new Uint8Array(await (await fetch(xlsx.download)).arrayBuffer()).slice(0, 2))).toBe('PK');
    await client.close();
  });

  it('gives a large sheet in pieces that an agent can take in', async () => {
    const client = await connect(server.url);
    const tab = (await use(client, 'create_file', { format: 'sheet' })).data.tabs[0].id;
    const rows = Array.from({ length: 1300 }, (_, i) => [i + 1, `row ${i + 1}`, i * 2, '=A1', 'x']);
    expect((await use(client, 'write_cells', { tab_id: tab, start: 'B2', rows })).ok).toBe(true);
    const first = (await use(client, 'read_cells', { tab_id: tab, range: 'B2:F1301' })).data;
    expect(first.rows).toHaveLength(1000);
    expect(first.range).toBe('B2:F1001');
    expect(first.more).toBe('This is 1000 of 1300 rows. Read the next rows with the range B1002:F1301.');
    const rest = (await use(client, 'read_cells', { tab_id: tab, range: 'B1002:F1301' })).data;
    expect(rest.rows).toHaveLength(300);
    expect(rest.more).toBeUndefined();
    expect(rest.rows[299].slice(0, 2)).toEqual([1300, 'row 1300']);
    await client.close();
  });

  it('says what is wrong in words that an agent can act on', async () => {
    const client = await connect(server.url);
    const gone = await use<string>(client, 'read_cells', { tab_id: 't_nothing' });
    expect(gone).toEqual({ ok: false, data: 'That tab does not exist.' });
    expect((await use<string>(client, 'export_tab', { tab_id: 't_nothing', as: 'docx' })).ok).toBe(false);
    const doc = (await use(client, 'create_file', { format: 'doc' })).data.tabs[0].id;
    expect((await use<string>(client, 'export_tab', { tab_id: doc, as: 'xlsx' })).data).toContain('this route is for a sheet');
    expect((await use(client, 'export_tab', { tab_id: doc, as: 'docx' })).data.download).toContain(`/api/tabs/${doc}/export/docx`);
    expect((await use<string>(client, 'read_cells', { tab_id: doc })).data).toContain('this route is for a sheet');
    expect((await use<string>(client, 'import_file', { file_name: 'x.csv' })).data).toContain('one of them');
    const wrong = await client.callTool({ name: 'write_cells', arguments: { tab_id: doc } }).then(r => r as { isError?: boolean }, e => ({ isError: true, e }));
    expect(wrong.isError).toBe(true);
    await client.close();
  });
});

describe('an agent that works in a doc', () => {
  it('writes Markdown, reads the parts, changes one, removes one, and takes the file out', async () => {
    const client = await connect(server.url, 'legacy');
    const file = (await use(client, 'create_file', { name: 'Report' })).data, tab = file.tabs[0].id;
    const added = await use(client, 'add_to_doc', { tab_id: tab, markdown: '# Report\n\nSales went up **12%**.\n\n| Region | Sales |\n| --- | --- |\n| North | 4200 |' });
    expect(added.data.changed).toHaveLength(3);
    const parts = (await use<{ id: string; type: string; text: string }[]>(client, 'read_doc', { tab_id: tab })).data.filter(p => p.text || p.type !== 'paragraph');
    expect(parts.map(p => p.type)).toEqual(['heading', 'paragraph', 'table']);
    expect((await use(client, 'replace_part', { tab_id: tab, part_id: parts[1]!.id, markdown: 'Sales went up **15%**.' })).ok).toBe(true);
    expect((await use(client, 'remove_part', { tab_id: tab, part_id: parts[2]!.id })).ok).toBe(true);
    const md = (await use<string>(client, 'read_doc', { tab_id: tab, as: 'markdown' })).data;
    expect(md).toContain('# Report');
    expect(md).toContain('Sales went up **15%**.');
    expect(md).not.toContain('North');
    expect((await use<string>(client, 'export_tab', { tab_id: tab, as: 'txt' })).data).toContain('Sales went up 15%.');

    const sheet = (await use(client, 'add_tab', { file_id: file.id, format: 'sheet', title: 'Numbers' })).data;
    expect(sheet.file.tabs.map((t: { title: string }) => t.title)).toEqual(['Doc', 'Numbers']);
    expect((await use(client, 'write_cells', { tab_id: sheet.tab_id, start: 'A1', rows: [[1]] })).ok).toBe(true);
    expect((await use(client, 'rename_file', { file_id: file.id, name: 'Q3 report' })).data.name).toBe('Q3 report');
    expect((await use(client, 'get_file', { file_id: file.id })).data).toMatchObject({ name: 'Q3 report', url: `${server.url}/f/${file.id}` });
    expect((await use<{ files: { id: string }[] }>(client, 'list_files', { limit: 1 })).data.files[0]!.id).toBe(file.id);
    await client.close();
  });

  it('opens a file from text and fills a template for each item', async () => {
    const client = await connect(server.url);
    const csv = (await use(client, 'import_file', { file_name: 'orders.csv', text: 'Item,Count\nTea,3\nCake,1\n' })).data;
    expect(csv.name).toBe('orders');
    expect((await use(client, 'read_cells', { tab_id: csv.tabs[0].id })).data.rows).toEqual([['Item', 'Count'], ['Tea', 3], ['Cake', 1]]);
    const xlsx = await fetch(`${server.url}/api/tabs/${csv.tabs[0].id}/export/xlsx`).then(r => r.arrayBuffer());
    const again = (await use(client, 'import_file', { file_name: 'orders.xlsx', base64: Buffer.from(xlsx).toString('base64') })).data;
    expect((await use(client, 'read_cells', { tab_id: again.tabs[0].id, range: 'B3' })).data.rows).toEqual([[1]]);

    const letter = (await use(client, 'create_file', { name: 'Letter' })).data;
    await use(client, 'add_to_doc', { tab_id: letter.tabs[0].id, markdown: 'Dear {{name}},\n\nYour total is {{total}}. Ref {{nothing}}.' });
    const filled = (await use(client, 'fill_template', { template: letter.id, name: 'Letter to {{name}}', data: [{ name: 'Ada', total: 12 }, { name: 'Bo', total: 7 }] })).data;
    expect(filled.files.map((f: { name: string }) => f.name)).toEqual(['Letter to Ada', 'Letter to Bo']);
    expect(filled.fields_with_no_value).toEqual(['nothing']);
    expect((await use<string>(client, 'read_doc', { tab_id: filled.files[1].tabs[0].id, as: 'markdown' })).data).toContain('Dear Bo,');
    const templates = (await use<{ id: string; name: string; thumb?: unknown }[]>(client, 'list_templates')).data;
    expect(templates.length).toBeGreaterThan(5);
    expect(templates[0]!.thumb).toBeUndefined();
    expect((await use(client, 'create_file', { template: templates[0]!.id })).ok).toBe(true);
    await client.close();
  });
});

describe('an agent that makes a deck of slides', () => {
  it('builds the deck in one step, reads it, changes it, and gets the PowerPoint file', async () => {
    const client = await connect(server.url);
    const file = (await use(client, 'create_file', { name: 'Kickoff', format: 'slides' })).data, tab = file.tabs[0].id;
    expect(file.tabs[0]).toMatchObject({ format: 'slides' });
    const tools = (await use<{ name: string; input: { properties?: Record<string, unknown> } }[]>(client, 'list_edit_tools', { format: 'slides' })).data;
    expect(tools.map(t => t.name)).toEqual(['read_slides', 'add_slide', 'set_slide', 'add_element', 'update_element', 'delete_elements', 'move_slide', 'duplicate_slide', 'delete_slides', 'set_theme']);
    expect(Object.keys(tools.find(t => t.name === 'add_slide')!.input.properties ?? {})).toEqual(expect.arrayContaining(['layout', 'title', 'body', 'items', 'notes']));

    const built = await use(client, 'apply_changes', { tab_id: tab, note: 'A kickoff deck', changes: [
      { tool: 'set_theme', input: { theme: 'studio' } },
      { tool: 'add_slide', input: { layout: 'title', title: 'Project kickoff', subtitle: 'March 2027' } },
      { tool: 'add_slide', input: { layout: 'steps', title: 'Plan', items: [{ heading: 'Design' }, { heading: 'Build' }, { heading: 'Ship' }], notes: 'Three phases.' } },
      { tool: 'add_slide', input: { layout: 'closing', title: 'Questions' } }] });
    expect(built.ok).toBe(true);
    expect(built.data.done.split('\n')).toHaveLength(4);

    const deck = (await use(client, 'read_deck', { tab_id: tab })).data;
    expect(deck).toMatchObject({ theme: 'studio', width: 960, height: 540 });
    expect(deck.slides.map((s: { layout: string }) => s.layout)).toEqual(['title', 'steps', 'closing']);
    expect(deck.slides[1]).toMatchObject({ number: 2, notes: 'Three phases.' });
    expect(deck.slides[1].parts.map((p: { role: string }) => p.role)).toEqual(['title', 'item1_heading', 'item2_heading', 'item3_heading']);
    expect(deck.slides[0].parts[0]).toMatchObject({ role: 'title', text: 'Project kickoff', kind: 'text' });
    const stepId = deck.slides[1].parts[1].id as string;
    expect((await use(client, 'apply_changes', { tab_id: tab, changes: [{ tool: 'set_slide', input: { slide: 2, transition: 'slide', steps: [stepId] } }] })).ok).toBe(true);
    const shown = (await use(client, 'read_deck', { tab_id: tab })).data.slides[1];
    expect(shown).toMatchObject({ transition: 'slide', steps: [stepId] });
    const http = await fetch(`${server.url}/api/tabs/${tab}/slides`).then(r => r.json()) as { slides: { transition: string; steps: string[] }[] };
    expect(http.slides[1]).toMatchObject({ transition: 'slide', steps: [stepId] });

    // All or none: a list with a change that fails leaves the deck as it was.
    const bad = await use(client, 'apply_changes', { tab_id: tab, changes: [{ tool: 'add_slide', input: { layout: 'content', title: 'Extra' } }, { tool: 'set_theme', input: { theme: 'neon' } }] });
    expect(bad.ok).toBe(false);
    expect(bad.data.failed_change).toBe(1);
    expect((await use(client, 'read_deck', { tab_id: tab })).data.slides).toHaveLength(3);

    const changed = await use(client, 'apply_changes', { tab_id: tab, changes: [{ tool: 'set_slide', input: { slide: 1, title: 'Kickoff' } }] });
    expect((await use(client, 'read_deck', { tab_id: tab })).data.slides[0].parts[0].text).toBe('Kickoff');
    await use(client, 'undo_change', { run_id: changed.data.run_id });
    expect((await use(client, 'read_deck', { tab_id: tab })).data.slides[0].parts[0].text).toBe('Project kickoff');

    const pptx = (await use(client, 'export_tab', { tab_id: tab, as: 'pptx' })).data;
    expect(pptx.download).toBe(`${server.url}/api/tabs/${tab}/export/pptx`);
    const res = await fetch(pptx.download);
    expect(res.headers.get('content-disposition')).toContain('Kickoff.pptx');
    expect(String.fromCharCode(...new Uint8Array(await res.arrayBuffer()).slice(0, 2))).toBe('PK');
    expect((await use<string>(client, 'export_tab', { tab_id: tab, as: 'docx' })).ok).toBe(false);
    expect((await use<string>(client, 'read_deck', { tab_id: file.id })).ok).toBe(false);

    // A deck as a template: each {{field}} in a slide and in the notes gets its value.
    await use(client, 'apply_changes', { tab_id: tab, changes: [{ tool: 'set_slide', input: { slide: 1, title: 'Kickoff for {{client}}', notes: 'Greet {{contact}}.' } }] });
    const filled = (await use(client, 'fill_template', { template: file.id, name: 'Kickoff {{client}}', data: { client: 'Acme', contact: 'Ada' } })).data;
    const copy = (await use(client, 'read_deck', { tab_id: filled.files[0].tabs[0].id })).data;
    expect(copy.slides[0]).toMatchObject({ notes: 'Greet Ada.' });
    expect(copy.slides[0].parts[0].text).toBe('Kickoff for Acme');
    await client.close();
  });
});

describe('the agent inside TellOffice, asked by another agent', () => {
  it('needs a model, then does the work and gives its summary', async () => {
    const client = await connect(server.url);
    const tab = (await use(client, 'create_file', { format: 'doc' })).data.tabs[0].id;
    const none = await use<string>(client, 'ask_agent', { tab_id: tab, instruction: 'Write a line' });
    expect(none).toEqual({ ok: false, data: 'No model is connected yet. Add one on the Models screen first.' });

    await fetch(`${server.url}/api/providers`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'openai', label: 'Test', model: 'test', apiKey: 'k' }) });
    script = scripted([call('1', 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'Hello from the inside.' }] }), say('Wrote a line.')]);
    const done = await use(client, 'ask_agent', { tab_id: tab, instruction: 'Write a line' });
    expect(done.data).toMatchObject({ status: 'done', summary: 'Wrote a line.', what: 'Write a line' });
    expect(done.data.changed).toHaveLength(1);
    expect((await use<string>(client, 'read_doc', { tab_id: tab, as: 'markdown' })).data).toContain('Hello from the inside.');

    script = scripted([call('1', 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'Slow.' }] }), say('Later.')]);
    const early = await use(client, 'ask_agent', { tab_id: tab, instruction: 'Write one more', wait_seconds: 0 });
    expect(early.data.status).toBe('running');
    let state = early.data;
    for (let i = 0; i < 100 && state.status === 'running'; i++) { await new Promise(r => setTimeout(r, 50)); state = (await use(client, 'get_run', { run_id: early.data.run_id })).data; }
    expect(state).toMatchObject({ status: 'done', summary: 'Later.' });
    await client.close();
  });
});

describe('a server with a password', () => {
  it('lets an agent in with the password or an access key, and holds a key to its limits', async () => {
    const data = mkdtempSync(join(tmpdir(), 'telloffice-mcp-keys-')), s = await startServer({ dataDir: data, port: 0, password: 'the-password' });
    const basic = { authorization: `Basic ${Buffer.from('me:the-password').toString('base64')}` };
    await expect(connect(s.url)).rejects.toThrow();
    await expect(connect(s.url, 'legacy')).rejects.toThrow();
    await expect(connect(s.url, { pin: MODERN }, { authorization: 'Bearer tello_not-a-real-key' })).rejects.toThrow();

    const owner = await connect(s.url, { pin: MODERN }, basic);
    const mine = (await use(owner, 'create_file', { name: 'Mine', format: 'sheet' })).data, other = (await use(owner, 'create_file', { name: 'Other', format: 'sheet' })).data;
    await use(owner, 'write_cells', { tab_id: mine.tabs[0].id, start: 'A1', rows: [[7]] });
    const key = async (body: object) => (await (await fetch(`${s.url}/api/keys`, { method: 'POST', headers: { ...basic, 'content-type': 'application/json' }, body: JSON.stringify(body) })).json() as { key: string }).key;

    for (const mode of [{ pin: MODERN }, 'legacy'] as Mode[]) {
      const reader = await connect(s.url, mode, { authorization: `Bearer ${await key({ name: 'Reader', files: [mine.id] })}` });
      expect((await use<{ files: { id: string }[] }>(reader, 'list_files')).data.files.map(f => f.id)).toEqual([mine.id]);
      expect((await use(reader, 'read_cells', { tab_id: mine.tabs[0].id })).data.rows).toEqual([[7]]);
      expect((await use(reader, 'calculate', { tab_id: mine.tabs[0].id, set: { A1: 2 }, get: ['A1'] })).data).toEqual({ A1: 2 });
      expect((await use<string>(reader, 'write_cells', { tab_id: mine.tabs[0].id, start: 'A1', rows: [[1]] })).data).toContain('can only read');
      expect((await use<string>(reader, 'read_cells', { tab_id: other.tabs[0].id })).data).toContain('cannot open that file');
      expect((await use<string>(reader, 'export_tab', { tab_id: other.tabs[0].id, as: 'xlsx' })).ok).toBe(false);
      expect((await use<string>(reader, 'create_file', { name: 'x' })).ok).toBe(false);
      await reader.close();
    }
    const writer = await connect(s.url, { pin: MODERN }, { authorization: `Bearer ${await key({ name: 'Writer', access: 'write', files: [mine.id] })}` });
    expect((await use(writer, 'write_cells', { tab_id: mine.tabs[0].id, start: 'A2', rows: [[8]] })).ok).toBe(true);
    expect((await use<string>(writer, 'write_cells', { tab_id: other.tabs[0].id, start: 'A2', rows: [[8]] })).ok).toBe(false);
    expect((await use<string>(writer, 'import_file', { file_name: 'x.csv', text: 'a' })).data).toContain('cannot make a file');
    await writer.close(); await owner.close();
    await s.close(); rmSync(data, { recursive: true, force: true });
  });
});

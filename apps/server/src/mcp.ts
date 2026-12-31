// TellOffice as an MCP server: another agent (a coding agent, a chat assistant) opens and edits files here.
// Each tool is a call to the HTTP API of this same server, with the caller's own password or access key. So a tool can do
// exactly what the API lets that caller do, and a write is one run in the Activity list and one undo step.
import { McpServer, createMcpHandler } from '@modelcontextprotocol/server';
import { z } from 'zod';
import type { FileSummary, Run, Tab } from '@telloffice/kernel';
import { KITS } from './formats.ts';
import { VIA } from './runs.ts';
import { publicOrigin } from './hosts.ts';

export interface McpDeps { version: string; /** Send a request to this server's own routes. */ fetch(request: Request): Response | Promise<Response> }

const INSTRUCTIONS = [
  'TellOffice is an office suite with docs and sheets. A file has one or more tabs. Each tab is a doc or a sheet and has its own id: the content tools take a tab id, not a file id.',
  'Each write is one step in the Activity list of the tab. undo_change takes it back with its run_id.',
  'A person can watch and check the work in a browser. Give them the url of the file when you make or change one.',
  'In a sheet, text that starts with = is a formula, and the sheet works it out. Prefer formulas to numbers that you worked out yourself, so the person can change an input later.',
  'In a doc, each part (a heading, a paragraph, a list, a table) has an id that stays the same. Read the doc before you change a part.',
].join('\n');

type Json = Record<string, unknown>;
type Answer = { ok: boolean; status: number; data: unknown; headers: Headers };
const text = (value: unknown, isError = false) => ({ content: [{ type: 'text' as const, text: typeof value === 'string' ? value : JSON.stringify(value) }], ...(isError ? { isError: true } : {}) });
const cell = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const rows = z.array(z.array(cell)).min(1).describe('Rows of values, top to bottom. Each value is written as if a person typed it: "=SUM(B2:B9)" is a formula, "25%" a percentage, "2026-03-01" a date. null leaves a cell as it is, "" empties it.');
const tab = z.string().describe('The id of a tab (it starts with t_). list_files and get_file give the tabs of a file.');
const sheet = z.string().optional().describe('The name or the id of a sheet in the workbook. The default is the first sheet.');
const note = z.string().max(200).optional().describe('A few words on why, for the person who reads the Activity list.');
const reads = { readOnlyHint: true, openWorldHint: false };
const adds = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const changes = { readOnlyHint: false, destructiveHint: true, openWorldHint: false };
/** The most cells one read_cells answer holds, so that the answer fits in what an agent can take in at one time. */
export const MCP_READ_CELLS = 5000;
const names = (format: 'doc' | 'sheet' | 'slides') => KITS[format]!.tools.map(t => t.name).join(', ');

export function createMcp({ version, fetch: send }: McpDeps) {
  const factory = ({ requestInfo }: { requestInfo?: Request }) => {
    const from = requestInfo ? new URL(requestInfo.url) : new URL('http://127.0.0.1');
    const origin = requestInfo ? publicOrigin(requestInfo) : from.origin;
    const auth = requestInfo?.headers.get('authorization');
    const api = async (method: string, path: string, body?: unknown, extra: Record<string, string> = {}): Promise<Answer> => {
      const raw = body instanceof Uint8Array;
      const res = await send(new Request(`${from.protocol}//${from.host}/api${path}`, { method, headers: { [VIA]: 'mcp', ...(auth ? { authorization: auth } : {}), ...(body !== undefined && !raw ? { 'content-type': 'application/json' } : {}), ...extra }, body: body === undefined ? undefined : raw ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body) }));
      const type = res.headers.get('content-type') ?? '';
      return { ok: res.ok, status: res.status, headers: res.headers, data: type.includes('json') ? await res.json() : await res.text() };
    };
    /** Answer a tool with what a route gave, shaped for a model to read. A refusal comes back as an error it can act on. */
    const give = (a: Answer, shape: (data: any) => unknown = d => d) => (a.ok ? text(shape(a.data)) : text((a.data as { error?: string })?.error ?? `The server answered ${a.status}.`, true));
    const q = (o: Record<string, string | number | undefined>) => { const s = new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)])).toString(); return s ? `?${s}` : ''; };
    const id = encodeURIComponent;
    const fileOut = (f: FileSummary) => ({ id: f.id, name: f.name, url: `${origin}/f/${f.id}`, tabs: f.tabs.map((t: Tab) => ({ id: t.id, title: t.title, format: t.format })) });
    const wrote = (d: { run: Run; message?: string; changed?: string[]; start?: string; results?: { message: string }[] }) => ({ done: d.message ?? d.results?.map(r => r.message).join('\n'), ...(d.start ? { start: d.start } : {}), changed: d.changed, run_id: d.run.id });
    const runOut = (r: Run) => ({ run_id: r.id, status: r.status, what: r.instruction, by: r.model, ...(r.activity && r.status === 'running' ? { activity: r.activity } : {}), ...(r.summary ? { summary: r.summary } : {}), ...(r.error ? { error: r.error } : {}), changed: r.changed, decision: r.decision, can_undo: r.canUndo });

    const server = new McpServer({ name: 'telloffice', title: 'TellOffice', version }, { instructions: INSTRUCTIONS });

    // ----- files
    server.registerTool('list_files', { title: 'List files', description: 'Lists the files on this TellOffice server, the newest change first, each with its tabs.', inputSchema: { limit: z.number().int().min(1).max(200).optional().describe('How many files. The default is 50.'), cursor: z.string().optional().describe('The next_cursor of the page before.') }, annotations: reads },
      async ({ limit, cursor }) => { const a = await api('GET', `/files${q({ limit: limit ?? 50, cursor })}`); return give(a, (d: FileSummary[]) => ({ files: d.map(fileOut), ...(a.headers.get('x-next-cursor') ? { next_cursor: a.headers.get('x-next-cursor') } : {}) })); });
    server.registerTool('get_file', { title: 'Get a file', description: 'Gives one file with its tabs and the address to open it in a browser.', inputSchema: { file_id: z.string() }, annotations: reads },
      async ({ file_id }) => give(await api('GET', `/files/${id(file_id)}`), fileOut));
    server.registerTool('create_file', { title: 'Make a file', description: 'Makes a new file with one tab: an empty doc, an empty sheet, an empty deck of slides, or a copy of a template. Answers with the id of the tab to write to.', inputSchema: { name: z.string().max(200).optional(), format: z.enum(['doc', 'sheet', 'slides']).optional().describe('The default is doc. A template decides the format itself.'), template: z.string().optional().describe('The id of a template from list_templates.') }, annotations: adds },
      async input => give(await api('POST', '/files', input), fileOut));
    server.registerTool('rename_file', { title: 'Rename a file', description: 'Gives a file a new name.', inputSchema: { file_id: z.string(), name: z.string().min(1).max(200) }, annotations: { ...changes, idempotentHint: true } },
      async ({ file_id, name }) => give(await api('PATCH', `/files/${id(file_id)}`, { name }), fileOut));
    server.registerTool('add_tab', { title: 'Add a tab', description: 'Adds a doc tab, a sheet tab or a slides tab to a file, so that a report, its numbers and its deck stay together.', inputSchema: { file_id: z.string(), format: z.enum(['doc', 'sheet', 'slides']), title: z.string().max(80).optional() }, annotations: adds },
      async ({ file_id, ...rest }) => give(await api('POST', `/files/${id(file_id)}/tabs`, rest), (d: { file: FileSummary; tab: Tab }) => ({ tab_id: d.tab.id, file: fileOut(d.file) })));
    server.registerTool('list_templates', { title: 'List templates', description: 'Lists the ready-made templates (a budget, an invoice, meeting notes and more) that create_file and fill_template accept.', inputSchema: {}, annotations: reads },
      async () => give(await api('GET', '/templates'), (d: { id: string; format: string; name: string; description: string }[]) => d.map(t => ({ id: t.id, format: t.format, name: t.name, description: t.description }))));
    server.registerTool('import_file', { title: 'Open a file from text or bytes', description: 'Makes a TellOffice file from the content of a file: CSV, Markdown or plain text as text, or an Excel, Word or PowerPoint file as base64. For a large file on disk, send it with HTTP in place of this tool: POST /api/import with the bytes as the body and the header x-file-name.', inputSchema: { file_name: z.string().min(1).max(200).describe('With its ending, for example orders.csv, notes.md, budget.xlsx, letter.docx or deck.pptx.'), text: z.string().optional().describe('The content, for a text file.'), base64: z.string().optional().describe('The content in base64, for an Excel, Word or PowerPoint file.') }, annotations: adds },
      async ({ file_name, text: body, base64 }) => {
        if ((body === undefined) === (base64 === undefined)) return text('Give "text" or "base64", one of them.', true);
        const bytes = body !== undefined ? new TextEncoder().encode(body) : new Uint8Array(Buffer.from(base64!, 'base64'));
        return give(await api('POST', '/import', bytes, { 'x-file-name': encodeURIComponent(file_name) }), (d: FileSummary & { skipped?: number }) => ({ ...fileOut(d), ...(d.skipped !== undefined ? { skipped: d.skipped } : {}) }));
      });
    server.registerTool('export_tab', { title: 'Get a tab as a file', description: 'Gives a tab as Markdown, text or CSV in the answer. For a Word, Excel or PowerPoint file it gives the address to download from, because the bytes do not fit in an answer.', inputSchema: { tab_id: tab, as: z.enum(['md', 'txt', 'csv', 'docx', 'xlsx', 'pptx']).describe('md, txt and docx are for a doc. csv and xlsx are for a sheet. pptx is for a deck of slides.'), sheet: sheet.describe('For csv: the sheet to give. The default is the first sheet.') }, annotations: reads },
      async ({ tab_id, as, sheet: which }) => {
        const path = `/tabs/${id(tab_id)}/export/${as}${q({ sheet: which })}`;
        if (as === 'docx' || as === 'xlsx' || as === 'pptx') {
          // Only to learn that the tab exists, has that format, and is open to the caller.
          const there = await api('GET', `/tabs/${id(tab_id)}/${as === 'xlsx' ? 'sheets' : as === 'pptx' ? 'slides' : 'parts'}`);
          return there.ok ? text({ download: `${origin}/api${path}`, how: 'GET this address. Send the same Authorization header as for this MCP server, if the server needs one.' }) : give(there);
        }
        return give(await api('GET', path));
      });
    server.registerTool('fill_template', { title: 'Fill a template with data', description: 'Makes a file from a template: each {{field}} in the template gets its value from the data. A list of objects makes one file for each object. The template is a file of this server (any doc or sheet with {{fields}} in it) or a ready-made template.', inputSchema: { template: z.string().describe('The id of a file, or the id of a template from list_templates.'), data: z.union([z.record(z.string(), z.unknown()), z.array(z.record(z.string(), z.unknown())).min(1).max(500)]).describe('The values. {{customer.name}} reads data.customer.name.'), name: z.string().max(200).optional().describe('The name of each new file. It can hold fields, for example "Invoice {{number}}".') }, annotations: adds },
      async input => give(await api('POST', '/fill', input), (d: { files: FileSummary[]; missing: string[] }) => ({ files: d.files.map(fileOut), ...(d.missing.length ? { fields_with_no_value: d.missing } : {}) })));

    // ----- sheets
    server.registerTool('list_sheets', { title: 'List the sheets of a workbook', description: 'Gives the sheets of a sheet tab, with how many rows and columns hold something.', inputSchema: { tab_id: tab }, annotations: reads },
      async ({ tab_id }) => give(await api('GET', `/tabs/${id(tab_id)}/sheets`)));
    server.registerTool('read_cells', { title: 'Read cells', description: `Reads the cells of a sheet. With no range it gives all the filled cells. One answer holds ${MCP_READ_CELLS} cells at most: for a larger sheet it gives the first rows and the range to ask for next.`, inputSchema: { tab_id: tab, range: z.string().optional().describe('For example A1:D20, A:C or 2:5. It can name its sheet: Budget!A1:C5.'), sheet, as: z.enum(['values', 'formulas', 'text']).optional().describe('values (the default): what each cell works out to. formulas: the formula of each cell. text: what each cell shows, with its number format.') }, annotations: reads },
      async ({ tab_id, ...rest }) => give(await api('GET', `/tabs/${id(tab_id)}/cells${q(rest)}`), (d: { sheet: { id: string; name: string }; range: string; rows: unknown[][] }) => {
        const wide = d.rows[0]?.length ?? 0, keep = Math.max(1, Math.floor(MCP_READ_CELLS / Math.max(1, wide)));
        if (d.rows.length <= keep) return d;
        // The range is like A1:F9000. The rows that follow start one row below the last one given.
        const m = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(d.range), first = m ? Number(m[2]) : 1;
        return { sheet: d.sheet, range: m ? `${m[1]}${first}:${m[3]}${first + keep - 1}` : d.range, rows: d.rows.slice(0, keep), more: m ? `This is ${keep} of ${d.rows.length} rows. Read the next rows with the range ${m[1]}${first + keep}:${m[3]}${m[4]}.` : `This is ${keep} of ${d.rows.length} rows. Read a smaller range.` };
      }));
    server.registerTool('write_cells', { title: 'Write cells', description: 'Writes a block of values and formulas into a sheet, from one top-left cell. The format of each cell stays.', inputSchema: { tab_id: tab, start: z.string().describe('The top-left cell, for example A1 or Budget!B2.'), rows, sheet, note }, annotations: changes },
      async ({ tab_id, note: title, ...rest }) => give(await api('PUT', `/tabs/${id(tab_id)}/cells`, { ...rest, title }), wrote));
    server.registerTool('append_rows', { title: 'Add rows below a table', description: 'Adds rows below the last row of a table. It finds the table from one of its cells.', inputSchema: { tab_id: tab, rows, table: z.string().optional().describe('One cell of the table, for example A1 or Orders!A1. The default is A1.'), sheet, note }, annotations: adds },
      async ({ tab_id, note: title, ...rest }) => give(await api('POST', `/tabs/${id(tab_id)}/rows`, { ...rest, title }), wrote));
    server.registerTool('clear_cells', { title: 'Empty cells', description: 'Empties a range of a sheet: the contents, the formats, or both.', inputSchema: { tab_id: tab, range: z.string(), sheet, what: z.enum(['contents', 'formats', 'all']).optional().describe('The default is contents.') }, annotations: changes },
      async ({ tab_id, ...rest }) => give(await api('DELETE', `/tabs/${id(tab_id)}/cells${q(rest)}`), wrote));
    server.registerTool('calculate', { title: 'Use a sheet as a calculator', description: 'Works out cells of a sheet for inputs that you give, on a copy. The saved sheet does not change. Use it to ask "what if" of a model that a person keeps in a sheet.', inputSchema: { tab_id: tab, set: z.record(z.string(), cell).optional().describe('The inputs: a cell and its value, for example {"B1": 40, "Prices!B2": "15%"}.'), get: z.array(z.string()).min(1).max(500).describe('The cells or ranges to give back, for example ["B5", "D2:D4"].'), sheet }, annotations: reads },
      async ({ tab_id, ...rest }) => give(await api('POST', `/tabs/${id(tab_id)}/calculate`, rest), (d: { results: Json }) => d.results));

    // ----- docs
    server.registerTool('read_doc', { title: 'Read a doc', description: 'Reads a doc: as its parts, each with the id that the other doc tools take, or as Markdown.', inputSchema: { tab_id: tab, as: z.enum(['parts', 'markdown']).optional().describe('The default is parts.') }, annotations: reads },
      async ({ tab_id, as }) => (as === 'markdown' ? give(await api('GET', `/tabs/${id(tab_id)}/export/md`)) : give(await api('GET', `/tabs/${id(tab_id)}/parts`), (d: { parts: unknown[] }) => d.parts)));
    const part = z.record(z.string(), z.unknown());
    server.registerTool('add_to_doc', { title: 'Add to a doc', description: 'Adds content to a doc, at the end or after a part. Markdown is the short way: headings, paragraphs, lists, tables, quotes and code all become parts.', inputSchema: { tab_id: tab, markdown: z.string().optional().describe('The content as Markdown.'), parts: z.array(part).min(1).max(2000).optional().describe('In place of markdown: parts as JSON, each with "type" and the fields of that type. list_edit_tools shows them under insert_blocks.'), after: z.string().optional().describe('The id of the part that the new content follows, or "start", or "end". The default is "end".'), note }, annotations: adds },
      async ({ tab_id, note: title, ...rest }) => give(await api('POST', `/tabs/${id(tab_id)}/parts`, { ...rest, title }), wrote));
    server.registerTool('replace_part', { title: 'Replace a part of a doc', description: 'Replaces one part of a doc. The part keeps its id and its place.', inputSchema: { tab_id: tab, part_id: z.string().describe('The id of the part, from read_doc.'), markdown: z.string().optional(), part: part.optional().describe('In place of markdown: one part as JSON.'), note }, annotations: changes },
      async ({ tab_id, part_id, note: title, ...rest }) => give(await api('PUT', `/tabs/${id(tab_id)}/parts/${id(part_id)}`, { ...rest, title }), wrote));
    server.registerTool('remove_part', { title: 'Remove a part of a doc', description: 'Removes one part of a doc.', inputSchema: { tab_id: tab, part_id: z.string() }, annotations: changes },
      async ({ tab_id, part_id }) => give(await api('DELETE', `/tabs/${id(tab_id)}/parts/${id(part_id)}`), wrote));

    // ----- slides
    server.registerTool('read_deck', { title: 'Read a deck of slides', description: 'Reads a slides tab: the theme, and each slide with its layout, its parts (each with an id, its job such as title or body, its place and its text), its speaker notes, its transition and its steps. To change a deck, use apply_changes with the edit tools of slides.', inputSchema: { tab_id: tab }, annotations: reads },
      async ({ tab_id }) => give(await api('GET', `/tabs/${id(tab_id)}/slides`)));

    // ----- everything else an editor can do
    server.registerTool('list_edit_tools', { title: 'List the edit tools of a format', description: 'Gives the edit tools that apply_changes accepts for a doc, a sheet or a deck of slides, each with the JSON Schema of its input. Call it before the first apply_changes for that format.', inputSchema: { format: z.enum(['doc', 'sheet', 'slides']) }, annotations: reads },
      async ({ format }) => give(await api('GET', `/tools${q({ format })}`)));
    server.registerTool('apply_changes', { title: 'Make several changes as one step', description: `Makes one or more changes to a tab with the edit tools of its format: charts, number formats, colours, sort, filters, frozen rows, merged cells, tables in a doc, and the rest. The server does all the changes or none, and all of them are one undo step. Edit tools of a sheet: ${names('sheet')}. Edit tools of a doc: ${names('doc')}. Edit tools of a deck of slides: ${names('slides')}; build a deck with one add_slide for each slide, all in one call. list_edit_tools gives the input of each one.`, inputSchema: { tab_id: tab, changes: z.array(z.object({ tool: z.string().describe('The name of an edit tool.'), input: z.record(z.string(), z.unknown()).describe('The input of that tool.') })).min(1).max(200), note }, annotations: changes },
      async ({ tab_id, changes: list, note: title }) => { const a = await api('POST', `/tabs/${id(tab_id)}/changes`, { changes: list, title }); return a.ok ? give(a, wrote) : text({ error: (a.data as Json).error, ...((a.data as Json).at !== undefined ? { failed_change: (a.data as Json).at, note: 'No change was made. Correct that change and send the list again.' } : {}) }, true); });

    // ----- the record of the work, and the agent inside TellOffice
    server.registerTool('list_changes', { title: 'List the changes of a tab', description: 'Gives the Activity list of a tab, the newest first: each change by a program, an agent or the built-in agent, with its run_id.', inputSchema: { tab_id: tab, limit: z.number().int().min(1).max(100).optional().describe('The default is 20.') }, annotations: reads },
      async ({ tab_id, limit }) => give(await api('GET', `/tabs/${id(tab_id)}/runs${q({ limit: limit ?? 20 })}`), (d: Run[]) => d.map(runOut)));
    server.registerTool('undo_change', { title: 'Undo a change', description: 'Takes back one change by its run_id. Changes that came later stay. It works while the answer of the change says can_undo, and for the latest 20 changes of a tab.', inputSchema: { run_id: z.string() }, annotations: changes },
      async ({ run_id }) => give(await api('POST', `/runs/${id(run_id)}/undo`), runOut));
    server.registerTool('ask_agent', { title: 'Give an instruction to the TellOffice agent', description: 'Gives an instruction in plain words to the agent inside TellOffice, which then works in the tab with all its tools. Use it to hand over a whole task ("make a Q1 budget with a chart"). It needs a model connected on the Models screen. If the work is not finished when this tool answers, ask again with get_run.', inputSchema: { tab_id: tab, instruction: z.string().min(1).max(20_000), wait_seconds: z.number().int().min(0).max(50).optional().describe('How long to wait for the end. The default is 40.') }, annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true } },
      async ({ tab_id, instruction, wait_seconds }) => {
        const started = await api('POST', `/tabs/${id(tab_id)}/runs`, { instruction });
        if (!started.ok) return give(started);
        let run = started.data as Run;
        for (const end = Date.now() + (wait_seconds ?? 40) * 1000; run.status === 'running' && Date.now() < end;) {
          await new Promise(r => setTimeout(r, 500));
          const now = await api('GET', `/runs/${id(run.id)}`);
          if (now.ok) run = now.data as Run;
        }
        return text(runOut(run));
      });
    server.registerTool('get_run', { title: 'Get the state of a run', description: 'Gives the state of one change or one run of the agent: running, done, failed or stopped, with its summary.', inputSchema: { run_id: z.string() }, annotations: reads },
      async ({ run_id }) => give(await api('GET', `/runs/${id(run_id)}`), runOut));
    return server;
  };
  // One JSON answer for each request, and no lines in the server's log for a request that the protocol refuses.
  return createMcpHandler(factory, { responseMode: 'json', logger: {} });
}

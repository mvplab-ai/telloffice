// The content of a tab through the HTTP API: cells of a sheet and parts of a doc, read and written by a program.
// A write goes through the same tools as the agent, on the live document, so an open browser shows it and it is one undo step.
import type { Context, Hono } from 'hono';
import { z } from 'zod';
import * as Y from 'yjs';
import type { Tab } from '@telloffice/kernel';
import { describe, findBlock, listBlocks } from '@telloffice/format-doc';
import { markdownBlocks } from '@telloffice/format-doc/text';
import { FErr, bounded, calcFor, cellKey, eachCell, ensureBook, extent, findSheet, getCell, parseCell, parseRange, rangeName, rectCells, regionAround, sheetIds, sheetName, shown, writeInput, type Rect, type Scalar } from '@telloffice/format-sheet';
import { kitFor } from './formats.ts';
import { H, W, getSlides, themeId } from '@telloffice/format-slides';
import type { Store } from './store.ts';
import { VIA, type RunManager, type Step } from './runs.ts';

export interface ContentDeps { store: Store; runs: RunManager; docFor(tabId: string): Y.Doc | null }

/** The most cells one request reads or works out. */
const MAX_READ = 200_000;
const value = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const title = z.string().trim().min(1).max(200).optional();
/** A formula error travels as its code, for example "#DIV/0!". */
const plainValue = (v: Scalar) => (v instanceof FErr ? v.code : v);

export function contentRoutes(api: Hono<any>, { store, runs, docFor }: ContentDeps) {
  type Ctx = Context<any>;
  /** The tab a route names, when it has the format the route is for. Otherwise the answer to send. */
  const tabOf = (c: Ctx, format?: Tab['format']): Tab | Response => {
    const tab = store.getTab(c.req.param('id') ?? '');
    if (!tab) return c.json({ error: 'That tab does not exist.' }, 404);
    if (format && tab.format !== format) return c.json({ error: `That tab is a ${tab.format}, and this route is for a ${format}.` }, 400);
    return tab;
  };
  const by = (c: Ctx) => (c.req.header(VIA) === 'mcp' ? 'MCP' as const : 'API' as const);
  /** Make the changes, and answer with the run that records them. */
  const write = async (c: Ctx, tab: Tab, name: string, steps: Step[], extra: Record<string, unknown> = {}) => {
    const r = await runs.apply(tab.id, name, steps, by(c));
    if (!r.ok) return c.json({ error: r.message, ...(steps.length > 1 ? { at: r.at } : {}) }, 400);
    return c.json({ run: r.run, changed: r.run.changed, message: r.results.map(x => x.message).join('\n'), ...extra });
  };

  // ----- the tools themselves, for a program that wants more than the routes below
  api.get('/tools', c => {
    const format = c.req.query('format') ?? 'doc', kit = kitFor(format as Tab['format']);
    if (!kit) return c.json({ error: 'That format is not built yet.' }, 400);
    return c.json(kit.tools.map(t => { let input: unknown = {}; try { input = z.toJSONSchema(t.schema); } catch { /* a tool with a schema that has no JSON form still has a name and a description */ } return { name: t.name, description: t.description, input }; }));
  });
  api.post('/tabs/:id/changes', async c => {
    const tab = tabOf(c);
    if (tab instanceof Response) return tab;
    const body = z.object({ title, changes: z.array(z.object({ tool: z.string().min(1).max(80), input: z.unknown() })).min(1).max(200) }).parse(await c.req.json());
    const r = await runs.apply(tab.id, body.title ?? `Make ${body.changes.length} change${body.changes.length === 1 ? '' : 's'}`, body.changes.map(x => ({ tool: x.tool, input: x.input ?? {} })), by(c));
    if (!r.ok) return c.json({ error: r.message, at: r.at }, 400);
    return c.json({ run: r.run, changed: r.run.changed, results: r.results.map(x => ({ message: x.message, changed: x.changed })) });
  });

  // ----- sheets
  /** The sheet and the range that a request means. A range can carry its sheet, as in Budget!A1:C5. */
  const place = (doc: Y.Doc, sheet: string | undefined, range: string | undefined): { id: string; range?: string } | string => {
    const bang = range?.lastIndexOf('!') ?? -1;
    const ref = range && bang > 0 ? range.slice(0, bang) : sheet, rest = range && bang > 0 ? range.slice(bang + 1) : range;
    const id = findSheet(doc, ref);
    return id ? { id, range: rest } : `There is no sheet called ${JSON.stringify(ref)}. The sheets are: ${sheetIds(doc).map(s => JSON.stringify(sheetName(doc, s))).join(', ')}.`;
  };
  const badRange = (text: string) => `${JSON.stringify(text)} is not a range. Write it like A1, B2:D10, A:C for whole columns, or 2:5 for whole rows.`;
  /** A range cut down to the part of the sheet that holds something. */
  const filled = (doc: Y.Doc, id: string, asked: Rect): Rect => { const e = extent(doc, id); return { ...asked, r1: Math.min(asked.r1, Math.max(e.rows - 1, asked.r0)), c1: Math.min(asked.c1, Math.max(e.cols - 1, asked.c0)) }; };

  api.get('/tabs/:id/sheets', c => {
    const tab = tabOf(c, 'sheet');
    if (tab instanceof Response) return tab;
    const doc = docFor(tab.id);
    return c.json(doc ? sheetIds(doc).map(id => ({ id, name: sheetName(doc, id), ...extent(doc, id) })) : []);
  });
  api.get('/tabs/:id/cells', c => {
    const tab = tabOf(c, 'sheet');
    if (tab instanceof Response) return tab;
    const doc = docFor(tab.id), how = z.enum(['values', 'formulas', 'text']).parse(c.req.query('as') ?? 'values');
    if (!doc || !sheetIds(doc).length) return c.json({ error: 'That sheet has nothing in it yet.' }, 404);
    const p = place(doc, c.req.query('sheet'), c.req.query('range'));
    if (typeof p === 'string') return c.json({ error: p }, 404);
    const e = extent(doc, p.id);
    const asked = p.range ? parseRange(p.range) : { c0: 0, r0: 0, c1: Math.max(0, e.cols - 1), r1: Math.max(0, e.rows - 1) };
    if (!asked) return c.json({ error: badRange(p.range!) }, 400);
    const rect = filled(doc, p.id, asked);
    if (rectCells(rect) > MAX_READ) return c.json({ error: `That range has ${rectCells(rect)} cells. One request reads ${MAX_READ} at most.` }, 400);
    const calc = calcFor(doc), rows: unknown[][] = [];
    for (let r = rect.r0; r <= rect.r1; r++) {
      const row: unknown[] = [];
      for (let col = rect.c0; col <= rect.c1; col++) {
        const d = getCell(doc, p.id, col, r);
        row.push(how === 'text' ? shown(doc, p.id, col, r, calc) : how === 'formulas' ? d?.f ?? d?.v ?? null : plainValue(calc.value(p.id, col, r)));
      }
      rows.push(row);
    }
    return c.json({ sheet: { id: p.id, name: sheetName(doc, p.id) }, range: rangeName(rect), rows });
  });
  api.put('/tabs/:id/cells', async c => {
    const tab = tabOf(c, 'sheet');
    if (tab instanceof Response) return tab;
    const b = z.object({ sheet: z.string().optional(), start: z.string().min(1).max(200), rows: z.array(z.array(value)).min(1), title }).parse(await c.req.json());
    return write(c, tab, b.title ?? `Write cells from ${b.start}`, [{ tool: 'set_cells', input: { sheet: b.sheet, start: b.start, rows: b.rows } }]);
  });
  api.delete('/tabs/:id/cells', async c => {
    const tab = tabOf(c, 'sheet');
    if (tab instanceof Response) return tab;
    const range = c.req.query('range'), what = z.enum(['contents', 'formats', 'all']).parse(c.req.query('what') ?? 'contents');
    if (!range) return c.json({ error: 'Give the range to empty, for example ?range=A2:D9.' }, 400);
    return write(c, tab, `Empty cells ${range}`, [{ tool: 'clear_cells', input: { sheet: c.req.query('sheet'), range, what } }]);
  });
  // New rows go below the table that `table` is a cell of. With nothing there yet, they start at that cell.
  api.post('/tabs/:id/rows', async c => {
    const tab = tabOf(c, 'sheet');
    if (tab instanceof Response) return tab;
    const b = z.object({ sheet: z.string().optional(), table: z.string().min(1).max(200).default('A1'), rows: z.array(z.array(value)).min(1), title }).parse(await c.req.json());
    const doc = docFor(tab.id) ?? new Y.Doc();
    if (!sheetIds(doc).length) doc.transact(() => ensureBook(doc));
    const p = place(doc, b.sheet, b.table);
    if (typeof p === 'string') return c.json({ error: p }, 404);
    const at = parseCell(p.range ?? '');
    if (!at) return c.json({ error: `${JSON.stringify(b.table)} is not a cell. Give one cell of the table, like A1.` }, 400);
    const box = regionAround(doc, p.id, at);
    let any = false;
    eachCell(doc, p.id, box, d => { if (d.v !== undefined || d.f) any = true; });
    const start = any ? cellKey(box.c0, box.r1 + 1) : cellKey(at.c, at.r);
    return write(c, tab, b.title ?? `Add ${b.rows.length} row${b.rows.length === 1 ? '' : 's'} at ${start}`, [{ tool: 'set_cells', input: { sheet: p.id, start, rows: b.rows } }], { start });
  });
  // Works on a copy: the inputs are written there, the results are read there, and the saved sheet stays as it was.
  api.post('/tabs/:id/calculate', async c => {
    const tab = tabOf(c, 'sheet');
    if (tab instanceof Response) return tab;
    const b = z.object({ sheet: z.string().optional(), set: z.record(z.string().max(200), value).default({}), get: z.array(z.string().min(1).max(200)).min(1).max(500) }).parse(await c.req.json());
    const live = docFor(tab.id), copy = new Y.Doc();
    if (live) Y.applyUpdate(copy, Y.encodeStateAsUpdate(live));
    copy.transact(() => ensureBook(copy));
    for (const [ref, v] of Object.entries(b.set)) {
      const p = place(copy, b.sheet, ref);
      if (typeof p === 'string') return c.json({ error: p }, 404);
      const at = parseCell(p.range ?? '');
      if (!at) return c.json({ error: `${JSON.stringify(ref)} is not a cell. Each input is one cell, like B2 or Prices!B2.` }, 400);
      copy.transact(() => writeInput(copy, p.id, at.c, at.r, v));
    }
    const calc = calcFor(copy), results: Record<string, unknown> = {};
    let cells = 0;
    for (const ref of b.get) {
      const p = place(copy, b.sheet, ref);
      if (typeof p === 'string') return c.json({ error: p }, 404);
      const asked = parseRange(p.range ?? '');
      if (!asked) return c.json({ error: badRange(ref) }, 400);
      const rect = filled(copy, p.id, bounded(copy, p.id, asked));
      if ((cells += rectCells(rect)) > MAX_READ) return c.json({ error: `That is more than ${MAX_READ} cells in one request.` }, 400);
      if (parseCell(p.range ?? '')) { results[ref] = plainValue(calc.value(p.id, rect.c0, rect.r0)); continue; }
      const rows: unknown[][] = [];
      for (let r = rect.r0; r <= rect.r1; r++) { const row: unknown[] = []; for (let col = rect.c0; col <= rect.c1; col++) row.push(plainValue(calc.value(p.id, col, r))); rows.push(row); }
      results[ref] = rows;
    }
    copy.destroy();
    return c.json({ results });
  });

  // ----- slides. A deck is read here; it is written with the edit tools of the format, through /changes.
  api.get('/tabs/:id/slides', c => {
    const tab = tabOf(c, 'slides');
    if (tab instanceof Response) return tab;
    const doc = docFor(tab.id);
    return c.json({ theme: doc ? themeId(doc) : 'plain', width: W, height: H, slides: doc ? getSlides(doc).map((s, i) => ({ number: i + 1, id: s.id, layout: s.layout, background: s.background, notes: s.notes, transition: s.transition, steps: s.steps, parts: s.parts.filter(p => p.role !== 'deco') })) : [] });
  });

  // ----- docs
  const part = z.record(z.string(), z.unknown());
  /** The parts a request gives: written out as JSON, or as Markdown that is read into parts. */
  const given = (b: { parts?: Record<string, unknown>[]; part?: Record<string, unknown>; markdown?: string }): unknown[] | string => {
    const list = b.parts ?? (b.part ? [b.part] : b.markdown !== undefined ? markdownBlocks(b.markdown) : []);
    return list.length ? list : 'Give "parts", or "markdown" with some text in it.';
  };
  api.get('/tabs/:id/parts', c => {
    const tab = tabOf(c, 'doc');
    if (tab instanceof Response) return tab;
    const doc = docFor(tab.id);
    return c.json({ parts: doc ? listBlocks(doc) : [] });
  });
  api.get('/tabs/:id/parts/:part', c => {
    const tab = tabOf(c, 'doc');
    if (tab instanceof Response) return tab;
    const doc = docFor(tab.id), hit = doc && findBlock(doc, c.req.param('part'));
    return hit ? c.json(describe(hit.node)) : c.json({ error: 'That part does not exist.' }, 404);
  });
  api.post('/tabs/:id/parts', async c => {
    const tab = tabOf(c, 'doc');
    if (tab instanceof Response) return tab;
    const b = z.object({ after: z.string().min(1).max(80).default('end'), parts: z.array(part).min(1).max(2000).optional(), markdown: z.string().max(2_000_000).optional(), title }).parse(await c.req.json());
    const blocks = given(b);
    if (typeof blocks === 'string') return c.json({ error: blocks }, 400);
    return write(c, tab, b.title ?? `Add ${blocks.length} part${blocks.length === 1 ? '' : 's'}`, [{ tool: 'insert_blocks', input: { after: b.after, blocks } }]);
  });
  // Markdown that reads as several parts replaces the one part with all of them, in its place.
  api.put('/tabs/:id/parts/:part', async c => {
    const tab = tabOf(c, 'doc');
    if (tab instanceof Response) return tab;
    const id = c.req.param('part'), b = z.object({ part: part.optional(), markdown: z.string().max(2_000_000).optional(), title }).parse(await c.req.json());
    const blocks = given(b);
    if (typeof blocks === 'string') return c.json({ error: 'Give "part", or "markdown" with some text in it.' }, 400);
    return write(c, tab, b.title ?? `Replace part ${id}`, [{ tool: 'replace_block', input: { id, block: blocks[0] } }, ...(blocks.length > 1 ? [{ tool: 'insert_blocks', input: { after: id, blocks: blocks.slice(1) } }] : [])]);
  });
  api.delete('/tabs/:id/parts/:part', async c => {
    const tab = tabOf(c, 'doc');
    if (tab instanceof Response) return tab;
    const id = c.req.param('part'), doc = docFor(tab.id);
    if (!doc || !findBlock(doc, id)) return c.json({ error: 'That part does not exist.' }, 404);
    return write(c, tab, `Remove part ${id}`, [{ tool: 'delete_blocks', input: { ids: [id] } }]);
  });
}

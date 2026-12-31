// Columns for a stretch of a doc. One doc uses one count. Each top-level block may store cols="2"|"3" and colLine="on". Absent means one column.
import * as Y from 'yjs';
import { z } from 'zod';
import { fail, type FormatTool, type ToolResult } from '@telloffice/kernel/kit';
import { findBlock, topLevel } from './model.ts';

export const COL_GAP = 0.5;
export const COL_ORIGIN = 'telloffice-columns';
export type ColCount = 1 | 2 | 3;
export interface Cols { count: ColCount; line: boolean }
const known = (v: unknown): ColCount | null => (v === '2' || v === 2 ? 2 : v === '3' || v === 3 ? 3 : v === '1' || v === 1 || v === null || v === undefined || v === '' ? 1 : null);
export const colCount = (node: Y.XmlElement): ColCount => known(node.getAttribute('cols')) ?? 1;
export const colLine = (node: Y.XmlElement) => colCount(node) > 1 && node.getAttribute('colLine') === 'on';
export const readCols = (node: Y.XmlElement): Cols => ({ count: colCount(node), line: colLine(node) });
export const colsProblem = (count: unknown, line?: unknown) => (known(count) === null ? 'Use 1, 2 or 3 columns.' : line !== undefined && line !== true && line !== false ? 'The line between columns is on or off.' : null);
export function docCols(doc: Y.Doc): Cols { for (const n of topLevel(doc)) { const c = readCols(n); if (c.count > 1) return c; } return { count: 1, line: false }; }
export function colsClash(doc: Y.Doc, ids: string[], count: ColCount, line: boolean): string | null {
  if (count === 1) return null; const idset = new Set(ids); let seen: Cols | null = null;
  for (const n of topLevel(doc)) { const c = idset.has(String(n.getAttribute('id') ?? '')) ? { count, line } : readCols(n); if (c.count <= 1) continue; if (!seen) seen = c; else if (seen.count !== c.count || seen.line !== c.line) { const have = docCols(doc); return `This doc already uses ${have.count} columns${have.line ? ' with a line between' : ''}. Keep that setting, or return those blocks to one column first.`; } }
  return null;
}
export function unifyCols(nodes: Y.XmlElement[]) { const first = nodes.find(n => colCount(n) > 1); if (!first) return; const c = readCols(first); for (const n of nodes) if (colCount(n) > 1) { n.setAttribute('cols', String(c.count)); if (c.line) n.setAttribute('colLine', 'on'); else n.removeAttribute('colLine'); } }
export function putCols(doc: Y.Doc, ids: string[], count: ColCount, line = false, origin?: unknown): string[] {
  const changed: string[] = [];
  const write = () => {
    for (const id of ids) {
      const hit = findBlock(doc, id); if (!hit) continue;
      if (count === 1) { hit.node.removeAttribute('cols'); hit.node.removeAttribute('colLine'); }
      else { hit.node.setAttribute('cols', String(count)); if (line) hit.node.setAttribute('colLine', 'on'); else hit.node.removeAttribute('colLine'); }
      changed.push(id);
    }
  };
  if (origin !== undefined) doc.transact(write, origin); else write();
  return changed;
}
export interface ColRun { count: ColCount; line: boolean; ids: string[] }
export function colRuns(doc: Y.Doc): ColRun[] {
  const runs: ColRun[] = [], want = docCols(doc);
  for (const n of topLevel(doc)) { const id = String(n.getAttribute('id') ?? ''), raw = readCols(n), c = raw.count > 1 ? want : raw, last = runs[runs.length - 1]; if (last && last.count === c.count && last.line === c.line) last.ids.push(id); else runs.push({ count: c.count, line: c.line, ids: [id] }); }
  return runs;
}
export const COL_HTML_CSS = `.colset{column-gap:${COL_GAP}in;column-fill:balance}.colset[data-cols="2"]{column-count:2}.colset[data-cols="3"]{column-count:3}.colset[data-col-line="on"]{column-rule:1px solid #bbb}`;
const htmlCols = (el: HTMLElement) => { const v = el.getAttribute('data-cols') ?? el.querySelector('[data-cols]')?.getAttribute('data-cols'); return v === '2' || v === '3' ? v : null; };
const htmlLine = (el: HTMLElement) => (el.getAttribute('data-col-line') ?? el.querySelector('[data-col-line]')?.getAttribute('data-col-line')) === 'on';
/** Wrap consecutive blocks that share a known column count. Ordinary pasted HTML has no data-cols, so it stays one column. */
export function wrapColHtml(root: ParentNode): void {
  for (const wrap of [...root.querySelectorAll(':scope > .colset')]) { while (wrap.firstChild) root.insertBefore(wrap.firstChild, wrap); wrap.remove(); }
  const first = [...root.querySelectorAll('[data-cols]')].find(el => htmlCols(el as HTMLElement)); if (first) { const cols = htmlCols(first as HTMLElement)!, line = htmlLine(first as HTMLElement); for (const el of root.querySelectorAll('[data-cols]')) { (el as HTMLElement).dataset.cols = cols; if (line) (el as HTMLElement).dataset.colLine = 'on'; else delete (el as HTMLElement).dataset.colLine; } }
  let el = root.firstElementChild as HTMLElement | null;
  while (el) { const cols = htmlCols(el); if (!cols) { el = el.nextElementSibling as HTMLElement | null; continue; } const line = htmlLine(el), wrap = (root.ownerDocument ?? document).createElement('div'); wrap.className = 'colset'; wrap.dataset.cols = cols; if (line) wrap.dataset.colLine = 'on'; root.insertBefore(wrap, el); while (el && htmlCols(el) === cols && htmlLine(el) === line) { const next = el.nextElementSibling as HTMLElement | null; wrap.appendChild(el); el = next; } }
}

const show = (doc: Y.Doc) => { const runs = colRuns(doc).filter(r => r.count > 1); return runs.length ? runs.map(r => `${r.ids.join(', ')}: ${r.count} columns${r.line ? ', line between' : ''}`).join('\n') : 'The document is one column.'; };
export const readColumnsTool: FormatTool<Record<string, never>> & { readOnly: true } = { name: 'read_columns', label: 'Reading columns', readOnly: true, description: 'Return the column stretches of this doc. A stretch is a run of blocks with 2 or 3 columns, with or without a line between. A doc with no setting is one column.', schema: z.object({}), run: doc => ({ ok: true, message: show(doc), changed: [] }) };
interface SetColsInput { ids: string[]; count: number; line?: boolean }
export const setColumnsTool: FormatTool<SetColsInput> = {
  name: 'set_columns', label: 'Changing columns',
  description: 'Set 1, 2 or 3 columns on the named blocks. A doc uses one column count and one line setting. Count 1 returns those blocks to one column. Give line true to draw a line between columns. The gap is 0.5 inch. Headings, paragraphs, lists, tables and pictures in the stretch keep their text.',
  schema: z.object({ ids: z.array(z.string()).min(1).describe('Ids of the blocks to change, or ["all"] for the whole document'), count: z.number().int().describe('1, 2 or 3'), line: z.boolean().optional().describe('true draws a line between columns. Leave out or false for no line') }),
  run(doc, input): ToolResult {
    const problem = colsProblem(input.count, input.line); if (problem) return fail(problem);
    const count = known(input.count)!;
    const everything = input.ids.length === 1 && input.ids[0]!.toLowerCase() === 'all';
    const ids = (everything ? topLevel(doc).map(n => String(n.getAttribute('id'))) : input.ids).filter(id => findBlock(doc, id));
    if (!ids.length) return fail('None of those ids exist.');
    const clash = colsClash(doc, ids, count, !!input.line && count > 1); if (clash) return fail(clash);
    const changed = putCols(doc, ids, count, !!input.line && count > 1);
    return { ok: true, message: count === 1 ? `Returned ${changed.length} block(s) to one column` : `Set ${changed.length} block(s) to ${count} columns${input.line ? ' with a line between' : ''}`, changed };
  },
};

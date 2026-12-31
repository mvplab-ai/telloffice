// The workbook as it is stored and shared live: sheets in order, each with its cells, column widths and row heights.
// Everything that changes a sheet goes through here, so the agent's tools and a person's hands do exactly the same thing.
import * as Y from 'yjs';
import type { CellData, CellStyle, Prim, Scalar } from './types.ts';
import { MAX_COLS, MAX_ROWS, cellKey, parseCell, type Pos, type Rect } from './ref.ts';
import { display, parseInput } from './format.ts';
import { Calc, adjustFormula, moveIndex, renameSheetRefs, shiftFormula } from './formula.ts';
import { copyExtras, hiddenRows, mergesOf, putMerge, renameExtras, shiftExtras, touches, unmergeCells } from './extras.ts';
import { copyCharts, holdChartPlaces, putChartPlaces, shiftCharts } from './charts.ts';

export const ROOT = 'book';
export const DEF_W = 100, DEF_H = 24, MIN_W = 28, MAX_W = 600, MIN_H = 16, MAX_H = 400;
type YSheet = Y.Map<any>;

export const bookOf = (doc: Y.Doc): Y.Map<any> => doc.getMap(ROOT);
const orderOf = (doc: Y.Doc) => bookOf(doc).get('order') as Y.Array<string> | undefined;
const sheetsOf = (doc: Y.Doc) => bookOf(doc).get('sheets') as Y.Map<YSheet> | undefined;
const newSheetId = () => `s_${Math.random().toString(36).slice(2, 8).padEnd(6, '0')}`;

/** Make sure the workbook has its parts and at least one sheet. Call inside a transaction. */
export function ensureBook(doc: Y.Doc): void {
  const b = bookOf(doc);
  if (!(b.get('order') instanceof Y.Array)) b.set('order', new Y.Array<string>());
  if (!(b.get('sheets') instanceof Y.Map)) b.set('sheets', new Y.Map());
  if (sheetIds(doc).length === 0) addSheet(doc);
}
export const hasBook = (doc: Y.Doc): boolean => sheetIds(doc).length > 0;
export function sheetIds(doc: Y.Doc): string[] { const s = sheetsOf(doc); return s ? (orderOf(doc)?.toArray() ?? []).filter(id => s.has(id)) : []; }
const sheet = (doc: Y.Doc, id: string): YSheet => { const s = sheetsOf(doc)?.get(id); if (!s) throw new Error(`There is no sheet with the id ${id}.`); return s; };
export const sheetName = (doc: Y.Doc, id: string): string => String(sheetsOf(doc)?.get(id)?.get('name') ?? '');
export const cellsOf = (doc: Y.Doc, id: string): Y.Map<CellData> => sheet(doc, id).get('cells');
const sizes = (doc: Y.Doc, id: string, axis: 'row' | 'col'): Y.Map<number> => sheet(doc, id).get(axis === 'row' ? 'rows' : 'cols');

/** A sheet by its id or its name. With nothing given, the first sheet. */
export function findSheet(doc: Y.Doc, ref?: string | null): string | null {
  const ids = sheetIds(doc);
  if (ref === undefined || ref === null || ref.trim() === '') return ids[0] ?? null;
  if (ids.includes(ref)) return ref;
  const want = ref.trim().replace(/^'(.*)'$/, '$1').toLowerCase();
  return ids.find(id => sheetName(doc, id).toLowerCase() === want) ?? null;
}
/** A sheet name that is allowed and not taken: no characters that would break a reference, at most 60 long. */
export function freeName(doc: Y.Doc, want: string | undefined, except?: string): string {
  const taken = new Set(sheetIds(doc).filter(id => id !== except).map(id => sheetName(doc, id).toLowerCase()));
  const base = (want ?? '').replace(/[[\]:*?/\\'!]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (base && !taken.has(base.toLowerCase())) return base;
  for (let n = base ? 2 : 1; ; n++) { const name = base ? `${base} ${n}` : `Sheet ${n}`; if (!taken.has(name.toLowerCase())) return name; }
}
export function addSheet(doc: Y.Doc, name?: string, index?: number): string {
  const id = newSheetId(), s = new Y.Map<any>();
  s.set('name', freeName(doc, name));
  s.set('cells', new Y.Map()); s.set('cols', new Y.Map()); s.set('rows', new Y.Map());
  sheetsOf(doc)!.set(id, s);
  const order = orderOf(doc)!;
  order.insert(Math.max(0, Math.min(index ?? order.length, order.length)), [id]);
  return id;
}
export function renameSheet(doc: Y.Doc, id: string, name: string): string {
  const old = sheetName(doc, id), next = freeName(doc, name, id);
  if (next === old) return old;
  sheet(doc, id).set('name', next);
  // Formulas name other sheets by name, so they follow the rename.
  for (const sid of sheetIds(doc)) { const m = cellsOf(doc, sid); m.forEach((d, k) => { if (d.f?.includes('!')) { const f = renameSheetRefs(d.f, old, next); if (f !== d.f) m.set(k, { ...d, f }); } }); }
  renameExtras(doc, old, next);
  return next;
}
export function deleteSheet(doc: Y.Doc, id: string): void {
  const order = orderOf(doc)!, at = order.toArray().indexOf(id);
  if (at >= 0) order.delete(at, 1);
  sheetsOf(doc)!.delete(id);
}
export function moveSheet(doc: Y.Doc, id: string, index: number): void {
  const order = orderOf(doc)!, at = order.toArray().indexOf(id);
  if (at < 0) return;
  const to = Math.max(0, Math.min(index, order.length - 1));
  if (to === at) return;
  order.delete(at, 1); order.insert(to, [id]);
}
export function copySheet(doc: Y.Doc, id: string, name?: string): string {
  const copy = addSheet(doc, name ?? `${sheetName(doc, id)} copy`, sheetIds(doc).indexOf(id) + 1);
  cellsOf(doc, id).forEach((d, k) => cellsOf(doc, copy).set(k, d));
  for (const axis of ['row', 'col'] as const) sizes(doc, id, axis).forEach((v, k) => sizes(doc, copy, axis).set(k, v));
  copyExtras(doc, id, copy);
  copyCharts(doc, id, copy);
  return copy;
}

// ---------- cells

const tidyStyle = (s: CellStyle | undefined): CellStyle | undefined => {
  if (!s) return undefined;
  const out = Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined && v !== null && v !== false && v !== ''));
  return Object.keys(out).length ? (out as CellStyle) : undefined;
};
export const getCell = (doc: Y.Doc, id: string, c: number, r: number): CellData | undefined => cellsOf(doc, id).get(cellKey(c, r));
/** Store a cell. Nothing worth keeping removes it. An unchanged cell is not written again, to keep the shared history small. */
export function putCell(doc: Y.Doc, id: string, c: number, r: number, d: CellData | null | undefined): void {
  const m = cellsOf(doc, id), k = cellKey(c, r), clean: CellData = {};
  if (d?.f) clean.f = d.f; else if (d?.v !== undefined && d.v !== '') clean.v = d.v;
  const s = tidyStyle(d?.s);
  if (s) clean.s = s;
  const old = m.get(k);
  if (!Object.keys(clean).length) { if (old) m.delete(k); return; }
  if (!old || JSON.stringify(old) !== JSON.stringify(clean)) m.set(k, clean);
}
/** Put a value in a cell the way typing it would: "=..." is a formula, "12%" a percentage, "2026-03-01" a date. Formatting is kept. */
export function writeInput(doc: Y.Doc, id: string, c: number, r: number, raw: Prim | null): void {
  const old = getCell(doc, id, c, r);
  if (raw === null || raw === '') { putCell(doc, id, c, r, { s: old?.s }); return; }
  if (typeof raw !== 'string') { putCell(doc, id, c, r, { v: raw, s: old?.s }); return; }
  if (old?.s?.format?.kind === 'text' && !raw.startsWith('=')) { putCell(doc, id, c, r, { v: raw, s: old.s }); return; }
  const p = parseInput(raw);
  putCell(doc, id, c, r, { v: p.v, f: p.f, s: p.format && !old?.s?.format ? { ...old?.s, format: p.format } : old?.s });
}

/** How far the cells with something in them reach. With `styled`, formatted empty cells count too. */
export function extent(doc: Y.Doc, id: string, styled = false): { rows: number; cols: number } {
  let rows = 0, cols = 0;
  cellsOf(doc, id).forEach((d, k) => {
    if (!styled && d.v === undefined && d.f === undefined) return;
    const p = parseCell(k);
    if (p) { if (p.r >= rows) rows = p.r + 1; if (p.c >= cols) cols = p.c + 1; }
  });
  return { rows, cols };
}
/** A range cut down to real cells: open ends stop at the filled part of the sheet, or at `minRows` by `minCols` if that is further. */
export function bounded(doc: Y.Doc, id: string, rect: Rect, minRows = 1, minCols = 1): Rect {
  if (rect.r1 !== Infinity && rect.c1 !== Infinity) return rect;
  const e = extent(doc, id, true);
  return { ...rect, r1: rect.r1 === Infinity ? Math.max(e.rows, minRows, rect.r0 + 1) - 1 : rect.r1, c1: rect.c1 === Infinity ? Math.max(e.cols, minCols, rect.c0 + 1) - 1 : rect.c1 };
}
/** Visit the stored cells inside a range. Cheap even for a whole column, because it walks what exists rather than every address. */
export function eachCell(doc: Y.Doc, id: string, rect: Rect, fn: (d: CellData, c: number, r: number) => void): void {
  const m = cellsOf(doc, id), area = (rect.c1 - rect.c0 + 1) * (rect.r1 - rect.r0 + 1);
  if (area <= m.size) { for (let r = rect.r0; r <= rect.r1; r++) for (let c = rect.c0; c <= rect.c1; c++) { const d = m.get(cellKey(c, r)); if (d) fn(d, c, r); } return; }
  const hits: [CellData, number, number][] = [];
  m.forEach((d, k) => { const p = parseCell(k); if (p && p.c >= rect.c0 && p.c <= rect.c1 && p.r >= rect.r0 && p.r <= rect.r1) hits.push([d, p.c, p.r]); });
  hits.sort((a, b) => a[2] - b[2] || a[1] - b[1]);
  for (const [d, c, r] of hits) fn(d, c, r);
}

export type StylePatch = { [K in keyof CellStyle]?: CellStyle[K] | null };
/** Change how a block of cells looks. A field left out is untouched; null or false takes that formatting away. The range must be bounded. */
export function styleRange(doc: Y.Doc, id: string, rect: Rect, patch: StylePatch): void {
  for (let r = rect.r0; r <= rect.r1; r++) for (let c = rect.c0; c <= rect.c1; c++) {
    const old = getCell(doc, id, c, r);
    putCell(doc, id, c, r, { ...old, s: { ...old?.s, ...patch } as CellStyle });
  }
}
export type BorderMode = 'all' | 'outer' | 'top' | 'bottom' | 'left' | 'right' | 'none';
export function borderRange(doc: Y.Doc, id: string, rect: Rect, mode: BorderMode): void {
  for (let r = rect.r0; r <= rect.r1; r++) for (let c = rect.c0; c <= rect.c1; c++) {
    const old = getCell(doc, id, c, r), had = new Set(mode === 'none' || mode === 'all' ? [] : [...(old?.s?.border ?? '')]);
    const edge = { t: r === rect.r0, b: r === rect.r1, l: c === rect.c0, r: c === rect.c1 };
    if (mode === 'all') for (const k of 'tblr') had.add(k);
    if (mode === 'outer') for (const k of 'tblr') if (edge[k as 't']) had.add(k);
    if (mode === 'top' && edge.t) had.add('t');
    if (mode === 'bottom' && edge.b) had.add('b');
    if (mode === 'left' && edge.l) had.add('l');
    if (mode === 'right' && edge.r) had.add('r');
    putCell(doc, id, c, r, { ...old, s: { ...old?.s, border: [...'tblr'].filter(k => had.has(k)).join('') } });
  }
}
/** Empty a block of cells. Clearing the formatting also splits the merged cells in it, as in other spreadsheets. Returns how many cells or merged cells it changed. */
export function clearRange(doc: Y.Doc, id: string, rect: Rect, what: 'contents' | 'formats' | 'all' = 'contents'): number {
  const hits: [CellData, number, number][] = [];
  eachCell(doc, id, rect, (d, c, r) => hits.push([d, c, r]));
  for (const [d, c, r] of hits) putCell(doc, id, c, r, what === 'all' ? null : what === 'contents' ? { s: d.s } : { v: d.v, f: d.f });
  return hits.length + (what === 'contents' ? 0 : unmergeCells(doc, id, rect));
}

// ---------- rows and columns

/** Insert `n` blank rows or columns before `at` (n > 0), or delete `-n` of them starting at `at` (n < 0). Formulas everywhere follow. */
export function shiftLines(doc: Y.Doc, id: string, axis: 'row' | 'col', at: number, n: number): void {
  if (!n) return;
  shiftCharts(doc, id, axis, at, n); // first, while the lines still have the sizes the charts sit on
  const target = sheetName(doc, id);
  for (const sid of sheetIds(doc)) {
    const m = cellsOf(doc, sid), own = sheetName(doc, sid), gone: string[] = [], put: [string, CellData][] = [];
    m.forEach((d, k) => {
      let next = d, key = k;
      if (d.f) { const f = adjustFormula(d.f, own, target, axis, at, n); if (f !== d.f) next = { ...d, f }; }
      if (sid === id) {
        const p = parseCell(k);
        if (!p) return;
        const to = moveIndex(axis === 'row' ? p.r : p.c, at, n);
        if (to === null || to >= (axis === 'row' ? MAX_ROWS : MAX_COLS)) { gone.push(k); return; }
        key = axis === 'row' ? cellKey(p.c, to) : cellKey(to, p.r);
        if (key !== k) gone.push(k);
      }
      if (key !== k || next !== d) put.push([key, next]);
    });
    for (const k of gone) m.delete(k);
    for (const [k, d] of put) m.set(k, d);
  }
  const s = sizes(doc, id, axis), moved: [string, number][] = [], old: string[] = [];
  s.forEach((v, k) => { const to = moveIndex(Number(k), at, n); if (to === Number(k)) return; old.push(k); if (to !== null) moved.push([String(to), v]); });
  for (const k of old) s.delete(k);
  for (const [k, v] of moved) s.set(k, v);
  shiftExtras(doc, id, axis, at, n);
}

export const colWidth = (doc: Y.Doc, id: string, c: number): number => sizes(doc, id, 'col').get(String(c)) ?? DEF_W;
export const rowHeight = (doc: Y.Doc, id: string, r: number): number => sizes(doc, id, 'row').get(String(r)) ?? DEF_H;
/** Set a column width or row height in pixels. Null goes back to the usual size. Charts stay on their anchor cells. */
export function setSize(doc: Y.Doc, id: string, axis: 'row' | 'col', index: number, px: number | null): void {
  doc.transact(() => {
    const s = sizes(doc, id, axis), k = String(index);
    const v = px === null ? null : Math.round(Math.max(axis === 'col' ? MIN_W : MIN_H, Math.min(axis === 'col' ? MAX_W : MAX_H, px)));
    const held = holdChartPlaces(doc, id);
    if (v === null || v === (axis === 'col' ? DEF_W : DEF_H)) { if (s.has(k)) s.delete(k); } else if (s.get(k) !== v) s.set(k, v);
    putChartPlaces(doc, id, held);
  });
}
export function customSizes(doc: Y.Doc, id: string, axis: 'row' | 'col'): [number, number][] { const out: [number, number][] = []; sizes(doc, id, axis).forEach((v, k) => out.push([Number(k), v])); return out; }

/** A rough width in pixels for text in a cell. Close enough to size columns without a browser to measure in. */
export function textWidth(text: string, s?: CellStyle): number {
  const size = (s?.size ?? 10) / 10;
  let w = 0;
  for (const ch of text) w += /[il.,:;'|!\s]/.test(ch) ? 3.6 : /[MW@%]/.test(ch) ? 10.5 : /[A-Z0-9$€£]/.test(ch) ? 7.9 : 6.7;
  return w * size * (s?.bold ? 1.06 : 1);
}
/** The width that fits a column's content. */
export function fitWidth(doc: Y.Doc, id: string, c: number, calc: Calc): number {
  let w = 0;
  eachCell(doc, id, { c0: c, c1: c, r0: 0, r1: MAX_ROWS }, (d, _, r) => {
    const text = display(calc.value(id, c, r), d.s?.format);
    w = Math.max(w, d.s?.wrap ? Math.min(textWidth(text, d.s), 240) : Math.max(...text.split('\n').map(t => textWidth(t, d.s))));
  });
  return w ? Math.round(Math.max(48, Math.min(420, w + 22))) : DEF_W;
}
/** The height a row needs for its font sizes and wrapped text. */
export function fitHeight(doc: Y.Doc, id: string, r: number, calc: Calc): number {
  let h = DEF_H;
  eachCell(doc, id, { r0: r, r1: r, c0: 0, c1: MAX_COLS }, (d, c) => {
    const line = Math.round((d.s?.size ?? 10) * 1.9) + 5, text = display(calc.value(id, c, r), d.s?.format);
    const lines = d.s?.wrap ? text.split('\n').reduce((n, t) => n + Math.max(1, Math.ceil(textWidth(t, d.s) / Math.max(20, colWidth(doc, id, c) - 14))), 0) : text.split('\n').length;
    h = Math.max(h, 5 + lines * (line - 5));
  });
  return Math.min(MAX_H, h);
}

// ---------- sorting and copying

/** Sort the rows of a range by one or more of its columns. Blank cells always go last. Uses values worked out before the sort. */
export function sortRange(doc: Y.Doc, id: string, rect: Rect, keys: { c: number; desc?: boolean }[], calc: Calc): void {
  const blank = (v: Scalar) => v === null || v === '';
  const rank = (v: Scalar) => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : typeof v === 'boolean' ? 2 : 3);
  const rows = [];
  for (let r = rect.r0; r <= rect.r1; r++) {
    const cells: (CellData | undefined)[] = [];
    for (let c = rect.c0; c <= rect.c1; c++) cells.push(getCell(doc, id, c, r));
    rows.push({ r, cells, keys: keys.map(k => calc.value(id, k.c, r)) });
  }
  rows.sort((a, b) => {
    for (let i = 0; i < keys.length; i++) {
      const x = a.keys[i]!, y = b.keys[i]!;
      if (blank(x) || blank(y)) { if (blank(x) !== blank(y)) return blank(x) ? 1 : -1; continue; }
      let d = rank(x) - rank(y);
      if (!d) d = typeof x === 'string' ? x.toLowerCase().localeCompare((y as string).toLowerCase(), 'en', { numeric: true }) : Number(x) - Number(y);
      if (d) return keys[i]!.desc ? -d : d;
    }
    return a.r - b.r;
  });
  rows.forEach((row, i) => {
    const to = rect.r0 + i;
    row.cells.forEach((d, j) => putCell(doc, id, rect.c0 + j, to, d?.f && to !== row.r ? { ...d, f: shiftFormula(d.f, 0, to - row.r) } : d));
  });
}

/** A first row reads as a header when it is all text and bold, or all text above a column that holds numbers. */
export function looksLikeHeader(doc: Y.Doc, id: string, rect: Rect, calc: Calc): boolean {
  let texts = 0, bold = 0, overNumber = false;
  for (let c = rect.c0; c <= rect.c1; c++) {
    const v = calc.value(id, c, rect.r0);
    if (v === null) continue;
    if (typeof v !== 'string') return false;
    texts++;
    if (getCell(doc, id, c, rect.r0)?.s?.bold) bold++;
    if (typeof calc.value(id, c, rect.r0 + 1) === 'number') overNumber = true;
  }
  return texts > 0 && (bold === texts || overNumber);
}

/** The filled block around a cell: it grows while the row or column beside it still holds something. What "sort this table" means when only one cell is selected. */
export function regionAround(doc: Y.Doc, id: string, at: Pos): Rect {
  const has = (c: number, r: number) => { const d = c < 0 || r < 0 ? undefined : getCell(doc, id, c, r); return !!d && (d.v !== undefined || !!d.f); };
  const e = extent(doc, id), box: Rect = { c0: at.c, r0: at.r, c1: at.c, r1: at.r };
  const any = (c0: number, r0: number, c1: number, r1: number) => { for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (has(c, r)) return true; return false; };
  for (let grew = true; grew;) {
    grew = false;
    if (box.r0 > 0 && any(box.c0 - 1, box.r0 - 1, box.c1 + 1, box.r0 - 1)) { box.r0--; grew = true; }
    if (box.r1 < e.rows - 1 && any(box.c0 - 1, box.r1 + 1, box.c1 + 1, box.r1 + 1)) { box.r1++; grew = true; }
    if (box.c0 > 0 && any(box.c0 - 1, box.r0, box.c0 - 1, box.r1)) { box.c0--; grew = true; }
    if (box.c1 < e.cols - 1 && any(box.c1 + 1, box.r0, box.c1 + 1, box.r1)) { box.c1++; grew = true; }
  }
  return box;
}

/** A block of cells as copied: rows of stored cells, where its top-left corner was, and the merged cells that lay wholly inside it. */
export interface Block { cells: (CellData | undefined)[][]; from: Pos; merges?: Rect[] }
export function copyBlock(doc: Y.Doc, id: string, rect: Rect): Block {
  const cells: (CellData | undefined)[][] = [];
  for (let r = rect.r0; r <= rect.r1; r++) { const row: (CellData | undefined)[] = []; for (let c = rect.c0; c <= rect.c1; c++) row.push(getCell(doc, id, c, r)); cells.push(row); }
  const merges = mergesOf(doc, id).filter(m => m.c0 >= rect.c0 && m.c1 <= rect.c1 && m.r0 >= rect.r0 && m.r1 <= rect.r1);
  return merges.length ? { cells, from: { c: rect.c0, r: rect.r0 }, merges } : { cells, from: { c: rect.c0, r: rect.r0 } };
}
/** Fill a range with a copied block, repeating it if the range is bigger. References in formulas move with each copy, as when dragging a fill handle. */
export function pasteBlock(doc: Y.Doc, id: string, to: Rect, block: Block, what: 'all' | 'contents' = 'all'): void {
  const h = block.cells.length, w = block.cells[0]?.length ?? 0;
  if (!h || !w) return;
  // Merged cells under the paste are split first; a copied block brings its own, once for each whole copy that fits.
  if (mergesOf(doc, id).some(m => touches(m, to))) unmergeCells(doc, id, to);
  if (what === 'all' && block.merges) for (let r = to.r0; r + h - 1 <= to.r1; r += h) for (let c = to.c0; c + w - 1 <= to.c1; c += w) {
    for (const m of block.merges) putMerge(doc, id, { c0: m.c0 - block.from.c + c, c1: m.c1 - block.from.c + c, r0: m.r0 - block.from.r + r, r1: m.r1 - block.from.r + r });
  }
  for (let r = to.r0; r <= Math.min(to.r1, MAX_ROWS - 1); r++) for (let c = to.c0; c <= Math.min(to.c1, MAX_COLS - 1); c++) {
    const dr = (r - to.r0) % h, dc = (c - to.c0) % w, d = block.cells[dr]![dc];
    const f = d?.f ? shiftFormula(d.f, c - (block.from.c + dc), r - (block.from.r + dr)) : undefined;
    putCell(doc, id, c, r, what === 'all' ? (d ? { ...d, f } : null) : { v: d?.v, f, s: getCell(doc, id, c, r)?.s });
  }
}

// ---------- working out values

/** A calculator over the workbook as it is right now. Make a new one after any change. */
export function calcFor(doc: Y.Doc, now?: number): Calc {
  const names = new Map(sheetIds(doc).map(id => [sheetName(doc, id).toLowerCase(), id] as const));
  const maps = new Map<string, Y.Map<CellData>>(), extents = new Map<string, { rows: number; cols: number }>();
  const cells = (s: string) => { let m = maps.get(s); if (!m) { m = cellsOf(doc, s); maps.set(s, m); } return m; };
  const hidden = new Map<string, Set<number>>();
  const calc: Calc = new Calc({
    sheetId: n => names.get(n.toLowerCase()) ?? null,
    raw: (s, c, r) => cells(s).get(cellKey(c, r)),
    extent: s => { let e = extents.get(s); if (!e) { e = extent(doc, s); extents.set(s, e); } return e; },
    // For SUBTOTAL: the rows a filter hides. While they are being worked out, a formula that asks sees none, so the two cannot chase each other.
    hidden: s => { let h = hidden.get(s); if (!h) { hidden.set(s, new Set()); h = hiddenRows(doc, s, calc); hidden.set(s, h); } return h; },
  }, now);
  return calc;
}
/** The text a cell shows. */
export const shown = (doc: Y.Doc, id: string, c: number, r: number, calc: Calc): string => display(calc.value(id, c, r), getCell(doc, id, c, r)?.s?.format);

const csvCell = (cell: string) => (/[",\n\r]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell);
/** One sheet as CSV, each cell as it shows. The mark at the start tells Excel the file is UTF-8, so £ and é arrive intact. */
export function sheetCsv(doc: Y.Doc, id: string, calc: Calc = calcFor(doc)): string {
  const e = extent(doc, id), lines: string[] = [];
  for (let r = 0; r < e.rows; r++) { const row: string[] = []; for (let c = 0; c < e.cols; c++) row.push(csvCell(shown(doc, id, c, r, calc))); lines.push(row.join(',')); }
  return `\uFEFF${lines.join('\r\n')}`;
}

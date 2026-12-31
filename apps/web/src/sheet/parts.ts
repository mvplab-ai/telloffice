// Small helpers for the sheet view: where each row and column sits on screen, how wide a piece of text is,
// and the plain-text forms a block of cells takes on the clipboard and in a downloaded file.
import type * as Y from 'yjs';
import { DEF_H, DEF_W, MAX_COLS, MAX_ROWS, customSizes, extent, freezeOf, type CellStyle } from '@telloffice/format-sheet/model';

/** Width of the strip of row numbers and height of the strip of column letters. */
export const HEAD_W = 46, HEAD_H = 24;
/** Width of the filter button in a header cell, and the right pad that keeps header text clear of it. */
export const FILTER_BTN = 18;
const PAD_L = 6, PAD_R = 5;
/** Width left for header text inside a column of `cw` pixels. The cell box is 1px wider than the column. */
export function headerTextMax(cw: number, filtered: boolean): number {
  return Math.max(0, cw + 1 - PAD_L - (filtered ? FILTER_BTN + 3 : PAD_R));
}

/** Where the rows and columns of one sheet sit, in pixels from its top-left cell. */
export interface Metrics {
  nCols: number; nRows: number; W: number; H: number;
  /** How many rows at the top and columns at the left are frozen: they stay put while the rest scrolls. */
  fr: number; fc: number;
  /** Left edge of column c. x(nCols) is the right edge of the sheet. A row the filter hides has no height. */
  x(c: number): number; y(r: number): number; w(c: number): number; h(r: number): number;
  /** The column or row under a pixel offset. Offsets outside the sheet give the nearest one. */
  col(px: number): number; row(px: number): number;
}
/** Running totals of the sizes, so that finding a row's place or the row under the mouse never walks the whole sheet. */
function axis(n: number, def: number, custom: [number, number][]) {
  const at = new Float64Array(n + 1), own = new Map(custom);
  for (let i = 0; i < n; i++) at[i + 1] = at[i]! + (own.get(i) ?? def);
  const find = (px: number) => { let lo = 0, hi = n - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (at[mid]! <= px) lo = mid; else hi = mid - 1; } return lo; };
  return { at, find };
}
export function metrics(doc: Y.Doc, id: string, hidden?: Set<number>, preview?: { axis: 'col' | 'row'; from: number; to: number; px: number } | null): Metrics {
  const e = extent(doc, id, true);
  // Always some empty rows and columns past the content, as people expect of a spreadsheet.
  const nRows = Math.min(MAX_ROWS, Math.max(1000, e.rows + 200)), nCols = Math.min(MAX_COLS, Math.max(26, e.cols + 8));
  const widths = customSizes(doc, id, 'col'), heights = customSizes(doc, id, 'row');
  if (preview) for (let i = preview.from; i <= preview.to; i++) (preview.axis === 'col' ? widths : heights).push([i, preview.px]);
  if (hidden) for (const r of hidden) heights.push([r, 0]);
  const cols = axis(nCols, DEF_W, widths), rows = axis(nRows, DEF_H, heights), fz = freezeOf(doc, id);
  const x = (c: number) => cols.at[Math.max(0, Math.min(nCols, c))]!, y = (r: number) => rows.at[Math.max(0, Math.min(nRows, r))]!;
  return { nCols, nRows, W: x(nCols), H: y(nRows), fr: Math.min(fz.rows, nRows - 1), fc: Math.min(fz.cols, nCols - 1), x, y, w: c => x(c + 1) - x(c), h: r => y(r + 1) - y(r), col: cols.find, row: rows.find };
}

/** One stretch of the columns or of the rows as it sits on screen: the frozen ones, which stay put, or the rest, which scrolls. */
export interface Strip { /** Where it starts on screen, and how long it is. */ at: number; size: number; /** Take this from a sheet position to get the place inside the strip. */ o: number; /** The first and last line it may show. */ i0: number; i1: number }
/** The frozen lines that are really held in place, and where they end on screen. In a window too small to leave
 *  room for the rest of the sheet nothing is held, or there would be no way to scroll to anything else. */
export function held(m: Metrics, axis: 'col' | 'row', size: number): { n: number; edge: number } {
  const n = axis === 'col' ? m.fc : m.fr, edge = axis === 'col' ? m.x(n) : m.y(n);
  return n && edge > 0 && edge <= size * 0.75 ? { n, edge } : { n: 0, edge: 0 };
}
export function strips(m: Metrics, axis: 'col' | 'row', scroll: number, size: number): Strip[] {
  const { n, edge } = held(m, axis, size), last = (axis === 'col' ? m.nCols : m.nRows) - 1;
  const out: Strip[] = [];
  if (n) out.push({ at: 0, size: edge, o: 0, i0: 0, i1: n - 1 });
  if (size > edge) out.push({ at: edge, size: size - edge, o: edge + scroll, i0: n, i1: last });
  return out;
}
/** One part of the grid's body. With frozen rows and columns there are up to four; each is clipped and shows its own cells. */
export interface Pane { k: string; left: number; top: number; w: number; h: number; ox: number; oy: number; c0: number; c1: number; r0: number; r1: number }
export function panes(m: Metrics, sx: number, sy: number, w: number, h: number): Pane[] {
  const out: Pane[] = [];
  for (const y of strips(m, 'row', sy, h)) for (const x of strips(m, 'col', sx, w)) out.push({ k: `${x.i0}.${y.i0}`, left: x.at, top: y.at, w: x.size, h: y.size, ox: x.o, oy: y.o, c0: x.i0, c1: x.i1, r0: y.i0, r1: y.i1 });
  return out;
}

export const BASE_FONT = '"Figtree Variable", Figtree, system-ui, sans-serif';
/** The CSS font of a cell, as the canvas wants it for measuring. */
export const fontOf = (s?: CellStyle) => `${s?.italic ? 'italic ' : ''}${s?.bold ? 600 : 400} ${s?.size ?? 10}pt ${s?.font ?? BASE_FONT}`;
let pen: CanvasRenderingContext2D | null | undefined;
const widths = new Map<string, number>();
// Widths measured before the fonts arrived are wrong, so forget them once the fonts are in.
if (typeof document !== 'undefined') void document.fonts?.ready.then(() => widths.clear());
/** Width of one line of text in pixels. Remembered, because the same text is drawn again on every scroll. */
export function measure(text: string, font: string): number {
  const key = `${font}\n${text}`;
  let w = widths.get(key);
  if (w === undefined) {
    if (pen === undefined) pen = document.createElement('canvas').getContext('2d');
    if (!pen) return text.length * 7;
    pen.font = font;
    w = pen.measureText(text).width;
    if (widths.size > 20_000) widths.clear();
    widths.set(key, w);
  }
  return w;
}

const quoted = (cell: string, sep: string) => (cell.includes(sep) || /["\n\r]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell);
/** Rows of text as other spreadsheets put them on the clipboard: tabs between cells, a new line per row. */
export const toTsv = (rows: string[][]): string => rows.map(r => r.map(c => quoted(c, '\t')).join('\t')).join('\n');
export const toCsv = (rows: string[][]): string => rows.map(r => r.map(c => quoted(c, ',')).join(',')).join('\r\n');
/** Reads clipboard text from Excel, Google Sheets or a plain table. A cell in quotes may hold tabs and line breaks. */
export function fromTsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', i = 0;
  const t = text.replace(/\r\n?/g, '\n');
  while (i < t.length) {
    const ch = t[i]!;
    if (ch === '"' && cell === '') {
      let j = i + 1, out = '', closed = false;
      while (j < t.length) {
        if (t[j] === '"') { if (t[j + 1] === '"') { out += '"'; j += 2; continue; } closed = true; j++; break; }
        out += t[j]; j++;
      }
      if (closed && (j >= t.length || t[j] === '\t' || t[j] === '\n')) { cell = out; i = j; continue; }
    }
    if (ch === '\t') { row.push(cell); cell = ''; } else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else cell += ch;
    i++;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

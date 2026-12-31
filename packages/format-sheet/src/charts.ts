// Charts on a sheet: what is stored, how a range of cells is read into series, and how a chart is laid out and drawn.
// A chart is a small record kept on its sheet: a type, a range, a few options and a box in that sheet's pixel space.
// Everything it shows is worked out from the cells each time it is drawn, so a chart can never disagree with its data.
// Nothing here needs the agent's tool library or a browser: the same drawing is used by the web view and written
// out as a standalone SVG.
import * as Y from 'yjs';
import { TEXT_COLOURS } from '@telloffice/kernel/look';
import { FErr, type NumFmt, type Scalar } from './types.ts';
import { MAX_COLS, MAX_ROWS, cellKey, parseRange, rangeName, type Pos, type Rect } from './ref.ts';
import { display } from './format.ts';
import type { Calc } from './formula.ts';
import { DEF_H, DEF_W, bookOf, calcFor, customSizes, eachCell, extent, getCell, sheetIds } from './book.ts';

// ---------- what is stored

export const CHART_TYPES = ['column', 'stacked_column', 'bar', 'line', 'area', 'pie', 'doughnut', 'scatter'] as const;
export type ChartType = (typeof CHART_TYPES)[number];
export const CHART_TYPE_LABELS: Record<ChartType, string> = { column: 'Column', stacked_column: 'Stacked column', bar: 'Bar', line: 'Line', area: 'Area', pie: 'Pie', doughnut: 'Doughnut', scatter: 'Scatter' };
export const LEGEND_PLACES = ['none', 'top', 'bottom', 'left', 'right'] as const;
export type LegendPlace = (typeof LEGEND_PLACES)[number];

/** One chart as it is kept on its sheet. Options left out are worked out from the cells. */
export interface ChartData {
  type: ChartType;
  /** The cells it draws, on its own sheet: "B2:E14", or blocks joined by commas. Null once those cells were deleted. */
  range: string | null;
  title?: string;
  /** Whether the first row holds the series names and the first column the labels. */
  headers?: boolean; labels?: boolean;
  seriesIn?: 'columns' | 'rows';
  legend?: LegendPlace;
  xTitle?: string; yTitle?: string;
  dataLabels?: boolean;
  /** The id of one of CHART_PALETTES, or its own list of "#RRGGBB" colours. */
  palette?: string; colours?: string[];
  /** Its box in the sheet's own pixels, measured from the top-left corner of cell A1, so it scrolls with the cells. */
  x: number; y: number; w: number; h: number;
  /** Optional cell anchor. `x` and `y` stamp the pixels written with the anchor, so a later older-code move can be seen. */
  at?: { col: number; row: number; dx: number; dy: number; x: number; y: number };
}
export const CHART_SIZE = { w: 480, h: 300, minW: 200, minH: 140, maxW: 1600, maxH: 1200 };
/** How a changed part is named in a tool's `changed` list, so the view can tint a chart the agent touched. */
export const chartPartId = (sheet: string, chart: string) => `${sheet}!chart:${chart}`;

const NAMED = new Map(TEXT_COLOURS);
const pick = (...names: string[]) => names.map(n => NAMED.get(n) ?? '#6B6A63');
function mix(hex: string, to: string, t: number): string {
  const part = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map(i => Math.round(part(hex, i) + (part(to, i) - part(hex, i)) * t).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}
const shades = (h: string) => [h, mix(h, '#FFFFFF', 0.45), mix(h, '#000000', 0.35), mix(h, '#FFFFFF', 0.68), mix(h, '#000000', 0.58), mix(h, '#FFFFFF', 0.25)];
/** Sets of colours a chart can use, all drawn from the colours every picker in TellOffice offers. */
export const CHART_PALETTES: { id: string; name: string; colours: string[] }[] = [
  { id: 'classic', name: 'Classic', colours: pick('Teal', 'Orange', 'Navy', 'Amber', 'Purple', 'Green', 'Pink', 'Blue', 'Brown', 'Red', 'Grey') },
  { id: 'cool', name: 'Cool', colours: pick('Navy', 'Teal', 'Blue', 'Purple', 'Green', 'Grey') },
  { id: 'warm', name: 'Warm', colours: pick('Orange', 'Amber', 'Red', 'Brown', 'Pink', 'Grey') },
  { id: 'earth', name: 'Earth', colours: pick('Green', 'Brown', 'Amber', 'Teal', 'Grey', 'Orange') },
  ...['Teal', 'Blue', 'Orange', 'Green', 'Purple', 'Grey'].map(n => ({ id: n.toLowerCase(), name: `${n} shades`, colours: shades(NAMED.get(n) ?? '#6B6A63') })),
];
/** The first `n` colours of a chart. Past the end of its palette they come round again, paler, so neighbours still differ. */
export function chartColours(d: Pick<ChartData, 'palette' | 'colours'>, n: number): string[] {
  const base = d.colours?.length ? d.colours : (CHART_PALETTES.find(p => p.id === d.palette) ?? CHART_PALETTES[0]!).colours;
  return Array.from({ length: n }, (_, i) => { const lap = Math.floor(i / base.length), c = base[i % base.length]!; return lap ? mix(c, '#FFFFFF', Math.min(0.7, 0.35 * lap)) : c; });
}

type YCharts = Y.Map<ChartData>;
function chartsOf(doc: Y.Doc, sheet: string, make = false): YCharts | undefined {
  const s = (bookOf(doc).get('sheets') as Y.Map<Y.Map<any>> | undefined)?.get(sheet);
  if (!s) return undefined;
  let m = s.get('charts') as YCharts | undefined;
  if (!(m instanceof Y.Map) && make) { m = new Y.Map<ChartData>(); s.set('charts', m); }
  return m instanceof Y.Map ? m : undefined;
}
/** The charts on a sheet, from the top of the sheet down. */
export function listCharts(doc: Y.Doc, sheet: string): [string, ChartData][] {
  const out: [string, ChartData][] = [];
  chartsOf(doc, sheet)?.forEach((d, k) => { out.push([k, d]); });
  return out.sort((a, b) => a[1].y - b[1].y || a[1].x - b[1].x || (a[0] < b[0] ? -1 : 1));
}
export const getChart = (doc: Y.Doc, sheet: string, chart: string): ChartData | undefined => chartsOf(doc, sheet)?.get(chart);
/** Find a chart anywhere in the workbook by its id, by the id a tool reported as changed, or by its title. */
export function findChart(doc: Y.Doc, ref: string): { sheet: string; id: string; data: ChartData } | null {
  const want = ref.trim().replace(/^.*chart:/i, '').replace(/^chart\s+/i, '').replace(/^\[|\]$/g, '').trim();
  if (!want) return null;
  const all = sheetIds(doc).flatMap(sheet => listCharts(doc, sheet).map(([id, data]) => ({ sheet, id, data })));
  const byId = all.find(c => c.id === want.toLowerCase());
  if (byId) return byId;
  const named = all.filter(c => (c.data.title ?? '').trim().toLowerCase() === want.replace(/^["']|["']$/g, '').toLowerCase());
  return named.length === 1 ? named[0]! : null;
}
function newChartId(doc: Y.Doc): string {
  for (;;) {
    const id = `c_${Math.random().toString(36).slice(2, 6).padEnd(4, '0')}`;
    if (!sheetIds(doc).some(s => chartsOf(doc, s)?.has(id))) return id;
  }
}

// ---------- ranges and places

/** The blocks of a chart's range: "A1:A13,D1:D13" is two. Null when any part is not a range. */
export function parseAreas(text: string): Rect[] | null {
  const parts = text.split(/[,;]/).map(s => s.trim()).filter(Boolean);
  if (!parts.length || parts.length > 12) return null;
  const out = parts.map(p => parseRange(p));
  return out.every(Boolean) ? (out as Rect[]) : null;
}
export const areasName = (areas: Rect[]): string => areas.map(rangeName).join(',');

/** Where line `i` of a sheet starts, in pixels from the sheet's top-left corner. */
function edge(doc: Y.Doc, sheet: string, axis: 'row' | 'col', i: number): number {
  const def = axis === 'col' ? DEF_W : DEF_H;
  let px = i * def;
  for (const [k, v] of customSizes(doc, sheet, axis)) if (k < i) px += v - def;
  return px;
}
/** The row or column under a pixel offset. */
function lineAt(doc: Y.Doc, sheet: string, axis: 'row' | 'col', px: number): number {
  const def = axis === 'col' ? DEF_W : DEF_H, max = axis === 'col' ? MAX_COLS : MAX_ROWS;
  let at = 0, i = 0;
  for (const [k, v] of customSizes(doc, sheet, axis).sort((a, b) => a[0] - b[0])) {
    const start = at + (k - i) * def;
    if (px < start) break;
    if (px < start + v) return k;
    at = start + v; i = k + 1;
  }
  return Math.max(0, Math.min(max - 1, i + Math.floor(Math.max(0, px - at) / def)));
}
/** The top-left corner of a cell in the sheet's pixel space. */
export const cellCorner = (doc: Y.Doc, sheet: string, at: Pos): { x: number; y: number } => ({ x: edge(doc, sheet, 'col', at.c), y: edge(doc, sheet, 'row', at.r) });
export type ChartAt = { col: number; row: number; dx: number; dy: number; x: number; y: number };
export function readChartAt(v: unknown): ChartAt | null {
  if (!v || typeof v !== 'object') return null;
  const a = v as Record<string, unknown>;
  if (![a.col, a.row, a.dx, a.dy, a.x, a.y].every(n => typeof n === 'number' && Number.isFinite(n))) return null;
  const col = Math.round(a.col as number), row = Math.round(a.row as number);
  if (col < 0 || row < 0 || col >= MAX_COLS || row >= MAX_ROWS) return null;
  return { col, row, dx: Math.round(a.dx as number), dy: Math.round(a.dy as number), x: Math.round(a.x as number), y: Math.round(a.y as number) };
}
function liveAt(d: Pick<ChartData, 'x' | 'y' | 'at'>): ChartAt | null {
  const hold = readChartAt(d.at);
  return hold && hold.x === d.x && hold.y === d.y ? hold : null;
}
export function chartOrigin(doc: Y.Doc, sheet: string, d: Pick<ChartData, 'x' | 'y' | 'at'>): { x: number; y: number } {
  const hold = liveAt(d);
  if (!hold) return { x: d.x, y: d.y };
  const corner = cellCorner(doc, sheet, { c: hold.col, r: hold.row });
  return { x: Math.max(0, corner.x + hold.dx), y: Math.max(0, corner.y + hold.dy) };
}
function anchorOf(doc: Y.Doc, sheet: string, x: number, y: number): ChartAt {
  const c = lineAt(doc, sheet, 'col', x), r = lineAt(doc, sheet, 'row', y), corner = cellCorner(doc, sheet, { c, r });
  return { col: c, row: r, dx: Math.round(x - corner.x), dy: Math.round(y - corner.y), x: Math.round(x), y: Math.round(y) };
}
/** The cell under a chart's top-left corner: how its place is told to the model and to people. */
export function chartAnchor(doc: Y.Doc, sheet: string, d: Pick<ChartData, 'x' | 'y' | 'at'>): Pos {
  const hold = liveAt(d);
  if (hold) return { c: hold.col, r: hold.row };
  const o = chartOrigin(doc, sheet, d);
  return { c: lineAt(doc, sheet, 'col', o.x), r: lineAt(doc, sheet, 'row', o.y) };
}
/** The cells a chart covers, for scrolling it into view. */
export function chartCells(doc: Y.Doc, sheet: string, d: Pick<ChartData, 'x' | 'y' | 'w' | 'h' | 'at'>): Rect {
  const o = chartOrigin(doc, sheet, d);
  return { c0: lineAt(doc, sheet, 'col', o.x), r0: lineAt(doc, sheet, 'row', o.y), c1: lineAt(doc, sheet, 'col', o.x + d.w - 1), r1: lineAt(doc, sheet, 'row', o.y + d.h - 1) };
}
/** The visible grid: where each column and row sits on screen. Hidden rows have no height. */
export interface ChartView {
  x(c: number): number; y(r: number): number;
  col(px: number): number; row(px: number): number;
}
/** Where a chart sits on the visible grid. Charts with no anchor keep the stored x and y, as older files do. */
export function chartPlace(doc: Y.Doc, sheet: string, d: Pick<ChartData, 'x' | 'y' | 'w' | 'h' | 'at'>, view?: Pick<ChartView, 'x' | 'y'>): { x: number; y: number; w: number; h: number } {
  const hold = liveAt(d);
  if (!hold) return { x: d.x, y: d.y, w: d.w, h: d.h };
  if (!view) { const o = chartOrigin(doc, sheet, d); return { x: o.x, y: o.y, w: d.w, h: d.h }; }
  return { x: view.x(hold.col) + hold.dx, y: view.y(hold.row) + hold.dy, w: d.w, h: d.h };
}
/** Stored pixels for a point on the visible grid, so a drag still writes the unhidden place. */
export function chartStore(doc: Y.Doc, sheet: string, x: number, y: number, view: ChartView): { x: number; y: number } {
  const c = view.col(x), r = view.row(y), corner = cellCorner(doc, sheet, { c, r });
  return { x: Math.max(0, Math.round(corner.x + (x - view.x(c)))), y: Math.max(0, Math.round(corner.y + (y - view.y(r)))) };
}

const box = (b: { x: number; y: number; w: number; h: number }) => ({
  x: Math.max(0, Math.round(b.x)), y: Math.max(0, Math.round(b.y)),
  w: Math.round(Math.max(CHART_SIZE.minW, Math.min(CHART_SIZE.maxW, b.w))), h: Math.round(Math.max(CHART_SIZE.minH, Math.min(CHART_SIZE.maxH, b.h))),
});
/** A free place just right of the data: past any filled cells and any chart already there. */
function besideData(doc: Y.Doc, sheet: string, areas: Rect[], w: number, h: number): { x: number; y: number } {
  const e = extent(doc, sheet), gap = 20;
  const right = Math.max(...areas.map(a => Math.min(a.c1, Math.max(e.cols - 1, a.c0)))), top = Math.min(...areas.map(a => a.r0));
  const y = edge(doc, sheet, 'row', top);
  let x = edge(doc, sheet, 'col', right + 1) + gap;
  const others = listCharts(doc, sheet).map(([, d]) => d);
  for (let tries = 0; tries < 60; tries++) {
    const under: Rect = { c0: lineAt(doc, sheet, 'col', x), r0: lineAt(doc, sheet, 'row', y), c1: lineAt(doc, sheet, 'col', x + w), r1: lineAt(doc, sheet, 'row', y + h) };
    let filled = -1;
    eachCell(doc, sheet, under, (d, c) => { if (d.v !== undefined || d.f) filled = Math.max(filled, c); });
    if (filled >= 0) { x = edge(doc, sheet, 'col', filled + 1) + gap; continue; }
    const hit = others.find(o => o.x < x + w && o.x + o.w > x && o.y < y + h && o.y + o.h > y);
    if (!hit) break;
    x = hit.x + hit.w + gap;
  }
  return { x, y };
}

const OPTIONAL = ['title', 'headers', 'labels', 'seriesIn', 'legend', 'xTitle', 'yTitle', 'dataLabels', 'palette', 'colours'] as const;
/** What a chart is made or changed with. In a change, null or an empty text takes an option off again. */
export type ChartPatch = { [K in (typeof OPTIONAL)[number]]?: ChartData[K] | null } & { type?: ChartType; range?: string; at?: Pos; x?: number; y?: number; w?: number; h?: number };

function merged(cur: ChartData, patch: ChartPatch, place: { x: number; y: number }): ChartData {
  const next: Record<string, unknown> = { ...cur };
  if (patch.type) next.type = patch.type;
  if (patch.range !== undefined) { const areas = parseAreas(patch.range); if (!areas) throw new Error(`${JSON.stringify(patch.range)} is not a range of cells.`); next.range = areasName(areas); }
  for (const k of OPTIONAL) {
    const v = patch[k];
    if (v === undefined) continue;
    if (v === null || v === '' || (Array.isArray(v) && !v.length)) delete next[k]; else next[k] = typeof v === 'string' ? v.trim().slice(0, 200) : v;
  }
  return { ...(next as unknown as ChartData), ...box({ x: place.x, y: place.y, w: patch.w ?? cur.w, h: patch.h ?? cur.h }) };
}
/** Put a new chart on a sheet and give back its id. Without a place it goes just right of its data. Call inside a transaction. */
export function addChart(doc: Y.Doc, sheet: string, init: ChartPatch & { type: ChartType; range: string }): string {
  const areas = parseAreas(init.range);
  if (!areas) throw new Error(`${JSON.stringify(init.range)} is not a range of cells.`);
  const m = chartsOf(doc, sheet, true);
  if (!m) throw new Error(`There is no sheet with the id ${sheet}.`);
  const size = box({ x: 0, y: 0, w: init.w ?? CHART_SIZE.w, h: init.h ?? CHART_SIZE.h });
  const place = init.at ? cellCorner(doc, sheet, init.at) : init.x !== undefined && init.y !== undefined ? { x: init.x, y: init.y } : besideData(doc, sheet, areas, size.w, size.h);
  const id = newChartId(doc);
  const made = merged({ type: init.type, range: null, x: 0, y: 0, w: size.w, h: size.h }, init, place);
  m.set(id, { ...made, at: anchorOf(doc, sheet, made.x, made.y) });
  return id;
}
/** Change a chart. Gives back what it is now, or null when there is no such chart. Call inside a transaction. */
export function changeChart(doc: Y.Doc, sheet: string, chart: string, patch: ChartPatch): ChartData | null {
  const m = chartsOf(doc, sheet), cur = m?.get(chart);
  if (!m || !cur) return null;
  const moving = patch.at !== undefined || patch.x !== undefined || patch.y !== undefined;
  const origin = chartOrigin(doc, sheet, cur);
  const place = patch.at ? cellCorner(doc, sheet, patch.at) : { x: patch.x ?? (moving ? origin.x : cur.x), y: patch.y ?? (moving ? origin.y : cur.y) };
  let next = merged(cur, patch, place);
  if (moving) next = { ...next, at: anchorOf(doc, sheet, next.x, next.y) };
  else if (cur.at) next = { ...next, at: cur.at };
  else delete next.at;
  if (JSON.stringify(next) !== JSON.stringify(cur)) m.set(chart, next);
  return next;
}
export function removeChart(doc: Y.Doc, sheet: string, chart: string): boolean {
  const m = chartsOf(doc, sheet);
  if (!m?.has(chart)) return false;
  m.delete(chart);
  return true;
}
/** Give a copied sheet its own copies of the charts. Their ranges are on the sheet itself, so they need no change. */
export function copyCharts(doc: Y.Doc, from: string, to: string): void {
  const src = listCharts(doc, from);
  if (!src.length) return;
  const m = chartsOf(doc, to, true);
  if (m) for (const [, d] of src) m.set(newChartId(doc), { ...d });
}

function shiftSpan(lo: number, hi: number, at: number, n: number, max: number): [number, number] | null {
  if (n > 0) {
    const a = lo >= at ? lo + n : lo, b = hi === Infinity ? hi : hi >= at ? hi + n : hi;
    return a >= max ? null : [a, b === Infinity ? b : Math.min(b, max - 1)];
  }
  const end = at - n; // lines at .. end - 1 are the ones deleted
  if (lo >= at && hi < end) return null;
  return [lo < at ? lo : lo >= end ? lo + n : at, hi === Infinity ? hi : hi < at ? hi : hi >= end ? hi + n : at - 1];
}
/** Keep the charts of a sheet right when rows or columns are inserted (n > 0) or deleted (n < 0) at `at`: their ranges follow
 *  the cells, and a chart that sits below or right of the change moves with the cells under it. A range whose cells are all
 *  deleted is lost, and the chart then says so. Call before the lines themselves are moved. */
export function shiftCharts(doc: Y.Doc, sheet: string, axis: 'row' | 'col', at: number, n: number): void {
  const m = chartsOf(doc, sheet);
  if (!m || !m.size || !n) return;
  const row = axis === 'row', cut = edge(doc, sheet, axis, at);
  // Inserted lines come in at the usual size. Deleted ones take their own sizes with them.
  const px = n > 0 ? n * (row ? DEF_H : DEF_W) : cut - edge(doc, sheet, axis, at - n);
  for (const [id, d] of [...m.entries()]) {
    let next = d;
    const areas = d.range ? parseAreas(d.range) : null;
    if (areas) {
      const moved = areas.flatMap((a): Rect[] => {
        const s = row ? shiftSpan(a.r0, a.r1, at, n, MAX_ROWS) : shiftSpan(a.c0, a.c1, at, n, MAX_COLS);
        return s ? [row ? { ...a, r0: s[0], r1: s[1] } : { ...a, c0: s[0], c1: s[1] }] : [];
      });
      const range = moved.length ? areasName(moved) : null;
      if (range !== d.range) next = { ...next, range };
    }
    const pos = row ? d.y : d.x, to = n > 0 ? (pos >= cut ? pos + px : pos) : pos >= cut - px ? pos + px : Math.min(pos, cut);
    if (to !== pos) next = { ...next, [row ? 'y' : 'x']: Math.max(0, Math.round(to)) };
    const hold = liveAt(d);
    if (hold) {
      const idx = row ? hold.row : hold.col, s = shiftSpan(idx, idx, at, n, row ? MAX_ROWS : MAX_COLS), now = s ? s[0] : at;
      next = { ...next, at: { ...hold, [row ? 'row' : 'col']: now, x: next.x, y: next.y } };
    }
    if (next !== d) m.set(id, next);
  }
}

// ---------- reading a range into series

export interface ChartSeries { name: string; values: (number | null)[]; format?: NumFmt; colour: string }
/** What a chart found in its cells. With `problem` set there is nothing to draw, and the text says what is missing. */
export interface ChartRead {
  problem?: string;
  categories: string[];
  series: ChartSeries[];
  /** Scatter only: where each point sits along the bottom. */
  xs?: (number | null)[]; xFormat?: NumFmt;
  headers: boolean; labels: boolean; seriesIn: 'columns' | 'rows';
  /** The labels are numbers or dates, so some may be skipped on a crowded axis without losing the thread. */
  ordered: boolean;
  /** What was left out, in words: text where a number was expected, a series with no numbers. */
  notes: string[];
}
interface Cell { v: Scalar; f?: NumFmt }
const MAX_POINTS = 5000, MAX_SERIES = 24;
const isNum = (c: Cell): c is { v: number; f?: NumFmt } => typeof c.v === 'number' && Number.isFinite(c.v);
const isText = (c: Cell) => typeof c.v === 'string' && c.v.trim() !== '';
const isBlank = (c: Cell) => c.v === null || (typeof c.v === 'string' && c.v.trim() === '');
const isDate = (c: Cell) => isNum(c) && c.f?.kind === 'date';
const yearLike = (c: Cell) => isNum(c) && Number.isInteger(c.v) && c.v >= 1900 && c.v <= 2100;
const shownText = (c: Cell) => display(c.v, c.f).trim();
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The cells of the range as one block of rows. Blocks with the same columns go one under another; blocks with the same rows go side by side. */
function gridOf(doc: Y.Doc, sheet: string, areas: Rect[], calc: Calc): Cell[][] | string {
  const e = extent(doc, sheet), first = areas[0]!;
  const down = areas.every(a => a.c0 === first.c0 && a.c1 === first.c1), across = areas.every(a => a.r0 === first.r0 && a.r1 === first.r1);
  if (areas.length > 1 && !down && !across) return 'The blocks of its range do not line up. They must cover the same columns, one under another, or the same rows, side by side.';
  const read = (a: Rect): Cell[][] => {
    const c1 = Math.min(a.c1, Math.max(e.cols - 1, a.c0)), r1 = Math.min(a.r1, Math.max(e.rows - 1, a.r0), a.r0 + 20_000), out: Cell[][] = [];
    for (let r = a.r0; r <= r1; r++) {
      const line: Cell[] = [];
      for (let c = a.c0; c <= c1; c++) { const f = getCell(doc, sheet, c, r)?.s?.format; line.push(f ? { v: calc.value(sheet, c, r), f } : { v: calc.value(sheet, c, r) }); }
      out.push(line);
    }
    return out;
  };
  const blocks = areas.map(read);
  if (areas.length === 1 || down) return blocks.flat();
  return blocks[0]!.map((_, r) => blocks.flatMap(b => b[r] ?? []));
}
/** Whether each series runs along a row. Dates down the side mean columns; dates along the top mean rows; otherwise the longer way is the points. */
function seriesInRows(g: Cell[][]): boolean {
  const R = g.length, C = g[0]?.length ?? 0;
  if (C < 2) return false;
  if (R === 1) return true;
  const top = g[0]!.slice(1).filter(c => !isBlank(c)), side = g.slice(1).map(r => r[0]!).filter(c => !isBlank(c));
  if (side.length && side.every(isDate)) return false;
  if (top.length > 1 && top.every(isDate)) return true;
  return C > R;
}
/** Whether the first column names the points rather than being numbers to draw. */
function guessLabels(g: Cell[][]): boolean {
  const R = g.length, side = (R > 1 ? g.slice(1) : g).map(r => r[0]!).filter(c => !isBlank(c));
  if (!side.length) return true; // an empty first column is no series
  if (side.some(isText) || side.every(isDate)) return true;
  if (side.length > 1 && side.every(yearLike) && side.every((c, i) => i === 0 || (c.v as number) > (side[i - 1]!.v as number))) return true;
  // An empty corner above a column of numbers, beside named columns, marks that column as the labels.
  return R > 1 && isBlank(g[0]![0]!) && g[0]!.slice(1).some(isText);
}
/** Whether the first row names the series rather than being the first point. */
function guessHeaders(g: Cell[][], from: number): boolean {
  const top = g[0]!.slice(from).filter(c => !isBlank(c)), below = g[1]!.slice(from).filter(c => !isBlank(c));
  if (!top.length) return false;
  if (top.every(isText)) return true;
  if (top.every(isDate) && below.length > 0 && !below.every(isDate)) return true;
  return from === 1 && !isNum(g[0]![0]!) && top.every(yearLike) && below.some(c => isNum(c) && !yearLike(c));
}

/** Read a chart's range as it is now: its points, its series, and what had to be left out. */
export function readChart(doc: Y.Doc, sheet: string, d: ChartData, calc: Calc = calcFor(doc)): ChartRead {
  const none = (problem: string): ChartRead => ({ problem, categories: [], series: [], headers: false, labels: false, seriesIn: 'columns', ordered: false, notes: [] });
  if (!sheetIds(doc).includes(sheet)) return none('The sheet this chart was on is gone.');
  if (!d.range) return none('The cells this chart was drawn from were deleted. Give it a new range.');
  const areas = parseAreas(d.range);
  if (!areas) return none(`${d.range} is not a range of cells.`);
  const got = gridOf(doc, sheet, areas, calc);
  if (typeof got === 'string') return none(got);
  let g = got;
  if (!g.some(r => r.some(c => !isBlank(c)))) return none(`Nothing to draw yet: ${d.range} is empty. Fill in the cells, or give the chart another range.`);
  const inRows = d.seriesIn ? d.seriesIn === 'rows' : seriesInRows(g);
  if (inRows) g = g[0]!.map((_, c) => g.map(r => r[c] ?? { v: null }));
  const R = g.length, C = g[0]!.length, scatter = d.type === 'scatter';
  const labels = C < 2 ? false : d.labels ?? (scatter || guessLabels(g));
  const from = labels ? 1 : 0;
  const headers = R < 2 ? false : d.headers ?? guessHeaders(g, from);
  const body = headers ? g.slice(1) : g, notes: string[] = [];

  let texts = 0, errors = 0;
  const all: { name: string; values: (number | null)[]; format: NumFmt | undefined }[] = [];
  for (let j = from; j < C; j++) {
    let format: NumFmt | undefined, t = 0, e = 0;
    const values = body.map(row => {
      const c = row[j]!;
      if (isNum(c)) { format ??= c.f; return c.v; }
      if (c.v instanceof FErr) e++; else if (isText(c)) t++;
      return null;
    });
    const name = (headers ? shownText(g[0]![j]!) : '') || `Series ${j - from + 1}`;
    if (values.some(v => v !== null)) { all.push({ name, values, format }); texts += t; errors += e; }
    else if (headers && shownText(g[0]![j]!)) notes.push(`${JSON.stringify(name)} has no numbers and was left out`);
  }
  if (!all.length) return none(`${d.range} has no numbers to draw. A chart needs at least one ${inRows ? 'row' : 'column'} of numbers.`);
  if (all.length > MAX_SERIES) { notes.push(`only the first ${MAX_SERIES} of ${all.length} series are drawn`); all.length = MAX_SERIES; }
  if (texts) notes.push(`${count(texts, 'cell holds', 'cells hold')} text where a number was expected and ${texts === 1 ? 'was' : 'were'} left out`);
  if (errors) notes.push(`${count(errors, 'cell shows', 'cells show')} an error and ${errors === 1 ? 'was' : 'were'} left out`);

  // Rows with nothing in them are dropped from both ends, and from the middle when they have no label either.
  const has = body.map((_, i) => all.some(s => s.values[i] !== null));
  const start = has.indexOf(true), end = has.lastIndexOf(true);
  let keep = body.map((_, i) => i).filter(i => i >= start && i <= end && (has[i] || (labels && !isBlank(body[i]![0]!))));
  if (keep.length > MAX_POINTS) { notes.push(`only the first ${MAX_POINTS} of ${keep.length} points are drawn`); keep = keep.slice(0, MAX_POINTS); }
  const side = keep.map(i => body[i]![0]!);
  let xs: (number | null)[] | undefined, xFormat: NumFmt | undefined;
  if (scatter) {
    xs = labels ? side.map(c => (isNum(c) ? c.v : null)) : keep.map((_, i) => i + 1);
    if (labels && !xs.some(v => v !== null)) { xs = keep.map((_, i) => i + 1); notes.push('its first column holds no numbers, so the points are spread evenly along the bottom'); }
    else if (labels) xFormat = side.find(isNum)?.f;
  }
  const colours = chartColours(d, all.length);
  return {
    categories: keep.map((i, k) => (labels ? shownText(side[k]!) : String(k + 1))),
    series: all.map((s, k) => ({ name: s.name, values: keep.map(i => s.values[i] ?? null), colour: colours[k]!, ...(s.format ? { format: s.format } : {}) })),
    ...(xs ? { xs } : {}), ...(xFormat ? { xFormat } : {}),
    headers, labels, seriesIn: inRows ? 'rows' : 'columns', ordered: !labels || side.every(c => isNum(c) || isBlank(c)), notes,
  };
}
/** One sentence on what a chart draws, for the model: it shows how the headers and labels were read, so a wrong guess can be put right. */
export function chartSummary(d: ChartData, read: ChartRead): string {
  if (read.problem) return `It cannot draw yet. ${read.problem}`;
  const names = read.series.slice(0, 4).map(s => s.name).join(', ') + (read.series.length > 4 ? ', …' : ''), n = read.categories.length;
  const what = d.type === 'pie' || d.type === 'doughnut'
    ? `${count(read.series[0]!.values.filter(v => v !== null && v > 0).length, 'slice')} of ${read.series[0]!.name}${read.series.length > 1 ? ' (a pie shows one series, so the others are not drawn)' : ''}`
    : `${read.series.length} series (${names}) over ${count(n, 'point')}`;
  const how = `series in ${read.seriesIn}, first ${read.seriesIn === 'rows' ? 'column' : 'row'} ${read.headers ? 'read as their names' : 'read as data'}, first ${read.seriesIn === 'rows' ? 'row' : 'column'} ${read.labels ? (d.type === 'scatter' ? 'read as the position along the bottom' : 'read as the labels') : 'read as data'}`;
  return `It draws ${what}: ${how}.${read.notes.length ? ` Note: ${read.notes.join('; ')}.` : ''}`;
}
/** The charts of a sheet as lines of the outline the model reads, each with the id the chart tools take. Empty when there are none. */
export function chartLines(doc: Y.Doc, sheet: string, calc: Calc = calcFor(doc)): string {
  return listCharts(doc, sheet).map(([id, d]) => {
    const at = chartAnchor(doc, sheet, d), read = readChart(doc, sheet, d, calc);
    return `chart ${id}: ${CHART_TYPE_LABELS[d.type].toLowerCase()}, ${d.range ?? 'its cells were deleted'}, ${d.title ? JSON.stringify(d.title) : 'no title'}, at ${cellKey(at.c, at.r)}${read.problem ? ` (cannot draw: ${read.problem})` : ''}`;
  }).join('\n');
}

// ---------- drawing

/** One shape of a drawn chart. Coordinates are pixels from the chart's top-left corner. */
export type Mark =
  | { t: 'rect'; x: number; y: number; w: number; h: number; fill: string; rx?: number; tip?: string }
  | { t: 'line'; x1: number; y1: number; x2: number; y2: number; stroke: string; sw?: number }
  | { t: 'path'; d: string; fill?: string; stroke?: string; sw?: number; opacity?: number; even?: boolean; tip?: string }
  | { t: 'dot'; x: number; y: number; r: number; fill: string; stroke?: string; opacity?: number; tip?: string }
  | { t: 'text'; x: number; y: number; s: string; size: number; fill: string; anchor?: 'middle' | 'end'; weight?: number; turn?: number };
type TextMark = Extract<Mark, { t: 'text' }>;
export interface Scene { w: number; h: number; label: string; marks: Mark[] }
/** Width of a piece of text in pixels. The web view measures with the real font; elsewhere a close guess is used. */
export type Measure = (text: string, size: number, weight: number) => number;
export interface DrawOptions { w?: number; h?: number; measure?: Measure }
export const CHART_FONT = '"Figtree Variable", Figtree, system-ui, sans-serif';
const INK = '#141413', INK2 = '#3D3D3A', MUTED = '#6B6A63', GRID = '#ECEAE1', AXIS = '#C4C1B3', PAPER = '#FFFFFF', OTHER = '#A8A69B';
const SIN = Math.sin((40 * Math.PI) / 180), COS = Math.cos((40 * Math.PI) / 180);

function guessWidth(text: string, size: number, weight: number): number {
  let n = 0;
  for (const ch of text) n += /[iljtfr.,:;'|!()[\] ]/.test(ch) ? 0.31 : /[mwMW@%]/.test(ch) ? 0.86 : /[A-Z0-9$€£₹¥#&+=<>~-]/.test(ch) ? 0.63 : 0.53;
  return n * size * (weight >= 600 ? 1.05 : 1);
}
const q = (v: number) => Math.round(v * 10) / 10;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** Dark text on a pale colour, white on a deep one. */
function onColour(hex: string): string {
  const p = (i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
  return 0.2126 * p(0) + 0.7152 * p(1) + 0.0722 * p(2) > 0.6 ? INK : '#FFFFFF';
}
function niceStep(raw: number): number {
  const p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}
/** An axis that starts, ends and steps at round numbers. `zero` keeps zero on it; `whole` keeps the steps to whole numbers, for counts. */
export function niceScale(min: number, max: number, want = 5, zero = true, whole = false): { lo: number; hi: number; step: number; ticks: number[] } {
  if (!(min <= max) || !Number.isFinite(min) || !Number.isFinite(max)) { min = 0; max = 1; }
  if (zero) { min = Math.min(0, min); max = Math.max(0, max); }
  if (min === max) { const pad = Math.abs(min) * 0.1 || 1; if (min !== 0) min -= pad; max += pad; }
  let step = niceStep((max - min) / Math.max(1, want));
  if (whole && !Number.isInteger(step)) step = step < 1 ? 1 : 5;
  const clean = (v: number) => Number(v.toPrecision(12));
  const lo = clean(Math.floor(min / step + 1e-9) * step), n = Math.max(1, Math.round((Math.ceil(max / step - 1e-9) * step - lo) / step));
  return { lo, hi: clean(lo + n * step), step, ticks: Array.from({ length: n + 1 }, (_, i) => clean(lo + i * step)) };
}
function decimalsOf(step: number): number {
  const s = Math.abs(step);
  for (let k = 0; k <= 8; k++) { const t = s * 10 ** k; if (Math.abs(t - Math.round(t)) < 1e-6) return k; }
  return 8;
}
/** The cells' own number format, with just the decimals the axis steps need. */
function tickFormat(f: NumFmt | undefined, step: number): NumFmt {
  if (f?.kind === 'date') return f;
  if (f?.kind === 'percent') return { kind: 'percent', decimals: decimalsOf(step * 100) };
  if (f?.kind === 'currency' || f?.kind === 'number') return { ...f, decimals: decimalsOf(step) };
  return { kind: 'number', decimals: decimalsOf(step), thousands: true };
}
const share = (f: number) => (f * 100 < 1 ? '<1%' : `${Math.round(f * 100)}%`);

/** Lay a chart out in its box: title, legend, axes with round steps, and the bars, lines or slices. Gives shapes, not pixels on a screen. */
export function drawChart(d: ChartData, read: ChartRead, o: DrawOptions = {}): Scene {
  const W = Math.max(120, Math.round(o.w ?? d.w)), H = Math.max(90, Math.round(o.h ?? d.h)), tw = o.measure ?? guessWidth;
  const marks: Mark[] = [{ t: 'rect', x: 0, y: 0, w: W, h: H, fill: PAPER }];
  const scene: Scene = { w: W, h: H, label: `${CHART_TYPE_LABELS[d.type]} chart${d.title ? `: ${d.title}` : ''}`, marks };
  const say = (x: number, y: number, s: string, opt: Partial<TextMark> = {}) => { if (s) marks.push({ t: 'text', x: q(x), y: q(y), s, size: 11, fill: MUTED, ...opt }); };
  const rect = (x: number, y: number, w: number, h: number, fill: string, tip?: string, rx?: number) => { marks.push({ t: 'rect', x: q(x), y: q(y), w: q(Math.max(0, w)), h: q(Math.max(0, h)), fill, ...(tip ? { tip } : {}), ...(rx ? { rx } : {}) }); };
  const hline = (x1: number, x2: number, y: number, stroke: string) => { marks.push({ t: 'line', x1: q(x1), y1: Math.round(y) + 0.5, x2: q(x2), y2: Math.round(y) + 0.5, stroke }); };
  const vline = (x: number, y1: number, y2: number, stroke: string) => { marks.push({ t: 'line', x1: Math.round(x) + 0.5, y1: q(y1), x2: Math.round(x) + 0.5, y2: q(y2), stroke }); };
  /** The text cut to a width, ending in an ellipsis when it had to be cut. */
  const fit = (s: string, max: number, size = 11, weight = 400): string => {
    if (max <= 0) return '';
    if (tw(s, size, weight) <= max) return s;
    let lo = 0, hi = s.length;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (tw(`${s.slice(0, mid).trimEnd()}…`, size, weight) <= max) lo = mid; else hi = mid - 1; }
    return lo ? `${s.slice(0, lo).trimEnd()}…` : '';
  };
  const pad = W < 320 ? 12 : 16;
  let L = pad, T = pad, Rt = W - pad, B = H - pad;
  if (d.title) { const size = W < 320 ? 13 : 14.5; say(L, T + size * 0.82, fit(d.title, Rt - L, size, 600), { size, fill: INK, weight: 600 }); T += size + 12; }

  /** Words in the middle of the box, in place of a drawing: what is missing. */
  const message = (text: string): Scene => {
    const size = 12, room = Math.max(60, Rt - L - 12), lines: string[] = [];
    let line = '';
    for (const word of text.split(/\s+/)) { const next = line ? `${line} ${word}` : word; if (line && tw(next, size, 400) > room) { lines.push(line); line = word; } else line = next; }
    if (line) lines.push(line);
    const show = lines.slice(0, Math.max(1, Math.floor((B - T) / 17))), y0 = (T + B) / 2 - (show.length * 17) / 2 + 12;
    show.forEach((s, i) => say((L + Rt) / 2, y0 + i * 17, fit(s, room, size), { size, anchor: 'middle' }));
    return scene;
  };
  if (read.problem) return message(read.problem);

  const round = d.type === 'pie' || d.type === 'doughnut';
  let slices: { name: string; v: number; colour: string }[] = [];
  if (round) {
    const s = read.series[0]!, raw = read.categories.map((name, i) => ({ name: name || `Item ${i + 1}`, v: s.values[i] ?? 0 })).filter(x => x.v > 0);
    if (!raw.length) return message(`A ${d.type} chart needs amounts above zero, and ${s.name} has none.`);
    let kept = raw, rest = 0;
    if (raw.length > 10) {
      // Many small slices cannot be told apart: the nine largest keep their places and the rest are drawn as one.
      const floor = [...raw].sort((a, b) => b.v - a.v)[8]!.v;
      let n = 0;
      kept = raw.filter(x => (x.v >= floor && n < 9 ? (n++, true) : ((rest += x.v), false)));
    }
    const colours = chartColours(d, kept.length);
    slices = kept.map((x, i) => ({ ...x, colour: colours[i]! }));
    if (rest > 0) slices.push({ name: 'Other', v: rest, colour: OTHER });
  }

  // ----- the legend
  const items = round ? slices.map(s => ({ name: s.name, colour: s.colour })) : read.series.map(s => ({ name: s.name, colour: s.colour }));
  const place: LegendPlace = d.legend ?? (round ? (W >= 400 ? 'right' : 'bottom') : items.length > 1 ? 'bottom' : 'none');
  if (place !== 'none' && items.length) {
    const size = 11.5, sw = 10, gap = 6, row = 18, between = 16;
    const key = (x: number, y: number, name: string, colour: string | null) => { if (colour) rect(x, y + (row - sw) / 2, sw, sw, colour, undefined, 2); say(x + (colour ? sw + gap : 0), y + row / 2 + 4, name, { size, fill: colour ? INK2 : MUTED }); };
    if (place === 'top' || place === 'bottom') {
      const room = Rt - L, maxRows = clamp(Math.floor(((B - T) * 0.3) / row), 1, 3);
      type Entry = { name: string; colour: string | null; w: number };
      const lines: Entry[][] = [[]], width = (line: Entry[]) => line.reduce((a, e) => a + e.w, 0) + between * Math.max(0, line.length - 1);
      let shown = 0;
      for (const it of items) {
        const name = fit(it.name, Math.min(room - sw - gap, 200), size), e = { name, colour: it.colour, w: sw + gap + tw(name, size, 400) };
        let line = lines[lines.length - 1]!;
        if (line.length && width(line) + between + e.w > room) { if (lines.length === maxRows) break; line = []; lines.push(line); }
        line.push(e); shown++;
      }
      if (shown < items.length) {
        // No room for the rest: say how many, taking the place of as many names as that needs.
        const last = lines[lines.length - 1]!;
        let more = { name: `+${items.length - shown} more`, colour: null as string | null, w: 0 };
        more.w = tw(more.name, size, 400);
        while (last.length > 1 && width(last) + between + more.w > room) { last.pop(); shown--; more = { ...more, name: `+${items.length - shown} more` }; more.w = tw(more.name, size, 400); }
        last.push(more);
      }
      const tall = lines.length * row, y0 = place === 'top' ? T - 2 : B - tall;
      lines.forEach((line, i) => { let x = place === 'top' ? L : L + Math.max(0, (room - width(line)) / 2); for (const e of line) { key(x, y0 + i * row, e.name, e.colour); x += e.w + between; } });
      if (place === 'top') T += tall + 6; else B -= tall + 8;
    } else {
      const maxRows = Math.max(1, Math.floor((B - T) / row)), cut = items.length > maxRows, shown = cut ? maxRows - 1 : items.length;
      const names = items.slice(0, shown).map(it => fit(it.name, (Rt - L) * 0.34 - sw - gap, size));
      const colW = Math.ceil(Math.max(cut ? tw(`+${items.length - shown} more`, size, 400) : 0, ...names.map(n => sw + gap + tw(n, size, 400))));
      const x = place === 'left' ? L : Rt - colW, y0 = round ? T + Math.max(0, (B - T - (shown + (cut ? 1 : 0)) * row) / 2) : T;
      names.forEach((n, i) => key(x, y0 + i * row, n, items[i]!.colour));
      if (cut) key(x, y0 + shown * row, `+${items.length - shown} more`, null);
      if (place === 'left') L += colW + 16; else Rt -= colW + 16;
    }
  }

  // ----- pie and doughnut
  if (round) {
    const cx = (L + Rt) / 2, cy = (T + B) / 2, R = Math.max(12, Math.min(Rt - L, B - T) / 2 - 2), r0 = d.type === 'doughnut' ? R * 0.58 : 0;
    const total = slices.reduce((a, s) => a + s.v, 0), fmt = read.series[0]!.format, at = (r: number, a: number) => `${q(cx + r * Math.cos(a))} ${q(cy + r * Math.sin(a))}`;
    let a = -Math.PI / 2;
    for (const s of slices) {
      const f = s.v / total, a1 = a + f * Math.PI * 2, big = f > 0.5 ? 1 : 0, tip = `${s.name}: ${display(s.v, fmt)} (${share(f)})`;
      const path = slices.length === 1
        ? `M${at(R, 0)}A${q(R)} ${q(R)} 0 1 1 ${at(R, Math.PI)}A${q(R)} ${q(R)} 0 1 1 ${at(R, 0)}Z${r0 ? `M${at(r0, 0)}A${q(r0)} ${q(r0)} 0 1 0 ${at(r0, Math.PI)}A${q(r0)} ${q(r0)} 0 1 0 ${at(r0, 0)}Z` : ''}`
        : r0 ? `M${at(R, a)}A${q(R)} ${q(R)} 0 ${big} 1 ${at(R, a1)}L${at(r0, a1)}A${q(r0)} ${q(r0)} 0 ${big} 0 ${at(r0, a)}Z` : `M${q(cx)} ${q(cy)}L${at(R, a)}A${q(R)} ${q(R)} 0 ${big} 1 ${at(R, a1)}Z`;
      marks.push({ t: 'path', d: path, fill: s.colour, tip, ...(slices.length > 1 ? { stroke: PAPER, sw: 1.5 } : { even: true }) });
      if (d.dataLabels) {
        const mid = (a + a1) / 2, rr = r0 ? (R + r0) / 2 : R * 0.66, text = share(f), w = tw(text, 11, 600);
        if (f * Math.PI * 2 * rr >= w + 8 && R - r0 >= w + 6) say(cx + rr * Math.cos(mid), cy + rr * Math.sin(mid) + 4, text, { anchor: 'middle', weight: 600, fill: onColour(s.colour) });
      }
      a = a1;
    }
    const sum = display(total, fmt);
    if (r0 >= 30 && tw(sum, 15, 600) <= r0 * 2 - 14) { say(cx, cy + 3, sum, { anchor: 'middle', size: 15, weight: 600, fill: INK }); say(cx, cy + 18, 'Total', { anchor: 'middle', size: 10.5 }); }
    return scene;
  }

  // ----- charts with axes
  const type = d.type, flat = type === 'bar', scatter = type === 'scatter', stacked = type === 'stacked_column', S = read.series;
  // More points than there are pixels to draw them in: take every so-manieth.
  const most = type === 'line' || type === 'area' ? 1500 : scatter ? 3000 : Math.max(60, Math.floor(Math.max(W, H) / 1.5));
  const stride = Math.max(1, Math.ceil(read.categories.length / most)), idx = Array.from({ length: Math.ceil(read.categories.length / stride) }, (_, i) => i * stride);
  const cats = idx.map(i => read.categories[i] ?? ''), vals = S.map(s => idx.map(i => s.values[i] ?? null)), N = cats.length;
  const xs = scatter ? idx.map(i => read.xs?.[i] ?? null) : [];
  let lo = Infinity, hi = -Infinity;
  if (stacked) for (let i = 0; i < N; i++) { let up = 0, down = 0; for (const v of vals) { const x = v[i] ?? 0; if (x > 0) up += x; else down += x; } lo = Math.min(lo, down); hi = Math.max(hi, up); }
  else for (const v of vals) for (const x of v) if (x !== null) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
  const fmt = S.find(s => s.format)?.format;
  const near = (a: number, b: number) => (a > 0 && b - a < b * 0.4) || (b < 0 && b - a < -a * 0.4);
  const fromZero = (f: NumFmt | undefined, a: number, b: number) => f?.kind !== 'date' && ((type !== 'line' && !scatter) || !near(a, b));
  const whole = (f: NumFmt | undefined, list: (number | null)[][]) => f?.kind === 'date' || list.every(v => v.every(x => x === null || Number.isInteger(x)));
  const tip = (k: number, i: number, v: number) => `${cats[i] ? `${cats[i]}${S.length > 1 || read.headers ? ` · ${S[k]!.name}` : ''}` : S[k]!.name}: ${display(v, S[k]!.format)}`;
  const left0 = L, bottom0 = B;
  if (d.yTitle) L += 20;
  if (d.xTitle) B -= 18;
  const titles = (x0: number, x1: number, y0: number, y1: number) => {
    if (d.xTitle) say((x0 + x1) / 2, bottom0 - 3, fit(d.xTitle, x1 - x0, 11.5), { size: 11.5, anchor: 'middle' });
    if (d.yTitle) say(left0 + 10, (y0 + y1) / 2, fit(d.yTitle, y1 - y0, 11.5), { size: 11.5, anchor: 'middle', turn: -90 });
  };
  /** Keeps a centred label from running off either side of the chart. */
  const within = (x: number, w: number) => clamp(x, w / 2 + 3, W - w / 2 - 3);
  /** An axis along the bottom for amounts: as many round steps as fit without the labels touching. */
  const across = (a: number, b: number, f: NumFmt | undefined, x0: number, x1: number, zero: boolean, ints: boolean) => {
    let want = clamp(Math.round((x1 - x0) / 76), 2, 8), sc = niceScale(a, b, want, zero, ints), tf = tickFormat(f, sc.step), text = sc.ticks.map(v => display(v, tf));
    for (let tries = 0; tries < 3 && want > 1; tries++) {
      const widest = Math.max(...text.map(s => tw(s, 11, 400)));
      if (widest + 12 <= (x1 - x0) / Math.max(1, sc.ticks.length - 1)) break;
      want = Math.max(1, Math.min(want - 1, Math.floor((x1 - x0) / (widest + 16))));
      sc = niceScale(a, b, want, zero, ints); tf = tickFormat(f, sc.step); text = sc.ticks.map(v => display(v, tf));
    }
    return { sc, text };
  };

  if (flat) {
    // Bars run across, so long names have the room they need down the side.
    const labelW = Math.min(Math.max(0, ...cats.map(s => tw(s, 11, 400))), (Rt - L) * 0.36), x0 = L + Math.ceil(labelW) + 8;
    const tags = d.dataLabels ? vals.flatMap((v, k) => v.map(x => (x === null ? 0 : tw(display(x, S[k]!.format), 10, 400)))) : [];
    const x1 = Rt - 6 - (tags.length ? Math.min(Math.max(...tags) + 6, (Rt - x0) * 0.25) : 0), y0 = T + 4, y1 = B - 20;
    const { sc, text } = across(lo, hi, fmt, x0, x1, true, whole(fmt, vals));
    const xOf = (v: number) => x0 + ((v - sc.lo) / (sc.hi - sc.lo)) * (x1 - x0), base = clamp(0, sc.lo, sc.hi), band = (y1 - y0) / Math.max(1, N);
    sc.ticks.forEach((v, i) => { vline(xOf(v), y0, y1, GRID); const s = text[i]!; say(within(xOf(v), tw(s, 11, 400)), y1 + 15, s, { anchor: 'middle' }); });
    const group = Math.min(band * (band < 6 ? 1 : 0.72), S.length * 40), barH = group / S.length, inner = barH >= 8 ? 1 : 0;
    for (let i = 0; i < N; i++) for (let k = 0; k < S.length; k++) {
      const v = vals[k]![i];
      if (v === null || v === undefined) continue;
      const xa = xOf(base), xb = xOf(v), y = y0 + band * i + (band - group) / 2 + k * barH;
      rect(Math.min(xa, xb), y, Math.max(Math.abs(xb - xa), v === 0 ? 0 : 1), Math.max(0.5, barH - inner), S[k]!.colour, tip(k, i, v));
      if (d.dataLabels && barH >= 9) { const s = display(v, S[k]!.format); if (v >= 0) say(xb + 4, y + barH / 2 + 3.5, s, { size: 10, fill: INK2 }); else if (xb - 4 - tw(s, 10, 400) > 2) say(xb - 4, y + barH / 2 + 3.5, s, { size: 10, fill: INK2, anchor: 'end' }); }
    }
    vline(xOf(base), y0, y1, AXIS);
    const every = band < 13 ? Math.ceil(13 / band) : 1;
    cats.forEach((s, i) => { if (i % every === 0) say(x0 - 8, y0 + band * (i + 0.5) + 4, fit(s, labelW), { anchor: 'end' }); });
    titles(x0, x1, y0, y1);
    return scene;
  }

  // Amounts up the side, for every other kind.
  const points = scatter ? vals.map(v => v.map((x, i) => (xs[i] === null ? null : x))) : vals;
  if (scatter && !points.some(v => v.some(x => x !== null))) return message('There are no pairs of numbers to place yet: each point needs a number in the first column and one beside it.');
  if (scatter) { lo = Infinity; hi = -Infinity; for (const v of points) for (const x of v) if (x !== null) { lo = Math.min(lo, x); hi = Math.max(hi, x); } }
  const sc = niceScale(lo, hi, clamp(Math.round((B - T - 24) / 38), 2, 8), fromZero(fmt, lo, hi), whole(fmt, points));
  const tf = tickFormat(fmt, sc.step), tickText = sc.ticks.map(v => display(v, tf));
  const x0 = L + Math.ceil(Math.min(Math.max(...tickText.map(s => tw(s, 11, 400))), (Rt - L) * 0.4)) + 8, x1 = Rt - 4;
  const band = (x1 - x0) / Math.max(1, N), widest = Math.max(0, ...cats.map(s => tw(s, 11, 400)));
  // Labels along the bottom are never cut off: they lie flat when they fit, lean when names are long, and thin out when there are many.
  let mode: 'flat' | 'lean' | 'thin' = 'flat', every = 1, drop = 20;
  if (!scatter && N > 1 && widest > band - 6) {
    if (!read.ordered && N <= 40 && band >= 13) { mode = 'lean'; drop = Math.ceil(Math.min(widest, (B - T) * 0.42) * SIN) + 14; }
    else { mode = 'thin'; every = Math.ceil((Math.min(widest, 120) + 14) / band); }
  }
  // Amounts written over the columns lie flat when every one fits its column, stand upright when the columns are slim, and are left off when even that would crowd.
  const group = Math.min(band * (band < 6 ? 1 : 0.72), S.length * 56), barW = group / Math.max(1, S.length);
  let tags: 'flat' | 'up' | 'none' = d.dataLabels ? 'flat' : 'none', head = d.dataLabels && !stacked ? 16 : 6;
  if (type === 'column' && d.dataLabels) {
    const widestTag = Math.max(0, ...vals.flatMap((v, k) => v.map(x => (x === null ? 0 : tw(display(x, S[k]!.format), 10, 400)))));
    if (widestTag > (S.length === 1 ? band - 2 : barW + 1)) { tags = barW >= 11 && widestTag + 10 <= (B - T) * 0.3 ? 'up' : 'none'; head = tags === 'up' ? Math.ceil(widestTag) + 10 : 6; }
  }
  const y0 = T + head, y1 = B - drop;
  const yOf = (v: number) => y1 - ((v - sc.lo) / (sc.hi - sc.lo)) * (y1 - y0), base = clamp(0, sc.lo, sc.hi), yb = yOf(base);
  sc.ticks.forEach((v, i) => { hline(x0, x1, yOf(v), GRID); say(x0 - 8, yOf(v) + 4, fit(tickText[i]!, x0 - L - 8), { anchor: 'end' }); });
  titles(x0, x1, y0, y1);

  if (scatter) {
    let xlo = Infinity, xhi = -Infinity, n = 0;
    points.forEach(v => v.forEach((y, i) => { if (y !== null) { xlo = Math.min(xlo, xs[i]!); xhi = Math.max(xhi, xs[i]!); n++; } }));
    const ax = across(xlo, xhi, read.xFormat, x0, x1, fromZero(read.xFormat, xlo, xhi), whole(read.xFormat, [xs]));
    const xOf = (v: number) => x0 + ((v - ax.sc.lo) / (ax.sc.hi - ax.sc.lo)) * (x1 - x0), r = n > 400 ? 2.2 : 3.4;
    ax.sc.ticks.forEach((v, i) => { vline(xOf(v), y0, y1, GRID); const s = ax.text[i]!; say(within(xOf(v), tw(s, 11, 400)), y1 + 15, s, { anchor: 'middle' }); });
    hline(x0, x1, yb, AXIS); vline(xOf(clamp(0, ax.sc.lo, ax.sc.hi)), y0, y1, AXIS);
    points.forEach((v, k) => v.forEach((y, i) => {
      if (y !== null) marks.push({ t: 'dot', x: q(xOf(xs[i]!)), y: q(yOf(y)), r, fill: S[k]!.colour, opacity: 0.8, tip: `${S.length > 1 || read.headers ? `${S[k]!.name}: ` : ''}${display(xs[i]!, read.xFormat)}, ${display(y, S[k]!.format)}` });
    }));
    return scene;
  }

  const xMid = (i: number) => x0 + band * (i + 0.5);
  if (type === 'column') {
    const inner = barW >= 8 ? 1 : 0;
    for (let i = 0; i < N; i++) for (let k = 0; k < S.length; k++) {
      const v = vals[k]![i];
      if (v === null || v === undefined) continue;
      const y = yOf(v), x = x0 + band * i + (band - group) / 2 + k * barW, mid = x + (barW - inner) / 2;
      rect(x, Math.min(y, yb), Math.max(0.5, barW - inner), Math.max(Math.abs(y - yb), v === 0 ? 0 : 1), S[k]!.colour, tip(k, i, v));
      if (tags === 'none') continue;
      const s = display(v, S[k]!.format), look = { size: 10, fill: INK2 };
      // A label under a column that reaches the foot of the chart would run into the names below it, so it is left off.
      if (tags === 'flat') { if (v >= 0) say(mid, y - 4, s, { ...look, anchor: 'middle' }); else if (y + 12 < y1) say(mid, y + 12, s, { ...look, anchor: 'middle' }); }
      else if (v >= 0) say(mid + 3.5, y - 4, s, { ...look, turn: -90 });
      else if (y + 4 + tw(s, 10, 400) < y1) say(mid + 3.5, y + 4, s, { ...look, anchor: 'end', turn: -90 });
    }
  } else if (stacked) {
    const barW = Math.min(band * (band < 6 ? 1 : 0.64), 64);
    for (let i = 0; i < N; i++) {
      let up = 0, down = 0;
      for (let k = 0; k < S.length; k++) {
        const v = vals[k]![i];
        if (!v) continue;
        const from = v > 0 ? up : down, to = from + v, ya = yOf(from), yz = yOf(to), tall = Math.abs(yz - ya);
        if (v > 0) up = to; else down = to;
        rect(xMid(i) - barW / 2, Math.min(ya, yz), barW, Math.max(tall, 1), S[k]!.colour, tip(k, i, v));
        if (d.dataLabels && tall >= 13) { const s = display(v, S[k]!.format); if (tw(s, 10, 400) <= barW - 4) say(xMid(i), (ya + yz) / 2 + 3.5, s, { size: 10, fill: onColour(S[k]!.colour), anchor: 'middle' }); }
      }
    }
  } else {
    // Line and area. An empty cell breaks the line there, so a gap in the data is seen as a gap.
    S.forEach((s, k) => {
      const v = vals[k]!, runs: number[][] = [];
      v.forEach((x, i) => { if (x === null) return; const last = runs[runs.length - 1]; if (last && last[last.length - 1] === i - 1) last.push(i); else runs.push([i]); });
      for (const run of runs) {
        const pts = run.map(i => `${q(xMid(i))} ${q(yOf(v[i]!))}`);
        if (type === 'area' && run.length > 1) marks.push({ t: 'path', d: `M${q(xMid(run[0]!))} ${q(yb)}L${pts.join('L')}L${q(xMid(run[run.length - 1]!))} ${q(yb)}Z`, fill: s.colour, opacity: 0.14 });
        if (run.length > 1) marks.push({ t: 'path', d: `M${pts.join('L')}`, stroke: s.colour, sw: 2 });
      }
      let free = -Infinity;
      v.forEach((x, i) => {
        if (x === null) return;
        const alone = v[i - 1] == null && v[i + 1] == null;
        if (N <= 30 || alone) marks.push({ t: 'dot', x: q(xMid(i)), y: q(yOf(x)), r: N <= 30 ? 2.8 : 2.2, fill: s.colour, stroke: PAPER, tip: tip(k, i, x) });
        if (d.dataLabels) { const text = display(x, s.format), w = tw(text, 10, 400), at = within(xMid(i), w); if (at - w / 2 > free + 4) { say(at, yOf(x) - 7, text, { size: 10, fill: INK2, anchor: 'middle' }); free = at + w / 2; } }
      });
    });
  }
  hline(x0, x1, yb, AXIS);
  if (mode === 'flat') cats.forEach((s, i) => say(within(xMid(i), tw(s, 11, 400)), y1 + 15, s, { anchor: 'middle' }));
  else if (mode === 'thin') cats.forEach((s, i) => { if (i % every) return; const text = fit(s, 120), w = tw(text, 11, 400); vline(xMid(i), y1, y1 + 4, AXIS); say(within(xMid(i), w), y1 + 16, text, { anchor: 'middle' }); });
  else cats.forEach((s, i) => { const room = Math.min((B - T) * 0.42, (xMid(i) - 2) / COS); say(xMid(i) + 3, y1 + 11, fit(s, room), { anchor: 'end', turn: -40 }); });
  return scene;
}

/** A chart of the workbook as it stands, laid out. Null when there is no such chart. */
export function chartScene(doc: Y.Doc, sheet: string, chart: string, o: DrawOptions & { calc?: Calc } = {}): Scene | null {
  const d = getChart(doc, sheet, chart);
  return d ? drawChart(d, readChart(doc, sheet, d, o.calc ?? calcFor(doc)), o) : null;
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** A drawn chart as a standalone SVG picture. */
export function sceneSvg(scene: Scene): string {
  const tipped = (tag: string, attrs: string, tip?: string) => (tip ? `<${tag} ${attrs}><title>${esc(tip)}</title></${tag}>` : `<${tag} ${attrs}/>`);
  const body = scene.marks.map(m => {
    switch (m.t) {
      case 'rect': return tipped('rect', `x="${m.x}" y="${m.y}" width="${m.w}" height="${m.h}" fill="${m.fill}"${m.rx ? ` rx="${m.rx}"` : ''}`, m.tip);
      case 'line': return `<line x1="${m.x1}" y1="${m.y1}" x2="${m.x2}" y2="${m.y2}" stroke="${m.stroke}" stroke-width="${m.sw ?? 1}"/>`;
      case 'path': return tipped('path', `d="${m.d}" fill="${m.fill ?? 'none'}"${m.even ? ' fill-rule="evenodd"' : ''}${m.stroke ? ` stroke="${m.stroke}" stroke-width="${m.sw ?? 1}" stroke-linejoin="round" stroke-linecap="round"` : ''}${m.opacity !== undefined ? ` opacity="${m.opacity}"` : ''}`, m.tip);
      case 'dot': return tipped('circle', `cx="${m.x}" cy="${m.y}" r="${m.r}" fill="${m.fill}"${m.stroke ? ` stroke="${m.stroke}" stroke-width="1"` : ''}${m.opacity !== undefined ? ` opacity="${m.opacity}"` : ''}`, m.tip);
      case 'text': return `<text x="${m.x}" y="${m.y}" font-size="${m.size}" fill="${m.fill}"${m.weight ? ` font-weight="${m.weight}"` : ''}${m.anchor ? ` text-anchor="${m.anchor}"` : ''}${m.turn ? ` transform="rotate(${m.turn} ${m.x} ${m.y})"` : ''}>${esc(m.s)}</text>`;
    }
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${scene.w}" height="${scene.h}" viewBox="0 0 ${scene.w} ${scene.h}" role="img" aria-label="${esc(scene.label)}" font-family="${esc(CHART_FONT)}" style="font-variant-numeric:tabular-nums">${body}</svg>`;
}
/** A chart as a standalone SVG picture, for a file, a preview or a page outside the app. Empty when there is no such chart. */
export function chartSvg(doc: Y.Doc, sheet: string, chart: string): string {
  const scene = chartScene(doc, sheet, chart);
  return scene ? sceneSvg(scene) : '';
}

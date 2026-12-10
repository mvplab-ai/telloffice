// The workbook as text for the model, as a line of text for search, and as a small picture for file cards.
import type * as Y from 'yjs';
import { FErr, type CellData, type Scalar } from './types.ts';
import { cellKey, colName, rangeName, type Rect } from './ref.ts';
import { display, generalNumber } from './format.ts';
import type { Calc } from './formula.ts';
import { calcFor, colWidth, extent, getCell, sheetIds, sheetName } from './book.ts';
import { chartLines } from './charts.ts';
import { coveredBy, describeRule, filterArea, filterColWords, filterOf, freezeOf, hiddenRows, mergeAt, mergesOf, ruleLooks, rulesOf, type Freeze } from './extras.ts';

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
/** One cell as the model reads it: text in quotes, numbers bare, a formula followed by what it works out to. */
export function cellText(d: CellData, v: Scalar): string {
  const fmt = d.s?.format;
  const value = v === null ? '""' : v instanceof FErr ? v.code : typeof v === 'string' ? JSON.stringify(clip(v, 80)) : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE')
    : fmt?.kind === 'date' ? `${display(v, fmt)} (date)` : fmt?.kind === 'percent' ? `${generalNumber(v)} (shown as ${display(v, fmt)})` : generalNumber(v);
  return d.f ? `${clip(d.f, 120)} → ${value}` : value;
}
/** The filled cells of a range, one row per line, each cell with its address. */
export function rowsText(doc: Y.Doc, id: string, rect: Rect, calc: Calc, maxRows = 200, maxChars = 12_000): { text: string; cut: boolean } {
  const lines: string[] = [];
  let chars = 0, cut = false;
  for (let r = rect.r0; r <= rect.r1; r++) {
    const parts: string[] = [];
    for (let c = rect.c0; c <= rect.c1; c++) {
      const d = getCell(doc, id, c, r);
      if (d && (d.v !== undefined || d.f)) parts.push(`${cellKey(c, r)}: ${cellText(d, calc.value(id, c, r))}`);
    }
    if (!parts.length) continue;
    if (lines.length >= maxRows || chars > maxChars) { cut = true; break; }
    const line = parts.join(' | ');
    lines.push(line); chars += line.length;
  }
  return { text: lines.join('\n'), cut };
}

/** Frozen panes in words: "Rows 1 to 3 and column A are frozen". */
export function frozenWords(f: Freeze): string {
  const rows = f.rows === 1 ? 'row 1' : f.rows ? `rows 1 to ${f.rows}` : '', cols = f.cols === 1 ? 'column A' : f.cols ? `columns A to ${colName(f.cols - 1)}` : '';
  if (!rows && !cols) return 'Nothing is frozen';
  const both = [rows, cols].filter(Boolean).join(' and ');
  return `${both[0]!.toUpperCase()}${both.slice(1)} ${f.rows + f.cols === 1 ? 'is' : 'are'} frozen: ${f.rows + f.cols === 1 ? 'it stays' : 'they stay'} in view while the rest scrolls`;
}
/** The filter of a sheet in one line: where it is, what each column lets through, and the rows it hides. */
export function filterSummary(doc: Y.Doc, id: string, calc: Calc = calcFor(doc)): string {
  const f = filterOf(doc, id);
  if (!f) return 'No filter.';
  const area = filterArea(doc, id, f), hidden = [...hiddenRows(doc, id, calc, f)].sort((a, b) => a - b), rows = area.r1 - area.r0;
  const head = (c: number) => { const v = calc.value(id, c, f.range.r0); return typeof v === 'string' && v.trim() ? `column ${colName(c)} (${JSON.stringify(clip(v.trim(), 30))})` : `column ${colName(c)}`; };
  const cols = f.cols.map(k => `${head(k.c)} ${filterColWords(k)}`).join('; ');
  if (!f.cols.length) return `Filter on ${rangeName(f.range)} (header in row ${f.range.r0 + 1}): no column limits anything, all ${rows} rows show.`;
  const which = hidden.slice(0, 40).map(r => r + 1).join(', ');
  return `Filter on ${rangeName(f.range)} (header in row ${f.range.r0 + 1}): ${cols}. ${hidden.length} of ${rows} rows hidden${hidden.length ? ` (row${hidden.length === 1 ? '' : 's'} ${which}${hidden.length > 40 ? ', …' : ''})` : ''}.`;
}
/** What a sheet has beside its cells, one short line each, for the model. Empty when it has none of it. */
export function extrasText(doc: Y.Doc, id: string, calc: Calc): string {
  const lines: string[] = [], merges = mergesOf(doc, id), fz = freezeOf(doc, id), rules = rulesOf(doc, id);
  if (merges.length) lines.push(`Merged cells: ${merges.slice(0, 40).map(rangeName).join(', ')}${merges.length > 40 ? ` and ${merges.length - 40} more` : ''}`);
  if (fz.rows || fz.cols) lines.push(`${frozenWords(fz).split(':')[0]}`);
  if (filterOf(doc, id)) lines.push(filterSummary(doc, id, calc));
  if (rules.length) lines.push(`Conditional formatting, later rules win: ${rules.slice(0, 30).map(r => `[${r.id}] ${describeRule(r)}`).join('; ')}${rules.length > 30 ? `; and ${rules.length - 30} more (use conditional_format with action "list")` : ''}`);
  return lines.join('\n');
}

/** The whole workbook for the model: every sheet with its id, name and filled range, then its rows. Long sheets are cut short. */
export function outline(doc: Y.Doc): string {
  const ids = sheetIds(doc);
  if (!ids.length) return '(the workbook has no sheets yet)';
  const calc = calcFor(doc), budget = Math.max(2_500, Math.floor(14_000 / ids.length));
  return ids.map(id => {
    const e = extent(doc, id), head = `Sheet [${id}] ${JSON.stringify(sheetName(doc, id))}`, extras = extrasText(doc, id, calc), drawn = chartLines(doc, id, calc), charts = drawn ? `\n${drawn}` : '';
    if (!e.rows) return `${head}: empty${extras ? `\n${extras}` : ''}${charts}`;
    const rect = { c0: 0, r0: 0, c1: e.cols - 1, r1: e.rows - 1 };
    const { text, cut } = rowsText(doc, id, rect, calc, 80, budget);
    return `${head}: filled range ${rangeName(rect)} (${e.rows} rows, ${e.cols} columns)\n${extras ? `${extras}\n` : ''}${text}${cut ? `\n(more rows follow; use read_cells with a range to see them)` : ''}${charts}`;
  }).join('\n\n');
}

/** Plain text of the first sheet, for file cards and search. */
export function preview(doc: Y.Doc): string {
  const id = sheetIds(doc)[0];
  if (!id) return '';
  const calc = calcFor(doc), e = extent(doc, id), out: string[] = [];
  let size = 0;
  for (let r = 0; r < e.rows && size < 600; r++) {
    const row: string[] = [];
    for (let c = 0; c < e.cols; c++) { const t = display(calc.value(id, c, r), getCell(doc, id, c, r)?.s?.format); if (t) row.push(t); }
    if (row.length) { out.push(row.join(', ')); size += out[out.length - 1]!.length; }
  }
  return out.join('\n').slice(0, 600);
}

/** One cell of the miniature: its text and the few looks that read at that size. */
export interface ThumbCell { t: string; b?: 1; c?: string; bg?: string; a?: 'c' | 'r'; /** How many columns a merged cell runs across. The cells it covers are left out of the row. */ w?: number }
/** The miniature of a workbook: the top-left corner of its first sheet. */
export interface SheetThumbData { name: string; sheets: number; w: number[]; rows: (ThumbCell | 0)[][] }
export function thumb(doc: Y.Doc, cols = 7, rows = 11): SheetThumbData | null {
  const ids = sheetIds(doc), id = ids[0];
  if (!id) return null;
  const calc = calcFor(doc), e = extent(doc, id, true), merges = mergesOf(doc, id), looks = ruleLooks(doc, id, calc);
  const nc = Math.max(4, Math.min(cols, e.cols)), nr = Math.max(6, Math.min(rows, e.rows));
  const grid: (ThumbCell | 0)[][] = [];
  for (let r = 0; r < nr; r++) {
    const row: (ThumbCell | 0)[] = [];
    for (let c = 0; c < nc; c++) {
      // A merged cell is drawn once, across its columns, and the cells it covers are skipped. Its rows below show as blanks.
      const m = merges.length ? mergeAt(merges, c, r) : undefined;
      if (m && coveredBy(merges, c, r)) { if (m.r0 !== r || c === 0) row.push(0); continue; }
      const d = getCell(doc, id, c, r), span = m ? Math.min(m.c1, nc - 1) - c + 1 : 1, look = looks?.(c, r);
      if (!d && !look?.fill) { row.push(span > 1 ? { t: '', w: span } : 0); continue; }
      const v = calc.value(id, c, r), s = d?.s, cell: ThumbCell = { t: clip(display(v, s?.format), span > 1 ? 40 : 18) };
      if (look?.bold ?? s?.bold) cell.b = 1;
      const ink = look?.color ?? s?.color, bg = look?.fill ?? s?.fill;
      if (ink) cell.c = ink;
      if (bg) cell.bg = bg;
      const align = s?.align ?? (typeof v === 'number' ? 'right' : typeof v === 'boolean' || v instanceof FErr ? 'center' : 'left');
      if (align !== 'left') cell.a = align === 'center' ? 'c' : 'r';
      if (span > 1) cell.w = span;
      row.push(cell.t || cell.bg || cell.w ? cell : 0);
    }
    grid.push(row);
  }
  return { name: sheetName(doc, id), sheets: ids.length, w: Array.from({ length: nc }, (_, c) => colWidth(doc, id, c)), rows: grid };
}

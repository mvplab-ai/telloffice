// What a sheet holds beside its cells: merged cells, frozen rows and columns, one filter, and conditional formatting rules.
// All of it is stored on the sheet in the shared workbook, so everyone sees the same view, and an agent run that
// changes any of it is undone as a whole with the rest of the run.
import * as Y from 'yjs';
import { FErr, type Scalar } from './types.ts';
import { MAX_COLS, MAX_ROWS, inRect, parseRange, rangeName, rectCells, type Rect } from './ref.ts';
import { display, generalNumber, parseInput } from './format.ts';
import { adjustFormula, moveIndex, renameSheetRefs, shiftFormula, type Calc } from './formula.ts';
import { bookOf, eachCell, extent, getCell, putCell, sheetIds, sheetName } from './book.ts';

type YSheet = Y.Map<any>;
const peek = (doc: Y.Doc, id: string): YSheet | undefined => (bookOf(doc).get('sheets') as Y.Map<YSheet> | undefined)?.get(id);
const ySheet = (doc: Y.Doc, id: string): YSheet => { const s = peek(doc, id); if (!s) throw new Error(`There is no sheet with the id ${id}.`); return s; };
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
export const touches = (a: Rect, b: Rect): boolean => a.c0 <= b.c1 && b.c0 <= a.c1 && a.r0 <= b.r1 && b.r0 <= a.r1;
const within = (inner: Rect, outer: Rect): boolean => inner.c0 >= outer.c0 && inner.c1 <= outer.c1 && inner.r0 >= outer.r0 && inner.r1 <= outer.r1;

// ---------- merged cells

/** Merged cells are kept one entry per block, under the block's name ("A1:D1"), so two people merging at once both keep theirs. */
function mergeMap(doc: Y.Doc, id: string, make = false): Y.Map<boolean> | undefined {
  const s = make ? ySheet(doc, id) : peek(doc, id);
  let m = s?.get('merges');
  if (!(m instanceof Y.Map) && make) { m = new Y.Map(); s!.set('merges', m); }
  return m instanceof Y.Map ? m : undefined;
}
/** The merged blocks of a sheet, top to bottom. */
export function mergesOf(doc: Y.Doc, id: string): Rect[] {
  const out: Rect[] = [];
  mergeMap(doc, id)?.forEach((_, k) => { const r = parseRange(k); if (r && r.r1 !== Infinity && r.c1 !== Infinity && rectCells(r) > 1) out.push(r); });
  return out.sort((a, b) => a.r0 - b.r0 || a.c0 - b.c0);
}
/** The merged block a cell belongs to, if any. */
export const mergeAt = (list: Rect[], c: number, r: number): Rect | undefined => { for (const m of list) if (inRect(m, c, r)) return m; return undefined; };
/** True for a cell that a merged block covers and that is not the block's own top-left cell. Such a cell shows nothing. */
export const coveredBy = (list: Rect[], c: number, r: number): Rect | undefined => { const m = mergeAt(list, c, r); return m && (m.c0 !== c || m.r0 !== r) ? m : undefined; };
/** A block grown until no merged cell is cut by its edge, as a selection does. */
export function growToMerges(list: Rect[], rect: Rect): Rect {
  let out = rect;
  for (let grew = list.length > 0; grew;) {
    grew = false;
    for (const m of list) if (touches(m, out) && !within(m, out)) { out = { c0: Math.min(out.c0, m.c0), r0: Math.min(out.r0, m.r0), c1: Math.max(out.c1, m.c1), r1: Math.max(out.r1, m.r1) }; grew = true; }
  }
  return out;
}
/** Record a merged block as it is, without touching cells. For copies of blocks that were merged already. */
export function putMerge(doc: Y.Doc, id: string, rect: Rect): void {
  if (rect.r1 === Infinity || rect.c1 === Infinity || rectCells(rect) < 2) return;
  mergeMap(doc, id, true)!.set(rangeName(rect), true);
}
/**
 * Merge a block into one cell. The top-left cell keeps what it holds; if it is empty it takes the first content in the
 * block. Every other cell of the block is emptied, and merged cells the block overlaps become part of it.
 */
export function mergeCells(doc: Y.Doc, id: string, rect: Rect): { rect: Rect; dropped: number } {
  const all = mergesOf(doc, id), area = growToMerges(all, rect);
  const map = mergeMap(doc, id, true)!;
  for (const m of all) if (touches(m, area)) map.delete(rangeName(m));
  if (rectCells(area) < 2) return { rect: area, dropped: 0 };
  const filled: [number, number][] = [];
  eachCell(doc, id, area, (d, c, r) => { if (d.v !== undefined || d.f) filled.push([c, r]); });
  const first = filled[0];
  if (first && (first[0] !== area.c0 || first[1] !== area.r0)) {
    const src = getCell(doc, id, first[0], first[1])!, top = getCell(doc, id, area.c0, area.r0);
    putCell(doc, id, area.c0, area.r0, { v: src.v, f: src.f, s: top?.s ?? src.s });
  }
  for (const [c, r] of filled) if (c !== area.c0 || r !== area.r0) putCell(doc, id, c, r, { s: getCell(doc, id, c, r)?.s });
  map.set(rangeName(area), true);
  return { rect: area, dropped: Math.max(0, filled.length - 1) };
}
/** Split every merged cell that a block touches. Returns how many were split. */
export function unmergeCells(doc: Y.Doc, id: string, rect: Rect): number {
  const map = mergeMap(doc, id);
  if (!map?.size) return 0;
  let n = 0;
  for (const m of mergesOf(doc, id)) if (touches(m, rect)) { map.delete(rangeName(m)); n++; }
  return n;
}

// ---------- frozen rows and columns

/** How many rows at the top and columns at the left stay in view while the rest scrolls. */
export interface Freeze { rows: number; cols: number }
export const FREEZE_MAX_ROWS = 50, FREEZE_MAX_COLS = 20;
const count = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(Math.floor(v), max) : 0);
export function freezeOf(doc: Y.Doc, id: string): Freeze {
  const f = peek(doc, id)?.get('freeze') as Partial<Freeze> | undefined;
  return { rows: count(f?.rows, FREEZE_MAX_ROWS), cols: count(f?.cols, FREEZE_MAX_COLS) };
}
export function setFreeze(doc: Y.Doc, id: string, rows: number, cols: number): Freeze {
  const s = ySheet(doc, id), next = { rows: count(rows, FREEZE_MAX_ROWS), cols: count(cols, FREEZE_MAX_COLS) }, old = freezeOf(doc, id);
  if (next.rows === old.rows && next.cols === old.cols) return next;
  if (!next.rows && !next.cols) s.delete('freeze'); else s.set('freeze', next);
  return next;
}

// ---------- the filter

export const FILTER_OPS = ['contains', 'not_contains', 'equals', 'not_equals', 'greater', 'greater_equal', 'less', 'less_equal', 'empty', 'not_empty'] as const;
export type FilterOp = (typeof FILTER_OPS)[number];
/**
 * What one column of a filtered table lets through. `show` lists the only texts to keep and `hide` the texts to drop, both
 * as the cells display them ("" is a blank cell). `op` and `value` are a test on top of that.
 */
export interface FilterCol { c: number; show?: string[]; hide?: string[]; op?: FilterOp; value?: string | number }
/** The one filter of a sheet: a table whose first row is its header, and the columns that hide rows. */
export interface SheetFilter { range: Rect; cols: FilterCol[] }

export function filterOf(doc: Y.Doc, id: string): SheetFilter | null {
  const f = peek(doc, id)?.get('filter') as { range?: string; cols?: FilterCol[] } | undefined;
  const range = typeof f?.range === 'string' ? parseRange(f.range) : null;
  if (!range || range.r1 === Infinity || range.c1 === Infinity) return null;
  return { range, cols: (Array.isArray(f!.cols) ? f!.cols : []).filter(k => k && Number.isInteger(k.c) && k.c >= range.c0 && k.c <= range.c1) };
}
const limits = (k: FilterCol): boolean => !!k.show || !!k.hide?.length || !!k.op;
/** Put a filter on a sheet, change it, or take it away with null. Columns that no longer limit anything are dropped. */
export function setFilter(doc: Y.Doc, id: string, f: SheetFilter | null): void {
  const s = ySheet(doc, id);
  if (!f || f.range.r1 === Infinity || f.range.c1 === Infinity) { if (s.has('filter')) s.delete('filter'); return; }
  const cols = f.cols.filter(k => k.c >= f.range.c0 && k.c <= f.range.c1 && limits(k)).sort((a, b) => a.c - b.c).map(k => {
    const out: FilterCol = { c: k.c };
    if (k.show) out.show = [...new Set(k.show.map(String))]; else if (k.hide?.length) out.hide = [...new Set(k.hide.map(String))];
    if (k.op) { out.op = k.op; if (k.value !== undefined && k.op !== 'empty' && k.op !== 'not_empty') out.value = k.value; }
    return out;
  });
  const next = { range: rangeName(f.range), cols };
  if (JSON.stringify(s.get('filter')) !== JSON.stringify(next)) s.set('filter', next);
}
/** The rows a filter really covers: its range down to the last filled row, and on over rows added straight under the table. */
export function filterArea(doc: Y.Doc, id: string, f: SheetFilter): Rect {
  const e = extent(doc, id);
  let r1 = Math.min(f.range.r1, Math.max(e.rows - 1, f.range.r0));
  const filledRow = (r: number) => { for (let c = f.range.c0; c <= f.range.c1; c++) { const d = getCell(doc, id, c, r); if (d && (d.v !== undefined || d.f)) return true; } return false; };
  while (r1 >= f.range.r1 && r1 + 1 < e.rows && filledRow(r1 + 1)) r1++;
  return { ...f.range, r1 };
}
const low = (s: string) => s.trim().toLowerCase();
/** A test such as "greater than 10" or "contains north", on a cell's value and the text it shows. */
export function condition(op: FilterOp, value?: string | number | boolean | null): (v: Scalar, text: string) => boolean {
  const raw = value === undefined || value === null ? '' : typeof value === 'number' ? generalNumber(value) : String(value), want = low(raw);
  const p = typeof value === 'number' ? value : parseInput(raw).v;
  const blank = (v: Scalar) => v === null || v === '';
  switch (op) {
    case 'empty': return v => blank(v);
    case 'not_empty': return v => !blank(v);
    case 'contains': return (_, t) => t.toLowerCase().includes(want);
    case 'not_contains': return (_, t) => !t.toLowerCase().includes(want);
    case 'equals': case 'not_equals': {
      const eq = (v: Scalar, t: string) => (typeof p === 'number' && typeof v === 'number' ? Math.abs(v - p) <= 1e-9 * Math.max(1, Math.abs(p)) : low(t) === want);
      return op === 'equals' ? eq : (v, t) => !eq(v, t);
    }
    default: return (v, t) => {
      if (blank(v) || v instanceof FErr) return false;
      let d: number;
      if (typeof p === 'number') { if (typeof v !== 'number') return false; d = v - p; }
      else { if (typeof v === 'number') return false; const x = low(t); d = x < want ? -1 : x > want ? 1 : 0; }
      return op === 'greater' ? d > 0 : op === 'greater_equal' ? d >= 0 : op === 'less' ? d < 0 : d <= 0;
    };
  }
}
/** Whether a cell passes one column of the filter. */
export function filterTest(k: FilterCol): (v: Scalar, text: string) => boolean {
  const list = k.show ?? k.hide, set = list ? new Set(list.map(low)) : null, showing = !!k.show;
  const cond = k.op ? condition(k.op, k.value) : null;
  return (v, text) => (!set || set.has(low(text)) === showing) && (!cond || cond(v, text));
}
/** The rows the filter hides right now. Worked out from the cells, so it follows every change to them. */
export function hiddenRows(doc: Y.Doc, id: string, calc: Calc, f: SheetFilter | null = filterOf(doc, id)): Set<number> {
  const out = new Set<number>();
  if (!f || !f.cols.length) return out;
  const area = filterArea(doc, id, f), tests = f.cols.map(k => ({ c: k.c, ok: filterTest(k) }));
  for (let r = area.r0 + 1; r <= area.r1; r++) for (const t of tests) {
    const v = calc.value(id, t.c, r);
    if (!t.ok(v, display(v, getCell(doc, id, t.c, r)?.s?.format))) { out.add(r); break; }
  }
  return out;
}
/** The different texts one column of the filtered table shows, with how many rows show each, for the checklist. Blank is "". */
export function filterValues(doc: Y.Doc, id: string, calc: Calc, c: number, max = 1000): { text: string; n: number }[] {
  const f = filterOf(doc, id);
  if (!f) return [];
  const area = filterArea(doc, id, f), seen = new Map<string, { text: string; n: number; v: Scalar }>();
  for (let r = area.r0 + 1; r <= area.r1; r++) {
    const v = calc.value(id, c, r), text = display(v, getCell(doc, id, c, r)?.s?.format).trim(), hit = seen.get(text.toLowerCase());
    if (hit) hit.n++; else if (seen.size < max) seen.set(text.toLowerCase(), { text, n: 1, v });
  }
  return [...seen.values()].sort((a, b) => {
    if ((a.text === '') !== (b.text === '')) return a.text === '' ? 1 : -1;
    if (typeof a.v === 'number' && typeof b.v === 'number') return a.v - b.v;
    return a.text.localeCompare(b.text, 'en', { numeric: true, sensitivity: 'base' });
  }).map(({ text, n }) => ({ text, n }));
}
const quote = (s: string) => (s === '' ? 'blank' : JSON.stringify(s));
const OP_WORDS: Record<FilterOp, string> = { contains: 'contains', not_contains: 'does not contain', equals: 'equals', not_equals: 'does not equal', greater: 'greater than', greater_equal: 'at least', less: 'less than', less_equal: 'at most', empty: 'is empty', not_empty: 'is not empty' };
const valueWords = (v: string | number | undefined) => (v === undefined ? '' : typeof v === 'number' ? ` ${generalNumber(v)}` : ` ${JSON.stringify(v)}`);
/** One column of a filter in words: 'shows only "Done"' or 'greater than 10'. */
export function filterColWords(k: FilterCol): string {
  const parts: string[] = [];
  const some = (list: string[]) => `${list.slice(0, 6).map(quote).join(', ')}${list.length > 6 ? ` and ${list.length - 6} more` : ''}`;
  if (k.show) parts.push(k.show.length ? `shows only ${some(k.show)}` : 'shows nothing'); else if (k.hide?.length) parts.push(`hides ${some(k.hide)}`);
  if (k.op) parts.push(`${OP_WORDS[k.op]}${k.op === 'empty' || k.op === 'not_empty' ? '' : valueWords(k.value)}`);
  return parts.join(' and ');
}

// ---------- conditional formatting

export const RULE_KINDS = ['greater', 'greater_equal', 'less', 'less_equal', 'between', 'not_between', 'equal', 'not_equal', 'contains', 'not_contains', 'empty', 'not_empty', 'duplicate', 'top', 'bottom', 'above_average', 'below_average', 'formula', 'scale'] as const;
export type RuleKind = (typeof RULE_KINDS)[number];
/** What a rule does to the cells it matches. */
export interface RuleLook { fill?: string; color?: string; bold?: boolean; italic?: boolean }
/**
 * One conditional formatting rule. `range` is kept as written ("D2:D40", "D:D"). `value` and `value2` are what the cell is
 * compared with (text that starts with "=" is worked out as a formula). `formula` is for the kind "formula" and is written
 * for the top-left cell of the range. `scale` holds two or three colours, lowest value first, for the kind "scale".
 */
export interface Rule { id: string; range: string; kind: RuleKind; value?: string | number; value2?: string | number; formula?: string; look?: RuleLook; scale?: string[] }
export const DEFAULT_LOOK: RuleLook = { fill: '#FDE2E2', color: '#B42318' };
export const DEFAULT_SCALE = ['#F8696B', '#FFEB84', '#63BE7B'];

function ruleArr(doc: Y.Doc, id: string, make = false): Y.Array<Rule> | undefined {
  const s = make ? ySheet(doc, id) : peek(doc, id);
  let a = s?.get('rules');
  if (!(a instanceof Y.Array) && make) { a = new Y.Array(); s!.set('rules', a); }
  return a instanceof Y.Array ? a : undefined;
}
/** The rules of a sheet in order. Where two apply to a cell, the later one wins. */
export const rulesOf = (doc: Y.Doc, id: string): Rule[] => (ruleArr(doc, id)?.toArray() ?? []).filter(r => r && typeof r.range === 'string' && (RULE_KINDS as readonly string[]).includes(r.kind));
function tidyRule(rule: Rule): Rule {
  const out: Rule = { id: rule.id, range: rule.range, kind: rule.kind };
  const two = rule.kind === 'between' || rule.kind === 'not_between';
  const valued = two || ['greater', 'greater_equal', 'less', 'less_equal', 'equal', 'not_equal', 'contains', 'not_contains', 'top', 'bottom'].includes(rule.kind);
  if (valued && rule.value !== undefined && rule.value !== '') out.value = rule.value;
  if (two && rule.value2 !== undefined && rule.value2 !== '') out.value2 = rule.value2;
  if (rule.kind === 'formula' && rule.formula) out.formula = rule.formula;
  if (rule.kind === 'scale') out.scale = (rule.scale?.length === 2 || rule.scale?.length === 3 ? rule.scale : DEFAULT_SCALE).slice();
  else {
    const l = rule.look ?? {}, look: RuleLook = {};
    if (l.fill) look.fill = l.fill;
    if (l.color) look.color = l.color;
    if (l.bold) look.bold = true;
    if (l.italic) look.italic = true;
    out.look = Object.keys(look).length ? look : { ...DEFAULT_LOOK };
  }
  return out;
}
/** Add a rule, at the end unless a place is given. It gets a short id of its own, such as "r3". */
export function addRule(doc: Y.Doc, id: string, rule: Omit<Rule, 'id'>, index?: number): Rule {
  const arr = ruleArr(doc, id, true)!, taken = new Set(arr.toArray().map(r => r?.id));
  let n = arr.length + 1;
  while (taken.has(`r${n}`)) n++;
  const made = tidyRule({ ...rule, id: `r${n}` });
  arr.insert(Math.max(0, Math.min(index ?? arr.length, arr.length)), [made]);
  return made;
}
const ruleIndex = (arr: Y.Array<Rule> | undefined, ruleId: string) => (arr ? arr.toArray().findIndex(r => r?.id === ruleId) : -1);
/** Change a rule in place. False when there is no rule with that id. */
export function updateRule(doc: Y.Doc, id: string, ruleId: string, next: Omit<Rule, 'id'>): boolean {
  const arr = ruleArr(doc, id), at = ruleIndex(arr, ruleId);
  if (at < 0) return false;
  const made = tidyRule({ ...next, id: ruleId });
  if (JSON.stringify(arr!.get(at)) !== JSON.stringify(made)) { arr!.delete(at, 1); arr!.insert(at, [made]); }
  return true;
}
export function removeRule(doc: Y.Doc, id: string, ruleId: string): boolean {
  const arr = ruleArr(doc, id), at = ruleIndex(arr, ruleId);
  if (at < 0) return false;
  arr!.delete(at, 1);
  return true;
}
/** Move a rule to another place in the order. Later rules win, so the last one is the strongest. */
export function moveRule(doc: Y.Doc, id: string, ruleId: string, to: number): boolean {
  const arr = ruleArr(doc, id), at = ruleIndex(arr, ruleId);
  if (at < 0) return false;
  const rule = arr!.get(at), index = Math.max(0, Math.min(to, arr!.length - 1));
  if (index !== at) { arr!.delete(at, 1); arr!.insert(index, [rule]); }
  return true;
}
export function clearRules(doc: Y.Doc, id: string): number {
  const arr = ruleArr(doc, id), n = arr?.length ?? 0;
  if (n) arr!.delete(0, n);
  return n;
}

const KIND_WORDS: Record<RuleKind, string> = {
  greater: 'greater than', greater_equal: 'at least', less: 'less than', less_equal: 'at most', between: 'between', not_between: 'not between', equal: 'equal to', not_equal: 'not equal to',
  contains: 'text contains', not_contains: 'text does not contain', empty: 'is empty', not_empty: 'is not empty', duplicate: 'duplicate values', top: 'top', bottom: 'bottom',
  above_average: 'above average', below_average: 'below average', formula: 'formula', scale: 'colour scale',
};
/** What a rule tests, in words: "greater than 100", "top 3", "formula =$D2>5". */
export function ruleWords(rule: Rule): string {
  const w = KIND_WORDS[rule.kind], v = (x: string | number | undefined) => (x === undefined ? '?' : typeof x === 'number' ? generalNumber(x) : x.startsWith('=') || typeof parseInput(x).v === 'number' ? x : JSON.stringify(x));
  switch (rule.kind) {
    case 'between': case 'not_between': return `${w} ${v(rule.value)} and ${v(rule.value2)}`;
    case 'top': case 'bottom': return `${w} ${v(rule.value ?? 10)}`;
    case 'contains': case 'not_contains': return `${w} ${JSON.stringify(String(rule.value ?? ''))}`;
    case 'formula': return `${w} ${rule.formula ?? ''}`;
    case 'scale': return `${w} ${(rule.scale ?? DEFAULT_SCALE).join(' → ')}`;
    case 'empty': case 'not_empty': case 'duplicate': case 'above_average': case 'below_average': return w;
    default: return `${w} ${v(rule.value)}`;
  }
}
/** A rule on one line, for the model and for lists: "D7:D18 text contains "Done" → fill #DDEEE4, bold". */
export function describeRule(rule: Rule): string {
  const l = rule.look ?? {}, look = [l.fill && `fill ${l.fill}`, l.color && `text ${l.color}`, l.bold && 'bold', l.italic && 'italic'].filter(Boolean).join(', ');
  return `${rule.range} ${ruleWords(rule)}${rule.kind === 'scale' ? '' : ` → ${look || 'no change'}`}`;
}

const hex = (c: string): [number, number, number] => { const m = /^#?([0-9a-f]{6})$/i.exec(c.trim()); const n = m ? parseInt(m[1]!, 16) : 0xffffff; return [n >> 16, (n >> 8) & 255, n & 255]; };
/** The colour part of the way from one colour to another. */
export function mix(a: string, b: string, t: number): string {
  const x = hex(a), y = hex(b), k = Math.max(0, Math.min(1, t));
  return `#${x.map((v, i) => Math.round(v + (y[i]! - v) * k).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}
const KIND_OP: Partial<Record<RuleKind, FilterOp>> = { greater: 'greater', greater_equal: 'greater_equal', less: 'less', less_equal: 'less_equal', equal: 'equals', not_equal: 'not_equals', contains: 'contains', not_contains: 'not_contains', empty: 'empty', not_empty: 'not_empty' };

/** The test of one rule, built the first time a cell in its range is drawn. Rules that look at the whole range (top 3, duplicates, average, scale) read it once here. */
function tester(doc: Y.Doc, id: string, calc: Calc, rule: Rule, rect: Rect): (c: number, r: number) => RuleLook | null {
  const look = rule.look ?? DEFAULT_LOOK, val = (c: number, r: number) => calc.value(id, c, r), never = () => null;
  const shownAt = (v: Scalar, c: number, r: number) => display(v, getCell(doc, id, c, r)?.s?.format);
  /** A value to compare with: a number, text, or a formula worked out as if it sat in the first cell of the range. */
  const lit = (x: string | number | undefined): string | number | boolean | undefined => {
    if (typeof x !== 'string' || !x.startsWith('=') || x.length < 2) return x;
    const v = calc.run(x, id, rect.c0, rect.r0);
    return v instanceof FErr || v === null ? undefined : v;
  };
  const number = (x: string | number | undefined): number | null => { const v = lit(x), p = typeof v === 'string' ? parseInput(v).v : v; return typeof p === 'number' ? p : null; };
  const whole = (): Rect => { const e = extent(doc, id); return { ...rect, r1: Math.min(rect.r1, e.rows - 1), c1: Math.min(rect.c1, e.cols - 1) }; };
  const numbers = (): number[] => { const out: number[] = []; eachCell(doc, id, whole(), (_, c, r) => { const v = val(c, r); if (typeof v === 'number') out.push(v); }); return out; };
  const onNumber = (ok: (n: number) => boolean) => (c: number, r: number) => { const v = val(c, r); return typeof v === 'number' && ok(v) ? look : null; };
  const op = KIND_OP[rule.kind];
  if (op) {
    const given = lit(rule.value);
    if (given === undefined && op !== 'empty' && op !== 'not_empty') return never;
    const ok = condition(op, given);
    return (c, r) => { const v = val(c, r); return ok(v, shownAt(v, c, r)) ? look : null; };
  }
  switch (rule.kind) {
    case 'between': case 'not_between': {
      const a = number(rule.value), b = number(rule.value2);
      if (a === null || b === null) return never;
      const lo = Math.min(a, b), hi = Math.max(a, b), inside = rule.kind === 'between';
      return onNumber(n => (n >= lo && n <= hi) === inside);
    }
    case 'duplicate': {
      const seen = new Map<string, number>(), key = (v: Scalar) => (v === null || v === '' || v instanceof FErr ? null : `${typeof v}:${String(v).trim().toLowerCase()}`);
      eachCell(doc, id, whole(), (_, c, r) => { const k = key(val(c, r)); if (k) seen.set(k, (seen.get(k) ?? 0) + 1); });
      return (c, r) => { const k = key(val(c, r)); return k && (seen.get(k) ?? 0) > 1 ? look : null; };
    }
    case 'top': case 'bottom': {
      const n = Math.max(1, Math.floor(number(rule.value ?? 10) ?? 10)), top = rule.kind === 'top';
      const ns = numbers().sort((x, y) => (top ? y - x : x - y));
      if (!ns.length) return never;
      const edge = ns[Math.min(n, ns.length) - 1]!;
      return onNumber(v => (top ? v >= edge : v <= edge));
    }
    case 'above_average': case 'below_average': {
      const ns = numbers();
      if (!ns.length) return never;
      const mean = ns.reduce((s, v) => s + v, 0) / ns.length, above = rule.kind === 'above_average';
      return onNumber(v => (above ? v > mean : v < mean));
    }
    case 'formula': {
      const f = rule.formula;
      if (!f || !f.startsWith('=')) return never;
      return (c, r) => { const v = calc.run(shiftFormula(f, c - rect.c0, r - rect.r0), id, c, r); return v === true || (typeof v === 'number' && v !== 0) ? look : null; };
    }
    case 'scale': {
      const cols = rule.scale?.length === 2 || rule.scale?.length === 3 ? rule.scale : DEFAULT_SCALE, ns = numbers().sort((x, y) => x - y);
      if (!ns.length) return never;
      const lo = ns[0]!, hi = ns[ns.length - 1]!, mid = ns.length % 2 ? ns[ns.length >> 1]! : (ns[(ns.length >> 1) - 1]! + ns[ns.length >> 1]!) / 2;
      const part = (v: number, a: number, b: number) => (b > a ? (v - a) / (b - a) : 0);
      return (c, r) => {
        const v = val(c, r);
        if (typeof v !== 'number') return null;
        if (cols.length === 2) return { fill: mix(cols[0]!, cols[1]!, part(v, lo, hi)) };
        return { fill: v <= mid ? mix(cols[0]!, cols[1]!, mid > lo ? part(v, lo, mid) : 1) : mix(cols[1]!, cols[2]!, part(v, mid, hi)) };
      };
    }
    default: return never;
  }
}
/** How the rules of a sheet change the look of a cell, or null when the sheet has no rules. Make a new one after any change. */
export function ruleLooks(doc: Y.Doc, id: string, calc: Calc): ((c: number, r: number) => RuleLook | null) | null {
  const made: { rect: Rect; at(c: number, r: number): RuleLook | null }[] = [];
  for (const rule of rulesOf(doc, id)) {
    const rect = parseRange(rule.range);
    if (!rect) continue;
    let test: ((c: number, r: number) => RuleLook | null) | undefined;
    made.push({ rect, at: (c, r) => (test ??= tester(doc, id, calc, rule, rect))(c, r) });
  }
  if (!made.length) return null;
  return (c, r) => {
    let out: RuleLook | null = null;
    for (const k of made) if (inRect(k.rect, c, r)) { const l = k.at(c, r); if (l) out = Object.assign({}, out, l); }
    return out;
  };
}

// ---------- keeping all of it in step with the sheet

/** Where a block ends up after lines are inserted or deleted. It grows when lines are inserted inside it and shrinks when some of its lines go. Null when none of it is left. */
export function shiftRect(rect: Rect, axis: 'row' | 'col', at: number, n: number): Rect | null {
  const lo = axis === 'row' ? rect.r0 : rect.c0, hi = axis === 'row' ? rect.r1 : rect.c1, max = (axis === 'row' ? MAX_ROWS : MAX_COLS) - 1;
  let a = moveIndex(lo, at, n), b = hi === Infinity ? Infinity : moveIndex(hi, at, n);
  if (a === null && b === null) return null;
  if (a === null) a = at;
  if (b === null) b = at - 1;
  if (b !== Infinity) b = Math.min(b, max);
  if (b < a || a > max) return null;
  return axis === 'row' ? { ...rect, r0: a, r1: b } : { ...rect, c0: a, c1: b };
}
/** Called when rows or columns are inserted or deleted on sheet `id`: merged cells, frozen panes, the filter and the rules follow. */
export function shiftExtras(doc: Y.Doc, id: string, axis: 'row' | 'col', at: number, n: number): void {
  const map = mergeMap(doc, id);
  if (map?.size) {
    const next = new Set<string>();
    for (const m of mergesOf(doc, id)) { const to = shiftRect(m, axis, at, n); if (to && rectCells(to) > 1) next.add(rangeName(to)); }
    for (const k of [...map.keys()]) if (!next.has(k)) map.delete(k);
    for (const k of next) if (!map.has(k)) map.set(k, true);
  }
  const fz = freezeOf(doc, id), had = axis === 'row' ? fz.rows : fz.cols;
  if (had) {
    const now = n > 0 ? (at < had ? had + n : had) : had - Math.max(0, Math.min(had, at - n) - Math.min(had, at));
    if (now !== had) setFreeze(doc, id, axis === 'row' ? now : fz.rows, axis === 'col' ? now : fz.cols);
  }
  const f = filterOf(doc, id);
  if (f) {
    const range = shiftRect(f.range, axis, at, n), headerGone = axis === 'row' && moveIndex(f.range.r0, at, n) === null;
    if (!range || headerGone) setFilter(doc, id, null);
    else setFilter(doc, id, { range, cols: axis === 'row' ? f.cols : f.cols.flatMap(k => { const c = moveIndex(k.c, at, n); return c === null ? [] : [{ ...k, c }]; }) });
  }
  const target = sheetName(doc, id);
  for (const sid of sheetIds(doc)) {
    const arr = ruleArr(doc, sid);
    if (!arr?.length) continue;
    const own = sheetName(doc, sid), fix = <T>(x: T): T => (typeof x === 'string' && x.startsWith('=') ? (adjustFormula(x, own, target, axis, at, n) as T) : x);
    let changed = false;
    const next = arr.toArray().flatMap(rule => {
      let out = rule;
      if (sid === id) {
        const rect = parseRange(rule.range), to = rect && shiftRect(rect, axis, at, n);
        if (!to) { changed = true; return []; }
        if (rangeName(to) !== rangeName(rect!)) out = { ...out, range: rangeName(to) };
      }
      const formula = fix(out.formula), value = fix(out.value), value2 = fix(out.value2);
      if (formula !== out.formula || value !== out.value || value2 !== out.value2) out = tidyRule({ ...out, formula, value, value2 });
      if (out !== rule) changed = true;
      return [out];
    });
    if (changed) { arr.delete(0, arr.length); if (next.length) arr.insert(0, next); }
  }
}
/** A copy of a sheet takes its merged cells, frozen panes, filter and rules along. */
export function copyExtras(doc: Y.Doc, from: string, to: string): void {
  for (const m of mergesOf(doc, from)) putMerge(doc, to, m);
  const fz = freezeOf(doc, from);
  if (fz.rows || fz.cols) setFreeze(doc, to, fz.rows, fz.cols);
  const f = filterOf(doc, from);
  if (f) setFilter(doc, to, clone(f));
  const rules = rulesOf(doc, from);
  if (rules.length) ruleArr(doc, to, true)!.insert(0, clone(rules));
}
/** Rules that read another sheet by name follow when that sheet is renamed. */
export function renameExtras(doc: Y.Doc, from: string, to: string): void {
  for (const sid of sheetIds(doc)) {
    const arr = ruleArr(doc, sid);
    arr?.toArray().forEach((rule, i) => {
      const fix = <T>(x: T): T => (typeof x === 'string' && x.startsWith('=') && x.includes('!') ? (renameSheetRefs(x, from, to) as T) : x);
      const formula = fix(rule.formula), value = fix(rule.value), value2 = fix(rule.value2);
      if (formula !== rule.formula || value !== rule.value || value2 !== rule.value2) { arr.delete(i, 1); arr.insert(i, [tidyRule({ ...rule, formula, value, value2 })]); }
    });
  }
}

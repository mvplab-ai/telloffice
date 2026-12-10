// The formula engine: reads formula text, works out its value, and rewrites cell references when cells move.
// Written here rather than taken from a library so that TellOffice stays small and under one licence.
import { E, FErr, type Prim, type Scalar, type Val } from './types.ts';
import { MAX_COLS, MAX_ROWS, colIndex, colName } from './ref.ts';
import { FUNCTIONS } from './functions.ts';
import { compare, num, one, str, truthy, type Ctx, type Source } from './coerce.ts';

// ---------- reading the text

interface Tok { t: 'num' | 'str' | 'sheet' | 'cell' | 'cols' | 'rows' | 'name' | 'err' | 'op'; x: string; s: number; e: number }
const RULES: [Tok['t'] | 'ws', RegExp][] = [
  ['ws', /\s+/y],
  ['str', /"(?:[^"]|"")*"/y],
  ['err', /#(?:DIV\/0!|N\/A|NAME\?|REF!|VALUE!|CYCLE!|NUM!|ERROR!)/y],
  ['sheet', /(?:'(?:[^']|'')+'|[A-Za-z_][\w.]*)!/y],
  ['cell', /\$?[A-Za-z]{1,3}\$?[1-9]\d{0,6}(?![\w(])/y],
  ['cols', /\$?[A-Za-z]{1,3}:\$?[A-Za-z]{1,3}(?![\w($])/y],
  ['rows', /\$?[1-9]\d{0,6}:\$?[1-9]\d{0,6}(?![\w.])/y],
  ['num', /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y],
  ['name', /[A-Za-z_][\w.]*/y],
  ['op', /<=|>=|<>|[-+*/^&=<>%(),:;]/y],
];
function tokenize(src: string, from: number): Tok[] | null {
  const out: Tok[] = [];
  let i = from;
  scan: while (i < src.length) {
    for (const [t, rx] of RULES) {
      rx.lastIndex = i;
      const m = rx.exec(src);
      if (!m) continue;
      if (t !== 'ws') out.push({ t, x: m[0], s: i, e: i + m[0].length });
      i += m[0].length;
      continue scan;
    }
    return null;
  }
  return out;
}
const unquote = (sheetTok: string) => { const n = sheetTok.slice(0, -1); return n.startsWith("'") ? n.slice(1, -1).replace(/''/g, "'") : n; };

type Node =
  | { t: 'val'; v: Prim | null } | { t: 'err'; v: FErr }
  | { t: 'ref'; sheet?: string; c: number; r: number }
  | { t: 'range'; sheet?: string; c0: number; r0: number; c1: number; r1: number }
  | { t: 'un'; op: string; x: Node } | { t: 'pct'; x: Node }
  | { t: 'bin'; op: string; l: Node; r: Node }
  | { t: 'call'; name: string; args: Node[] };

const cellParts = (x: string) => { const m = /^(\$?)([A-Za-z]{1,3})(\$?)(\d+)$/.exec(x)!; return { ac: !!m[1], c: colIndex(m[2]!), ar: !!m[3], r: Number(m[4]) - 1 }; };

function parse(src: string): Node {
  const read = tokenize(src, src.startsWith('=') ? 1 : 0);
  if (!read || !read.length) throw E.syntax;
  const toks: Tok[] = read;
  let i = 0;
  const isOp = (...xs: string[]) => toks[i]?.t === 'op' && xs.includes(toks[i]!.x);
  const expect = (x: string) => { if (!isOp(x)) throw E.syntax; i++; };
  const chain = (next: () => Node, ...ops: string[]) => () => { let l = next(); while (isOp(...ops)) { const op = toks[i++]!.x; l = { t: 'bin', op, l, r: next() }; } return l; };
  function ref(k: Tok, sheet?: string): Node {
    if (k.t === 'cell') {
      const a = cellParts(k.x);
      if (isOp(':') && toks[i + 1]?.t === 'cell') {
        const b = cellParts(toks[i + 1]!.x); i += 2;
        return { t: 'range', sheet, c0: Math.min(a.c, b.c), r0: Math.min(a.r, b.r), c1: Math.max(a.c, b.c), r1: Math.max(a.r, b.r) };
      }
      return { t: 'ref', sheet, c: a.c, r: a.r };
    }
    const [p, q] = k.x.replace(/\$/g, '').split(':') as [string, string];
    if (k.t === 'cols') { const x = colIndex(p), y = colIndex(q); return { t: 'range', sheet, c0: Math.min(x, y), c1: Math.max(x, y), r0: 0, r1: Infinity }; }
    if (k.t === 'rows') { const x = Number(p) - 1, y = Number(q) - 1; return { t: 'range', sheet, r0: Math.min(x, y), r1: Math.max(x, y), c0: 0, c1: Infinity }; }
    throw E.syntax;
  }
  function prim(): Node {
    const k = toks[i++];
    if (!k) throw E.syntax;
    switch (k.t) {
      case 'num': return { t: 'val', v: Number(k.x) };
      case 'str': return { t: 'val', v: k.x.slice(1, -1).replace(/""/g, '"') };
      case 'err': return { t: 'err', v: new FErr(k.x) };
      case 'sheet': { const n = toks[i++]; if (!n) throw E.syntax; return ref(n, unquote(k.x)); }
      case 'cell': case 'cols': case 'rows': return ref(k);
      case 'name': {
        const up = k.x.toUpperCase();
        if (isOp('(')) {
          i++;
          const args: Node[] = [];
          if (!isOp(')')) for (;;) {
            args.push(isOp(',', ';', ')') ? { t: 'val', v: null } : cmp());
            if (isOp(',', ';')) { i++; continue; }
            break;
          }
          expect(')');
          return { t: 'call', name: up, args };
        }
        if (up === 'TRUE' || up === 'FALSE') return { t: 'val', v: up === 'TRUE' };
        throw E.name;
      }
      default:
        if (k.x === '(') { const x = cmp(); expect(')'); return x; }
        throw E.syntax;
    }
  }
  const post = (): Node => { let x = prim(); while (isOp('%')) { i++; x = { t: 'pct', x }; } return x; };
  const unary = (): Node => (isOp('-', '+') ? { t: 'un', op: toks[i++]!.x, x: unary() } : post());
  const pow = chain(unary, '^'), mul = chain(pow, '*', '/'), add = chain(mul, '+', '-'), cat = chain(add, '&');
  const cmp: () => Node = chain(cat, '=', '<>', '<', '>', '<=', '>=');
  const out = cmp();
  if (i < toks.length) throw E.syntax;
  return out;
}
const parsed = new Map<string, Node | FErr>();
function parseCached(src: string): Node {
  let hit = parsed.get(src);
  if (hit === undefined) {
    try { hit = parse(src); } catch (e) { hit = e instanceof FErr ? e : E.syntax; }
    if (parsed.size > 20_000) parsed.clear();
    parsed.set(src, hit);
  }
  if (hit instanceof FErr) throw hit;
  return hit;
}
/** Null when the formula can be read, else the error it would show. */
export function formulaProblem(src: string): string | null { try { parseCached(src); return null; } catch (e) { return e instanceof FErr ? e.code : '#ERROR!'; } }

// ---------- working out values

const finite = (n: number) => { if (Number.isNaN(n) || !Number.isFinite(n)) throw E.num; return n; };
const OPS: Record<string, (a: Scalar, b: Scalar) => Scalar> = {
  '+': (a, b) => num(a) + num(b), '-': (a, b) => num(a) - num(b), '*': (a, b) => num(a) * num(b),
  '/': (a, b) => { const d = num(b), n = num(a); if (d === 0) throw E.div0; return n / d; },
  '^': (a, b) => finite(Math.pow(num(a), num(b))),
  '&': (a, b) => str(a) + str(b),
  '=': (a, b) => compare(a, b) === 0, '<>': (a, b) => compare(a, b) !== 0, '<': (a, b) => compare(a, b) < 0,
  '>': (a, b) => compare(a, b) > 0, '<=': (a, b) => compare(a, b) <= 0, '>=': (a, b) => compare(a, b) >= 0,
};
/** Apply an operator to single values or, cell by cell, to blocks. Inside a block an error stays in its own cell. */
function each(a: Val, b: Val, op: (x: Scalar, y: Scalar) => Scalar): Val {
  if (!Array.isArray(a) && !Array.isArray(b)) return op(a, b);
  const rows = Math.max(Array.isArray(a) ? a.length : 1, Array.isArray(b) ? b.length : 1);
  const cols = Math.max(Array.isArray(a) ? a[0]?.length ?? 0 : 1, Array.isArray(b) ? b[0]?.length ?? 0 : 1);
  const at = (v: Val, r: number, c: number): Scalar => (Array.isArray(v) ? (v[v.length === 1 ? 0 : r]?.[v[0]!.length === 1 ? 0 : c] ?? null) : v);
  return Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => { try { return op(at(a, r, c), at(b, r, c)); } catch (e) { if (e instanceof FErr) return e; throw e; } }));
}

export class Calc {
  private memo = new Map<string, Scalar>();
  private busy = new Set<string>();
  readonly src: Source;
  /** The moment TODAY and NOW report. */
  readonly now: number;
  constructor(src: Source, now: number = Date.now()) { this.src = src; this.now = now; }

  /** What a cell shows, before number formatting. Formula results are remembered for the life of this object. */
  value(sheet: string, c: number, r: number): Scalar {
    const raw = this.src.raw(sheet, c, r);
    if (!raw) return null;
    if (!raw.f) return raw.v ?? null;
    const key = `${sheet}!${c},${r}`;
    if (this.memo.has(key)) return this.memo.get(key)!;
    if (this.busy.has(key)) return E.cycle;
    this.busy.add(key);
    const out = this.run(raw.f, sheet, c, r);
    this.busy.delete(key);
    this.memo.set(key, out);
    return out;
  }
  /** Work out formula text as if it sat in the given cell, without storing anything. */
  run(formula: string, sheet: string, c: number, r: number): Scalar {
    try { return one(ev(parseCached(formula), { calc: this, sheet, c, r })); }
    catch (e) { return e instanceof FErr ? e : e instanceof RangeError ? E.cycle : E.value; }
  }
}

const sheetOf = (n: { sheet?: string }, x: Ctx): string => { if (n.sheet === undefined) return x.sheet; const id = x.calc.src.sheetId(n.sheet); if (!id) throw E.ref; return id; };
function rangeVals(n: Extract<Node, { t: 'range' }>, x: Ctx): Scalar[][] {
  const sheet = sheetOf(n, x), ext = x.calc.src.extent(sheet);
  // Cells past the filled part of a sheet are empty, so a whole-column or very long range is read only as far as the content goes.
  // A small range is read exactly as written, so that counting its blank cells stays right.
  const big = n.r1 === Infinity || n.c1 === Infinity || (n.r1 - n.r0 + 1) * (n.c1 - n.c0 + 1) > 20_000;
  const r1 = big ? Math.min(n.r1, Math.max(ext.rows - 1, n.r0)) : n.r1, c1 = big ? Math.min(n.c1, Math.max(ext.cols - 1, n.c0)) : n.c1;
  const out: Scalar[][] = [];
  for (let r = n.r0; r <= r1; r++) { const row: Scalar[] = []; for (let c = n.c0; c <= c1; c++) row.push(x.calc.value(sheet, c, r)); out.push(row); }
  return out;
}

// A few functions decide which of their arguments to work out, or need to know where a reference points rather than what it holds.
const LAZY: Record<string, (a: Node[], x: Ctx) => Val> = {
  IF: (a, x) => { if (a.length < 1) throw E.value; return truthy(one(ev(a[0]!, x))) ? (a[1] ? ev(a[1], x) : true) : (a[2] ? ev(a[2], x) : false); },
  IFS: (a, x) => { for (let i = 0; i + 1 < a.length; i += 2) if (truthy(one(ev(a[i]!, x)))) return ev(a[i + 1]!, x); throw E.na; },
  IFERROR: (a, x) => { try { const v = ev(a[0]!, x); return one(v) instanceof FErr ? ev(a[1] ?? { t: 'val', v: '' }, x) : v; } catch (e) { if (e instanceof FErr) return ev(a[1] ?? { t: 'val', v: '' }, x); throw e; } },
  IFNA: (a, x) => { try { const v = ev(a[0]!, x), o = one(v); return o instanceof FErr && o.code === '#N/A' ? ev(a[1]!, x) : v; } catch (e) { if (e instanceof FErr && e.code === '#N/A') return ev(a[1]!, x); throw e; } },
  ISERROR: (a, x) => { try { return one(ev(a[0]!, x)) instanceof FErr; } catch (e) { if (e instanceof FErr) return true; throw e; } },
  ISNA: (a, x) => { try { const o = one(ev(a[0]!, x)); return o instanceof FErr && o.code === '#N/A'; } catch (e) { if (e instanceof FErr) return e.code === '#N/A'; throw e; } },
  ROW: (a, x) => (a[0] ? (a[0].t === 'ref' ? a[0].r : a[0].t === 'range' ? a[0].r0 : (() => { throw E.value; })()) : x.r) + 1,
  COLUMN: (a, x) => (a[0] ? (a[0].t === 'ref' ? a[0].c : a[0].t === 'range' ? a[0].c0 : (() => { throw E.value; })()) : x.c) + 1,
  ROWS: (a, x) => { const n = a[0]; if (n?.t === 'ref') return 1; if (n?.t === 'range') return Math.min(n.r1, MAX_ROWS - 1) - n.r0 + 1; const v = ev(n!, x); return Array.isArray(v) ? v.length : 1; },
  COLUMNS: (a, x) => { const n = a[0]; if (n?.t === 'ref') return 1; if (n?.t === 'range') return Math.min(n.c1, MAX_COLS - 1) - n.c0 + 1; const v = ev(n!, x); return Array.isArray(v) ? v[0]?.length ?? 0 : 1; },
  // SUBTOTAL(9, D2:D40) adds up only the rows a filter leaves in view. The first argument picks the function, as in other spreadsheets.
  SUBTOTAL: (a, x) => {
    const code = num(one(ev(a[0] ?? { t: 'val', v: null }, x))), name = SUBTOTALS[(code > 100 ? code - 100 : code) - 1], fn = name ? FUNCTIONS[name] : undefined;
    if (!fn || a.length < 2) throw E.value;
    const seen: Scalar[] = [];
    for (const n of a.slice(1)) {
      if (n.t !== 'range' && n.t !== 'ref') throw E.value;
      const sheet = sheetOf(n, x), hidden = x.calc.src.hidden?.(sheet), rows = n.t === 'ref' ? [[x.calc.value(sheet, n.c, n.r)]] : rangeVals(n, x), r0 = n.t === 'ref' ? n.r : n.r0;
      rows.forEach((row, i) => { if (!hidden?.has(r0 + i)) seen.push(...row); });
    }
    return fn([[seen]], x);
  },
};
const SUBTOTALS = ['AVERAGE', 'COUNT', 'COUNTA', 'MAX', 'MIN', 'PRODUCT', 'STDEV', 'STDEVP', 'SUM', 'VAR', 'VARP'];

function ev(n: Node, x: Ctx): Val {
  switch (n.t) {
    case 'val': return n.v;
    case 'err': throw n.v;
    case 'ref': return x.calc.value(sheetOf(n, x), n.c, n.r);
    case 'range': return rangeVals(n, x);
    case 'un': return each(ev(n.x, x), null, a => (n.op === '-' ? -num(a) : num(a)));
    case 'pct': return each(ev(n.x, x), null, a => num(a) / 100);
    case 'bin': return each(ev(n.l, x), ev(n.r, x), OPS[n.op]!);
    case 'call': {
      const lazy = LAZY[n.name];
      if (lazy) return lazy(n.args, x);
      const fn = FUNCTIONS[n.name];
      if (!fn) throw E.name;
      return fn(n.args.map(a => ev(a, x)), x);
    }
  }
}
export const FUNCTION_NAMES = (): string[] => [...Object.keys(FUNCTIONS), ...Object.keys(LAZY)].sort();

// ---------- moving references

interface RefEnd { c: number; r: number; ac: boolean; ar: boolean }
interface FoundRef { sheet?: string; kind: 'cell' | 'range' | 'cols' | 'rows'; a: RefEnd; b: RefEnd }
const endText = (p: RefEnd, kind: FoundRef['kind']) => (kind === 'rows' ? '' : (p.ac ? '$' : '') + colName(p.c)) + (kind === 'cols' ? '' : (p.ar ? '$' : '') + (p.r + 1));
const refText = (f: FoundRef) => (f.kind === 'cell' ? endText(f.a, 'cell') : `${endText(f.a, f.kind === 'range' ? 'cell' : f.kind)}:${endText(f.b, f.kind === 'range' ? 'cell' : f.kind)}`);

/** Rewrite every reference in a formula. `fn` returns the reference as it should become, null to leave it, or '#REF!'. */
function mapRefs(formula: string, fn: (f: FoundRef) => FoundRef | '#REF!' | null): string {
  if (!formula.startsWith('=')) return formula;
  const toks = tokenize(formula, 1);
  if (!toks) return formula;
  let out = '', done = 0;
  for (let i = 0; i < toks.length; i++) {
    const k = toks[i]!;
    if (k.t !== 'cell' && k.t !== 'cols' && k.t !== 'rows') continue;
    const sheet = toks[i - 1]?.t === 'sheet' ? unquote(toks[i - 1]!.x) : undefined;
    let found: FoundRef, end = k.e;
    if (k.t === 'cell') {
      const a = cellParts(k.x), next = toks[i + 2];
      if (toks[i + 1]?.t === 'op' && toks[i + 1]!.x === ':' && next?.t === 'cell') { found = { sheet, kind: 'range', a, b: cellParts(next.x) }; end = next.e; i += 2; }
      else found = { sheet, kind: 'cell', a, b: a };
    } else {
      const [p, q] = k.x.split(':') as [string, string];
      const side = (s: string): RefEnd => (k.t === 'cols' ? { c: colIndex(s.replace('$', '')), r: 0, ac: s.startsWith('$'), ar: false } : { c: 0, r: Number(s.replace('$', '')) - 1, ac: false, ar: s.startsWith('$') });
      found = { sheet, kind: k.t, a: side(p), b: side(q) };
    }
    const next = fn(found);
    if (next === null) continue;
    out += formula.slice(done, k.s) + (next === '#REF!' ? '#REF!' : refText(next));
    done = end;
  }
  return out + formula.slice(done);
}

/** The formula as it reads after being copied `dc` columns right and `dr` rows down. Parts fixed with $ stay put. */
export function shiftFormula(formula: string, dc: number, dr: number): string {
  if (!dc && !dr) return formula;
  return mapRefs(formula, f => {
    const move = (p: RefEnd): RefEnd => ({ ...p, c: f.kind === 'rows' || p.ac ? p.c : p.c + dc, r: f.kind === 'cols' || p.ar ? p.r : p.r + dr });
    const a = move(f.a), b = move(f.b);
    return [a, b].some(p => p.c < 0 || p.r < 0 || p.c >= MAX_COLS || p.r >= MAX_ROWS) ? '#REF!' : { ...f, a, b };
  });
}

/** Where line `i` ends up after `n` lines are inserted before `at` (n > 0) or `-n` lines are deleted from `at` (n < 0). Null when it is deleted. */
export function moveIndex(i: number, at: number, n: number): number | null {
  if (n >= 0) return i >= at ? i + n : i;
  return i < at ? i : i >= at - n ? i + n : null;
}
/** The formula after rows or columns were inserted or deleted on sheet `target`. `own` is the sheet the formula lives on. */
export function adjustFormula(formula: string, own: string, target: string, axis: 'row' | 'col', at: number, n: number): string {
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  return mapRefs(formula, f => {
    if (!same(f.sheet ?? own, target) || (axis === 'row' && f.kind === 'cols') || (axis === 'col' && f.kind === 'rows')) return null;
    const get = (p: RefEnd) => (axis === 'row' ? p.r : p.c), set = (p: RefEnd, v: number): RefEnd => (axis === 'row' ? { ...p, r: v } : { ...p, c: v });
    const lo = get(f.a) <= get(f.b) ? f.a : f.b, hi = lo === f.a ? f.b : f.a;
    let x = moveIndex(get(lo), at, n), y = moveIndex(get(hi), at, n);
    if (f.kind === 'cell') return x === null ? '#REF!' : x === get(f.a) ? null : { ...f, a: set(f.a, x), b: set(f.a, x) };
    if (x === null && y === null) return '#REF!';
    if (x === null) x = at;       // the start of the range was deleted: it now begins where the deleted lines were
    if (y === null) y = at - 1;   // the end was deleted: it now stops just before them
    if (y < x) return '#REF!';
    if (x === get(lo) && y === get(hi)) return null;
    return lo === f.a ? { ...f, a: set(f.a, x), b: set(f.b, y) } : { ...f, a: set(f.a, y), b: set(f.b, x) };
  });
}

const quoteSheet = (name: string) => (/^[A-Za-z_][\w.]*$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`);
/** How to write a reference to another sheet's cells: Budget!A1 or 'Q1 plan'!A1. */
export const sheetRef = (name: string, ref: string) => `${quoteSheet(name)}!${ref}`;
/** The formula after a sheet was renamed. */
export function renameSheetRefs(formula: string, from: string, to: string): string {
  if (!formula.startsWith('=') || !formula.includes('!')) return formula;
  const toks = tokenize(formula, 1);
  if (!toks) return formula;
  let out = '', done = 0;
  for (const k of toks) if (k.t === 'sheet' && unquote(k.x).toLowerCase() === from.toLowerCase()) { out += `${formula.slice(done, k.s)}${quoteSheet(to)}!`; done = k.e; }
  return out + formula.slice(done);
}

export { compare, num, one, str, truthy, type Ctx, type Source };

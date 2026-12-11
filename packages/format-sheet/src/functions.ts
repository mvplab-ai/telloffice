// The functions formulas can call, by their usual spreadsheet names. Each gets its arguments already worked out.
import { E, FErr, type Scalar, type Val } from './types.ts';
import { compare, num, one, str, truthy, type Ctx } from './coerce.ts';
import { formatPattern, fromSerial, parseDate, parseInput, roundTo, toSerial } from './format.ts';

type Fn = (a: Val[], x: Ctx) => Val;
const all = (args: Val[]): Scalar[] => args.flatMap(a => (Array.isArray(a) ? a.flat() : [a]));
const grid = (v: Val): Scalar[][] => (Array.isArray(v) ? v : [[v]]);
/** The numbers among the arguments. In a range, text and blanks are skipped as in other spreadsheets; a value given directly must be a number. */
function nums(args: Val[]): number[] {
  const out: number[] = [];
  for (const a of args) {
    if (Array.isArray(a)) { for (const row of a) for (const v of row) { if (v instanceof FErr) throw v; if (typeof v === 'number') out.push(v); } }
    else if (a !== null) out.push(num(a));
  }
  return out;
}
const N = (v: Val | undefined, fallback?: number): number => (v === undefined || (v === null && fallback !== undefined) ? fallback ?? 0 : num(one(v)));
const S = (v: Val | undefined): string => (v === undefined ? '' : str(one(v)));
const need = (a: Val[], min: number, max = min) => { if (a.length < min || a.length > max) throw E.value; };
const sum = (xs: number[]) => xs.reduce((s, v) => s + v, 0);
const whole = (n: number) => Math.trunc(n);
const check = (n: number) => { if (!Number.isFinite(n)) throw E.num; return n; };
/** A date argument: a day number, or text such as "2026-03-01". */
const D = (v: Val | undefined): number => { const o = one(v ?? null); if (typeof o === 'string') { const d = parseDate(o); if (!d) throw E.value; return d.serial; } return num(o); };
const ymd = (serial: number) => { const d = fromSerial(Math.floor(serial)); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; };
const monthEnd = (y: number, m: number) => fromSerial(toSerial(y, m + 1, 0)).getUTCDate();
const addMonths = (serial: number, months: number) => { const p = ymd(serial), m = p.m + whole(months), y = p.y + Math.floor((m - 1) / 12), mm = ((m - 1) % 12 + 12) % 12 + 1; return toSerial(y, mm, Math.min(p.d, monthEnd(y, mm))); };

/** A condition as SUMIF and COUNTIF write it: 10, ">=10", "<>done", "north*". */
function criterion(c: Scalar): (v: Scalar) => boolean {
  if (c instanceof FErr) throw c;
  const like = (pattern: string) => new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'is');
  const m = typeof c === 'string' ? /^(<=|>=|<>|<|>|=)?([\s\S]*)$/.exec(c)! : null;
  const op = m?.[1] ?? '=', text = m ? m[2]! : null;
  const parsed: Scalar = text === null ? c : text === '' ? null : parseInput(text).v ?? text;
  const rhs: Scalar = typeof parsed === 'string' && /^(true|false)$/i.test(parsed) ? parsed.toLowerCase() === 'true' : parsed;
  if (op === '=' || op === '<>') {
    const eq = (v: Scalar): boolean => {
      if (v instanceof FErr) return false;
      if (rhs === null) return v === null || v === '';
      if (typeof rhs === 'number') return typeof v === 'number' ? v === rhs : typeof v === 'string' && v.trim() !== '' && Number(v) === rhs;
      if (typeof rhs === 'boolean') return v === rhs;
      return v !== null && like(rhs).test(str(v));
    };
    return op === '=' ? eq : v => !eq(v);
  }
  return v => {
    if (v === null || v instanceof FErr || rhs === null || typeof v !== typeof rhs) return false;
    const d = compare(v, rhs);
    return op === '<' ? d < 0 : op === '>' ? d > 0 : op === '<=' ? d <= 0 : d >= 0;
  };
}
/** For the ...IFS family: which positions pass every (range, condition) pair. */
function passing(pairs: Val[]): (i: number) => boolean {
  if (pairs.length % 2 || !pairs.length) throw E.value;
  const tests: [Scalar[], (v: Scalar) => boolean][] = [];
  for (let i = 0; i < pairs.length; i += 2) tests.push([grid(pairs[i]!).flat(), criterion(one(pairs[i + 1]!))]);
  return i => tests.every(([cells, ok]) => ok(cells[i] ?? null));
}
const picked = (values: Val, pairs: Val[]): number[] => { const ok = passing(pairs); return grid(values).flat().filter((v, i) => typeof v === 'number' && ok(i)) as number[]; };
const count = (pairs: Val[]): number => { const ok = passing(pairs), n = grid(pairs[0]!).flat().length; let c = 0; for (let i = 0; i < n; i++) if (ok(i)) c++; return c; };

const same = (a: Scalar, b: Scalar): boolean => { try { return a !== null && b !== null && typeof a === typeof b && compare(a, b) === 0; } catch { return false; } };
/** Position of `key` in a list. mode 0: equal; 1: the last item not above it (list sorted upward); -1: the first item not below it. */
function find(key: Scalar, list: Scalar[], mode: number, wildcards = true): number {
  if (key instanceof FErr) throw key;
  if (mode === 0) {
    const wild = wildcards && typeof key === 'string' && /[*?]/.test(key) ? criterion(key) : null;
    return list.findIndex(v => (wild ? typeof v === 'string' && wild(v) : same(v, key)));
  }
  let best = -1;
  for (let i = 0; i < list.length; i++) {
    const v = list[i]!;
    if (v === null || v instanceof FErr || typeof v !== typeof key) continue;
    const d = compare(v, key);
    if (d === 0) return i;
    if (mode > 0 ? d < 0 && (best < 0 || compare(v, list[best]!) >= 0) : d > 0 && (best < 0 || compare(v, list[best]!) <= 0)) best = i;
  }
  return best;
}
const variance = (xs: number[], sample: boolean) => { const n = xs.length - (sample ? 1 : 0); if (n < 1) throw E.div0; const mean = sum(xs) / xs.length; return sum(xs.map(v => (v - mean) ** 2)) / n; };
const sorted = (a: Val[]) => nums(a).sort((p, q) => p - q);
const today = (x: Ctx) => { const d = new Date(x.calc.now); return toSerial(d.getFullYear(), d.getMonth() + 1, d.getDate()); };
function irr(values: number[], guess: number): number {
  let rate = guess;
  for (let i = 0; i < 60; i++) {
    let f = 0, df = 0;
    values.forEach((v, t) => { f += v / (1 + rate) ** t; df -= (t * v) / (1 + rate) ** (t + 1); });
    if (Math.abs(f) < 1e-9) return rate;
    if (!df) break;
    rate -= f / df;
    if (!Number.isFinite(rate) || rate <= -1) break;
  }
  throw E.num;
}
const annuity = (rate: number, nper: number) => (rate === 0 ? nper : ((1 + rate) ** nper - 1) / rate);

export const FUNCTIONS: Record<string, Fn> = {
  // adding up and counting
  SUM: a => sum(nums(a)),
  AVERAGE: a => { const n = nums(a); if (!n.length) throw E.div0; return sum(n) / n.length; },
  MIN: a => { const n = nums(a); return n.length ? n.reduce((m, v) => Math.min(m, v)) : 0; },
  MAX: a => { const n = nums(a); return n.length ? n.reduce((m, v) => Math.max(m, v)) : 0; },
  COUNT: a => all(a).filter(v => typeof v === 'number').length,
  COUNTA: a => all(a).filter(v => v !== null && v !== '').length,
  COUNTBLANK: a => all(a).filter(v => v === null || v === '').length,
  MEDIAN: a => { const n = sorted(a); if (!n.length) throw E.num; const mid = n.length >> 1; return n.length % 2 ? n[mid]! : (n[mid - 1]! + n[mid]!) / 2; },
  PRODUCT: a => nums(a).reduce((p, v) => p * v, 1),
  SUMSQ: a => sum(nums(a).map(v => v * v)),
  SUMPRODUCT: a => {
    const g = a.map(grid), rows = g[0]?.length ?? 0, cols = g[0]?.[0]?.length ?? 0;
    if (g.some(m => m.length !== rows || (m[0]?.length ?? 0) !== cols)) throw E.value;
    let total = 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { let p = 1; for (const m of g) { const v = m[r]![c]!; if (v instanceof FErr) throw v; p *= typeof v === 'number' ? v : 0; } total += p; }
    return total;
  },
  SUMIF: a => { need(a, 2, 3); return sum(picked(a[2] ?? a[0]!, [a[0]!, a[1]!])); },
  SUMIFS: a => sum(picked(a[0]!, a.slice(1))),
  COUNTIF: a => { need(a, 2); return count(a); },
  COUNTIFS: a => count(a),
  AVERAGEIF: a => { need(a, 2, 3); const n = picked(a[2] ?? a[0]!, [a[0]!, a[1]!]); if (!n.length) throw E.div0; return sum(n) / n.length; },
  AVERAGEIFS: a => { const n = picked(a[0]!, a.slice(1)); if (!n.length) throw E.div0; return sum(n) / n.length; },
  MAXIFS: a => { const n = picked(a[0]!, a.slice(1)); return n.length ? n.reduce((m, v) => Math.max(m, v)) : 0; },
  MINIFS: a => { const n = picked(a[0]!, a.slice(1)); return n.length ? n.reduce((m, v) => Math.min(m, v)) : 0; },

  // arithmetic
  ROUND: a => roundTo(N(a[0]), whole(N(a[1], 0))),
  ROUNDUP: a => { const x = N(a[0]), m = 10 ** whole(N(a[1], 0)); return (Math.sign(x) * Math.ceil(Math.abs(x) * m - 1e-9)) / m; },
  ROUNDDOWN: a => { const x = N(a[0]), m = 10 ** whole(N(a[1], 0)); return (Math.sign(x) * Math.floor(Math.abs(x) * m + 1e-9)) / m; },
  TRUNC: a => { const x = N(a[0]), m = 10 ** whole(N(a[1], 0)); return (Math.sign(x) * Math.floor(Math.abs(x) * m + 1e-9)) / m; },
  INT: a => Math.floor(N(a[0])),
  ABS: a => Math.abs(N(a[0])),
  SIGN: a => Math.sign(N(a[0])),
  SQRT: a => { const x = N(a[0]); if (x < 0) throw E.num; return Math.sqrt(x); },
  POWER: a => check(Math.pow(N(a[0]), N(a[1]))),
  EXP: a => check(Math.exp(N(a[0]))),
  LN: a => { const x = N(a[0]); if (x <= 0) throw E.num; return Math.log(x); },
  LOG10: a => { const x = N(a[0]); if (x <= 0) throw E.num; return Math.log10(x); },
  LOG: a => { const x = N(a[0]), b = N(a[1], 10); if (x <= 0 || b <= 0 || b === 1) throw E.num; return Math.log(x) / Math.log(b); },
  MOD: a => { const n = N(a[0]), d = N(a[1]); if (d === 0) throw E.div0; return n - d * Math.floor(n / d); },
  CEILING: a => { const x = N(a[0]), s = Math.abs(N(a[1], 1)); return s === 0 ? 0 : Math.ceil(x / s - 1e-9) * s; },
  FLOOR: a => { const x = N(a[0]), s = Math.abs(N(a[1], 1)); if (s === 0) throw E.div0; return Math.floor(x / s + 1e-9) * s; },
  PI: () => Math.PI,
  RAND: () => Math.random(),
  RANDBETWEEN: a => { const lo = Math.ceil(N(a[0])), hi = Math.floor(N(a[1])); if (hi < lo) throw E.num; return lo + Math.floor(Math.random() * (hi - lo + 1)); },

  // yes and no
  AND: a => { const v = all(a).filter(x => x !== null && typeof x !== 'string'); if (!v.length) throw E.value; return v.every(truthy); },
  OR: a => { const v = all(a).filter(x => x !== null && typeof x !== 'string'); if (!v.length) throw E.value; return v.some(truthy); },
  XOR: a => all(a).filter(x => x !== null && typeof x !== 'string').filter(truthy).length % 2 === 1,
  NOT: a => !truthy(one(a[0] ?? null)),
  TRUE: () => true,
  FALSE: () => false,
  ISBLANK: a => one(a[0] ?? null) === null,
  ISNUMBER: a => typeof one(a[0] ?? null) === 'number',
  ISTEXT: a => typeof one(a[0] ?? null) === 'string',
  ISLOGICAL: a => typeof one(a[0] ?? null) === 'boolean',
  SWITCH: a => { const key = one(a[0] ?? null); for (let i = 1; i + 1 < a.length; i += 2) if (same(one(a[i]!), key)) return a[i + 1]!; if (a.length % 2 === 0) return a[a.length - 1]!; throw E.na; },
  CHOOSE: a => { const i = whole(N(a[0])); if (i < 1 || i >= a.length) throw E.value; return a[i]!; },

  // looking things up
  VLOOKUP: a => {
    need(a, 3, 4);
    const t = grid(a[1]!), col = whole(N(a[2])), approx = a[3] === undefined ? true : truthy(one(a[3]));
    if (col < 1 || col > (t[0]?.length ?? 0)) throw E.ref;
    const i = find(one(a[0]!), t.map(r => r[0] ?? null), approx ? 1 : 0);
    if (i < 0) throw E.na;
    return t[i]![col - 1] ?? null;
  },
  HLOOKUP: a => {
    need(a, 3, 4);
    const t = grid(a[1]!), row = whole(N(a[2])), approx = a[3] === undefined ? true : truthy(one(a[3]));
    if (row < 1 || row > t.length) throw E.ref;
    const i = find(one(a[0]!), t[0] ?? [], approx ? 1 : 0);
    if (i < 0) throw E.na;
    return t[row - 1]![i] ?? null;
  },
  XLOOKUP: a => {
    need(a, 3, 6);
    const keys = grid(a[1]!), back = grid(a[2]!), down = keys.length > 1 || (keys[0]?.length ?? 0) <= 1;
    // match: 0 equal, -1 equal or next smaller, 1 equal or next larger, 2 equal with * and ? as wildcards.
    // search: 1 first to last, -1 last to first; 2 and -2 are binary searches, which give the same answer as 1 over sorted keys.
    const match = whole(N(a[4], 0)), search = whole(N(a[5], 1));
    if (![0, -1, 1, 2].includes(match) || ![1, -1, 2, -2].includes(search)) throw E.value;
    const list = keys.flat(), mode = match === 2 ? 0 : -match; // find counts the other way: -1 is the next smaller item
    let i: number;
    if (search === -1) { const j = find(one(a[0]!), [...list].reverse(), mode, match === 2); i = j < 0 ? -1 : list.length - 1 - j; }
    else i = find(one(a[0]!), list, mode, match === 2);
    if (i < 0) { if (a[3] !== undefined && a[3] !== null) return a[3]; throw E.na; }
    return (down ? back[i]?.[0] : back[0]?.[i]) ?? null;
  },
  INDEX: a => {
    need(a, 2, 3);
    const t = grid(a[0]!);
    let r = whole(N(a[1], 1)), c = whole(N(a[2], 1));
    if (a.length === 2 && t.length === 1) { c = r; r = 1; } // one row and one number: the number counts across
    if (r < 1 || c < 1 || r > t.length || c > (t[0]?.length ?? 0)) throw E.ref;
    return t[r - 1]![c - 1] ?? null;
  },
  MATCH: a => { need(a, 2, 3); const i = find(one(a[0]!), grid(a[1]!).flat(), a[2] === undefined ? 1 : Math.sign(N(a[2]))); if (i < 0) throw E.na; return i + 1; },

  // text
  CONCAT: a => all(a).map(str).join(''),
  CONCATENATE: a => all(a).map(str).join(''),
  TEXTJOIN: a => { const skip = truthy(one(a[1] ?? true)); return all(a.slice(2)).map(str).filter(s => !skip || s !== '').join(S(a[0])); },
  LEFT: a => S(a[0]).slice(0, Math.max(0, whole(N(a[1], 1)))),
  RIGHT: a => { const s = S(a[0]), n = Math.max(0, whole(N(a[1], 1))); return n ? s.slice(-n) : ''; },
  MID: a => { const start = whole(N(a[1])); if (start < 1) throw E.value; return S(a[0]).slice(start - 1, start - 1 + Math.max(0, whole(N(a[2])))); },
  LEN: a => S(a[0]).length,
  UPPER: a => S(a[0]).toUpperCase(),
  LOWER: a => S(a[0]).toLowerCase(),
  PROPER: a => S(a[0]).toLowerCase().replace(/(^|[^\p{L}'])(\p{L})/gu, (_, p: string, l: string) => p + l.toUpperCase()),
  TRIM: a => S(a[0]).trim().replace(/ {2,}/g, ' '),
  SUBSTITUTE: a => {
    const s = S(a[0]), from = S(a[1]), to = S(a[2]);
    if (!from) return s;
    if (a[3] === undefined) return s.split(from).join(to);
    const nth = whole(N(a[3]));
    let at = -1;
    for (let i = 0; i < nth; i++) { at = s.indexOf(from, at + 1); if (at < 0) return s; }
    return s.slice(0, at) + to + s.slice(at + from.length);
  },
  REPLACE: a => { const s = S(a[0]), start = whole(N(a[1])) - 1; return s.slice(0, start) + S(a[3]) + s.slice(start + whole(N(a[2]))); },
  FIND: a => { const i = S(a[1]).indexOf(S(a[0]), whole(N(a[2], 1)) - 1); if (i < 0) throw E.value; return i + 1; },
  SEARCH: a => { const i = S(a[1]).toLowerCase().indexOf(S(a[0]).toLowerCase(), whole(N(a[2], 1)) - 1); if (i < 0) throw E.value; return i + 1; },
  REPT: a => S(a[0]).repeat(Math.max(0, Math.min(10_000, whole(N(a[1]))))),
  EXACT: a => S(a[0]) === S(a[1]),
  VALUE: a => num(one(a[0] ?? null)),
  TEXT: a => formatPattern(one(a[0] ?? null), S(a[1])),

  // dates
  TODAY: (_, x) => today(x),
  NOW: (_, x) => { const d = new Date(x.calc.now); return today(x) + (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86400; },
  DATE: a => { need(a, 3); return toSerial(whole(N(a[0])), whole(N(a[1])), whole(N(a[2]))); },
  YEAR: a => ymd(D(a[0])).y,
  MONTH: a => ymd(D(a[0])).m,
  DAY: a => ymd(D(a[0])).d,
  WEEKDAY: a => { const day = fromSerial(Math.floor(D(a[0]))).getUTCDay(), type = whole(N(a[1], 1)); return type === 2 ? (day + 6) % 7 + 1 : type === 3 ? (day + 6) % 7 : day + 1; },
  EDATE: a => addMonths(D(a[0]), N(a[1])),
  EOMONTH: a => { const p = ymd(addMonths(toSerial(ymd(D(a[0])).y, ymd(D(a[0])).m, 1), N(a[1]))); return toSerial(p.y, p.m, monthEnd(p.y, p.m)); },
  DAYS: a => Math.floor(D(a[0])) - Math.floor(D(a[1])),
  DATEDIF: a => {
    const from = Math.floor(D(a[0])), to = Math.floor(D(a[1])), unit = S(a[2]).toUpperCase();
    if (to < from) throw E.num;
    if (unit === 'D') return to - from;
    const p = ymd(from), q = ymd(to), months = (q.y - p.y) * 12 + q.m - p.m - (q.d < p.d ? 1 : 0);
    if (unit === 'M') return months;
    if (unit === 'Y') return Math.floor(months / 12);
    throw E.num;
  },
  NETWORKDAYS: a => { const from = Math.floor(D(a[0])), to = Math.floor(D(a[1])), step = to >= from ? 1 : -1; if (Math.abs(to - from) > 40_000) throw E.num; let n = 0; for (let d = from; d !== to + step; d += step) { const w = fromSerial(d).getUTCDay(); if (w !== 0 && w !== 6) n += step; } return n; },

  // money
  PMT: a => { need(a, 3, 5); const rate = N(a[0]), nper = N(a[1]), pv = N(a[2]), fv = N(a[3], 0), due = N(a[4], 0) ? 1 : 0; if (nper === 0) throw E.num; return check(-(pv * (1 + rate) ** nper + fv) / ((1 + rate * due) * annuity(rate, nper))); },
  FV: a => { need(a, 3, 5); const rate = N(a[0]), nper = N(a[1]), pmt = N(a[2]), pv = N(a[3], 0), due = N(a[4], 0) ? 1 : 0; return check(-(pv * (1 + rate) ** nper + pmt * (1 + rate * due) * annuity(rate, nper))); },
  PV: a => { need(a, 3, 5); const rate = N(a[0]), nper = N(a[1]), pmt = N(a[2]), fv = N(a[3], 0), due = N(a[4], 0) ? 1 : 0; return check(-(fv + pmt * (1 + rate * due) * annuity(rate, nper)) / (1 + rate) ** nper); },
  NPV: a => { const rate = N(a[0]); return check(sum(nums(a.slice(1)).map((v, i) => v / (1 + rate) ** (i + 1)))); },
  IRR: a => irr(nums([a[0] ?? null]), N(a[1], 0.1)),

  // statistics
  LARGE: a => { const n = sorted([a[0]!]), k = whole(N(a[1])); if (k < 1 || k > n.length) throw E.num; return n[n.length - k]!; },
  SMALL: a => { const n = sorted([a[0]!]), k = whole(N(a[1])); if (k < 1 || k > n.length) throw E.num; return n[k - 1]!; },
  RANK: a => { const v = N(a[0]), n = nums([a[1]!]), up = N(a[2], 0) !== 0; if (!n.includes(v)) throw E.na; return 1 + n.filter(o => (up ? o < v : o > v)).length; },
  STDEV: a => Math.sqrt(variance(nums(a), true)),
  STDEVP: a => Math.sqrt(variance(nums(a), false)),
  VAR: a => variance(nums(a), true),
  VARP: a => variance(nums(a), false),
};
FUNCTIONS['STDEV.S'] = FUNCTIONS.STDEV!; FUNCTIONS['STDEV.P'] = FUNCTIONS.STDEVP!; FUNCTIONS['VAR.S'] = FUNCTIONS.VAR!; FUNCTIONS['VAR.P'] = FUNCTIONS.VARP!; FUNCTIONS['RANK.EQ'] = FUNCTIONS.RANK!;

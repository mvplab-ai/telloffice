// Turning values into the text a cell shows, and typed text into values: numbers, currency, percentages and dates.
import { FErr, type NumFmt, type Prim, type Scalar } from './types.ts';

const DAY = 86_400_000, EPOCH = 25_569; // days from 30 Dec 1899 to 1 Jan 1970
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const DATE_PATTERNS = ['yyyy-mm-dd', 'd mmm yyyy', 'mmm d, yyyy', 'm/d/yyyy', 'd/m/yyyy', 'mmm yyyy', 'dddd, d mmmm yyyy'];

/** The day number for a calendar date. Months and days outside their range roll over, so month 13 is next January. */
export const toSerial = (y: number, m: number, d: number): number => Math.round(Date.UTC(y, m - 1, d) / DAY) + EPOCH;
export const fromSerial = (serial: number): Date => new Date(Math.round((serial - EPOCH) * DAY));

/** Round half away from zero, the way people expect: 2.5 becomes 3 and 1.005 to two places becomes 1.01. */
export function roundTo(x: number, digits = 0): number {
  if (!Number.isFinite(x)) return x;
  const viaText = Number(`${Math.round(Number(`${Math.abs(x)}e${digits}`))}e${-digits}`);
  if (!Number.isNaN(viaText)) return Math.sign(x) * viaText;
  const m = 10 ** digits;
  return (Math.sign(x) * Math.round(Math.abs(x) * m)) / m;
}

export function generalNumber(n: number): string {
  if (!Number.isFinite(n)) return '#NUM!';
  if (Number.isInteger(n) && Math.abs(n) < 1e15) return String(n);
  return String(parseFloat(n.toPrecision(10)));
}
function fixed(n: number, decimals: number, thousands: boolean): string {
  const d = Math.max(0, Math.min(10, Math.round(decimals)));
  let s = roundTo(Math.abs(n), d).toFixed(d);
  if (thousands) { const [whole, frac] = s.split('.'); s = whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (frac ? `.${frac}` : ''); }
  return n < 0 && /[1-9]/.test(s) ? `-${s}` : s;
}

export function formatDate(serial: number, pattern: string): string {
  const d = fromSerial(serial);
  if (Number.isNaN(d.getTime())) return '#VALUE!';
  const two = (n: number) => String(n).padStart(2, '0');
  let afterHour = false;
  return pattern.replace(/yyyy|yy|mmmm|mmm|mm|m|dddd|ddd|dd|d|hh|h|ss|am\/pm/gi, tok => {
    const t = tok.toLowerCase(), minutes = afterHour && (t === 'mm' || t === 'm');
    afterHour = t === 'h' || t === 'hh';
    if (minutes) return t === 'mm' ? two(d.getUTCMinutes()) : String(d.getUTCMinutes());
    switch (t) {
      case 'yyyy': return String(d.getUTCFullYear());
      case 'yy': return two(d.getUTCFullYear() % 100);
      case 'mmmm': return MONTHS[d.getUTCMonth()]!;
      case 'mmm': return MONTHS[d.getUTCMonth()]!.slice(0, 3);
      case 'mm': return two(d.getUTCMonth() + 1);
      case 'm': return String(d.getUTCMonth() + 1);
      case 'dddd': return WEEKDAYS[d.getUTCDay()]!;
      case 'ddd': return WEEKDAYS[d.getUTCDay()]!.slice(0, 3);
      case 'dd': return two(d.getUTCDate());
      case 'd': return String(d.getUTCDate());
      case 'hh': return two(d.getUTCHours());
      case 'h': return String(d.getUTCHours());
      case 'ss': return two(d.getUTCSeconds());
      default: return d.getUTCHours() < 12 ? 'AM' : 'PM';
    }
  });
}

/** The text a cell shows for a value. */
export function display(v: Scalar, f?: NumFmt): string {
  if (v === null) return '';
  if (v instanceof FErr) return v.code;
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'string') return v;
  switch (f?.kind) {
    case 'number': return fixed(v, f.decimals ?? 2, f.thousands ?? true);
    case 'currency': return (v < 0 ? '-' : '') + (f.symbol ?? '$') + fixed(Math.abs(v), f.decimals ?? 2, true);
    case 'percent': return `${fixed(v * 100, f.decimals ?? 0, false)}%`;
    case 'date': return formatDate(v, f.pattern ?? 'yyyy-mm-dd');
    default: return generalNumber(v);
  }
}

/** A value shown through a pattern such as "0.00", "#,##0", "0%", "$#,##0.00" or "d mmm yyyy". Used by the TEXT function. */
export function formatPattern(v: Scalar, pattern: string): string {
  if (typeof v !== 'number') return display(v);
  const core = /[#0][#0,]*(?:\.[#0]+)?/.exec(pattern);
  if (!core) return /[ymdh]/i.test(pattern) ? formatDate(v, pattern) : generalNumber(v);
  const decimals = (core[0].split('.')[1] ?? '').length, percent = pattern.includes('%');
  const lit = (s: string) => s.replace(/["\\]/g, '');
  const body = fixed(Math.abs(percent ? v * 100 : v), decimals, core[0].includes(','));
  return (v < 0 && /[1-9]/.test(body) ? '-' : '') + lit(pattern.slice(0, core.index)) + body + lit(pattern.slice(core.index + core[0].length));
}

/** A date written in words or digits, as a day number and the pattern that shows it the way it was typed. */
export function parseDate(text: string): { serial: number; pattern: string } | null {
  const t = text.trim();
  const make = (y: number, m: number, d: number, pattern: string) => {
    if (y < 100) y += y < 50 ? 2000 : 1900;
    if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 9999) return null;
    const serial = toSerial(y, m, d);
    return fromSerial(serial).getUTCDate() === d ? { serial, pattern } : null; // rejects 31 February
  };
  const month = (name: string) => MONTHS.findIndex(m => m.toLowerCase().startsWith(name.toLowerCase().replace(/\.$/, '')) && name.replace(/\.$/, '').length >= 3) + 1;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) return make(+m[1]!, +m[2]!, +m[3]!, 'yyyy-mm-dd');
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})$/.exec(t);
  if (m) return +m[1]! > 12 ? make(+m[3]!, +m[2]!, +m[1]!, 'd/m/yyyy') : make(+m[3]!, +m[1]!, +m[2]!, 'm/d/yyyy');
  m = /^(\d{1,2})[ -]([A-Za-z]{3,9}\.?)[ -,]+(\d{4})$/.exec(t);
  if (m && month(m[2]!)) return make(+m[3]!, month(m[2]!), +m[1]!, 'd mmm yyyy');
  m = /^([A-Za-z]{3,9}\.?) (\d{1,2}),? (\d{4})$/.exec(t);
  if (m && month(m[1]!)) return make(+m[3]!, month(m[1]!), +m[2]!, 'mmm d, yyyy');
  m = /^([A-Za-z]{3,9}\.?) (\d{4})$/.exec(t);
  if (m && month(m[1]!)) return make(+m[2]!, month(m[1]!), 1, 'mmm yyyy');
  return null;
}

export interface Parsed { v?: Prim; f?: string; format?: NumFmt }
/** What typed text means in a cell: a formula, a number (with the format its spelling implies), a date, TRUE/FALSE, or plain text. */
export function parseInput(text: string): Parsed {
  const t = text.trim();
  if (t === '') return {};
  if (t.startsWith('=') && t.length > 1) return { f: t };
  if (t.startsWith("'")) return { v: text.trim().slice(1) };
  if (/^(true|false)$/i.test(t)) return { v: t.toLowerCase() === 'true' };
  const digits = '(?:\\d{1,3}(?:,\\d{3})+|\\d+)?(?:\\.\\d+)?';
  const places = (s: string) => (s.split('.')[1] ?? '').replace(/\D/g, '').length;
  const number = (s: string) => Number(s.replace(/[,\s]/g, ''));
  let m = new RegExp(`^([-+]?)\\(?([$€£¥₹])\\s?(${digits})\\)?$`).exec(t) ?? new RegExp(`^([$€£¥₹])([-+]?)(${digits})()$`).exec(t);
  if (m && /\d/.test(m[3]!)) {
    const symbol = /[$€£¥₹]/.test(m[1]!) ? m[1]! : m[2]!, neg = t.includes('-') || (t.includes('(') && t.includes(')'));
    return { v: (neg ? -1 : 1) * number(m[3]!), format: { kind: 'currency', symbol, decimals: places(m[3]!) ? 2 : 0 } };
  }
  m = new RegExp(`^([-+]?${digits})\\s?%$`).exec(t);
  if (m && /\d/.test(m[1]!)) return { v: roundTo(number(m[1]!) / 100, places(m[1]!) + 2), format: { kind: 'percent', decimals: places(m[1]!) } };
  m = new RegExp(`^[-+]?${digits}(?:[eE][-+]?\\d+)?$`).exec(t);
  if (m && /\d/.test(t)) {
    const v = number(t);
    if (Number.isFinite(v)) return t.includes(',') ? { v, format: { kind: 'number', decimals: places(t), thousands: true } } : { v };
  }
  const date = parseDate(t);
  if (date) return { v: date.serial, format: { kind: 'date', pattern: date.pattern } };
  return { v: text };
}

/** The text to put in the editing box for a stored value, so that typing it back gives the same value. */
export function editText(v: Prim | undefined, f?: NumFmt): string {
  if (v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'string') return parseInput(v).v === v ? v : `'${v}`; // text that looks like a number keeps its apostrophe
  if (f?.kind === 'date') return formatDate(v, Number.isInteger(v) ? (f.pattern && parseDate(formatDate(v, f.pattern))?.serial === v ? f.pattern : 'yyyy-mm-dd') : 'yyyy-mm-dd');
  if (f?.kind === 'percent') return `${generalNumber(roundTo(v * 100, 10))}%`;
  return generalNumber(v);
}

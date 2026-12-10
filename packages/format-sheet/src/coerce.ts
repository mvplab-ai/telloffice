// How formula values turn into numbers, text and yes/no, and how two values compare. Shared by the engine and its functions.
import { E, FErr, type Prim, type Scalar, type Val } from './types.ts';
import { generalNumber, parseInput } from './format.ts';
import type { Calc } from './formula.ts';

/** Where the engine reads cells from. Sheets are named by id. */
export interface Source {
  sheetId(name: string): string | null;
  raw(sheet: string, c: number, r: number): { v?: Prim; f?: string } | undefined;
  /** How far the filled cells of a sheet reach. Whole-column ranges stop there. */
  extent(sheet: string): { rows: number; cols: number };
  /** The rows of a sheet that its filter hides, for SUBTOTAL. Left out when nothing can be hidden. */
  hidden?(sheet: string): Set<number>;
}
export interface Ctx { calc: Calc; sheet: string; c: number; r: number }

export const one = (v: Val): Scalar => (Array.isArray(v) ? v[0]?.[0] ?? null : v);
export function num(v: Scalar): number {
  if (typeof v === 'number') return v;
  if (v === null) return 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v instanceof FErr) throw v;
  const p = parseInput(v);
  if (typeof p.v === 'number') return p.v;
  throw E.value;
}
export function str(v: Scalar): string {
  if (v instanceof FErr) throw v;
  return v === null ? '' : typeof v === 'number' ? generalNumber(v) : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : v;
}
export function truthy(v: Scalar): boolean {
  if (v instanceof FErr) throw v;
  if (typeof v === 'string') { if (/^true$/i.test(v)) return true; if (/^false$/i.test(v)) return false; throw E.value; }
  return !!v;
}
/** Order of two values: numbers come before text, text before TRUE/FALSE. Text compares without regard to case. */
export function compare(a: Scalar, b: Scalar): number {
  if (a instanceof FErr) throw a;
  if (b instanceof FErr) throw b;
  if (a === null) a = typeof b === 'string' ? '' : typeof b === 'boolean' ? false : 0;
  if (b === null) b = typeof a === 'string' ? '' : typeof a === 'boolean' ? false : 0;
  const rank = (v: Prim) => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2);
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (typeof a === 'string') { const x = a.toLowerCase(), y = (b as string).toLowerCase(); return x < y ? -1 : x > y ? 1 : 0; }
  return Number(a) - Number(b);
}

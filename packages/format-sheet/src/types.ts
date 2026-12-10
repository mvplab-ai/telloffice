// The shapes a sheet is made of: what a cell stores, how it may look, and the values formulas work with.

/** A formula error, such as #DIV/0!. It is a value: a cell can hold one and other formulas can test for it. */
export class FErr { readonly code: string; constructor(code: string) { this.code = code; } toString() { return this.code; } }
export const E = {
  div0: new FErr('#DIV/0!'), name: new FErr('#NAME?'), ref: new FErr('#REF!'), value: new FErr('#VALUE!'),
  na: new FErr('#N/A'), cycle: new FErr('#CYCLE!'), num: new FErr('#NUM!'), syntax: new FErr('#ERROR!'),
};
export type Prim = number | string | boolean;
/** What one cell works out to. null is an empty cell. */
export type Scalar = Prim | null | FErr;
/** A formula value: one cell's worth, or a block of them as rows. */
export type Val = Scalar | Scalar[][];

/** How a number is shown. Dates are numbers too: days counted from 30 December 1899, as in other spreadsheets. */
export interface NumFmt { kind: 'general' | 'number' | 'currency' | 'percent' | 'date' | 'text'; decimals?: number; thousands?: boolean; symbol?: string; pattern?: string }
export interface CellStyle {
  bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean;
  color?: string; fill?: string; font?: string; size?: number;
  align?: 'left' | 'center' | 'right'; valign?: 'top' | 'middle' | 'bottom'; wrap?: boolean;
  format?: NumFmt;
  /** Which edges carry a border line: any of the letters t, b, l, r. */
  border?: string;
}
/** One stored cell. `f` is formula text starting with "="; when it is set, `v` is not used. */
export interface CellData { v?: Prim; f?: string; s?: CellStyle }

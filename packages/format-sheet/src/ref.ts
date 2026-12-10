// Cell addresses: column letters, "A1" names, and rectangles of cells. Columns and rows are counted from 0 in code.

export interface Pos { c: number; r: number }
/** A block of cells, both corners included. An open end (a whole column or row) is Infinity. */
export interface Rect { c0: number; r0: number; c1: number; r1: number }
export const MAX_COLS = 702; // A to ZZ
export const MAX_ROWS = 50_000;

const NAMES: string[] = [];
export function colName(c: number): string {
  const hit = NAMES[c];
  if (hit) return hit;
  let s = '';
  for (let n = c + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  if (c >= 0 && c < MAX_COLS) NAMES[c] = s;
  return s;
}
export function colIndex(name: string): number {
  let n = 0;
  for (const ch of name.toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64;
  return n - 1;
}
export const cellKey = (c: number, r: number): string => colName(c) + (r + 1);

export function parseCell(text: string): Pos | null {
  const m = /^\$?([A-Za-z]{1,3})\$?([1-9]\d{0,6})$/.exec(text.trim());
  if (!m) return null;
  const c = colIndex(m[1]!), r = Number(m[2]) - 1;
  return c < MAX_COLS && r < MAX_ROWS ? { c, r } : null;
}

/** Reads A1, B2:D10, A:C (whole columns) or 2:5 (whole rows). */
export function parseRange(text: string): Rect | null {
  const t = text.trim().replace(/\$/g, '');
  const parts = t.split(':');
  if (parts.length > 2) return null;
  const [a, b = a] = parts as [string, string?];
  const pa = parseCell(a), pb = parseCell(b!);
  if (pa && pb) return { c0: Math.min(pa.c, pb.c), r0: Math.min(pa.r, pb.r), c1: Math.max(pa.c, pb.c), r1: Math.max(pa.r, pb.r) };
  if (/^[A-Za-z]{1,3}$/.test(a) && /^[A-Za-z]{1,3}$/.test(b!) && parts.length === 2) {
    const x = colIndex(a), y = colIndex(b!);
    return Math.max(x, y) < MAX_COLS ? { c0: Math.min(x, y), c1: Math.max(x, y), r0: 0, r1: Infinity } : null;
  }
  if (/^[1-9]\d{0,6}$/.test(a) && /^[1-9]\d{0,6}$/.test(b!) && parts.length === 2) {
    const x = Number(a) - 1, y = Number(b) - 1;
    return Math.max(x, y) < MAX_ROWS ? { r0: Math.min(x, y), r1: Math.max(x, y), c0: 0, c1: Infinity } : null;
  }
  return null;
}

export function rangeName(r: Rect): string {
  if (r.r1 === Infinity && r.c1 === Infinity) return `A:${colName(MAX_COLS - 1)}`;
  if (r.r1 === Infinity) return `${colName(r.c0)}:${colName(r.c1)}`;
  if (r.c1 === Infinity) return `${r.r0 + 1}:${r.r1 + 1}`;
  const a = cellKey(r.c0, r.r0), b = cellKey(r.c1, r.r1);
  return a === b ? a : `${a}:${b}`;
}
export const rectOf = (a: Pos, b: Pos): Rect => ({ c0: Math.min(a.c, b.c), r0: Math.min(a.r, b.r), c1: Math.max(a.c, b.c), r1: Math.max(a.r, b.r) });
export const inRect = (r: Rect, c: number, row: number): boolean => c >= r.c0 && c <= r.c1 && row >= r.r0 && row <= r.r1;
export const rectCells = (r: Rect): number => (r.c1 - r.c0 + 1) * (r.r1 - r.r0 + 1);

/** An id as the agent's tools report it and the grid tints it: "sheetId!B2:D9", "sheetId!B2", or just "sheetId". */
export function parseId(id: string): { sheet: string; rect: Rect | null } {
  const at = id.indexOf('!');
  return at < 0 ? { sheet: id, rect: null } : { sheet: id.slice(0, at), rect: parseRange(id.slice(at + 1)) };
}

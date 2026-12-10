// Excel workbooks (.xlsx) out and in, and CSV in. The file format is written and read here directly, with only a zip
// library underneath, so TellOffice stays small and under one licence. This module is loaded only when a file is made
// or opened: the browser, which also imports this package, never carries it.
//
// Carried both ways: sheets, values, formulas, number formats, text and cell formatting, borders, column widths, row
// heights, merged cells, frozen panes, the filter and conditional formatting. Charts are not written or read.
import * as Y from 'yjs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { fontCss, fontName } from '@telloffice/kernel/look';
import { FErr, type CellData, type CellStyle, type NumFmt, type Prim } from './types.ts';
import { MAX_COLS, MAX_ROWS, cellKey, colIndex, colName, parseCell, parseRange, rangeName, type Rect } from './ref.ts';
import { generalNumber, parseInput } from './format.ts';
import { FUNCTION_NAMES, formulaProblem, renameSheetRefs, shiftFormula } from './formula.ts';
import { DEF_H, DEF_W, addSheet, bookOf, calcFor, cellsOf, customSizes, fitWidth, getCell, putCell, setSize, sheetIds, sheetName, styleRange, writeInput } from './book.ts';
import { addRule, filterArea, filterOf, filterValues, freezeOf, hiddenRows, mergesOf, putMerge, rulesOf, setFilter, setFreeze, touches, type FilterCol, type FilterOp, type Rule, type RuleKind, type RuleLook } from './extras.ts';

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** The most filled or formatted cells a file may bring in. A sheet this size is already slow to share live. */
export const MAX_IMPORT_CELLS = 400_000;
/** The most a file may unpack to. Stops a small file that unpacks to something enormous. */
const MAX_UNPACKED = 300 * 1024 * 1024;
const XL_ROWS = 1_048_576, XL_COLS = 16_384;
const PX_PER_CHAR = 7, PT_PER_PX = 0.75; // Excel measures columns in digit widths and rows in points
const DEFAULT_FONT = 'Calibri', DEFAULT_SIZE = 10;

// ---------- small helpers shared by both directions

const tidy = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '');
const esc = (s: string) => tidy(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escA = (s: string) => esc(s).replace(/"/g, '&quot;').replace(/\n/g, '&#10;').replace(/\r/g, '&#13;').replace(/\t/g, '&#9;');
const argb = (hex: string) => `FF${hex.replace('#', '').toUpperCase()}`;
const isHex = (s: string | undefined): s is string => !!s && /^#[0-9a-f]{6}$/i.test(s);

// Formula text is the same in both programs apart from a few spellings. This walks a formula piece by piece, leaving
// quoted text alone, so those spellings can be changed safely.
const PIECE = /"(?:[^"]|"")*"|#(?:DIV\/0!|N\/A|NAME\?|REF!|VALUE!|NUM!|NULL!|CYCLE!|ERROR!)|'(?:[^']|'')+'!|[A-Za-z_][\w.]*!|\$?[A-Za-z]{1,3}\$?[1-9]\d{0,6}(?![\w(])|\$?[A-Za-z]{1,3}:\$?[A-Za-z]{1,3}(?![\w($])|\$?[1-9]\d{0,6}:\$?[1-9]\d{0,6}(?![\w.])|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z_][\w.]*|;/g;
interface Rewrite { fn?(name: string): string; ref?(text: string): string; sheet?(name: string): string; sep?: string }
function rewrite(formula: string, how: Rewrite): string {
  return formula.replace(PIECE, (m: string, at: number) => {
    const first = m[0]!;
    if (first === '"' || first === '#') return m;
    if (m === ';') return how.sep ?? m;
    if (m.endsWith('!')) { const raw = m.slice(0, -1), name = raw.startsWith("'") ? raw.slice(1, -1).replace(/''/g, "'") : raw; return how.sheet ? `${how.sheet(name)}!` : m; }
    if (/^[\d.]/.test(m) && !m.includes(':')) return m;
    if (/^\$?[A-Za-z]{1,3}\$?\d+$/.test(m) || m.includes(':')) return how.ref ? how.ref(m) : m;
    return how.fn && /^\s*\(/.test(formula.slice(at + m.length)) ? how.fn(m) : m;
  });
}
/** Functions Excel files spell with a prefix, because they are newer than the file format. */
const PREFIXED = new Set(['XLOOKUP', 'CONCAT', 'TEXTJOIN', 'IFS', 'SWITCH', 'MAXIFS', 'MINIFS', 'XOR', 'DAYS', 'IFNA']);
const quoted = (name: string) => `'${name.replace(/'/g, "''")}'`;
/** A formula of ours as Excel files hold it: no leading "=", commas between arguments, sheet names always quoted. */
const outFormula = (f: string): string => rewrite(f.replace(/^=/, ''), { sep: ',', sheet: quoted, fn: n => (PREFIXED.has(n.toUpperCase()) ? `_xlfn.${n.toUpperCase()}` : n) });
/** A formula from a file as TellOffice writes it: a leading "=", no prefixes, and a sheet name in quotes only where it needs them. */
const inFormula = (f: string): string => `=${rewrite(f.replace(/_xl(?:fn|ws|pm)\./g, ''), { sheet: n => (/^[A-Za-z_][\w.]*$/.test(n) ? n : quoted(n)) })}`;
let known: Set<string> | undefined;
/** Whether a formula from a file is one this engine can work out. When it is not, the value the file saved is kept instead. */
function supported(f: string): boolean {
  if (f.length > 8000 || formulaProblem(f)) return false;
  known ??= new Set(FUNCTION_NAMES());
  let ok = true;
  rewrite(f, { fn: n => { if (!known!.has(n.toUpperCase())) ok = false; return n; } });
  return ok;
}
/** Every reference in a formula fixed in place with $, for the places where Excel would move it from cell to cell and TellOffice does not. */
const pinned = (f: string): string => rewrite(f, { ref: t => t.replace(/\$/g, '').replace(/[A-Za-z]+|\d+/g, p => `$${p}`) });

/** A block of cells as an Excel file names it. Whole columns and rows are written out to the edge of Excel's grid. */
const xlRef = (r: Rect): string => {
  const a = `${colName(r.c0)}${r.r0 + 1}`, b = `${colName(r.c1 === Infinity ? XL_COLS - 1 : r.c1)}${r.r1 === Infinity ? XL_ROWS : r.r1 + 1}`;
  return a === b ? a : `${a}:${b}`;
};
/** Reads a block from a file. Parts past the edge of a TellOffice sheet are cut off; a block that runs to the edge of Excel's grid is a whole column or row. */
function readRef(text: string): Rect | null {
  const m = /^\$?([A-Za-z]{1,3})\$?(\d{1,7})(?::\$?([A-Za-z]{1,3})\$?(\d{1,7}))?$/.exec(text.trim());
  if (!m) { const open = parseRange(text); return open; }
  const c0 = colIndex(m[1]!), r0 = Number(m[2]) - 1, c1 = m[3] ? colIndex(m[3]) : c0, r1 = m[4] ? Number(m[4]) - 1 : r0;
  const lo = { c: Math.min(c0, c1), r: Math.min(r0, r1) }, hi = { c: Math.max(c0, c1), r: Math.max(r0, r1) };
  if (lo.c >= MAX_COLS || lo.r >= MAX_ROWS || lo.r < 0) return null;
  return { c0: lo.c, r0: lo.r, c1: hi.c >= MAX_COLS ? (lo.c === 0 || hi.c >= XL_COLS - 1 ? Infinity : MAX_COLS - 1) : hi.c, r1: hi.r >= MAX_ROWS ? (lo.r === 0 || hi.r >= XL_ROWS - 1 ? Infinity : MAX_ROWS - 1) : hi.r };
}

// ---------- number formats

const zeros = (n: number | undefined, fallback: number) => { const d = Math.max(0, Math.min(10, Math.round(n ?? fallback))); return d ? `.${'0'.repeat(d)}` : ''; };
/** The Excel format code for one of our number formats, or null for a plain number. */
export function formatCode(f: NumFmt | undefined): string | null {
  switch (f?.kind) {
    case 'number': return `${f.thousands ?? true ? '#,##0' : '0'}${zeros(f.decimals, 2)}`;
    case 'currency': return `"${(f.symbol ?? '$').replace(/"/g, '')}"#,##0${zeros(f.decimals, 2)}`;
    case 'percent': return `0${zeros(f.decimals, 0)}%`;
    case 'date': return (f.pattern ?? 'yyyy-mm-dd').replace(/am\/pm/gi, 'AM/PM');
    case 'text': return '@';
    default: return null;
  }
}
const BUILT_IN: Record<number, string> = {
  1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 5: '$#,##0', 6: '$#,##0', 7: '$#,##0.00', 8: '$#,##0.00', 9: '0%', 10: '0.00%', 14: 'm/d/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy',
  18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'm/d/yyyy h:mm', 37: '#,##0', 38: '#,##0', 39: '#,##0.00', 40: '#,##0.00', 41: '#,##0', 42: '$#,##0', 43: '#,##0.00', 44: '$#,##0.00',
  45: 'mm:ss', 46: 'h:mm:ss', 47: 'mm:ss', 49: '@',
};
/** One of our number formats for an Excel format code, as near as they come. Undefined for a plain number. */
export function readFormatCode(code: string | undefined): NumFmt | undefined {
  if (!code || /^general$/i.test(code.trim())) return undefined;
  // Only the first part matters here: the others say how negatives, zero and text look.
  let first = '', symbol = '';
  for (let i = 0; i < code.length; i++) {
    const ch = code[i]!;
    if (ch === ';') break;
    if (ch === '"') {
      // Quoted text is shown as it is. A currency sign in it is the currency; other words would be mistaken for date letters, so only punctuation is kept.
      const end = code.indexOf('"', i + 1), lit = code.slice(i + 1, end < 0 ? code.length : end), sign = /[$€£¥₹]/.exec(lit)?.[0];
      if (sign) symbol ||= sign; else if (!/[A-Za-z0-9#?%@]/.test(lit)) first += lit;
      i = end < 0 ? code.length : end; continue;
    }
    if (ch === '\\') { const next = code[i + 1] ?? ''; if (/[$€£¥₹]/.test(next)) symbol ||= next; else if (!/[A-Za-z0-9#?%@]/.test(next)) first += next; i++; continue; }
    if (ch === '_' || ch === '*') { i++; continue; } // room left for a character, and a character repeated to fill the cell
    if (ch === '[') {
      const end = code.indexOf(']', i), cur = end < 0 ? null : /^\$([^-\]]+)/.exec(code.slice(i + 1, end));
      if (cur) symbol ||= cur[1]!;
      i = end < 0 ? code.length : end; continue;
    }
    first += ch;
  }
  const bare = first.trim();
  if (bare === '@') return { kind: 'text' };
  const digits = /[0#?]/.test(bare), decimals = (/\.([0#?]+)/.exec(bare)?.[1] ?? '').length;
  if (!digits && /[ymdhs]/i.test(bare)) return { kind: 'date', pattern: bare.replace(/AM\/PM|A\/P/gi, 'am/pm').replace(/[YMDHS]+/g, t => t.toLowerCase()) };
  if (!digits || /E[+-]/.test(bare) || bare.includes('/')) return undefined;
  if (bare.includes('%')) return { kind: 'percent', decimals };
  const money = /[$€£¥₹]/.exec(bare)?.[0] ?? symbol;
  if (money) return { kind: 'currency', symbol: money, decimals };
  return { kind: 'number', decimals, thousands: /[0#],[0#]/.test(bare) };
}

// ============================================================ writing a workbook

const put = (list: string[], xml: string): number => { let i = list.indexOf(xml); if (i < 0) { i = list.length; list.push(xml); } return i; };
/** The style sheet of a workbook being written: every different look once, and cells point at them by number. */
class Styles {
  fonts = [`<font><sz val="${DEFAULT_SIZE}"/><name val="${DEFAULT_FONT}"/><family val="2"/></font>`];
  fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
  formats: string[] = [];
  // Cells sit in the middle of their row in TellOffice, so that is the starting point here too.
  xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf>'];
  dxfs: string[] = [];
  private seen = new Map<string, number>();

  private font(s: { bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; color?: string; font?: string; size?: number }, own = true): string {
    const name = s.font ? fontName(s.font) : null;
    return `<font>${s.bold ? '<b/>' : ''}${s.italic ? '<i/>' : ''}${s.strike ? '<strike/>' : ''}${s.underline ? '<u/>' : ''}${own ? `<sz val="${s.size && s.size > 0 ? s.size : DEFAULT_SIZE}"/>` : ''}${isHex(s.color) ? `<color rgb="${argb(s.color)}"/>` : ''}${own ? `<name val="${escA(name ?? DEFAULT_FONT)}"/><family val="2"/>` : ''}</font>`;
  }
  xf(s: CellStyle | undefined): number {
    if (!s) return 0;
    const key = JSON.stringify(s), hit = this.seen.get(key);
    if (hit !== undefined) return hit;
    const fontId = put(this.fonts, this.font(s));
    const fillId = isHex(s.fill) ? put(this.fills, `<fill><patternFill patternType="solid"><fgColor rgb="${argb(s.fill)}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
    const side = (tag: string, k: string) => (s.border?.includes(k) ? `<${tag} style="thin"><color rgb="FF3B3B38"/></${tag}>` : `<${tag}/>`);
    const borderId = s.border ? put(this.borders, `<border>${side('left', 'l')}${side('right', 'r')}${side('top', 't')}${side('bottom', 'b')}<diagonal/></border>`) : 0;
    const code = formatCode(s.format), numFmtId = code === null ? 0 : code === '@' ? 49 : 164 + put(this.formats, code);
    const align = `<alignment${s.align ? ` horizontal="${s.align}"` : ''} vertical="${s.valign === 'top' ? 'top' : s.valign === 'bottom' ? 'bottom' : 'center'}"${s.wrap ? ' wrapText="1"' : ''}/>`;
    const id = put(this.xfs, `<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0"${numFmtId ? ' applyNumberFormat="1"' : ''}${fontId ? ' applyFont="1"' : ''}${fillId ? ' applyFill="1"' : ''}${borderId ? ' applyBorder="1"' : ''} applyAlignment="1">${align}</xf>`);
    this.seen.set(key, id);
    return id;
  }
  /** The look a conditional formatting rule gives, which Excel keeps apart from cell styles. */
  dxf(l: RuleLook): number {
    const font = l.bold || l.italic || isHex(l.color) ? this.font({ bold: l.bold, italic: l.italic, color: l.color }, false) : '';
    return put(this.dxfs, `<dxf>${font}${isHex(l.fill) ? `<fill><patternFill><bgColor rgb="${argb(l.fill)}"/></patternFill></fill>` : ''}</dxf>`);
  }
  xml(): string {
    const group = (tag: string, list: string[]) => `<${tag} count="${list.length}">${list.join('')}</${tag}>`;
    return `${HEAD}<styleSheet xmlns="${NS}">${this.formats.length ? group('numFmts', this.formats.map((c, i) => `<numFmt numFmtId="${164 + i}" formatCode="${escA(c)}"/>`)) : ''}${group('fonts', this.fonts)}${group('fills', this.fills)}${group('borders', this.borders)}`
      + `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>${group('cellXfs', this.xfs)}<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>${this.dxfs.length ? group('dxfs', this.dxfs) : '<dxfs count="0"/>'}</styleSheet>`;
  }
}
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

/** Sheet names as Excel allows them: at most 31 characters, none of [ ] : * ? / \, and no two alike. */
function excelNames(names: string[]): string[] {
  const taken = new Set<string>();
  return names.map((n, i) => {
    const base = n.replace(/[[\]:*?/\\]/g, ' ').replace(/^'+|'+$/g, '').replace(/\s+/g, ' ').trim().slice(0, 31) || `Sheet ${i + 1}`;
    let name = base;
    for (let k = 2; taken.has(name.toLowerCase()); k++) name = `${base.slice(0, 31 - ` ${k}`.length)} ${k}`;
    taken.add(name.toLowerCase());
    return name;
  });
}
const wild = (s: string) => s.replace(/[~*?]/g, m => `~${m}`);
const FILTER_OPERATOR: Partial<Record<FilterOp, string>> = { not_equals: 'notEqual', greater: 'greaterThan', greater_equal: 'greaterThanOrEqual', less: 'lessThan', less_equal: 'lessThanOrEqual', not_contains: 'notEqual' };
const RULE_OPERATOR: Partial<Record<RuleKind, string>> = { greater: 'greaterThan', greater_equal: 'greaterThanOrEqual', less: 'lessThan', less_equal: 'lessThanOrEqual', equal: 'equal', not_equal: 'notEqual', between: 'between', not_between: 'notBetween' };
/** The error codes Excel knows. The two of our own are written as the nearest of them. */
const xlError = (code: string) => (['#DIV/0!', '#N/A', '#NAME?', '#REF!', '#VALUE!', '#NUM!', '#NULL!'].includes(code) ? code : '#VALUE!');

/** The whole workbook as an .xlsx file. */
export function toXlsx(doc: Y.Doc): Uint8Array {
  const ids = sheetIds(doc), ours = ids.map(id => sheetName(doc, id)), names = excelNames(ours), calc = calcFor(doc);
  const renames = ours.map((n, i) => [n, names[i]!] as const).filter(([a, b]) => a !== b);
  // A sheet whose name had to change for Excel is still found by the formulas that read it.
  const formula = (f: string) => outFormula(renames.reduce((s, [a, b]) => (s.includes('!') ? renameSheetRefs(s, a, b) : s), f));
  const st = new Styles(), strings = new Map<string, number>(), defined: string[] = [];
  const text = (s: string) => { let i = strings.get(s); if (i === undefined) { i = strings.size; strings.set(s, i); } return i; };

  const sheets = ids.map((id, index) => {
    // ----- cells, row by row
    const rows = new Map<number, [number, CellData][]>();
    let maxC = 0, maxR = 0;
    cellsOf(doc, id).forEach((d, k) => { const p = parseCell(k); if (!p) return; let row = rows.get(p.r); if (!row) rows.set(p.r, (row = [])); row.push([p.c, d]); if (p.c > maxC) maxC = p.c; if (p.r > maxR) maxR = p.r; });
    const heights = new Map(customSizes(doc, id, 'row')), filter = filterOf(doc, id), hidden = filter ? hiddenRows(doc, id, calc, filter) : new Set<number>();
    const lines = [...new Set([...rows.keys(), ...heights.keys(), ...hidden])].filter(r => r >= 0 && r < XL_ROWS).sort((a, b) => a - b);
    let data = '';
    for (const r of lines) {
      const h = heights.get(r);
      data += `<row r="${r + 1}"${h ? ` ht="${+(h * PT_PER_PX).toFixed(2)}" customHeight="1"` : ''}${hidden.has(r) ? ' hidden="1"' : ''}>`;
      for (const [c, d] of (rows.get(r) ?? []).sort((a, b) => a[0] - b[0])) {
        const at = `${colName(c)}${r + 1}`, s = st.xf(d.s), open = `<c r="${at}"${s ? ` s="${s}"` : ''}`;
        if (d.f) {
          const v = calc.value(id, c, r), f = `<f>${esc(formula(d.f))}</f>`;
          if (typeof v === 'number') data += Number.isFinite(v) ? `${open}>${f}<v>${v}</v></c>` : `${open}>${f}</c>`;
          else if (typeof v === 'string') data += `${open} t="str">${f}<v>${esc(v)}</v></c>`;
          else if (typeof v === 'boolean') data += `${open} t="b">${f}<v>${v ? 1 : 0}</v></c>`;
          else if (v instanceof FErr) data += `${open} t="e">${f}<v>${xlError(v.code)}</v></c>`;
          else data += `${open}>${f}</c>`;
        }
        else if (typeof d.v === 'number' && Number.isFinite(d.v)) data += `${open}><v>${d.v}</v></c>`;
        else if (typeof d.v === 'string') data += `${open} t="s"><v>${text(d.v)}</v></c>`;
        else if (typeof d.v === 'boolean') data += `${open} t="b"><v>${d.v ? 1 : 0}</v></c>`;
        else if (s) data += `${open}/>`;
      }
      data += '</row>';
    }

    // ----- what stands around the cells, in the order the file format wants it
    const fz = freezeOf(doc, id), pane = fz.cols && fz.rows ? 'bottomRight' : fz.rows ? 'bottomLeft' : 'topRight', corner = cellKey(fz.cols, fz.rows);
    const view = `<sheetViews><sheetView${index === 0 ? ' tabSelected="1"' : ''} workbookViewId="0">${fz.rows || fz.cols ? `<pane${fz.cols ? ` xSplit="${fz.cols}"` : ''}${fz.rows ? ` ySplit="${fz.rows}"` : ''} topLeftCell="${corner}" activePane="${pane}" state="frozen"/><selection pane="${pane}" activeCell="${corner}" sqref="${corner}"/>` : ''}</sheetView></sheetViews>`;
    const widths = customSizes(doc, id, 'col').filter(([c]) => c >= 0 && c < XL_COLS).sort((a, b) => a[0] - b[0]);
    let cols = '';
    for (let i = 0; i < widths.length; i++) {
      let j = i;
      while (j + 1 < widths.length && widths[j + 1]![0] === widths[j]![0] + 1 && widths[j + 1]![1] === widths[i]![1]) j++;
      cols += `<col min="${widths[i]![0] + 1}" max="${widths[j]![0] + 1}" width="${+(widths[i]![1] / PX_PER_CHAR).toFixed(4)}" customWidth="1"/>`;
      i = j;
    }
    let auto = '';
    if (filter) {
      const area = filterArea(doc, id, filter), low = (s: string) => s.trim().toLowerCase();
      const one = (k: FilterCol): string => {
        const list = k.show ?? (k.hide?.length ? filterValues(doc, id, calc, k.c).map(x => x.text).filter(t => !k.hide!.some(h => low(h) === low(t))) : null);
        if (list) return `<filters${list.includes('') ? ' blank="1"' : ''}>${list.filter(v => v !== '').map(v => `<filter val="${escA(v)}"/>`).join('')}</filters>`;
        const v = k.value === undefined ? '' : typeof k.value === 'number' ? generalNumber(k.value) : String(k.value), op = FILTER_OPERATOR[k.op!];
        if (k.op === 'empty') return '<filters blank="1"/>';
        const val = k.op === 'not_empty' ? ' ' : k.op === 'contains' || k.op === 'not_contains' ? `*${wild(v)}*` : typeof k.value === 'number' ? v : wild(v);
        return `<customFilters><customFilter${k.op === 'not_empty' ? ' operator="notEqual"' : op ? ` operator="${op}"` : ''} val="${escA(val)}"/></customFilters>`;
      };
      const parts = filter.cols.filter(k => k.show || k.hide?.length || k.op).map(k => `<filterColumn colId="${k.c - area.c0}">${one(k)}</filterColumn>`).join('');
      auto = parts ? `<autoFilter ref="${xlRef(area)}">${parts}</autoFilter>` : `<autoFilter ref="${xlRef(area)}"/>`;
      // Excel keeps the filtered table under a hidden name as well, and looks for it there.
      defined.push(`<definedName name="_xlnm._FilterDatabase" localSheetId="${index}" hidden="1">${esc(`${quoted(names[index]!)}!$${colName(area.c0)}$${area.r0 + 1}:$${colName(area.c1)}$${area.r1 + 1}`)}</definedName>`);
    }
    const merged = mergesOf(doc, id);
    const merges = merged.length ? `<mergeCells count="${merged.length}">${merged.map(m => `<mergeCell ref="${xlRef(m)}"/>`).join('')}</mergeCells>` : '';
    const rules = rulesOf(doc, id);
    const formats = rules.map((rule, i) => ruleXml(rule, rules.length - i, st, formula)).join(''); // our last rule is the strongest, which is Excel's priority 1

    const dimension = lines.length ? `<dimension ref="A1:${colName(maxC)}${maxR + 1}"/>` : '<dimension ref="A1"/>';
    return `${HEAD}<worksheet xmlns="${NS}" xmlns:r="${REL}">${dimension}${view}<sheetFormatPr defaultColWidth="${+(DEF_W / PX_PER_CHAR).toFixed(4)}" defaultRowHeight="${DEF_H * PT_PER_PX}" customHeight="1"/>${cols ? `<cols>${cols}</cols>` : ''}`
      + `<sheetData>${data}</sheetData>${auto}${merges}${formats}<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>`;
  });

  const shared = `${HEAD}<sst xmlns="${NS}" count="${strings.size}" uniqueCount="${strings.size}">${[...strings.keys()].map(s => `<si><t xml:space="preserve">${esc(s.replace(/\r\n?/g, '\n'))}</t></si>`).join('')}</sst>`;
  const files: Record<string, string> = {
    '[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/>${ids.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${TYPE}.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="${TYPE}.sharedStrings+xml"/></Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="${PKG_REL}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${HEAD}<workbook xmlns="${NS}" xmlns:r="${REL}"><bookViews><workbookView/></bookViews><sheets>${names.map((n, i) => `<sheet name="${escA(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${defined.length ? `<definedNames>${defined.join('')}</definedNames>` : ''}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
    'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="${PKG_REL}">${ids.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${ids.length + 1}" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId${ids.length + 2}" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
    'xl/styles.xml': st.xml(),
    'xl/sharedStrings.xml': shared,
  };
  sheets.forEach((xml, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = xml; });
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])), { level: 6 });
}

/** One conditional formatting rule as Excel writes it. Empty for a rule whose range no longer reads as cells. */
function ruleXml(rule: Rule, priority: number, st: Styles, formula: (f: string) => string): string {
  const rect = parseRange(rule.range);
  if (!rect) return '';
  const first = cellKey(rect.c0, rect.r0), wrap = (inner: string) => `<conditionalFormatting sqref="${xlRef(rect)}">${inner}</conditionalFormatting>`;
  /** What a cell is compared with. A formula is worked out once in TellOffice, for the first cell, so its references are fixed in place for Excel. */
  const operand = (x: string | number | undefined): string | null => {
    if (x === undefined || x === '') return null;
    if (typeof x === 'number') return String(x);
    if (x.startsWith('=') && x.length > 1) return formula(pinned(x));
    const p = parseInput(x).v;
    return typeof p === 'number' ? String(p) : typeof p === 'boolean' ? (p ? 'TRUE' : 'FALSE') : `"${x.replace(/"/g, '""')}"`;
  };
  if (rule.kind === 'scale') {
    const cols = (rule.scale ?? []).filter(isHex);
    if (cols.length !== 2 && cols.length !== 3) return '';
    return wrap(`<cfRule type="colorScale" priority="${priority}"><colorScale><cfvo type="min"/>${cols.length === 3 ? '<cfvo type="percentile" val="50"/>' : ''}<cfvo type="max"/>${cols.map(c => `<color rgb="${argb(c)}"/>`).join('')}</colorScale></cfRule>`);
  }
  const head = (type: string) => `<cfRule type="${type}" dxfId="${st.dxf(rule.look ?? {})}" priority="${priority}"`, f = (t: string) => `<formula>${esc(t)}</formula>`;
  const op = RULE_OPERATOR[rule.kind];
  switch (rule.kind) {
    case 'between': case 'not_between': { const a = operand(rule.value), b = operand(rule.value2); return a === null || b === null ? '' : wrap(`${head('cellIs')} operator="${op}">${f(a)}${f(b)}</cfRule>`); }
    case 'contains': case 'not_contains': {
      const v = rule.value;
      if (v === undefined || v === '') return '';
      const has = rule.kind === 'contains', given = typeof v === 'string' && v.startsWith('=') && v.length > 1, what = given ? formula(pinned(v as string)) : `"${String(typeof v === 'number' ? generalNumber(v) : v).replace(/"/g, '""')}"`;
      const test = has ? `NOT(ISERROR(SEARCH(${what},${first})))` : `ISERROR(SEARCH(${what},${first}))`;
      return given ? wrap(`${head('expression')}>${f(test)}</cfRule>`) : wrap(`${head(has ? 'containsText' : 'notContainsText')} operator="${has ? 'containsText' : 'notContains'}" text="${escA(String(typeof v === 'number' ? generalNumber(v) : v))}">${f(test)}</cfRule>`);
    }
    case 'empty': return wrap(`${head('containsBlanks')}>${f(`LEN(TRIM(${first}))=0`)}</cfRule>`);
    case 'not_empty': return wrap(`${head('notContainsBlanks')}>${f(`LEN(TRIM(${first}))>0`)}</cfRule>`);
    case 'duplicate': return wrap(`${head('duplicateValues')}/>`);
    case 'top': case 'bottom': { const n = Number(typeof rule.value === 'string' ? parseInput(rule.value).v : rule.value ?? 10); return wrap(`${head('top10')}${rule.kind === 'bottom' ? ' bottom="1"' : ''} rank="${Math.max(1, Math.min(1000, Math.floor(Number.isFinite(n) ? n : 10)))}"/>`); }
    case 'above_average': return wrap(`${head('aboveAverage')}/>`);
    case 'below_average': return wrap(`${head('aboveAverage')} aboveAverage="0"/>`);
    case 'formula': return rule.formula?.startsWith('=') && rule.formula.length > 1 ? wrap(`${head('expression')}>${f(formula(rule.formula))}</cfRule>`) : '';
    default: { const a = operand(rule.value); return a === null || !op ? '' : wrap(`${head('cellIs')} operator="${op}">${f(a)}</cfRule>`); }
  }
}

// ============================================================ reading a workbook

interface X { name: string; attrs: Record<string, string>; kids: X[]; text: string }
const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = (s: string) => (s.includes('&') ? s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e: string) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITY[e] ?? all)) : s);
const local = (n: string) => { const at = n.indexOf(':'); return at < 0 ? n : n.slice(at + 1); };
const TOKEN = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<![^>]*>|<\/([^\s>]+)\s*>|<([^\s>/]+)((?:\s+[^\s=>/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
const ATTR = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
/**
 * Walks the XML inside an Office file one tag at a time, so a sheet of half a million cells is never held as a tree.
 * Names lose their prefix ("x:row" is "row"); an attribute is found under its whole name and under its plain one.
 */
function walk(src: string, on: { open(name: string, attrs: Record<string, string>, empty: boolean): void; close(name: string): void; text(t: string): void }): void {
  const token = new RegExp(TOKEN.source, 'g'), attr = new RegExp(ATTR.source, 'g');
  for (let m: RegExpExecArray | null; (m = token.exec(src));) {
    if (m[1] !== undefined) on.text(m[1]);
    else if (m[2]) on.close(local(m[2]));
    else if (m[3]) {
      const attrs: Record<string, string> = {};
      if (m[4]) { attr.lastIndex = 0; for (let a: RegExpExecArray | null; (a = attr.exec(m[4]));) { const v = unescape(a[2] ?? a[3] ?? ''); attrs[a[1]!] = v; const plain = local(a[1]!); if (!(plain in attrs)) attrs[plain] = v; } }
      const name = local(m[3]);
      on.open(name, attrs, !!m[5]);
      if (m[5]) on.close(name);
    } else if (m[6]) on.text(unescape(m[6]));
  }
}
/** A small part as a tree. */
function tree(src: string): X {
  const root: X = { name: '#root', attrs: {}, kids: [], text: '' }, stack = [root];
  walk(src, {
    open(name, attrs) { const node: X = { name, attrs, kids: [], text: '' }; stack[stack.length - 1]!.kids.push(node); stack.push(node); },
    close() { if (stack.length > 1) stack.pop(); },
    text(t) { stack[stack.length - 1]!.text += t; },
  });
  return root;
}
const kid = (x: X | undefined, name: string) => x?.kids.find(k => k.name === name);
const kids = (x: X | undefined, name: string) => x?.kids.filter(k => k.name === name) ?? [];
const yes = (x: X | undefined) => !!x && x.attrs.val !== '0' && x.attrs.val !== 'false' && x.attrs.val !== 'none';
const on = (v: string | undefined) => v === '1' || v === 'true';
/** Text that Excel wrote with its own escapes for odd characters, such as _x000D_ for a carriage return. */
const plainText = (s: string) => (s.includes('_x') ? s.replace(/_x([0-9A-Fa-f]{4})_/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))) : s).replace(/\r\n?/g, '\n');

// ----- colours

const OFFICE_THEME = ['FFFFFF', '000000', 'E7E6E6', '44546A', '4472C4', 'ED7D31', 'A5A5A5', 'FFC000', '5B9BD5', '70AD47', '0563C1', '954F72'];
const INDEXED = ('000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 800000 008000 000080 808000 800080 008080 C0C0C0 808080 '
  + '9999FF 993366 FFFFCC CCFFFF 660066 FF8080 0066CC CCCCFF 000080 FF00FF FFFF00 00FFFF 800080 800000 008080 0000FF 00CCFF CCFFFF CCFFCC FFFF99 99CCFF FF99CC CC99FF FFCC99 '
  + '3366FF 33CCCC 99CC00 FFCC00 FF9900 FF6600 666699 969696 003366 339966 003300 333300 993300 993366 333399 333333').split(' ');
/** The twelve colours of a workbook's theme, in the order cells number them. */
function themeColours(xml: string | undefined): string[] {
  if (!xml) return OFFICE_THEME;
  const scheme = (function find(x: X): X | undefined { if (x.name === 'clrScheme') return x; for (const k of x.kids) { const hit = find(k); if (hit) return hit; } return undefined; })(tree(xml));
  const get = (name: string, i: number) => { const c = kid(scheme, name)?.kids[0], hex = (c?.attrs.val && c.name === 'srgbClr' ? c.attrs.val : c?.attrs.lastClr) ?? ''; return /^[0-9a-f]{6}$/i.test(hex) ? hex.toUpperCase() : OFFICE_THEME[i]!; };
  return ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'].map(get);
}
/** A theme colour made lighter (above 0) or darker (below 0), the way Excel does it. */
function tinted(hex: string, t: number): string {
  if (!t || !Number.isFinite(t)) return `#${hex}`;
  const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0, s = 0, l = (max + min) / 2;
  if (d) { s = l > 0.5 ? d / (2 - max - min) : d / (max + min); h = (max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6; }
  l = Math.max(0, Math.min(1, t < 0 ? l * (1 + t) : l * (1 - t) + t));
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const ch = (k: number) => { k = (k + 1) % 1; const v = k < 1 / 6 ? p + (q - p) * 6 * k : k < 1 / 2 ? q : k < 2 / 3 ? p + (q - p) * (2 / 3 - k) * 6 : p; return Math.round(v * 255).toString(16).padStart(2, '0'); };
  const grey = Math.round(l * 255).toString(16).padStart(2, '0');
  return `#${s ? ch(h + 1 / 3) + ch(h) + ch(h - 1 / 3) : grey + grey + grey}`.toUpperCase();
}

// ----- styles

interface ReadStyles { xfs: (CellStyle | undefined)[]; dxfs: RuleLook[] }
function readStyles(xml: string | undefined, theme: string[]): ReadStyles {
  if (!xml) return { xfs: [], dxfs: [] };
  const sheet = kid(tree(xml), 'styleSheet');
  const colour = (x: X | undefined): string | undefined => {
    const a = x?.attrs;
    if (!a) return undefined;
    if (a.rgb) { const hex = a.rgb.slice(-6).toUpperCase(); return /^[0-9A-F]{6}$/.test(hex) ? `#${hex}` : undefined; }
    if (a.theme !== undefined) { const base = theme[Number(a.theme)]; return base ? tinted(base, Number(a.tint ?? 0)) : undefined; }
    if (a.indexed !== undefined) { const hex = INDEXED[Number(a.indexed)]; return hex ? `#${hex}` : undefined; }
    return undefined;
  };
  const codes = new Map<number, string>(Object.entries(BUILT_IN).map(([k, v]) => [Number(k), v]));
  for (const n of kids(kid(sheet, 'numFmts'), 'numFmt')) codes.set(Number(n.attrs.numFmtId), n.attrs.formatCode ?? '');
  const font = (f: X) => ({ bold: yes(kid(f, 'b')), italic: yes(kid(f, 'i')), underline: yes(kid(f, 'u')), strike: yes(kid(f, 'strike')), size: Number(kid(f, 'sz')?.attrs.val) || undefined, color: colour(kid(f, 'color')), name: (kid(f, 'name') ?? kid(f, 'rFont'))?.attrs.val });
  const fonts = kids(kid(sheet, 'fonts'), 'font').map(font), usual = fonts[0];
  const fills = kids(kid(sheet, 'fills'), 'fill').map(f => { const p = kid(f, 'patternFill'); return p?.attrs.patternType === 'solid' ? colour(kid(p, 'fgColor')) ?? colour(kid(p, 'bgColor')) : undefined; });
  const borders = kids(kid(sheet, 'borders'), 'border').map(b => ([['top', 't'], ['bottom', 'b'], ['left', 'l'], ['right', 'r']] as const).filter(([tag]) => { const e = kid(b, tag) ?? kid(b, tag === 'left' ? 'start' : tag === 'right' ? 'end' : tag); return !!e?.attrs.style && e.attrs.style !== 'none'; }).map(([, k]) => k).join(''));
  const xfs = kids(kid(sheet, 'cellXfs'), 'xf').map((xf): CellStyle | undefined => {
    const s: CellStyle = {}, f = fonts[Number(xf.attrs.fontId ?? 0)], al = kid(xf, 'alignment')?.attrs;
    if (f) {
      if (f.bold) s.bold = true;
      if (f.italic) s.italic = true;
      if (f.underline) s.underline = true;
      if (f.strike) s.strike = true;
      if (f.color && f.color !== '#000000') s.color = f.color;
      // The file's everyday font and size are left as TellOffice's own; only cells that depart from them carry one.
      if (f.name && f !== usual && f.name !== usual?.name) s.font = fontCss(f.name);
      if (f.size && f !== usual && f.size !== usual?.size) s.size = Math.max(6, Math.min(96, Math.round(f.size * 2) / 2));
    }
    const fill = fills[Number(xf.attrs.fillId ?? 0)], border = borders[Number(xf.attrs.borderId ?? 0)];
    if (fill) s.fill = fill;
    if (border) s.border = border;
    if (al?.horizontal === 'left' || al?.horizontal === 'center' || al?.horizontal === 'right') s.align = al.horizontal;
    else if (al?.horizontal === 'centerContinuous') s.align = 'center';
    if (al?.vertical === 'top' || al?.vertical === 'bottom') s.valign = al.vertical;
    if (on(al?.wrapText)) s.wrap = true;
    const format = readFormatCode(codes.get(Number(xf.attrs.numFmtId ?? 0)));
    if (format) s.format = format;
    return Object.keys(s).length ? s : undefined;
  });
  const dxfs = kids(kid(sheet, 'dxfs'), 'dxf').map((d): RuleLook => {
    const l: RuleLook = {}, f = kid(d, 'font'), p = kid(kid(d, 'fill'), 'patternFill'), fill = colour(kid(p, 'bgColor')) ?? colour(kid(p, 'fgColor')), text = colour(kid(f, 'color'));
    if (fill && p?.attrs.patternType !== 'none') l.fill = fill;
    if (text) l.color = text;
    if (yes(kid(f, 'b'))) l.bold = true;
    if (yes(kid(f, 'i'))) l.italic = true;
    return l;
  });
  return { xfs, dxfs };
}

// ----- the package

class Refusal extends Error {}
const NOT_A_BOOK = 'This is not an Excel workbook. TellOffice opens .xlsx files; an older .xls file needs saving as .xlsx in Excel first.';
function unpack(bytes: Uint8Array): Map<string, string> {
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) throw new Refusal('This is an older Excel file (.xls) or a workbook locked with a password. Save it as .xlsx without a password and open that.');
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Refusal(NOT_A_BOOK);
  let total = 0, raw: Record<string, Uint8Array>;
  try {
    raw = unzipSync(bytes, { filter: f => {
      if (!/\.(xml|rels)$/i.test(f.name)) return false; // pictures and the like are not read
      total += f.originalSize;
      if (total > MAX_UNPACKED) throw new Refusal('This workbook unpacks to more than 300 MB, which is more than TellOffice opens.');
      return true;
    } });
  } catch (e) { if (e instanceof Refusal) throw e; throw new Refusal('The file is damaged, or it is not a real .xlsx file. Open it in Excel and save it again.'); }
  const out = new Map<string, string>();
  for (const [name, data] of Object.entries(raw)) out.set(name.replace(/^\/+/, '').toLowerCase(), strFromU8(data));
  return out;
}
/** Where a part's relationships point, by id and by kind. */
function rels(files: Map<string, string>, part: string): { id: Map<string, string>; kind(name: string): string | undefined } {
  const dir = part.includes('/') ? part.slice(0, part.lastIndexOf('/') + 1) : '', file = part.slice(dir.length);
  const id = new Map<string, string>(), kinds: [string, string][] = [];
  const xml = files.get(`${dir}_rels/${file}.rels`.toLowerCase());
  for (const r of xml ? kids(kid(tree(xml), 'Relationships'), 'Relationship') : []) {
    if (r.attrs.TargetMode === 'External' || !r.attrs.Target) continue;
    const t = r.attrs.Target, path = (t.startsWith('/') ? t.slice(1) : dir + t).split('/').reduce<string[]>((p, seg) => { if (seg === '..') p.pop(); else if (seg && seg !== '.') p.push(seg); return p; }, []).join('/').toLowerCase();
    id.set(r.attrs.Id ?? '', path); kinds.push([(r.attrs.Type ?? '').toLowerCase(), path]);
  }
  return { id, kind: name => kinds.find(([t]) => t.endsWith(`/${name.toLowerCase()}`))?.[1] };
}
function readStrings(xml: string | undefined): string[] {
  const out: string[] = [];
  if (!xml) return out;
  let buf = '', inT = false, skip = 0;
  walk(xml, {
    open(name) { if (name === 'si') buf = ''; else if (name === 'rPh') skip++; else if (name === 't' && !skip) inT = true; },
    close(name) { if (name === 'si') out.push(plainText(buf)); else if (name === 'rPh') skip--; else if (name === 't') inT = false; },
    text(t) { if (inT) buf += t; },
  });
  return out;
}

const FILTER_BACK: Record<string, FilterOp> = { equal: 'equals', notEqual: 'not_equals', greaterThan: 'greater', greaterThanOrEqual: 'greater_equal', lessThan: 'less', lessThanOrEqual: 'less_equal' };
const RULE_BACK: Record<string, RuleKind> = { greaterThan: 'greater', greaterThanOrEqual: 'greater_equal', lessThan: 'less', lessThanOrEqual: 'less_equal', equal: 'equal', notEqual: 'not_equal', between: 'between', notBetween: 'not_between' };
const NUMBER = /^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
const unwild = (s: string) => s.replace(/~([~*?])/g, '$1');

/** Fill an empty document from an .xlsx file. Throws a sentence a person can act on when the file is not a workbook. */
export function fromXlsx(bytes: Uint8Array, doc: Y.Doc): void {
  const files = unpack(bytes);
  const bookPath = rels(files, '').kind('officeDocument') ?? 'xl/workbook.xml', bookXml = files.get(bookPath);
  const book = bookXml ? kid(tree(bookXml), 'workbook') : undefined;
  if (!book) throw new Refusal(files.has('word/document.xml') ? 'This is a Word document, not an Excel workbook. Open it as a doc instead.' : files.has('ppt/presentation.xml') ? 'This is a PowerPoint file, not an Excel workbook.' : 'This zip file is not an Excel workbook: it has no workbook inside.');
  const links = rels(files, bookPath), theme = themeColours(files.get(links.kind('theme') ?? 'xl/theme/theme1.xml'));
  const styles = readStyles(files.get(links.kind('styles') ?? 'xl/styles.xml'), theme), strings = readStrings(files.get(links.kind('sharedStrings') ?? 'xl/sharedstrings.xml'));
  const date1904 = on(kid(book, 'workbookPr')?.attrs.date1904);
  const listed = kids(kid(book, 'sheets'), 'sheet').map(s => ({ name: s.attrs.name ?? '', xml: files.get(links.id.get(s.attrs['r:id'] ?? s.attrs.id ?? '') ?? '') })).filter(s => s.xml && /<(?:\w+:)?worksheet[\s>]/.test(s.xml.slice(0, 2000)));
  if (!listed.length) throw new Refusal('This workbook has no sheets of cells in it.');

  doc.transact(() => {
    const b = bookOf(doc);
    b.set('order', new Y.Array<string>()); b.set('sheets', new Y.Map());
    const budget = { left: MAX_IMPORT_CELLS }, made: { id: string; was: string }[] = [];
    for (const s of listed) { const id = addSheet(doc, s.name); made.push({ id, was: s.name }); readSheet(doc, id, s.xml!, { styles, strings, date1904, budget }); }
    // A sheet whose name TellOffice had to change is still found by the formulas that read it.
    for (const m of made) {
      const now = sheetName(doc, m.id);
      if (now === m.was || !m.was) continue;
      for (const id of sheetIds(doc)) { const cells = cellsOf(doc, id); cells.forEach((d, k) => { if (d.f?.includes('!')) { const f = renameSheetRefs(d.f, m.was, now); if (f !== d.f) cells.set(k, { ...d, f }); } }); }
    }
  }, 'import');
}

interface ReadContext { styles: ReadStyles; strings: string[]; date1904: boolean; budget: { left: number } }
function readSheet(doc: Y.Doc, id: string, xml: string, ctx: ReadContext): void {
  const root: X = { name: '#root', attrs: {}, kids: [], text: '' }, stack = [root];
  const cells = cellsOf(doc, id), shared = new Map<string, { f: string; c: number; r: number }>();
  let inData = false, usualHeight: number | undefined;
  let r = -1, c = -1, cell: Record<string, string> | null = null, target: 'v' | 'f' | 't' | null = null, v = '', f = '', t = '', fAttrs: Record<string, string> | null = null, skip = 0, maxC = -1, sized = 0;

  const finish = () => {
    const a = cell!;
    cell = null;
    if (r < 0 || c < 0 || r >= MAX_ROWS || c >= MAX_COLS) return;
    const style = a.s !== undefined ? ctx.styles.xfs[Number(a.s)] : undefined;
    let value: Prim | undefined;
    switch (a.t) {
      case 's': value = ctx.strings[Number(v)]; break;
      case 'inlineStr': value = plainText(t); break;
      case 'str': case 'e': value = plainText(v); break;
      case 'b': value = v.trim() === '1' || v.trim().toLowerCase() === 'true'; break;
      case 'd': { const ms = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(v) ? v : `${v.trim()}${v.includes('T') ? '' : 'T00:00:00'}Z`); value = Number.isFinite(ms) ? ms / 86_400_000 + 25_569 : v; break; }
      default: { const text = v.trim(); if (text !== '') { const n = Number(text); value = Number.isFinite(n) ? n : text; } }
    }
    if (ctx.date1904 && typeof value === 'number' && style?.format?.kind === 'date') value += 1462;
    let formula: string | undefined;
    if (fAttrs && fAttrs.t !== 'dataTable') {
      if (fAttrs.t === 'shared' && fAttrs.si !== undefined) {
        if (f.trim()) { shared.set(fAttrs.si, { f: inFormula(f), c, r }); formula = inFormula(f); }
        else { const from = shared.get(fAttrs.si); if (from) formula = shiftFormula(from.f, c - from.c, r - from.r); }
      } else if (f.trim()) formula = inFormula(f);
      // A formula this engine cannot work out would show an error where the file showed a number, so the number is kept.
      if (formula && !supported(formula)) formula = undefined;
    }
    const data: CellData = {};
    if (formula) data.f = formula; else if (value !== undefined && value !== '') data.v = value;
    if (style) data.s = style;
    if (!Object.keys(data).length) return;
    if (--ctx.budget.left < 0) throw new Refusal(`This workbook has more than ${MAX_IMPORT_CELLS.toLocaleString('en')} filled or formatted cells, which is more than TellOffice opens. Remove the sheets or rows you do not need and try again.`);
    cells.set(cellKey(c, r), data);
    if (c > maxC) maxC = c;
  };

  walk(xml, {
    open(name, attrs) {
      if (!inData) {
        if (name === 'sheetData' && stack.length === 2) { inData = true; usualHeight = Number(kid(stack[1], 'sheetFormatPr')?.attrs.defaultRowHeight) || undefined; return; }
        const node: X = { name, attrs, kids: [], text: '' };
        stack[stack.length - 1]!.kids.push(node); stack.push(node);
        return;
      }
      if (name === 'row') {
        const n = Number(attrs.r);
        r = Number.isInteger(n) && n > 0 ? n - 1 : r + 1; c = -1;
        const ht = Number(attrs.ht);
        if (ht > 0 && r < MAX_ROWS && ht !== usualHeight && sized++ < 20_000) setSize(doc, id, 'row', r, ht / PT_PER_PX);
      } else if (name === 'c') {
        const m = attrs.r ? /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(attrs.r) : null;
        if (m) { c = colIndex(m[1]!); r = Number(m[2]) - 1; } else c++;
        cell = attrs; v = ''; f = ''; t = ''; fAttrs = null; target = null; skip = 0;
      } else if (cell) {
        if (name === 'v') target = 'v';
        else if (name === 'f') { target = 'f'; fAttrs = attrs; }
        else if (name === 'rPh') skip++;
        else if (name === 't' && !skip) target = 't';
      }
    },
    close(name) {
      if (!inData) { if (stack.length > 1) stack.pop(); return; }
      if (name === 'sheetData') { inData = false; return; }
      if (name === 'c') { if (cell) finish(); target = null; }
      else if (name === 'v' || name === 'f' || name === 't') target = null;
      else if (name === 'rPh') skip = Math.max(0, skip - 1);
    },
    text(text) {
      if (!inData) { stack[stack.length - 1]!.text += text; return; }
      if (target === 'v') v += text; else if (target === 'f') f += text; else if (target === 't') t += text;
    },
  });

  const sheet = kid(root, 'worksheet');
  // ----- column widths
  for (const col of kids(kid(sheet, 'cols'), 'col')) {
    const min = Number(col.attrs.min), max = Number(col.attrs.max), width = Number(col.attrs.width);
    if (!(min >= 1) || !(max >= min) || !(width > 0) || on(col.attrs.hidden)) continue;
    // A run that goes on to the edge of the grid is the file's way of setting every column; it is applied to the ones in use.
    const last = Math.min(max > 1024 ? maxC + 1 : max, MAX_COLS);
    for (let i = min; i <= last; i++) setSize(doc, id, 'col', i - 1, width * PX_PER_CHAR);
  }
  // ----- merged cells: the block keeps its first cell, and anything left in the others is dropped as Excel hides it
  const merged: Rect[] = [];
  for (const m of kids(kid(sheet, 'mergeCells'), 'mergeCell').slice(0, 20_000)) {
    const rect = readRef(m.attrs.ref ?? '');
    if (!rect || rect.r1 === Infinity || rect.c1 === Infinity || merged.some(o => touches(o, rect))) continue;
    merged.push(rect); putMerge(doc, id, rect);
    if ((rect.r1 - rect.r0 + 1) * (rect.c1 - rect.c0 + 1) > 20_000) continue;
    for (let rr = rect.r0; rr <= rect.r1; rr++) for (let cc = rect.c0; cc <= rect.c1; cc++) { if (rr === rect.r0 && cc === rect.c0) continue; const d = getCell(doc, id, cc, rr); if (d && (d.v !== undefined || d.f)) putCell(doc, id, cc, rr, { s: d.s }); }
  }
  // ----- frozen panes
  const pane = kid(kid(kid(sheet, 'sheetViews'), 'sheetView'), 'pane');
  if (pane && (pane.attrs.state === 'frozen' || pane.attrs.state === 'frozenSplit')) setFreeze(doc, id, Number(pane.attrs.ySplit) || 0, Number(pane.attrs.xSplit) || 0);
  // ----- the filter
  const auto = kid(sheet, 'autoFilter'), range = auto ? readRef(auto.attrs.ref ?? '') : null;
  if (range && range.r1 !== Infinity && range.c1 !== Infinity) {
    const cols: FilterCol[] = [];
    for (const fc of kids(auto, 'filterColumn')) {
      const at = range.c0 + Number(fc.attrs.colId), list = kid(fc, 'filters'), custom = kids(kid(fc, 'customFilters'), 'customFilter');
      if (!Number.isInteger(at) || at > range.c1) continue;
      if (list) {
        const show = kids(list, 'filter').map(x => x.attrs.val ?? '');
        if (list.kids.some(k => k.name !== 'filter')) continue; // filters by date group are not carried
        if (on(list.attrs.blank)) { if (!show.length) { cols.push({ c: at, op: 'empty' }); continue; } show.push(''); }
        cols.push({ c: at, show });
      } else if (custom.length === 1) {
        const op = custom[0]!.attrs.operator ?? 'equal', val = custom[0]!.attrs.val ?? '', inner = /^\*([\s\S]*)\*$/.exec(val)?.[1];
        const value = (s: string): string | number => (NUMBER.test(s.trim()) ? Number(s) : unwild(s));
        if (op === 'notEqual' && val.trim() === '') cols.push({ c: at, op: 'not_empty' });
        else if (op === 'equal' && val === '') cols.push({ c: at, op: 'empty' });
        else if ((op === 'equal' || op === 'notEqual') && inner !== undefined && !/(^|[^~])[*?]/.test(inner)) cols.push({ c: at, op: op === 'equal' ? 'contains' : 'not_contains', value: unwild(inner) });
        else if (FILTER_BACK[op] && !/(^|[^~])[*?]/.test(val)) cols.push({ c: at, op: FILTER_BACK[op]!, value: value(val) });
      }
    }
    setFilter(doc, id, { range, cols });
  }
  // ----- conditional formatting. Excel's priority 1 is the strongest rule; here the last rule is, so they go in from weakest to strongest.
  const found: { priority: number; rule: Omit<Rule, 'id'> }[] = [];
  for (const block of kids(sheet, 'conditionalFormatting')) {
    const ranges = (block.attrs.sqref ?? '').split(/\s+/).map(readRef).filter((x): x is Rect => !!x).slice(0, 50);
    for (const cf of kids(block, 'cfRule')) {
      const made = readRule(cf, ctx.styles.dxfs);
      if (made) for (const rect of ranges) found.push({ priority: Number(cf.attrs.priority) || 0, rule: { ...made, range: rangeName(rect) } });
    }
  }
  found.sort((a, b) => b.priority - a.priority);
  for (const x of found.slice(0, 500)) addRule(doc, id, x.rule);
}

/** One of Excel's rules as one of ours, without its range. Null for the kinds that have no counterpart here, such as data bars and icons. */
function readRule(cf: X, dxfs: RuleLook[]): Omit<Rule, 'id' | 'range'> | null {
  const type = cf.attrs.type ?? '', formulas = kids(cf, 'formula').map(x => x.text.trim());
  if (type === 'colorScale') {
    const scale = kids(kid(cf, 'colorScale'), 'color').map(x => (x.attrs.rgb ? `#${x.attrs.rgb.slice(-6).toUpperCase()}` : '')).filter(isHex);
    return scale.length === 2 || scale.length === 3 ? { kind: 'scale', scale } : null;
  }
  const look = cf.attrs.dxfId !== undefined ? dxfs[Number(cf.attrs.dxfId)] : undefined;
  if (!look || !Object.keys(look).length) return null; // a rule that changes nothing TellOffice shows
  const operand = (text: string | undefined): string | number | undefined => {
    const s = (text ?? '').trim();
    if (s === '') return undefined;
    if (NUMBER.test(s)) return Number(s);
    const q = /^"((?:[^"]|"")*)"$/.exec(s);
    if (q) return q[1]!.replace(/""/g, '"');
    const f = inFormula(s);
    return supported(f) ? f : undefined;
  };
  const asFormula = (): Omit<Rule, 'id' | 'range'> | null => { const f = formulas[0] ? inFormula(formulas[0]) : ''; return f && supported(f) ? { kind: 'formula', formula: f, look } : null; };
  switch (type) {
    case 'cellIs': {
      const kind = RULE_BACK[cf.attrs.operator ?? ''], a = operand(formulas[0]), b = operand(formulas[1]);
      if (!kind || a === undefined) return null;
      if (kind === 'between' || kind === 'not_between') return b === undefined ? null : { kind, value: a, value2: b, look };
      return { kind, value: a, look };
    }
    case 'containsText': case 'notContainsText': return cf.attrs.text ? { kind: type === 'containsText' ? 'contains' : 'not_contains', value: cf.attrs.text, look } : asFormula();
    case 'containsBlanks': return { kind: 'empty', look };
    case 'notContainsBlanks': return { kind: 'not_empty', look };
    case 'duplicateValues': return { kind: 'duplicate', look };
    case 'top10': return on(cf.attrs.percent) ? null : { kind: on(cf.attrs.bottom) ? 'bottom' : 'top', value: Math.max(1, Number(cf.attrs.rank) || 10), look };
    case 'aboveAverage': return cf.attrs.stdDev || on(cf.attrs.equalAverage) ? null : { kind: cf.attrs.aboveAverage === '0' || cf.attrs.aboveAverage === 'false' ? 'below_average' : 'above_average', look };
    case 'dataBar': case 'iconSet': case 'uniqueValues': return null;
    // "Begins with", "ends with", dates and the rest come with the formula Excel itself uses for them.
    default: return asFormula();
  }
}

// ============================================================ CSV

function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  const body = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? bytes.subarray(3) : bytes;
  // Files from older programs are often not UTF-8; reading them as Western European keeps their accents.
  try { return new TextDecoder('utf-8', { fatal: true }).decode(body); } catch { return new TextDecoder('windows-1252').decode(body); }
}
/** Which of comma, semicolon and tab separates the fields: the one that splits the first lines into the same number of fields, and the most of them. */
export function sniffDelimiter(text: string): string {
  const sample: string[] = [];
  let line = '', quoted = false;
  for (let i = 0; i < text.length && sample.length < 20; i++) {
    const ch = text[i]!;
    if (ch === '"') quoted = !quoted;
    if ((ch === '\n' || ch === '\r') && !quoted) { if (line.trim()) sample.push(line); line = ''; } else line += ch;
  }
  if (line.trim() && sample.length < 20) sample.push(line);
  let best = ',', bestScore = 0;
  for (const d of [',', ';', '\t']) {
    const counts = sample.map(l => { let n = 0, q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === d && !q) n++; } return n; });
    const min = Math.min(...counts), steady = counts.every(n => n === counts[0]);
    const score = !counts.length || !min ? 0 : min * (steady ? 1000 : 1) + 1;
    if (score > bestScore) { best = d; bestScore = score; }
  }
  return best;
}
/** The rows of a CSV file. Quoted fields may hold the delimiter, line breaks and doubled quotes. */
export function parseCsv(text: string, delimiter = ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = '', i = 0, quoted = false, wasQuoted = false;
  const endRow = () => { row.push(field); field = ''; wasQuoted = false; rows.push(row); row = []; if (rows.length > MAX_ROWS) throw new Refusal(`This file has more than ${MAX_ROWS.toLocaleString('en')} rows, which is more than a TellOffice sheet holds.`); };
  while (i < text.length) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i += 2; continue; } quoted = false; i++; continue; }
      field += ch; i++; continue;
    }
    if (ch === '"' && field === '' && !wasQuoted) { quoted = true; wasQuoted = true; i++; continue; }
    if (ch === delimiter) { row.push(field); field = ''; wasQuoted = false; i++; continue; }
    if (ch === '\r' || ch === '\n') { if (ch === '\r' && text[i + 1] === '\n') i++; i++; endRow(); continue; }
    field += ch; i++;
  }
  if (field !== '' || row.length || wasQuoted) endRow();
  while (rows.length && rows[rows.length - 1]!.every(x => x === '')) rows.pop();
  return rows;
}
/** Fill an empty document with one sheet from a CSV file, each field typed the way typing it into a cell would. */
export function fromCsv(bytes: Uint8Array, doc: Y.Doc): void {
  if (bytes.subarray(0, 4096).filter(b => b === 0).length > 8 && !(bytes[0] === 0xff && bytes[1] === 0xfe) && !(bytes[0] === 0xfe && bytes[1] === 0xff)) throw new Refusal('This file is not text, so it cannot be read as CSV.');
  const text = decode(bytes), delimiter = sniffDelimiter(text), rows = parseCsv(text, delimiter);
  const width = rows.reduce((n, r) => Math.max(n, r.length), 0);
  if (width > MAX_COLS) throw new Refusal(`This file has more than ${MAX_COLS} columns, which is more than a TellOffice sheet holds.`);
  if (rows.reduce((n, r) => n + r.filter(Boolean).length, 0) > MAX_IMPORT_CELLS) throw new Refusal(`This file has more than ${MAX_IMPORT_CELLS.toLocaleString('en')} filled cells, which is more than TellOffice opens.`);
  doc.transact(() => {
    const b = bookOf(doc);
    b.set('order', new Y.Array<string>()); b.set('sheets', new Y.Map());
    const id = addSheet(doc);
    let filled = 0;
    rows.forEach((row, r) => row.forEach((raw, c) => {
      if (raw === '') return;
      filled++;
      const t = raw.trim();
      // Kept as text: a broken formula, a leading apostrophe, and digits that would lose their meaning as a number (a postcode with a leading zero, a 20-digit id).
      if ((t.startsWith('=') && formulaProblem(t)) || t.startsWith("'") || /^0\d+$/.test(t) || /^\d{16,}$/.test(t)) { putCell(doc, id, c, r, { v: raw }); return; }
      // Where semicolons separate the fields, a comma is the decimal mark.
      writeInput(doc, id, c, r, delimiter === ';' && /^[-+]?(?:\d{1,3}(?:\.\d{3})+|\d+),\d+\s?%?$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : raw);
    }));
    if (!rows.length) return;
    // The first row is made bold only when it is plainly a header: a name over every column, and numbers under at least one of them.
    const head = rows[0]!, typed = (c: number, r: number) => getCell(doc, id, c, r)?.v;
    const named = head.length === width && width > 1 && head.every((_, c) => typeof typed(c, 0) === 'string');
    const below = (c: number) => { let n = 0; for (let r = 1; r < Math.min(rows.length, 30); r++) { const v = typed(c, r); if (v === undefined) continue; if (typeof v !== 'number') return false; n++; } return n > 0; };
    if (named && rows.length > 1 && head.some((_, c) => below(c))) styleRange(doc, id, { c0: 0, r0: 0, c1: width - 1, r1: 0 }, { bold: true });
    if (filled <= 60_000) { const calc = calcFor(doc); for (let c = 0; c < Math.min(width, 60); c++) setSize(doc, id, 'col', c, fitWidth(doc, id, c, calc)); }
  }, 'import');
}

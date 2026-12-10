// The agent's tools for a sheet. Each does one small thing, takes plain cell addresses, and says exactly what it changed.
import * as Y from 'yjs';
import { z } from 'zod';
import { fail, type FormatTool, type ToolResult } from '@telloffice/kernel/kit';
import { FONT_NAMES_NOTE, colour, fontCss } from '@telloffice/kernel/look';
import { FErr, type NumFmt } from './types.ts';
import { MAX_COLS, MAX_ROWS, cellKey, colIndex, colName, parseCell, parseRange, rangeName, rectCells, type Rect } from './ref.ts';
import { DATE_PATTERNS } from './format.ts';
import { formulaProblem, shiftFormula } from './formula.ts';
import { CHART_PROMPT_NOTE, CHART_TOOLS } from './chart-tools.ts';
import { addSheet, borderRange, bounded, calcFor, clearRange, copySheet, deleteSheet, ensureBook, extent, findSheet, fitHeight, fitWidth, getCell, looksLikeHeader, moveSheet, putCell, renameSheet, setSize, sheetIds, sheetName, shiftLines, sortRange, styleRange, writeInput, type StylePatch } from './book.ts';
import { DEFAULT_SCALE, FILTER_OPS, FREEZE_MAX_COLS, FREEZE_MAX_ROWS, RULE_KINDS, addRule, clearRules, coveredBy, describeRule, filterOf, freezeOf, mergeCells, mergesOf, removeRule, ruleLooks, rulesOf, setFilter, setFreeze, touches, unmergeCells, type FilterCol, type FilterOp, type RuleKind, type RuleLook } from './extras.ts';
import { filterSummary, frozenWords, rowsText } from './outline.ts';

const ok = (message: string, changed: string[] = []): ToolResult => ({ ok: true, message, changed });
const sheetArg = z.string().optional().describe('Sheet name or id. Leave out to use the first sheet.');
const listSheets = (doc: Y.Doc) => sheetIds(doc).map(id => `${JSON.stringify(sheetName(doc, id))} [${id}]`).join(', ');

/** Find the sheet a tool call means. A range may carry its own sheet, as in Budget!A1:C5. */
function place(doc: Y.Doc, sheet: string | undefined, range?: string): { id: string; name: string; range?: string } | string {
  ensureBook(doc);
  let ref = sheet, rest = range;
  const bang = range?.lastIndexOf('!') ?? -1;
  if (range && bang > 0) { ref = range.slice(0, bang); rest = range.slice(bang + 1); }
  const id = findSheet(doc, ref);
  if (!id) return `There is no sheet called ${JSON.stringify(ref)}. The sheets are: ${listSheets(doc)}. Use one of those names, or add a sheet with manage_sheets.`;
  return { id, name: sheetName(doc, id), range: rest };
}
const badRange = (text: string) => `${JSON.stringify(text)} is not a range I can read. Write it like A1, B2:D10, A:C for whole columns, or 2:5 for whole rows.`;
const where = (name: string, rect: Rect) => `${rangeName(rect)} on ${JSON.stringify(name)}`;
const TOO_BIG = 20_000;

const readCells: FormatTool = {
  name: 'read_cells', label: 'Reading the sheet',
  description: 'Read cells: their values, and for formulas the formula and what it works out to. Use it to check your work, or to see rows the listing in the prompt cut off. Changes nothing.',
  schema: z.object({ sheet: sheetArg, range: z.string().optional().describe('For example A1:F40. Leave out to read everything filled in.') }),
  run(doc, input: { sheet?: string; range?: string }) {
    const p = place(doc, input.sheet, input.range);
    if (typeof p === 'string') return fail(p);
    const e = extent(doc, p.id);
    const asked = p.range ? parseRange(p.range) : { c0: 0, r0: 0, c1: Math.max(0, e.cols - 1), r1: Math.max(0, e.rows - 1) };
    if (!asked) return fail(badRange(p.range!));
    const rect = { ...asked, r1: Math.min(asked.r1, Math.max(e.rows - 1, asked.r0)), c1: Math.min(asked.c1, Math.max(e.cols - 1, asked.c0)) };
    const { text, cut } = rowsText(doc, p.id, rect, calcFor(doc), 400, 24_000);
    return ok(text ? `Cells ${where(p.name, rect)}:\n${text}${cut ? '\n(cut short here; read a smaller range for the rest)' : ''}` : `Cells ${where(p.name, rect)} are all empty.`);
  },
};

const value = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const setCells: FormatTool = {
  name: 'set_cells', label: 'Filling cells',
  description: 'Write a block of cells in one go: the best way to enter a table. Give the top-left cell and the rows. Each value is written as if typed: a string starting with "=" is a formula (=SUM(B2:B9)), a number stays a number, "25%" is a percentage, "2026-03-01" is a date, "$1,200" is money. Use null to leave a cell as it is and "" to empty it. Existing formatting is kept.',
  schema: z.object({
    sheet: sheetArg,
    start: z.string().describe('Top-left cell of the block, for example A1'),
    rows: z.array(z.array(value)).min(1).describe('The rows, top to bottom; each row lists its cells left to right. Example: [["Item","Price"],["Tea",4.5],["Total","=SUM(B2:B2)"]]'),
  }),
  run(doc, input: { sheet?: string; start: string; rows: (string | number | boolean | null)[][] }) {
    const p = place(doc, input.sheet, input.start);
    if (typeof p === 'string') return fail(p);
    const at = parseCell(p.range ?? '');
    if (!at) return fail(`${JSON.stringify(input.start)} is not a cell. Give the top-left cell of the block, like A1 or C5.`);
    const width = Math.max(...input.rows.map(r => r.length));
    if (!width) return fail('Every row is empty. Give at least one value, for example rows: [["Total", 120]].');
    if (input.rows.length * width > TOO_BIG) return fail(`That is ${input.rows.length * width} cells in one call. Write at most ${TOO_BIG} at a time, in several calls.`);
    if (at.r + input.rows.length > MAX_ROWS || at.c + width > MAX_COLS) return fail(`That block runs past the edge of the sheet, which has ${MAX_ROWS} rows and columns up to ${colName(MAX_COLS - 1)}.`);
    let written = 0;
    const formulas: [number, number][] = [], merges = mergesOf(doc, p.id), under: string[] = [];
    input.rows.forEach((row, i) => row.forEach((v, j) => {
      if (v === null) return;
      // A cell that a merged cell covers shows nothing, so a value written there would be lost from sight.
      const over = merges.length ? coveredBy(merges, at.c + j, at.r + i) : undefined;
      if (over) { if (v !== '') under.push(`${cellKey(at.c + j, at.r + i)} (inside ${rangeName(over)})`); return; }
      writeInput(doc, p.id, at.c + j, at.r + i, v);
      written++;
      if (typeof v === 'string' && v.trim().startsWith('=') && v.trim().length > 1) formulas.push([at.c + j, at.r + i]);
    }));
    const hiddenNote = under.length ? ` Not written, because a merged cell covers ${under.length === 1 ? 'it' : 'them'}: ${under.slice(0, 6).join(', ')}${under.length > 6 ? ` and ${under.length - 6} more` : ''}. Write to the top-left cell of the merged cell, or split it first with merge_cells and unmerge: true.` : '';
    if (!written) return fail(under.length ? `Nothing was written.${hiddenNote}` : 'Every value was null, so nothing was written. Give the values to write.');
    const rect = { c0: at.c, r0: at.r, c1: at.c + width - 1, r1: at.r + input.rows.length - 1 };
    return ok(`Wrote ${written} cell${written === 1 ? '' : 's'} in ${where(p.name, rect)}.${hiddenNote}${problems(doc, p.id, formulas)}`, [`${p.id}!${rangeName(rect)}`]);
  },
};
/** After writing formulas, tell the model about any that show an error, so it can fix them in the same run. */
function problems(doc: Y.Doc, id: string, cells: [number, number][]): string {
  if (!cells.length) return '';
  const calc = calcFor(doc), bad: string[] = [];
  for (const [c, r] of cells) {
    const v = calc.value(id, c, r);
    if (v instanceof FErr && bad.length < 6) bad.push(`${cellKey(c, r)} shows ${v.code} (${getCell(doc, id, c, r)?.f})`);
  }
  return bad.length ? ` Check these formulas: ${bad.join('; ')}. #NAME? means a function or sheet name is not known, #REF! a cell that does not exist, #CYCLE! a formula that depends on itself, #ERROR! a formula that cannot be read.` : '';
}

const fillFormula: FormatTool = {
  name: 'fill_formula', label: 'Filling a formula down',
  description: 'Put one formula in every cell of a range, adjusted for each row and column the way dragging a fill handle does. Write the formula as it should read in the first (top-left) cell: with range D2:D20 and formula =B2*C2, D3 gets =B3*C3 and so on. Put $ before a column letter or row number that must not move, as in =B2*$F$1.',
  schema: z.object({ sheet: sheetArg, range: z.string().describe('The cells to fill, for example D2:D20'), formula: z.string().describe('The formula for the first cell of the range, starting with =') }),
  run(doc, input: { sheet?: string; range: string; formula: string }) {
    const p = place(doc, input.sheet, input.range);
    if (typeof p === 'string') return fail(p);
    const asked = parseRange(p.range ?? '');
    if (!asked) return fail(badRange(input.range));
    const f = input.formula.trim();
    if (!f.startsWith('=') || f.length < 2) return fail('The formula must start with "=", for example =B2*C2. To write plain values use set_cells.');
    const broken = formulaProblem(f);
    if (broken) return fail(`That formula cannot be read (${broken}). Check the brackets, quotes and function names, then try again.`);
    const rect = bounded(doc, p.id, asked);
    if (rectCells(rect) > TOO_BIG) return fail(`That range has ${rectCells(rect)} cells. Fill at most ${TOO_BIG} at a time.`);
    const cells: [number, number][] = [], merges = mergesOf(doc, p.id);
    for (let r = rect.r0; r <= rect.r1; r++) for (let c = rect.c0; c <= rect.c1; c++) {
      if (merges.length && coveredBy(merges, c, r)) continue;
      putCell(doc, p.id, c, r, { f: shiftFormula(f, c - rect.c0, r - rect.r0), s: getCell(doc, p.id, c, r)?.s });
      cells.push([c, r]);
    }
    return ok(`Filled ${cells.length} cell${cells.length === 1 ? '' : 's'} in ${where(p.name, rect)} with the formula.${problems(doc, p.id, cells)}`, [`${p.id}!${rangeName(rect)}`]);
  },
};

const formatCells: FormatTool = {
  name: 'format_cells', label: 'Formatting cells',
  description: `Change how cells look without changing what they hold: bold, italic, underline, strikethrough, text colour, fill colour, font, size, alignment, wrapping, borders, and how numbers are shown (currency, percent, decimals, dates). Give only what should change. ${FONT_NAMES_NOTE}`,
  schema: z.object({
    sheet: sheetArg,
    range: z.string().describe('For example A1:F1, B2:B40 or A:A'),
    bold: z.boolean().optional(), italic: z.boolean().optional(), underline: z.boolean().optional(), strike: z.boolean().optional(),
    color: z.string().optional().describe('Text colour as #RRGGBB or a plain name such as red, blue, green, grey, white. "default" removes it.'),
    fill: z.string().optional().describe('Background colour of the cells as #RRGGBB or a name. A plain name gives a soft shade; use a hex value such as #1E3A8A for a strong header colour. "none" removes it.'),
    font: z.string().optional().describe('Font name. "default" removes it.'),
    size: z.number().min(0).max(96).optional().describe('Font size in points. The usual size is 10. 0 goes back to it.'),
    align: z.enum(['left', 'center', 'right', 'default']).optional().describe('Across the cell. By default numbers sit right and text left.'),
    vertical_align: z.enum(['top', 'middle', 'bottom']).optional(),
    wrap: z.boolean().optional().describe('true lets long text run onto more lines inside the cell'),
    number_format: z.enum(['general', 'number', 'currency', 'percent', 'date', 'text']).optional().describe('How numbers are shown. percent shows 0.25 as 25%. date shows a day number as a date.'),
    decimals: z.number().int().min(0).max(10).optional().describe('Decimal places, for number, currency and percent'),
    currency_symbol: z.string().max(4).optional().describe('For currency, such as $, €, £ or ₹. Default $.'),
    thousands_separator: z.boolean().optional().describe('For number: false leaves out the commas'),
    date_pattern: z.string().max(40).optional().describe(`For date, one of: ${DATE_PATTERNS.join(' | ')}`),
    border: z.enum(['all', 'outer', 'top', 'bottom', 'left', 'right', 'none']).optional().describe('Border lines: around every cell, around the block only, on one side of the block, or none'),
    clear: z.boolean().optional().describe('true first removes all formatting from the range'),
  }),
  run(doc, input: Record<string, any>) {
    const p = place(doc, input.sheet, input.range);
    if (typeof p === 'string') return fail(p);
    const asked = parseRange(p.range ?? '');
    if (!asked) return fail(badRange(input.range));
    const rect = bounded(doc, p.id, asked, 100, 26);
    if (rectCells(rect) > TOO_BIG) return fail(`That range has ${rectCells(rect)} cells. Format at most ${TOO_BIG} at a time, for example only the rows that are filled.`);
    const patch: StylePatch = {};
    for (const k of ['bold', 'italic', 'underline', 'strike', 'wrap'] as const) if (input[k] !== undefined) patch[k] = input[k] || null;
    for (const k of ['color', 'fill'] as const) if (input[k] !== undefined) {
      const c = colour(input[k], k === 'fill');
      if (c === undefined) return fail(`"${input[k]}" is not a colour I can use. Give #RRGGBB or a plain name such as red, blue, green, yellow, grey, white.`);
      patch[k] = c;
    }
    if (input.font !== undefined) patch.font = /^(default|none|)$/i.test(input.font.trim()) ? null : fontCss(input.font);
    if (input.size !== undefined) patch.size = input.size && input.size !== 10 ? input.size : null;
    if (input.align !== undefined) patch.align = input.align === 'default' ? null : input.align;
    if (input.vertical_align !== undefined) patch.valign = input.vertical_align === 'middle' ? null : input.vertical_align;
    const numeric = input.decimals !== undefined || input.currency_symbol !== undefined || input.thousands_separator !== undefined || input.date_pattern !== undefined;
    if (input.number_format !== undefined || numeric) {
      const kind: NumFmt['kind'] = input.number_format ?? (input.date_pattern ? 'date' : input.currency_symbol ? 'currency' : 'number');
      if (kind === 'general') patch.format = null;
      else {
        const f: NumFmt = { kind };
        if (kind === 'number') { f.decimals = input.decimals ?? 2; f.thousands = input.thousands_separator ?? true; }
        if (kind === 'currency') { f.decimals = input.decimals ?? 2; f.symbol = input.currency_symbol ?? '$'; }
        if (kind === 'percent') f.decimals = input.decimals ?? 0;
        if (kind === 'date') f.pattern = input.date_pattern ?? 'd mmm yyyy';
        patch.format = f;
      }
    }
    if (!Object.keys(patch).length && input.border === undefined && !input.clear) return fail('Nothing to change. Give at least one of: bold, italic, underline, strike, color, fill, font, size, align, vertical_align, wrap, number_format, decimals, border, clear.');
    if (input.clear) clearRange(doc, p.id, rect, 'formats');
    if (Object.keys(patch).length) styleRange(doc, p.id, rect, patch);
    if (input.border !== undefined) borderRange(doc, p.id, rect, input.border);
    if (patch.wrap || (typeof patch.size === 'number' && patch.size > 11)) { const calc = calcFor(doc); for (let r = rect.r0; r <= rect.r1; r++) { const h = fitHeight(doc, p.id, r, calc); if (h > 24) setSize(doc, p.id, 'row', r, h); } }
    return ok(`Formatted ${where(p.name, rect)}.`, [`${p.id}!${rangeName(rect)}`]);
  },
};

const clearCells: FormatTool = {
  name: 'clear_cells', label: 'Clearing cells',
  description: 'Empty cells. By default it removes what they hold and keeps their formatting. To remove whole rows or columns so that the rest moves up or left, use delete_rows_columns instead.',
  schema: z.object({ sheet: sheetArg, range: z.string(), what: z.enum(['contents', 'formats', 'all']).optional().describe('contents (default), formats, or all for both') }),
  run(doc, input: { sheet?: string; range: string; what?: 'contents' | 'formats' | 'all' }) {
    const p = place(doc, input.sheet, input.range);
    if (typeof p === 'string') return fail(p);
    const asked = parseRange(p.range ?? '');
    if (!asked) return fail(badRange(input.range));
    const rect = bounded(doc, p.id, asked), n = clearRange(doc, p.id, rect, input.what ?? 'contents');
    return n ? ok(`Cleared ${n} cell${n === 1 ? '' : 's'} in ${where(p.name, rect)}.`, [`${p.id}!${rangeName(rect)}`]) : ok(`${where(p.name, rect)} was already empty.`);
  },
};

const lineSchema = (verb: string) => ({
  sheet: sheetArg,
  what: z.enum(['rows', 'columns']),
  at: z.union([z.string(), z.number()]).describe(verb === 'insert' ? 'A row number such as 5, or a column letter such as C. The new blank rows or columns go before it.' : 'The first row number or column letter to delete, such as 5 or C'),
  count: z.number().int().min(1).max(1000).optional().describe('How many. Default 1.'),
});
/** Reads "5" as a row or "C" as a column, for the tools that work on whole rows and columns. */
function line(what: 'rows' | 'columns', at: string | number): number | string {
  const t = String(at).trim().replace(/\$/g, '');
  if (what === 'rows') {
    if (/^[1-9]\d*$/.test(t) && Number(t) <= MAX_ROWS) return Number(t) - 1;
    return `For rows, "at" must be a row number such as 5, not ${JSON.stringify(t)}. To work on columns set what to "columns".`;
  }
  if (/^[A-Za-z]{1,2}$/.test(t)) return colIndex(t);
  return `For columns, "at" must be a column letter such as C, not ${JSON.stringify(t)}. To work on rows set what to "rows".`;
}
const lineName = (what: 'rows' | 'columns', i: number, n: number) => (what === 'rows' ? (n === 1 ? `row ${i + 1}` : `rows ${i + 1} to ${i + n}`) : n === 1 ? `column ${colName(i)}` : `columns ${colName(i)} to ${colName(i + n - 1)}`);
const insertLines: FormatTool = {
  name: 'insert_rows_columns', label: 'Inserting rows or columns',
  description: 'Insert blank rows or columns. Everything after them moves down or right, and formulas everywhere keep pointing at the same cells.',
  schema: z.object(lineSchema('insert')),
  run(doc, input: { sheet?: string; what: 'rows' | 'columns'; at: string | number; count?: number }) {
    const p = place(doc, input.sheet);
    if (typeof p === 'string') return fail(p);
    const i = line(input.what, input.at), n = input.count ?? 1;
    if (typeof i === 'string') return fail(i);
    shiftLines(doc, p.id, input.what === 'rows' ? 'row' : 'col', i, n);
    const rect: Rect = input.what === 'rows' ? { r0: i, r1: i + n - 1, c0: 0, c1: Infinity } : { c0: i, c1: i + n - 1, r0: 0, r1: Infinity };
    return ok(`Inserted ${n} blank ${n === 1 ? input.what.slice(0, -1) : input.what} on ${JSON.stringify(p.name)}: ${lineName(input.what, i, n)}. What was there moved ${input.what === 'rows' ? 'down' : 'right'}.`, [`${p.id}!${rangeName(rect)}`]);
  },
};
const deleteLines: FormatTool = {
  name: 'delete_rows_columns', label: 'Deleting rows or columns',
  description: 'Delete whole rows or columns. Everything after them moves up or left, and formulas keep pointing at the same cells. A formula that pointed only at deleted cells shows #REF!.',
  schema: z.object(lineSchema('delete')),
  run(doc, input: { sheet?: string; what: 'rows' | 'columns'; at: string | number; count?: number }) {
    const p = place(doc, input.sheet);
    if (typeof p === 'string') return fail(p);
    const i = line(input.what, input.at), n = input.count ?? 1;
    if (typeof i === 'string') return fail(i);
    shiftLines(doc, p.id, input.what === 'rows' ? 'row' : 'col', i, -n);
    return ok(`Deleted ${lineName(input.what, i, n)} on ${JSON.stringify(p.name)}. What came after moved ${input.what === 'rows' ? 'up' : 'left'}.`, [p.id]);
  },
};

const sortTool: FormatTool = {
  name: 'sort_range', label: 'Sorting',
  description: 'Sort the rows of a table by one of its columns. Give the whole table as the range so that each row stays together. Blank cells go last.',
  schema: z.object({
    sheet: sheetArg,
    range: z.string().describe('The table, for example A1:E30'),
    by: z.string().describe('The letter of the column to sort by, for example C'),
    descending: z.boolean().optional().describe('true for largest first or Z to A'),
    then_by: z.string().optional().describe('A second column letter, used where the first is equal'),
    has_header: z.boolean().optional().describe('true when the first row of the range holds column titles that must stay on top. Left out, it is worked out from the cells.'),
  }),
  run(doc, input: { sheet?: string; range: string; by: string; descending?: boolean; then_by?: string; has_header?: boolean }) {
    const p = place(doc, input.sheet, input.range);
    if (typeof p === 'string') return fail(p);
    const asked = parseRange(p.range ?? '');
    if (!asked) return fail(badRange(input.range));
    let rect = bounded(doc, p.id, asked);
    const e = extent(doc, p.id);
    rect = { ...rect, r1: Math.min(rect.r1, Math.max(e.rows - 1, rect.r0)), c1: Math.min(rect.c1, Math.max(e.cols - 1, rect.c0)) };
    const keys: { c: number; desc?: boolean }[] = [];
    for (const [name, text] of [['by', input.by], ['then_by', input.then_by]] as const) {
      if (text === undefined) continue;
      const t = text.trim().replace(/\$|\d+$/g, '');
      if (!/^[A-Za-z]{1,2}$/.test(t)) return fail(`"${name}" must be a column letter such as C, not ${JSON.stringify(text)}.`);
      const c = colIndex(t);
      if (c < rect.c0 || c > rect.c1) return fail(`Column ${colName(c)} is outside the range ${rangeName(rect)}. Sort by a column inside the range, or widen the range.`);
      keys.push({ c, desc: input.descending });
    }
    const calc = calcFor(doc);
    const header = input.has_header ?? looksLikeHeader(doc, p.id, rect, calc);
    const body = header ? { ...rect, r0: rect.r0 + 1 } : rect;
    if (body.r1 <= body.r0) return fail(`There is nothing to sort in ${rangeName(rect)}: it needs at least two rows of data.`);
    if (rectCells(body) > 200_000) return fail('That range is too large to sort in one go. Sort a smaller table.');
    const merged = mergesOf(doc, p.id).filter(m => touches(m, body));
    if (merged.length) return fail(`The rows to sort hold merged cells (${merged.slice(0, 4).map(rangeName).join(', ')}), and rows with merged cells cannot be sorted. Split them first with merge_cells and unmerge: true, or sort a range that leaves them out.`);
    sortRange(doc, p.id, body, keys, calc);
    return ok(`Sorted ${where(p.name, body)} by column ${colName(keys[0]!.c)}, ${input.descending ? 'largest first' : 'smallest first'}${header ? `. Row ${rect.r0 + 1} was kept on top as the header` : ''}.`, [`${p.id}!${rangeName(body)}`]);
  },
};
const resize: FormatTool = {
  name: 'resize_columns_rows', label: 'Sizing columns and rows',
  description: 'Set how wide columns are or how tall rows are, in pixels, or "auto" to fit what is in them. The usual column is 100 wide and the usual row 24 tall. After filling a table, call this with width "auto" on its columns so nothing is cut off.',
  schema: z.object({
    sheet: sheetArg,
    columns: z.string().optional().describe('A column or columns, for example B or A:F'),
    width: z.union([z.number().min(20).max(600), z.literal('auto')]).optional(),
    rows: z.string().optional().describe('A row or rows, for example 1 or 2:20'),
    height: z.union([z.number().min(14).max(400), z.literal('auto')]).optional(),
  }),
  run(doc, input: { sheet?: string; columns?: string; width?: number | 'auto'; rows?: string; height?: number | 'auto' }) {
    const p = place(doc, input.sheet);
    if (typeof p === 'string') return fail(p);
    if (!input.columns && !input.rows) return fail('Give "columns" with a "width", or "rows" with a "height". For example columns: "A:F", width: "auto".');
    const calc = calcFor(doc), done: string[] = [], changed: string[] = [];
    if (input.columns) {
      const t = input.columns.trim().replace(/\$|\d/g, ''), r = parseRange(t.includes(':') ? t : `${t}:${t}`);
      if (!r || r.r1 !== Infinity) return fail(`${JSON.stringify(input.columns)} is not a column or columns. Write B or A:F.`);
      if (input.width === undefined) return fail('Give a "width" for the columns: a number of pixels, or "auto".');
      for (let c = r.c0; c <= r.c1; c++) setSize(doc, p.id, 'col', c, input.width === 'auto' ? fitWidth(doc, p.id, c, calc) : input.width);
      done.push(`${r.c0 === r.c1 ? `column ${colName(r.c0)}` : `columns ${colName(r.c0)} to ${colName(r.c1)}`} ${input.width === 'auto' ? 'to fit' : `${input.width} wide`}`);
      changed.push(`${p.id}!${rangeName(r)}`);
    }
    if (input.rows) {
      const t = input.rows.trim().replace(/\$|[A-Za-z]/g, ''), r = parseRange(t.includes(':') ? t : `${t}:${t}`);
      if (!r || r.c1 !== Infinity) return fail(`${JSON.stringify(input.rows)} is not a row or rows. Write 1 or 2:20.`);
      if (input.height === undefined) return fail('Give a "height" for the rows: a number of pixels, or "auto".');
      if (r.r1 - r.r0 > 5000) return fail('That is too many rows to size at once. Size at most 5000.');
      for (let row = r.r0; row <= r.r1; row++) setSize(doc, p.id, 'row', row, input.height === 'auto' ? fitHeight(doc, p.id, row, calc) : input.height);
      done.push(`${r.r0 === r.r1 ? `row ${r.r0 + 1}` : `rows ${r.r0 + 1} to ${r.r1 + 1}`} ${input.height === 'auto' ? 'to fit' : `${input.height} tall`}`);
      changed.push(`${p.id}!${rangeName(r)}`);
    }
    return ok(`Set ${done.join(' and ')} on ${JSON.stringify(p.name)}.`, changed);
  },
};

const manageSheets: FormatTool = {
  name: 'manage_sheets', label: 'Arranging sheets',
  description: 'Add, rename, delete, move or copy a sheet of the workbook. A formula on one sheet reads another with its name and "!", as in =SUM(Costs!B2:B20), or =\'Q1 plan\'!B4 when the name has a space.',
  schema: z.object({
    action: z.enum(['add', 'rename', 'delete', 'move', 'copy']),
    sheet: z.string().optional().describe('The sheet to rename, delete, move or copy: its name or id. Not used for add.'),
    name: z.string().max(60).optional().describe('The name for the new, renamed or copied sheet'),
    position: z.number().int().min(1).optional().describe('For add, move and copy: where the sheet goes, 1 for first. Default: at the end.'),
  }),
  run(doc, input: { action: 'add' | 'rename' | 'delete' | 'move' | 'copy'; sheet?: string; name?: string; position?: number }) {
    ensureBook(doc);
    if (input.action === 'add') {
      if (sheetIds(doc).length >= 50) return fail('A workbook can hold at most 50 sheets.');
      const id = addSheet(doc, input.name, input.position === undefined ? undefined : input.position - 1);
      return ok(`Added the sheet ${JSON.stringify(sheetName(doc, id))} [${id}].`, [id]);
    }
    if (!input.sheet) return fail(`Say which sheet with "sheet". The sheets are: ${listSheets(doc)}.`);
    const id = findSheet(doc, input.sheet);
    if (!id) return fail(`There is no sheet called ${JSON.stringify(input.sheet)}. The sheets are: ${listSheets(doc)}.`);
    const was = sheetName(doc, id);
    if (input.action === 'rename') {
      if (!input.name?.trim()) return fail('Give the new name with "name".');
      const now = renameSheet(doc, id, input.name);
      return ok(`Renamed ${JSON.stringify(was)} to ${JSON.stringify(now)}.${now !== input.name.trim() ? ' The name was adjusted because sheet names must be unique and cannot contain : / \\ ? * [ ] \' or !.' : ''}`, [id]);
    }
    if (input.action === 'delete') {
      if (sheetIds(doc).length < 2) return fail('A workbook needs at least one sheet. Add another sheet first, or clear this one with clear_cells.');
      deleteSheet(doc, id);
      return ok(`Deleted the sheet ${JSON.stringify(was)}. Formulas on other sheets that read it now show #REF!.`, [id]);
    }
    if (input.action === 'move') {
      if (input.position === undefined) return fail('Give "position": 1 puts the sheet first.');
      moveSheet(doc, id, input.position - 1);
      return ok(`Moved ${JSON.stringify(was)} to position ${sheetIds(doc).indexOf(id) + 1}.`, [id]);
    }
    if (sheetIds(doc).length >= 50) return fail('A workbook can hold at most 50 sheets.');
    const copy = copySheet(doc, id, input.name);
    if (input.position !== undefined) moveSheet(doc, copy, input.position - 1);
    return ok(`Copied ${JSON.stringify(was)} to a new sheet ${JSON.stringify(sheetName(doc, copy))} [${copy}].`, [copy]);
  },
};

const mergeTool: FormatTool = {
  name: 'merge_cells', label: 'Merging cells',
  description: 'Merge a block of cells into one big cell, or split merged cells again. Use it for a title or a group heading that should sit across several columns: put the title in A1, then merge A1:F1 so it spans the table under it. The top-left cell keeps what it holds and the other cells of the block are emptied. Never merge cells inside a table of data: sorting and filtering need one cell per column in every row.',
  schema: z.object({
    sheet: sheetArg,
    range: z.string().describe('The block to merge, for example A1:F1. With unmerge, every merged cell the range touches is split.'),
    unmerge: z.boolean().optional().describe('true splits merged cells instead of merging'),
    align: z.enum(['left', 'center', 'right']).optional().describe('How the content sits across the merged cell. A title over a table usually reads best centred.'),
  }),
  run(doc, input: { sheet?: string; range: string; unmerge?: boolean; align?: 'left' | 'center' | 'right' }) {
    const p = place(doc, input.sheet, input.range);
    if (typeof p === 'string') return fail(p);
    const asked = parseRange(p.range ?? '');
    if (!asked) return fail(badRange(input.range));
    if (input.unmerge) {
      const hit = mergesOf(doc, p.id).filter(m => touches(m, asked)), n = unmergeCells(doc, p.id, asked);
      return n ? ok(`Split ${n} merged cell${n === 1 ? '' : 's'} on ${JSON.stringify(p.name)}: ${hit.map(rangeName).join(', ')}.`, hit.map(m => `${p.id}!${rangeName(m)}`)) : ok(`There are no merged cells in ${where(p.name, asked)}.`);
    }
    if (asked.r1 === Infinity || asked.c1 === Infinity) return fail('Give the exact block to merge, such as A1:F1, not whole rows or columns.');
    if (rectCells(asked) < 2) return fail(`${rangeName(asked)} is a single cell. Give a block of at least two cells, such as A1:F1.`);
    if (rectCells(asked) > TOO_BIG) return fail(`That block has ${rectCells(asked)} cells. Merge at most ${TOO_BIG}.`);
    const f = filterOf(doc, p.id);
    if (f && touches(f.range, asked)) return fail(`${rangeName(asked)} overlaps the filtered table ${rangeName(f.range)}. A filtered table cannot hold merged cells; merge cells outside it, or remove the filter first with set_filter.`);
    const { rect, dropped } = mergeCells(doc, p.id, asked);
    if (input.align) styleRange(doc, p.id, { c0: rect.c0, r0: rect.r0, c1: rect.c0, r1: rect.r0 }, { align: input.align });
    return ok(`Merged ${where(p.name, rect)} into one cell${rangeName(rect) !== rangeName(asked) ? ', grown to take in a merged cell it overlapped' : ''}.${dropped ? ` It kept one value and emptied ${dropped} other filled cell${dropped === 1 ? '' : 's'} in the block.` : ''}`, [`${p.id}!${rangeName(rect)}`]);
  },
};

const freezeTool: FormatTool = {
  name: 'freeze_panes', label: 'Freezing rows and columns',
  description: 'Keep the first rows and the first columns in view while the rest of the sheet scrolls. Freeze the header of any table longer than a screen: rows 1 when the header is row 1, or the number of the header row when a title sits above it (rows 3 keeps rows 1 to 3). Give 0 to unfreeze. A value left out stays as it is.',
  schema: z.object({
    sheet: sheetArg,
    rows: z.number().int().min(0).max(FREEZE_MAX_ROWS).optional().describe('How many rows from the top stay in view. 0 for none.'),
    columns: z.number().int().min(0).max(FREEZE_MAX_COLS).optional().describe('How many columns from the left stay in view. 0 for none.'),
  }),
  run(doc, input: { sheet?: string; rows?: number; columns?: number }) {
    const p = place(doc, input.sheet);
    if (typeof p === 'string') return fail(p);
    if (input.rows === undefined && input.columns === undefined) return fail('Give "rows", "columns" or both. For example rows: 1 keeps the header row in view, and rows: 0 with columns: 0 unfreezes.');
    const old = freezeOf(doc, p.id), now = setFreeze(doc, p.id, input.rows ?? old.rows, input.columns ?? old.cols);
    return ok(`${frozenWords(now)} on ${JSON.stringify(p.name)}.`, [p.id]);
  },
};

const filterTool: FormatTool = {
  name: 'set_filter', label: 'Filtering rows',
  description: 'Show only the rows of a table that match, and hide the rest without deleting anything. A sheet has one filter: a table whose first row is its header, with a dropdown button in each header cell. Call it once per column to filter by: give the column and either the values to show, the values to hide, or a condition. Formulas still count hidden rows, except SUBTOTAL: =SUBTOTAL(9,D2:D40) adds up only the rows in view (9 sum, 1 average, 2 count of numbers, 3 count of filled cells, 4 max, 5 min).',
  schema: z.object({
    sheet: sheetArg,
    action: z.enum(['set', 'clear', 'remove']).optional().describe('set (default): put a filter on a table, or change one column of the filter that is there. clear: show every row again but keep the filter buttons; with a column, only that column is cleared. remove: take the filter off the sheet.'),
    range: z.string().optional().describe('The table with its header row first, for example A1:F40. Needed the first time. Leave out to keep the filter where it is.'),
    column: z.string().optional().describe('The letter of the column to filter by, for example D'),
    values: z.array(z.string()).max(500).optional().describe('Show only the rows whose cell in that column shows one of these, written as the cell displays it: ["Done", "In progress"]. "" stands for blank cells.'),
    hide_values: z.array(z.string()).max(500).optional().describe('Or: hide the rows that show one of these and keep all others'),
    condition: z.enum(FILTER_OPS).optional().describe('Or a test on the cell: contains, not_contains, equals, not_equals, greater, greater_equal, less, less_equal, empty, not_empty'),
    value: z.union([z.string(), z.number()]).optional().describe('What the condition compares with: a number, text, a date as "2026-03-01" or a percentage as "25%"'),
  }),
  run(doc, input: { sheet?: string; action?: 'set' | 'clear' | 'remove'; range?: string; column?: string; values?: string[]; hide_values?: string[]; condition?: FilterOp; value?: string | number }) {
    const p = place(doc, input.sheet, input.range);
    if (typeof p === 'string') return fail(p);
    const action = input.action ?? 'set', old = filterOf(doc, p.id);
    if (action === 'remove') {
      if (!old) return ok(`${JSON.stringify(p.name)} has no filter.`);
      setFilter(doc, p.id, null);
      return ok(`Removed the filter from ${where(p.name, old.range)}. Every row shows again.`, [`${p.id}!${rangeName(old.range)}`]);
    }
    let col: number | undefined;
    if (input.column !== undefined) {
      const t = input.column.trim().replace(/\$|\d+$/g, '');
      if (!/^[A-Za-z]{1,2}$/.test(t)) return fail(`"column" must be a column letter such as D, not ${JSON.stringify(input.column)}.`);
      col = colIndex(t);
    }
    if (action === 'clear') {
      if (!old) return ok(`${JSON.stringify(p.name)} has no filter, so every row already shows.`);
      setFilter(doc, p.id, { range: old.range, cols: col === undefined ? [] : old.cols.filter(k => k.c !== col) });
      return ok(`${col === undefined ? 'Cleared the filter' : `Cleared column ${colName(col)} of the filter`} on ${where(p.name, old.range)}. ${filterSummary(doc, p.id)}`, [`${p.id}!${rangeName(old.range)}`]);
    }
    let range = old?.range;
    if (p.range) {
      const asked = parseRange(p.range);
      if (!asked) return fail(badRange(input.range!));
      const e = extent(doc, p.id), b = bounded(doc, p.id, asked);
      range = { ...b, r1: Math.min(b.r1, Math.max(e.rows - 1, b.r0)), c1: Math.min(b.c1, Math.max(e.cols - 1, b.c0)) };
      if (rectCells(range) > 400_000) return fail('That table is too large to filter. Give a smaller range.');
    }
    if (!range) return fail('There is no filter on this sheet yet. Give "range": the table with its header row first, for example A1:F40.');
    if (range.r1 <= range.r0) return fail(`${rangeName(range)} has no rows under its header. Give the whole table, header row first, for example A1:F40.`);
    const cut = mergesOf(doc, p.id).filter(m => touches(m, range!));
    if (cut.length) return fail(`The table holds merged cells (${cut.slice(0, 4).map(rangeName).join(', ')}). Split them with merge_cells and unmerge: true, or start the range below a merged title.`);
    const given = input.values !== undefined || input.hide_values !== undefined || input.condition !== undefined;
    if (given && col === undefined) return fail('Say which column to filter by with "column", for example D.');
    if (col !== undefined && (col < range.c0 || col > range.c1)) return fail(`Column ${colName(col)} is outside the table ${rangeName(range)}. Filter by a column inside it, or give a wider range.`);
    if (col !== undefined && !given) return fail('Say what to keep in that column: "values" to show, "hide_values" to hide, or a "condition" with a "value".');
    if (input.condition && input.condition !== 'empty' && input.condition !== 'not_empty' && (input.value === undefined || input.value === '')) return fail(`The condition ${input.condition} needs a "value" to compare with.`);
    const cols: FilterCol[] = (old?.cols ?? []).filter(k => k.c !== col && k.c >= range!.c0 && k.c <= range!.c1);
    if (col !== undefined) cols.push({ c: col, show: input.values, hide: input.values ? undefined : input.hide_values, op: input.condition, value: input.value });
    setFilter(doc, p.id, { range, cols });
    return ok(`${old ? 'Changed the filter' : 'Put a filter'} on ${where(p.name, range)}. ${filterSummary(doc, p.id)}`, [`${p.id}!${rangeName(range)}`]);
  },
};

const RULE_HELP = 'greater, greater_equal, less, less_equal, equal, not_equal (compare with "value"); between, not_between ("value" and "value2"); contains, not_contains (text in "value"); empty, not_empty; duplicate; top, bottom (the "value" highest or lowest numbers, default 10); above_average, below_average; formula (your own test in "formula"); scale (shade every number from the lowest to the highest with "colors")';
const rulesTool: FormatTool = {
  name: 'conditional_format', label: 'Adding colour rules',
  description: `Colour cells by what they hold, with a rule that keeps working when the values change. Prefer this over format_cells whenever the colour should follow the value: "make negatives red" is one rule (rule: "less", value: 0, color: "red") on the whole column, not red text set cell by cell. Use it for statuses, overdue dates, the top results, duplicates and heat maps. Rules: ${RULE_HELP}. Later rules win where two apply to a cell. Use action "list" to see the rules with their ids, and "remove" with an id to delete one.`,
  schema: z.object({
    sheet: sheetArg,
    action: z.enum(['add', 'list', 'remove']).optional().describe('add (default), list, or remove'),
    range: z.string().optional().describe('For add: the cells the rule looks at and colours, for example D2:D40, or A2:F40 to colour whole rows with a formula'),
    rule: z.enum(RULE_KINDS).optional().describe('For add: which test'),
    value: z.union([z.string(), z.number()]).optional().describe('What to compare with: a number, text, a date as "2026-03-01", or a formula such as "=$H$1"'),
    value2: z.union([z.string(), z.number()]).optional().describe('For between and not_between: the other end'),
    formula: z.string().optional().describe('For rule "formula": a formula written for the top-left cell of the range that gives TRUE where the format applies. =$D2="Overdue" on range A2:F40 colours each row whose column D says Overdue.'),
    fill: z.string().optional().describe('Background colour for matching cells, as #RRGGBB or a name. A plain name gives a soft shade.'),
    color: z.string().optional().describe('Text colour for matching cells, as #RRGGBB or a name'),
    bold: z.boolean().optional(), italic: z.boolean().optional(),
    colors: z.array(z.string()).min(2).max(3).optional().describe('For rule "scale": two or three colours from the lowest value to the highest, for example ["#F8696B", "#FFEB84", "#63BE7B"]'),
    id: z.string().optional().describe('For remove: the id of the rule as list shows it, such as r2, or "all" for every rule on the sheet'),
  }),
  run(doc, input: { sheet?: string; action?: 'add' | 'list' | 'remove'; range?: string; rule?: RuleKind; value?: string | number; value2?: string | number; formula?: string; fill?: string; color?: string; bold?: boolean; italic?: boolean; colors?: string[]; id?: string }) {
    const p = place(doc, input.sheet, input.range);
    if (typeof p === 'string') return fail(p);
    const action = input.action ?? 'add', rules = rulesOf(doc, p.id);
    const listed = () => (rulesOf(doc, p.id).map(r => `[${r.id}] ${describeRule(r)}`).join('\n') || '(none)');
    if (action === 'list') return ok(`Conditional formatting on ${JSON.stringify(p.name)}, weakest first:\n${listed()}`);
    if (action === 'remove') {
      const id = input.id?.trim().replace(/^\[|\]$/g, '');
      if (!id) return fail(`Say which rule with "id", or "all". The rules are:\n${listed()}`);
      if (id.toLowerCase() === 'all') { const n = clearRules(doc, p.id); return n ? ok(`Removed all ${n} conditional formatting rule${n === 1 ? '' : 's'} from ${JSON.stringify(p.name)}.`, [p.id]) : ok(`${JSON.stringify(p.name)} has no conditional formatting.`); }
      const hit = rules.find(r => r.id === id);
      if (!hit || !removeRule(doc, p.id, id)) return fail(`There is no rule with the id ${JSON.stringify(id)} on ${JSON.stringify(p.name)}. The rules are:\n${listed()}`);
      return ok(`Removed the rule ${describeRule(hit)} from ${JSON.stringify(p.name)}.`, [`${p.id}!${hit.range}`]);
    }
    const rect = parseRange(p.range ?? '');
    if (!rect) return fail(p.range ? badRange(input.range!) : 'Give "range": the cells the rule looks at, for example D2:D40.');
    const kind = input.rule;
    if (!kind) return fail(`Give "rule", one of: ${RULE_HELP}.`);
    if (rules.length >= 60) return fail('This sheet already has 60 rules. Remove some first: use action "list", then "remove".');
    const needsValue = ['greater', 'greater_equal', 'less', 'less_equal', 'equal', 'not_equal', 'contains', 'not_contains', 'between', 'not_between'].includes(kind);
    if (needsValue && (input.value === undefined || input.value === '')) return fail(`The rule ${kind} needs a "value" to compare with.`);
    if ((kind === 'between' || kind === 'not_between') && (input.value2 === undefined || input.value2 === '')) return fail(`The rule ${kind} needs both ends: "value" and "value2".`);
    for (const v of [input.value, input.value2, kind === 'formula' ? input.formula : undefined]) if (typeof v === 'string' && v.trim().startsWith('=')) { const broken = formulaProblem(v.trim()); if (broken) return fail(`${JSON.stringify(v)} cannot be read as a formula (${broken}). Check the brackets, quotes and function names.`); }
    let formula: string | undefined;
    if (kind === 'formula') {
      formula = input.formula?.trim();
      if (!formula || !formula.startsWith('=') || formula.length < 2) return fail('The rule "formula" needs "formula": a formula starting with = that gives TRUE where the format applies, written for the top-left cell of the range, for example =$D2="Overdue".');
    }
    if ((kind === 'top' || kind === 'bottom') && input.value !== undefined && !(Number(input.value) >= 1)) return fail(`For ${kind}, "value" is how many cells to mark, such as 3.`);
    const look: RuleLook = {};
    let scale: string[] | undefined;
    if (kind === 'scale') {
      scale = [];
      for (const c of input.colors ?? DEFAULT_SCALE) { const hex = colour(c, true); if (!hex) return fail(`"${c}" is not a colour I can use. Give #RRGGBB or a plain name such as red, yellow, green.`); scale.push(hex); }
    } else {
      for (const k of ['fill', 'color'] as const) if (input[k] !== undefined) {
        const c = colour(input[k]!, k === 'fill');
        if (c === undefined) return fail(`"${input[k]}" is not a colour I can use. Give #RRGGBB or a plain name such as red, blue, green, yellow, grey, white.`);
        if (c) look[k] = c;
      }
      if (input.bold) look.bold = true;
      if (input.italic) look.italic = true;
    }
    const plain = kind !== 'scale' && !Object.keys(look).length;
    const text = (v: string | number | undefined) => (typeof v === 'string' ? v.trim() : v);
    const made = addRule(doc, p.id, { range: rangeName(rect), kind, value: text(input.value), value2: text(input.value2), formula, look, scale });
    const e = extent(doc, p.id), calc = calcFor(doc), looks = ruleLooks(doc, p.id, calc);
    let hits = 0;
    if (looks && kind !== 'scale') { const seen: Rect = { ...rect, r1: Math.min(rect.r1, e.rows - 1), c1: Math.min(rect.c1, e.cols - 1) }; if (rectCells(seen) <= 50_000) for (let r = seen.r0; r <= seen.r1; r++) for (let c = seen.c0; c <= seen.c1; c++) if (looks(c, r)) hits++; }
    return ok(`Added the rule [${made.id}] ${describeRule(made)} on ${JSON.stringify(p.name)}.${kind === 'scale' ? '' : ` ${hits} cell${hits === 1 ? '' : 's'} in the range ${hits === 1 ? 'is' : 'are'} coloured by a rule right now.`}${plain ? ' No fill or colour was given, so it uses a soft red fill with dark red text.' : ''}`, [`${p.id}!${rangeName(rect)}`]);
  },
};

export const SHEET_TOOLS: FormatTool[] = [readCells, setCells, fillFormula, formatCells, clearCells, insertLines, deleteLines, sortTool, resize, manageSheets, mergeTool, freezeTool, filterTool, rulesTool, ...CHART_TOOLS];

export const SHEET_SYSTEM_PROMPT = `You are the agent inside TellOffice Sheets, a spreadsheet. A person tells you what they want and you build or change the workbook with your tools. You do the work; do not tell the person how to do it themselves.

How the workbook reaches you: each sheet with its id and name, then its filled rows, each cell with its address. A formula is shown with what it works out to, as in "D5: =B5*C5 → 120". Text is in quotes and numbers are bare. Under a sheet's name come its merged cells, frozen rows and columns, its filter with the rows it hides, and its conditional formatting rules, when it has any. Rows a filter hides are still listed, because they are still there.

How to work:
- Lay data out as a table: one header row, then one row per item, with no blank rows or columns inside it. Put a title above the table only when it helps.
- Write a whole table with one set_cells call. Do not write cell by cell.
- Anything that can be calculated must be a formula, never a typed result: totals (=SUM(C2:C13)), differences, percentages, averages, lookups. Then the sheet stays right when the person changes a number.
- For the same calculation on every row, use fill_formula once on the whole column.
- Enter numbers as numbers (1200, 0.25), not as text. Enter dates as "2026-03-01".
- After the data is in, format it: make the header row bold with a fill colour, give money columns the currency format and rates the percent format, right for the person's region if they named one, and call resize_columns_rows with width "auto" so nothing is cut off.
- A title over a table: put it in the first cell and merge it across the table's columns with merge_cells. Never merge cells inside the table itself.
- A table longer than a screen: freeze its header row with freeze_panes.
- "Show only...", "hide the rows where...", "filter by...": use set_filter. It hides rows and deletes nothing. Do not delete rows to filter.
- When a colour should follow the value ("make negatives red", "highlight overdue", "mark the top 3", "shade by size"), add one conditional_format rule on the whole column. Do not colour the cells one by one with format_cells: that goes stale as soon as a number changes.
- Read what each tool answers. If it reports a formula showing an error such as #NAME? or #REF!, fix that formula before you finish.
- Change only what was asked. Leave the rest of the workbook exactly as it is, and never clear cells you were not asked to change.
- If cells are selected, "this" and "these" in the instruction mean the selected cells.
- ${CHART_PROMPT_NOTE}
- Functions you can use include SUM, AVERAGE, MIN, MAX, COUNT, COUNTA, ROUND, IF, IFS, AND, OR, IFERROR, SUMIF, SUMIFS, COUNTIF, COUNTIFS, AVERAGEIF, VLOOKUP, XLOOKUP, INDEX, MATCH, TEXT, CONCAT, TEXTJOIN, LEFT, RIGHT, MID, LEN, TRIM, UPPER, LOWER, TODAY, DATE, YEAR, MONTH, DAY, EDATE, EOMONTH, DAYS, PMT, NPV, IRR, SUMPRODUCT, RANK, LARGE, SMALL, MEDIAN, STDEV, SUBTOTAL.

When you are done, answer with one short sentence saying what you made or changed. No lists, no formula walkthroughs, no offers of further help.`;

// Merged cells, frozen panes, the filter and conditional formatting: through the agent's tools, through the same
// workbook operations a person's hands use, and as the model reads them back.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { applyTool, fromTemplate } from '@telloffice/kernel/kit';
import {
  FErr, SHEET_TEMPLATES, addRule, calcFor, clearRange, copyBlock, copySheet, filterArea, filterOf, filterValues, findSheet, freezeOf, getCell, growToMerges, hiddenRows, mergeCells, mergesOf,
  moveRule, parseCell, parseRange, pasteBlock, rangeName, renameSheet, ruleLooks, rulesOf, setFilter, setFreeze, sheetIds, sheetKit, shiftLines, shiftRect, updateRule, type Scalar, type SheetThumbData,
} from '../src/index.ts';

const RUN = { run: 'test' };
const tool = (doc: Y.Doc, name: string, input: Record<string, unknown>) => applyTool(sheetKit.tools, doc, name, input, RUN);
const first = (doc: Y.Doc) => sheetIds(doc)[0]!;
function val(doc: Y.Doc, at: string, sheet?: string): Scalar | string {
  const id = findSheet(doc, sheet)!, p = parseCell(at)!, v = calcFor(doc).value(id, p.c, p.r);
  return v instanceof FErr ? v.code : v;
}
const cell = (doc: Y.Doc, at: string) => { const p = parseCell(at)!; return getCell(doc, first(doc), p.c, p.r); };
const merges = (doc: Y.Doc, id = first(doc)) => mergesOf(doc, id).map(rangeName);
const hidden = (doc: Y.Doc) => [...hiddenRows(doc, first(doc), calcFor(doc))].sort((a, b) => a - b).map(r => r + 1);
const look = (doc: Y.Doc, at: string) => { const p = parseCell(at)!; return ruleLooks(doc, first(doc), calcFor(doc))?.(p.c, p.r) ?? null; };
const hand = (doc: Y.Doc, fn: () => void) => doc.transact(fn, 'hand');
/** A title over a table of people: header in row 3, eight rows of data. */
function people(): Y.Doc {
  const doc = new Y.Doc();
  const r = tool(doc, 'set_cells', { start: 'A1', rows: [
    ['Team'], [],
    ['Name', 'Region', 'Status', 'Sales'],
    ['Ana', 'North', 'Done', 120], ['Ben', 'South', 'Open', 80], ['Cy', 'North', 'Open', -15], ['Di', 'East', 'Done', 200],
    ['Eli', 'South', 'Done', 80], ['Fay', 'East', 'Late', 40], ['Gus', 'North', 'Late', -5], ['Hal', 'West', 'Open', 300],
  ] });
  expect(r.ok).toBe(true);
  return doc;
}

describe('merge_cells', () => {
  it('merges a title across a table, keeps the top-left value and says so in the outline', () => {
    const doc = people();
    const r = tool(doc, 'merge_cells', { range: 'A1:D1', align: 'center' });
    expect(r.ok, r.message).toBe(true);
    expect(r.changed).toEqual([`${first(doc)}!A1:D1`]);
    expect(merges(doc)).toEqual(['A1:D1']);
    expect(cell(doc, 'A1')).toMatchObject({ v: 'Team', s: { align: 'center' } });
    expect(sheetKit.outline(doc)).toContain('Merged cells: A1:D1');
  });
  it('keeps one value: the first found when the top-left cell is empty, and empties the rest', () => {
    const doc = new Y.Doc();
    tool(doc, 'set_cells', { start: 'B1', rows: [['kept', 'lost'], ['also lost']] });
    const r = tool(doc, 'merge_cells', { range: 'A1:C2' });
    expect(r.message).toContain('emptied 2 other filled cells');
    expect(val(doc, 'A1')).toBe('kept');
    expect(cell(doc, 'B1')).toBeUndefined();
    expect(cell(doc, 'C1')).toBeUndefined();
    expect(cell(doc, 'B2')).toBeUndefined();
  });
  it('absorbs a merged cell it overlaps, and splits every merged cell a range touches', () => {
    const doc = people();
    tool(doc, 'merge_cells', { range: 'A1:B1' });
    expect(tool(doc, 'merge_cells', { range: 'B1:D2' }).message).toContain('A1:D2');
    expect(merges(doc)).toEqual(['A1:D2']);
    tool(doc, 'merge_cells', { range: 'F1:G1' });
    const r = tool(doc, 'merge_cells', { range: 'A1:Z1', unmerge: true });
    expect(r.message).toContain('Split 2 merged cells');
    expect(merges(doc)).toEqual([]);
    expect(tool(doc, 'merge_cells', { range: 'A1:B2', unmerge: true }).message).toContain('no merged cells');
  });
  it('refuses a single cell, whole columns, and a block inside a filtered table', () => {
    const doc = people();
    expect(tool(doc, 'merge_cells', { range: 'A1' }).ok).toBe(false);
    expect(tool(doc, 'merge_cells', { range: 'A:B' }).ok).toBe(false);
    expect(tool(doc, 'merge_cells', { range: 'nonsense' }).ok).toBe(false);
    tool(doc, 'set_filter', { range: 'A3:D11' });
    const r = tool(doc, 'merge_cells', { range: 'A4:B4' });
    expect(r.ok).toBe(false);
    expect(r.message).toContain('filter');
    expect(merges(doc)).toEqual([]);
  });
  it('does not write under a merged cell, and tells the model where to write instead', () => {
    const doc = people();
    tool(doc, 'merge_cells', { range: 'A1:D1' });
    const r = tool(doc, 'set_cells', { start: 'A1', rows: [['Sales team', 'hidden', null, 'hidden too']] });
    expect(r.ok).toBe(true);
    expect(r.message).toContain('B1 (inside A1:D1)');
    expect(val(doc, 'A1')).toBe('Sales team');
    expect(cell(doc, 'B1')).toBeUndefined();
    expect(tool(doc, 'set_cells', { start: 'C1', rows: [['x']] }).ok).toBe(false);
    tool(doc, 'merge_cells', { range: 'F4:F5' });
    tool(doc, 'fill_formula', { range: 'F4:F6', formula: '=D4*2' });
    expect(val(doc, 'F4')).toBe(240);
    expect(cell(doc, 'F5')).toBeUndefined();
    expect(val(doc, 'F6')).toBe(-30);
  });
  it('refuses to sort rows that hold merged cells, and sorts once they are split', () => {
    const doc = people();
    tool(doc, 'merge_cells', { range: 'A5:B5' });
    const r = tool(doc, 'sort_range', { range: 'A3:D11', by: 'D' });
    expect(r.ok).toBe(false);
    expect(r.message).toContain('A5:B5');
    tool(doc, 'merge_cells', { range: 'A5:B5', unmerge: true });
    expect(tool(doc, 'sort_range', { range: 'A3:D11', by: 'D' }).ok).toBe(true);
    expect(val(doc, 'D4')).toBe(-15);
  });
  it('splits merged cells when formatting is cleared, but not when only contents are', () => {
    const doc = people();
    tool(doc, 'merge_cells', { range: 'A1:D1' });
    tool(doc, 'clear_cells', { range: 'A1:D1' });
    expect(merges(doc)).toEqual(['A1:D1']);
    tool(doc, 'clear_cells', { range: 'A1:B1', what: 'formats' });
    expect(merges(doc)).toEqual([]);
  });
  it('moves, grows and shrinks merged cells as rows and columns come and go', () => {
    const doc = people();
    tool(doc, 'merge_cells', { range: 'A1:D1' });
    tool(doc, 'merge_cells', { range: 'F4:G6' });
    tool(doc, 'insert_rows_columns', { what: 'rows', at: 1 });
    expect(merges(doc)).toEqual(['A2:D2', 'F5:G7']);
    tool(doc, 'insert_rows_columns', { what: 'rows', at: 6, count: 2 });
    expect(merges(doc)).toEqual(['A2:D2', 'F5:G9']);
    tool(doc, 'insert_rows_columns', { what: 'columns', at: 'C' });
    expect(merges(doc)).toEqual(['A2:E2', 'G5:H9']);
    tool(doc, 'delete_rows_columns', { what: 'rows', at: 6, count: 3 });
    expect(merges(doc)).toEqual(['A2:E2', 'G5:H6']);
    tool(doc, 'delete_rows_columns', { what: 'columns', at: 'B', count: 3 });
    expect(merges(doc)).toEqual(['A2:B2', 'D5:E6']);
    tool(doc, 'delete_rows_columns', { what: 'rows', at: 5, count: 2 });
    expect(merges(doc)).toEqual(['A2:B2']);
    tool(doc, 'delete_rows_columns', { what: 'columns', at: 'B' });
    expect(merges(doc)).toEqual([]); // one cell is no longer a merged cell
    expect(val(doc, 'A2')).toBe('Team');
  });
  it('works by hand through the same operations: selection grows, copies bring their merged cells, pastes split what they land on', () => {
    const doc = people(), id = first(doc);
    hand(doc, () => { mergeCells(doc, id, parseRange('A1:D1')!); mergeCells(doc, id, parseRange('F1:F3')!); });
    expect(rangeName(growToMerges(mergesOf(doc, id), parseRange('C1:F2')!))).toBe('A1:F3');
    const block = copyBlock(doc, id, parseRange('A1:D2')!);
    expect(block.merges?.map(rangeName)).toEqual(['A1:D1']);
    hand(doc, () => pasteBlock(doc, id, parseRange('A14:D17')!, block));
    expect(merges(doc)).toEqual(['A1:D1', 'F1:F3', 'A14:D14', 'A16:D16']);
    expect(val(doc, 'A16')).toBe('Team');
    hand(doc, () => pasteBlock(doc, id, parseRange('C14:C14')!, copyBlock(doc, id, parseRange('A4:A4')!)));
    expect(merges(doc)).toEqual(['A1:D1', 'F1:F3', 'A16:D16']);
    hand(doc, () => { clearRange(doc, id, parseRange('A16:D16')!, 'all'); });
    expect(merges(doc)).toEqual(['A1:D1', 'F1:F3']);
    const copy = copySheet(doc, id);
    expect(merges(doc, copy)).toEqual(['A1:D1', 'F1:F3']);
  });
  it('draws a merged title once across its columns in the miniature', () => {
    const doc = people();
    tool(doc, 'merge_cells', { range: 'A1:D1' });
    const t = sheetKit.thumb(doc) as SheetThumbData;
    expect(t.rows[0]).toEqual([{ t: 'Team', w: 4 }]);
    expect(t.rows[2]).toHaveLength(4);
  });
});

describe('freeze_panes', () => {
  it('freezes rows and columns, keeps the one left out, and unfreezes with 0', () => {
    const doc = people(), id = first(doc);
    const r = tool(doc, 'freeze_panes', { rows: 3 });
    expect(r.ok, r.message).toBe(true);
    expect(r.message).toContain('Rows 1 to 3 are frozen');
    expect(freezeOf(doc, id)).toEqual({ rows: 3, cols: 0 });
    tool(doc, 'freeze_panes', { columns: 1 });
    expect(freezeOf(doc, id)).toEqual({ rows: 3, cols: 1 });
    expect(sheetKit.outline(doc)).toContain('Rows 1 to 3 and column A are frozen');
    expect(tool(doc, 'freeze_panes', { rows: 0, columns: 0 }).message).toContain('Nothing is frozen');
    expect(freezeOf(doc, id)).toEqual({ rows: 0, cols: 0 });
    expect(sheetKit.outline(doc)).not.toContain('frozen');
    expect(tool(doc, 'freeze_panes', {}).ok).toBe(false);
    expect(tool(doc, 'freeze_panes', { rows: 500 }).ok).toBe(false);
  });
  it('follows rows and columns inserted or deleted inside the frozen part, and is copied with the sheet', () => {
    const doc = people(), id = first(doc);
    hand(doc, () => { setFreeze(doc, id, 3, 2); });
    tool(doc, 'insert_rows_columns', { what: 'rows', at: 2, count: 2 });
    expect(freezeOf(doc, id)).toEqual({ rows: 5, cols: 2 });
    tool(doc, 'insert_rows_columns', { what: 'rows', at: 9 });
    expect(freezeOf(doc, id)).toEqual({ rows: 5, cols: 2 });
    tool(doc, 'delete_rows_columns', { what: 'rows', at: 4, count: 4 });
    expect(freezeOf(doc, id)).toEqual({ rows: 3, cols: 2 });
    tool(doc, 'delete_rows_columns', { what: 'columns', at: 'A' });
    expect(freezeOf(doc, id)).toEqual({ rows: 3, cols: 1 });
    expect(freezeOf(doc, copySheet(doc, id))).toEqual({ rows: 3, cols: 1 });
  });
});

describe('set_filter', () => {
  it('puts a filter on a table and hides rows by the values of a column', () => {
    const doc = people(), id = first(doc);
    const put = tool(doc, 'set_filter', { range: 'A3:D11' });
    expect(put.ok, put.message).toBe(true);
    expect(put.message).toContain('all 8 rows show');
    expect(hidden(doc)).toEqual([]);
    const r = tool(doc, 'set_filter', { column: 'C', values: ['done'] });
    expect(r.ok, r.message).toBe(true);
    expect(r.message).toContain('column C ("Status") shows only "done"');
    expect(r.message).toContain('5 of 8 rows hidden');
    expect(hidden(doc)).toEqual([5, 6, 9, 10, 11]);
    expect(filterOf(doc, id)).toEqual({ range: parseRange('A3:D11'), cols: [{ c: 2, show: ['done'] }] });
    const text = sheetKit.outline(doc);
    expect(text).toContain('Filter on A3:D11 (header in row 3)');
    expect(text).toContain('5 of 8 rows hidden (rows 5, 6, 9, 10, 11)');
    expect(text).toContain('A5: "Ben"'); // hidden rows are still listed: they are still there
  });
  it('filters by hidden values and by conditions, one column on top of another', () => {
    const doc = people();
    tool(doc, 'set_filter', { range: 'A3:D11', column: 'B', hide_values: ['North'] });
    expect(hidden(doc)).toEqual([4, 6, 10]);
    tool(doc, 'set_filter', { column: 'D', condition: 'greater', value: 80 });
    expect(hidden(doc)).toEqual([4, 5, 6, 8, 9, 10]);
    tool(doc, 'set_filter', { column: 'D', condition: 'less_equal', value: '80' });
    expect(hidden(doc)).toEqual([4, 6, 7, 10, 11]);
    tool(doc, 'set_filter', { action: 'clear', column: 'B' });
    expect(hidden(doc)).toEqual([4, 7, 11]);
    tool(doc, 'set_filter', { column: 'A', condition: 'contains', value: 'a' });
    expect(hidden(doc)).toEqual([4, 5, 6, 7, 8, 10, 11]);
    tool(doc, 'set_filter', { column: 'A', condition: 'equals', value: 'GUS' });
    expect(hidden(doc)).toEqual([4, 5, 6, 7, 8, 9, 11]);
    const cleared = tool(doc, 'set_filter', { action: 'clear' });
    expect(cleared.message).toContain('all 8 rows show');
    expect(filterOf(doc, first(doc))?.cols).toEqual([]);
    tool(doc, 'set_cells', { start: 'C6', rows: [['']] });
    tool(doc, 'set_filter', { column: 'C', condition: 'empty' });
    expect(hidden(doc)).toEqual([4, 5, 7, 8, 9, 10, 11]);
    tool(doc, 'set_filter', { column: 'C', condition: 'not_empty' });
    expect(hidden(doc)).toEqual([6]);
    tool(doc, 'set_filter', { column: 'C', values: ['', 'Late'] });
    expect(hidden(doc)).toEqual([4, 5, 7, 8, 11]);
    const gone = tool(doc, 'set_filter', { action: 'remove' });
    expect(gone.ok).toBe(true);
    expect(filterOf(doc, first(doc))).toBeNull();
    expect(hidden(doc)).toEqual([]);
    expect(sheetKit.outline(doc)).not.toContain('Filter on');
  });
  it('follows the cells: a changed value shows or hides its row, and rows added under the table are filtered too', () => {
    const doc = people(), id = first(doc);
    tool(doc, 'set_filter', { range: 'A3:D11', column: 'C', values: ['Done'] });
    tool(doc, 'set_cells', { start: 'C5', rows: [['Done']] });
    expect(hidden(doc)).toEqual([6, 9, 10, 11]);
    tool(doc, 'set_cells', { start: 'A12', rows: [['Ida', 'West', 'Open', 10], ['Jo', 'West', 'Done', 20]] });
    expect(rangeName(filterArea(doc, id, filterOf(doc, id)!))).toBe('A3:D13');
    expect(hidden(doc)).toEqual([6, 9, 10, 11, 12]);
    expect(filterValues(doc, id, calcFor(doc), 2)).toEqual([{ text: 'Done', n: 5 }, { text: 'Late', n: 2 }, { text: 'Open', n: 3 }]);
    expect(filterValues(doc, id, calcFor(doc), 3)[0]).toEqual({ text: '-15', n: 1 });
  });
  it('leaves formulas alone, except SUBTOTAL, which counts only the rows in view', () => {
    const doc = people();
    tool(doc, 'set_cells', { start: 'F1', rows: [['=SUM(D4:D11)', '=SUBTOTAL(9,D4:D11)', '=SUBTOTAL(3,A4:A11)', '=SUBTOTAL(101,D4:D11)', '=SUBTOTAL(99,D4:D11)']] });
    expect([val(doc, 'F1'), val(doc, 'G1'), val(doc, 'H1')]).toEqual([800, 800, 8]);
    tool(doc, 'set_filter', { range: 'A3:D11', column: 'C', values: ['Done'] });
    expect([val(doc, 'F1'), val(doc, 'G1'), val(doc, 'H1')]).toEqual([800, 400, 3]);
    expect(val(doc, 'I1')).toBeCloseTo(400 / 3);
    expect(val(doc, 'J1')).toBe('#VALUE!');
  });
  it('moves with inserted and deleted rows and columns, and goes when its header row is deleted', () => {
    const doc = people(), id = first(doc);
    tool(doc, 'set_filter', { range: 'A3:D11', column: 'C', values: ['Done'] });
    tool(doc, 'set_filter', { column: 'D', condition: 'greater', value: 100 });
    tool(doc, 'insert_rows_columns', { what: 'rows', at: 1 });
    expect(rangeName(filterOf(doc, id)!.range)).toBe('A4:D12');
    tool(doc, 'insert_rows_columns', { what: 'rows', at: 6 });
    expect(rangeName(filterOf(doc, id)!.range)).toBe('A4:D13');
    tool(doc, 'insert_rows_columns', { what: 'columns', at: 'B', count: 2 });
    expect(rangeName(filterOf(doc, id)!.range)).toBe('A4:F13');
    expect(filterOf(doc, id)!.cols.map(k => k.c)).toEqual([4, 5]);
    expect(hidden(doc)).toEqual([6, 7, 8, 10, 11, 12, 13]); // the new blank row 6 is not "Done" either
    tool(doc, 'delete_rows_columns', { what: 'columns', at: 'E' });
    expect(rangeName(filterOf(doc, id)!.range)).toBe('A4:E13');
    expect(filterOf(doc, id)!.cols).toEqual([{ c: 4, op: 'greater', value: 100 }]);
    tool(doc, 'delete_rows_columns', { what: 'rows', at: 10, count: 10 });
    expect(rangeName(filterOf(doc, id)!.range)).toBe('A4:E9');
    const copy = copySheet(doc, id);
    expect(rangeName(filterOf(doc, copy)!.range)).toBe('A4:E9');
    tool(doc, 'delete_rows_columns', { what: 'rows', at: 4 });
    expect(filterOf(doc, id)).toBeNull();
    expect(filterOf(doc, copy)).not.toBeNull();
  });
  it('refuses what it cannot do, with a message that says how to put it right', () => {
    const doc = people();
    expect(tool(doc, 'set_filter', { column: 'C', values: ['Done'] }).message).toContain('range');
    expect(tool(doc, 'set_filter', { range: 'A3:D3' }).ok).toBe(false);
    expect(tool(doc, 'set_filter', { range: 'A3:D11', values: ['Done'] }).message).toContain('column');
    expect(tool(doc, 'set_filter', { range: 'A3:D11', column: 'F', values: ['x'] }).message).toContain('outside');
    expect(tool(doc, 'set_filter', { range: 'A3:D11', column: '4', values: ['x'] }).ok).toBe(false);
    expect(tool(doc, 'set_filter', { range: 'A3:D11', column: 'D', condition: 'greater' }).message).toContain('value');
    expect(tool(doc, 'set_filter', { range: 'A3:D11', column: 'D' }).ok).toBe(false);
    expect(filterOf(doc, first(doc))).toBeNull();
    tool(doc, 'merge_cells', { range: 'A1:D1' });
    expect(tool(doc, 'set_filter', { range: 'A1:D11' }).message).toContain('merged');
    expect(tool(doc, 'set_filter', { action: 'remove' }).message).toContain('no filter');
    expect(tool(doc, 'set_filter', { action: 'clear' }).ok).toBe(true);
  });
  it('is set by hand through the same operation', () => {
    const doc = people(), id = first(doc);
    hand(doc, () => setFilter(doc, id, { range: parseRange('A3:D11')!, cols: [{ c: 1, hide: ['South', 'East'] }, { c: 3 }, { c: 9, show: ['x'] }] }));
    expect(filterOf(doc, id)!.cols).toEqual([{ c: 1, hide: ['South', 'East'] }]);
    expect(hidden(doc)).toEqual([5, 7, 8, 9]);
    hand(doc, () => setFilter(doc, id, null));
    expect(filterOf(doc, id)).toBeNull();
  });
});

describe('conditional_format', () => {
  it('colours by comparison, text, blanks and both ends of a range', () => {
    const doc = people();
    const r = tool(doc, 'conditional_format', { range: 'D4:D11', rule: 'less', value: 0, color: 'red' });
    expect(r.ok, r.message).toBe(true);
    expect(r.message).toContain('[r1] D4:D11 less than 0');
    expect(r.message).toContain('2 cells');
    expect(look(doc, 'D6')).toEqual({ color: expect.stringMatching(/^#[0-9A-F]{6}$/) });
    expect(look(doc, 'D4')).toBeNull();
    expect(look(doc, 'C6')).toBeNull();
    tool(doc, 'set_cells', { start: 'D4', rows: [[-1]] });
    expect(look(doc, 'D4')).not.toBeNull(); // the colour follows the value
    tool(doc, 'conditional_format', { range: 'C4:C11', rule: 'contains', value: 'late', fill: '#FFF3C4', bold: true });
    expect(look(doc, 'C9')).toEqual({ fill: '#FFF3C4', bold: true });
    expect(look(doc, 'C4')).toBeNull();
    tool(doc, 'conditional_format', { range: 'D4:D11', rule: 'between', value: 80, value2: 200, fill: '#DDEEE4' });
    expect(look(doc, 'D5')).toEqual({ fill: '#DDEEE4' });
    expect(look(doc, 'D11')).toBeNull();
    tool(doc, 'conditional_format', { range: 'F4:F6', rule: 'empty', fill: '#EEEEEE' });
    expect(look(doc, 'F5')).toEqual({ fill: '#EEEEEE' });
    tool(doc, 'conditional_format', { range: 'B4:B11', rule: 'equal', value: 'west', italic: true });
    expect(look(doc, 'B11')).toMatchObject({ italic: true });
    expect(look(doc, 'B4')).toBeNull();
    tool(doc, 'conditional_format', { range: 'A:A', rule: 'not_empty', color: '#111111' });
    expect(look(doc, 'A1')).toEqual({ color: '#111111' });
    expect(look(doc, 'A2')).toBeNull();
  });
  it('marks duplicates, the top and bottom few, and what lies above or below the average', () => {
    const doc = people();
    tool(doc, 'conditional_format', { range: 'D4:D11', rule: 'duplicate', fill: '#FFDDDD' });
    expect([look(doc, 'D5'), look(doc, 'D8'), look(doc, 'D4')]).toEqual([{ fill: '#FFDDDD' }, { fill: '#FFDDDD' }, null]);
    tool(doc, 'conditional_format', { action: 'remove', id: 'r1' });
    tool(doc, 'conditional_format', { range: 'D4:D11', rule: 'top', value: 2, bold: true });
    expect(['D4', 'D7', 'D11'].map(a => !!look(doc, a))).toEqual([false, true, true]);
    tool(doc, 'conditional_format', { action: 'remove', id: 'all' });
    tool(doc, 'conditional_format', { range: 'D4:D11', rule: 'bottom', value: 3, bold: true });
    expect(['D6', 'D10', 'D9', 'D5'].map(a => !!look(doc, a))).toEqual([true, true, true, false]);
    tool(doc, 'conditional_format', { action: 'remove', id: 'all' });
    tool(doc, 'conditional_format', { range: 'D4:D11', rule: 'above_average', fill: 'green' });
    expect(['D4', 'D7', 'D11', 'D5'].map(a => !!look(doc, a))).toEqual([true, true, true, false]);
    tool(doc, 'conditional_format', { range: 'D4:D11', rule: 'below_average', fill: 'red' });
    expect(['D4', 'D5'].map(a => look(doc, a)?.fill)).toEqual([expect.any(String), expect.any(String)]);
    expect(look(doc, 'D4')!.fill).not.toBe(look(doc, 'D5')!.fill);
  });
  it('takes a formula of its own, written for the first cell, to colour whole rows', () => {
    const doc = people();
    const r = tool(doc, 'conditional_format', { range: 'A4:D11', rule: 'formula', formula: '=$C4="Late"', fill: '#FFF3C4' });
    expect(r.ok, r.message).toBe(true);
    expect(r.message).toContain('8 cells');
    expect(['A9', 'D9', 'B10', 'A4'].map(a => !!look(doc, a))).toEqual([true, true, true, false]);
    expect(tool(doc, 'conditional_format', { range: 'A4:D11', rule: 'formula', formula: '=SUM((' }).ok).toBe(false);
    expect(tool(doc, 'conditional_format', { range: 'A4:D11', rule: 'formula' }).ok).toBe(false);
    tool(doc, 'set_cells', { start: 'H1', rows: [[100]] });
    tool(doc, 'conditional_format', { range: 'D4:D11', rule: 'greater', value: '=$H$1', bold: true });
    expect(['D4', 'D5'].map(a => look(doc, a)?.bold)).toEqual([true, undefined]);
  });
  it('shades a colour scale from the lowest number to the highest', () => {
    const doc = people();
    expect(tool(doc, 'conditional_format', { range: 'D4:D11', rule: 'scale', colors: ['#FFFFFF', '#000000'] }).ok).toBe(true);
    expect(look(doc, 'D6')).toEqual({ fill: '#FFFFFF' });
    expect(look(doc, 'D11')).toEqual({ fill: '#000000' });
    expect(look(doc, 'C4')).toBeNull();
    tool(doc, 'conditional_format', { action: 'remove', id: 'all' });
    tool(doc, 'conditional_format', { range: 'D4:D11', rule: 'scale' });
    expect(rulesOf(doc, first(doc))[0]!.scale).toHaveLength(3);
    expect([look(doc, 'D6')!.fill, look(doc, 'D11')!.fill]).toEqual(['#F8696B', '#63BE7B']);
    expect(look(doc, 'D5')!.fill).toBe('#FFEB84'); // 80 is the middle value
    expect(tool(doc, 'conditional_format', { range: 'D4:D11', rule: 'scale', colors: ['nope', 'red'] }).ok).toBe(false);
  });
  it('lets a later rule win, lists the rules with their ids, and removes one by id', () => {
    const doc = people(), id = first(doc);
    tool(doc, 'conditional_format', { range: 'D4:D11', rule: 'greater', value: 50, fill: '#111111', bold: true });
    tool(doc, 'conditional_format', { range: 'D4:D11', rule: 'greater', value: 100, fill: '#222222' });
    expect(look(doc, 'D4')).toEqual({ fill: '#222222', bold: true });
    expect(look(doc, 'D5')).toEqual({ fill: '#111111', bold: true });
    const list = tool(doc, 'conditional_format', { action: 'list' });
    expect(list.message).toContain('[r1] D4:D11 greater than 50 → fill #111111, bold');
    expect(list.message).toContain('[r2] D4:D11 greater than 100 → fill #222222');
    expect(sheetKit.outline(doc)).toContain('Conditional formatting, later rules win: [r1] D4:D11 greater than 50');
    hand(doc, () => { moveRule(doc, id, 'r2', 0); });
    expect(look(doc, 'D4')).toEqual({ fill: '#111111', bold: true });
    hand(doc, () => { updateRule(doc, id, 'r1', { range: 'D4:D11', kind: 'greater', value: 250, look: { fill: '#333333' } }); });
    expect(look(doc, 'D4')).toEqual({ fill: '#222222' });
    expect(tool(doc, 'conditional_format', { action: 'remove', id: 'r9' }).ok).toBe(false);
    expect(tool(doc, 'conditional_format', { action: 'remove' }).message).toContain('[r1]');
    expect(tool(doc, 'conditional_format', { action: 'remove', id: 'r2' }).ok).toBe(true);
    expect(rulesOf(doc, id).map(r => r.id)).toEqual(['r1']);
    const next = tool(doc, 'conditional_format', { range: 'A4:A11', rule: 'not_empty' });
    expect(next.message).toContain('soft red fill');
    expect(rulesOf(doc, id).map(r => r.id)).toEqual(['r1', 'r2']);
    expect(tool(doc, 'conditional_format', { action: 'remove', id: 'all' }).message).toContain('all 2');
    expect(tool(doc, 'conditional_format', { action: 'list' }).message).toContain('(none)');
  });
  it('keeps its ranges and formulas on the same cells when rows and columns are inserted or deleted', () => {
    const doc = people(), id = first(doc);
    tool(doc, 'conditional_format', { range: 'D4:D11', rule: 'less', value: 0, color: 'red' });
    tool(doc, 'conditional_format', { range: 'A4:D11', rule: 'formula', formula: '=$C4="Late"', fill: '#FFF3C4' });
    tool(doc, 'conditional_format', { range: 'B:B', rule: 'equal', value: 'West', bold: true });
    tool(doc, 'insert_rows_columns', { what: 'rows', at: 2, count: 2 });
    expect(rulesOf(doc, id).map(r => r.range)).toEqual(['D6:D13', 'A6:D13', 'B:B']);
    expect(rulesOf(doc, id)[1]!.formula).toBe('=$C6="Late"');
    expect(look(doc, 'D8')).toMatchObject({ color: expect.any(String) });
    expect(look(doc, 'A11')).toMatchObject({ fill: '#FFF3C4' });
    tool(doc, 'insert_rows_columns', { what: 'rows', at: 8 });
    expect(rulesOf(doc, id).map(r => r.range)).toEqual(['D6:D14', 'A6:D14', 'B:B']);
    tool(doc, 'insert_rows_columns', { what: 'columns', at: 'B' });
    expect(rulesOf(doc, id).map(r => r.range)).toEqual(['E6:E14', 'A6:E14', 'C:C']);
    expect(rulesOf(doc, id)[1]!.formula).toBe('=$D6="Late"');
    expect(look(doc, 'C14')).toMatchObject({ bold: true });
    tool(doc, 'delete_rows_columns', { what: 'rows', at: 12, count: 5 });
    expect(rulesOf(doc, id).map(r => r.range)).toEqual(['E6:E11', 'A6:E11', 'C:C']);
    tool(doc, 'delete_rows_columns', { what: 'columns', at: 'E' });
    expect(rulesOf(doc, id).map(r => r.range)).toEqual(['A6:D11', 'C:C']); // a rule whose cells are all gone goes too
    expect(rangeName(shiftRect(parseRange('B2:D9')!, 'row', 0, -4)!)).toBe('B1:D5');
    expect(shiftRect(parseRange('B2:D9')!, 'col', 1, -3)).toBeNull();
  });
  it('follows a renamed sheet, is copied with its sheet, and refuses rules it cannot read', () => {
    const doc = people(), id = first(doc);
    tool(doc, 'manage_sheets', { action: 'add', name: 'Limits' });
    tool(doc, 'set_cells', { sheet: 'Limits', start: 'A1', rows: [[100]] });
    tool(doc, 'conditional_format', { sheet: 'Sheet 1', range: 'D4:D11', rule: 'greater', value: '=Limits!$A$1', bold: true });
    expect(look(doc, 'D4')).toEqual({ bold: true });
    hand(doc, () => { renameSheet(doc, findSheet(doc, 'Limits')!, 'Caps'); });
    expect(rulesOf(doc, id)[0]!.value).toBe('=Caps!$A$1');
    expect(look(doc, 'D4')).toEqual({ bold: true });
    expect(rulesOf(doc, copySheet(doc, id))).toEqual(rulesOf(doc, id));
    expect(tool(doc, 'conditional_format', { rule: 'less', value: 0 }).message).toContain('range');
    expect(tool(doc, 'conditional_format', { range: 'D4:D11' }).message).toContain('rule');
    expect(tool(doc, 'conditional_format', { range: 'D4:D11', rule: 'less' }).message).toContain('value');
    expect(tool(doc, 'conditional_format', { range: 'D4:D11', rule: 'between', value: 1 }).message).toContain('value2');
    expect(tool(doc, 'conditional_format', { range: 'D4:D11', rule: 'less', value: 0, fill: 'not a colour' }).ok).toBe(false);
    expect(tool(doc, 'conditional_format', { range: 'D4:D11', rule: 'top', value: 'many' }).ok).toBe(false);
    expect(rulesOf(doc, id)).toHaveLength(1);
    hand(doc, () => { addRule(doc, id, { range: 'D4:D11', kind: 'less', value: 0 }); });
    expect(rulesOf(doc, id)[1]).toEqual({ id: 'r2', range: 'D4:D11', kind: 'less', value: 0, look: { fill: '#FDE2E2', color: '#B42318' } });
  });
});

describe('undo and templates', () => {
  it('takes back merged cells, frozen panes, a filter and rules with the rest of an agent run', () => {
    const doc = people(), id = first(doc);
    const undo = new Y.UndoManager([doc.getMap('book')], { trackedOrigins: new Set([RUN]), captureTimeout: 600_000 });
    tool(doc, 'merge_cells', { range: 'A1:D1' });
    tool(doc, 'freeze_panes', { rows: 3 });
    tool(doc, 'set_filter', { range: 'A3:D11', column: 'C', values: ['Done'] });
    tool(doc, 'conditional_format', { range: 'D4:D11', rule: 'less', value: 0, color: 'red' });
    tool(doc, 'insert_rows_columns', { what: 'rows', at: 1 });
    expect(undo.undoStack).toHaveLength(1);
    undo.undo();
    expect([merges(doc), freezeOf(doc, id), filterOf(doc, id), rulesOf(doc, id), hidden(doc)]).toEqual([[], { rows: 0, cols: 0 }, null, [], []]);
    undo.redo();
    expect(merges(doc)).toEqual(['A2:D2']);
    expect(freezeOf(doc, id)).toEqual({ rows: 4, cols: 0 });
    expect(rangeName(filterOf(doc, id)!.range)).toBe('A4:D12');
    expect(rulesOf(doc, id)[0]!.range).toBe('D5:D12');
  });
  it('undoes a hand edit of each kind as one step', () => {
    const doc = people(), id = first(doc);
    const undo = new Y.UndoManager([doc.getMap('book')], { trackedOrigins: new Set(['hand']), captureTimeout: 0 });
    hand(doc, () => { mergeCells(doc, id, parseRange('A1:D1')!); });
    hand(doc, () => { setFreeze(doc, id, 3, 0); });
    hand(doc, () => { setFilter(doc, id, { range: parseRange('A3:D11')!, cols: [{ c: 2, show: ['Done'] }] }); });
    hand(doc, () => { addRule(doc, id, { range: 'D4:D11', kind: 'top', value: 1, look: { bold: true } }); });
    hand(doc, () => { shiftLines(doc, id, 'row', 0, 1); });
    expect(undo.undoStack).toHaveLength(5);
    undo.undo();
    expect([merges(doc), freezeOf(doc, id).rows, rangeName(filterOf(doc, id)!.range), rulesOf(doc, id)[0]!.range]).toEqual([['A1:D1'], 3, 'A3:D11', 'D4:D11']);
    undo.undo(); undo.undo(); undo.undo(); undo.undo();
    expect([merges(doc), freezeOf(doc, id).rows, filterOf(doc, id), rulesOf(doc, id)]).toEqual([[], 0, null, []]);
  });
  it('has a template with a merged title, a frozen header and rules', () => {
    const built = fromTemplate(sheetKit, SHEET_TEMPLATES.find(t => t.id === 'sheet-project-tracker')!), id = sheetIds(built)[0]!;
    expect(mergesOf(built, id).map(rangeName)).toEqual(['A1:H1']);
    expect(freezeOf(built, id)).toEqual({ rows: 6, cols: 0 });
    expect(rulesOf(built, id).map(r => r.kind)).toEqual(['equal', 'less']);
    const looks = ruleLooks(built, id, calcFor(built))!;
    expect(looks(3, 6)).toEqual({ fill: '#DDEEE4', color: '#2D6A4F' });
    expect(looks(3, 17)).toBeNull();
    const text = sheetKit.outline(built);
    expect(text).toContain('Merged cells: A1:H1');
    expect(text).toContain('Rows 1 to 6 are frozen');
    expect(text).toContain('[r1] D7:D18 equal to "Done"');
  });
});

// The agent's tools on a real shared workbook, without a model: what they write, what they refuse, and what they say.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { applyTool, blank, fromTemplate } from '@telloffice/kernel/kit';
import { FErr, SHEET_TEMPLATES, calcFor, cellsOf, colWidth, display, extent, findSheet, getCell, parseCell, parseId, rowHeight, sheetIds, sheetKit, sheetName, toSerial, type Scalar } from '../src/index.ts';

const RUN = { run: 'test' };
const tool = (doc: Y.Doc, name: string, input: Record<string, unknown>) => applyTool(sheetKit.tools, doc, name, input, RUN);
const first = (doc: Y.Doc) => sheetIds(doc)[0]!;
function val(doc: Y.Doc, at: string, sheet?: string): Scalar | string {
  const id = findSheet(doc, sheet)!, p = parseCell(at)!, v = calcFor(doc).value(id, p.c, p.r);
  return v instanceof FErr ? v.code : v;
}
const cell = (doc: Y.Doc, at: string, sheet?: string) => { const p = parseCell(at)!; return getCell(doc, findSheet(doc, sheet)!, p.c, p.r); };
const shown = (doc: Y.Doc, at: string, sheet?: string) => { const p = parseCell(at)!, id = findSheet(doc, sheet)!; return display(calcFor(doc).value(id, p.c, p.r), getCell(doc, id, p.c, p.r)?.s?.format); };
function table(): Y.Doc {
  const doc = new Y.Doc();
  const r = tool(doc, 'set_cells', { start: 'A1', rows: [['Item', 'Qty', 'Price', 'Total'], ['Tea', 4, 2.5, '=B2*C2'], ['Coffee', 10, 3, '=B3*C3'], ['Milk', 6, 1.2, '=B4*C4'], ['Total', '=SUM(B2:B4)', null, '=SUM(D2:D4)']] });
  expect(r.ok).toBe(true);
  return doc;
}

describe('the kit', () => {
  it('starts a blank workbook with one sheet and has the tools the prompt talks about', () => {
    const doc = blank(sheetKit);
    expect(sheetIds(doc)).toHaveLength(1);
    expect(sheetName(doc, first(doc))).toBe('Sheet 1');
    expect(sheetKit.tools.map(t => t.name)).toEqual(expect.arrayContaining(['read_cells', 'set_cells', 'fill_formula', 'format_cells', 'clear_cells', 'insert_rows_columns', 'delete_rows_columns', 'sort_range', 'resize_columns_rows', 'manage_sheets', 'merge_cells', 'freeze_panes', 'set_filter', 'conditional_format']));
    expect(new Set(sheetKit.tools.map(t => t.name)).size).toBe(sheetKit.tools.length);
    for (const t of sheetKit.tools) expect(sheetKit.system.includes(t.name) || t.description.length > 40).toBe(true);
    expect(sheetKit.outline(doc)).toContain('"Sheet 1": empty');
  });
  it('refuses a tool it does not have and input of the wrong shape, with a message', () => {
    const doc = blank(sheetKit);
    expect(tool(doc, 'make_chart', {}).ok).toBe(false);
    const bad = tool(doc, 'set_cells', { start: 'A1', rows: 'Tea' });
    expect(bad.ok).toBe(false);
    expect(bad.message.length).toBeGreaterThan(10);
    expect(extent(doc, first(doc)).rows).toBe(0);
  });
});

describe('set_cells and read_cells', () => {
  it('writes a table as typed: numbers, text, formulas, percentages, money and dates', () => {
    const doc = table();
    expect(val(doc, 'D2')).toBe(10);
    expect(val(doc, 'D5')).toBe(47.2);
    expect(val(doc, 'B5')).toBe(20);
    expect(cell(doc, 'C5')).toBeUndefined();
    const r = tool(doc, 'set_cells', { start: 'F1', rows: [['25%', '$1,200', '2026-03-01', true, 'plain', 7]] });
    expect(r.changed).toEqual([`${first(doc)}!F1:K1`]);
    expect(cell(doc, 'F1')).toEqual({ v: 0.25, s: { format: { kind: 'percent', decimals: 0 } } });
    expect(shown(doc, 'G1')).toBe('$1,200');
    expect(val(doc, 'H1')).toBe(toSerial(2026, 3, 1));
    expect(shown(doc, 'H1')).toMatch(/2026/);
    expect(val(doc, 'I1')).toBe(true);
    expect(val(doc, 'K1')).toBe(7);
  });
  it('leaves a cell alone for null, empties it for "", and keeps its formatting', () => {
    const doc = table();
    tool(doc, 'format_cells', { range: 'A2:B2', bold: true });
    tool(doc, 'set_cells', { start: 'A2', rows: [[null, ''], ['Cocoa']] });
    expect(val(doc, 'A2')).toBe('Tea');
    expect(cell(doc, 'B2')).toEqual({ s: { bold: true } });
    expect(val(doc, 'A3')).toBe('Cocoa');
    tool(doc, 'set_cells', { start: 'A2', rows: [['Chai']] });
    expect(cell(doc, 'A2')).toEqual({ v: 'Chai', s: { bold: true } });
  });
  it('tells the model when a formula it wrote shows an error', () => {
    const doc = table();
    const r = tool(doc, 'set_cells', { start: 'F2', rows: [['=SUMM(B2:B4)'], ['=B2/0'], ['=B2+']] });
    expect(r.ok).toBe(true);
    expect(r.message).toContain('F2 shows #NAME?');
    expect(r.message).toContain('F3 shows #DIV/0!');
    expect(r.message).toContain('F4 shows #ERROR!');
  });
  it('refuses a start that is not a cell, a sheet that does not exist, and rows with nothing in them', () => {
    const doc = table();
    expect(tool(doc, 'set_cells', { start: 'top', rows: [[1]] }).message).toContain('like A1');
    const r = tool(doc, 'set_cells', { sheet: 'Costs', start: 'A1', rows: [[1]] });
    expect(r.ok).toBe(false);
    expect(r.message).toContain('"Sheet 1"');
    expect(tool(doc, 'set_cells', { start: 'A1', rows: [[null]] }).ok).toBe(false);
    expect(tool(doc, 'set_cells', { start: 'A1', rows: [[]] }).ok).toBe(false);
    expect(tool(doc, 'set_cells', { start: 'A1', rows: [] }).ok).toBe(false);
  });
  it('reads values and formulas back, changes nothing, and accepts a sheet inside the range', () => {
    const doc = table();
    const r = tool(doc, 'read_cells', { range: 'A1:D2' });
    expect(r.changed).toEqual([]);
    expect(r.message).toContain('A1: "Item" | B1: "Qty"');
    expect(r.message).toContain('D2: =B2*C2 → 10');
    expect(tool(doc, 'read_cells', { range: "'Sheet 1'!D5" }).message).toContain('D5: =SUM(D2:D4) → 47.2');
    expect(tool(doc, 'read_cells', {}).message).toContain('A5: "Total"');
    expect(tool(doc, 'read_cells', { range: 'X1:Z9' }).message).toContain('empty');
    expect(tool(doc, 'read_cells', { range: 'somewhere' }).ok).toBe(false);
  });
});

describe('fill_formula', () => {
  it('fills a column with the formula shifted row by row, keeping $ references', () => {
    const doc = table();
    tool(doc, 'set_cells', { start: 'G1', rows: [[0.2]] });
    const r = tool(doc, 'fill_formula', { range: 'E2:E4', formula: '=D2*(1+$G$1)' });
    expect(r.ok).toBe(true);
    expect(cell(doc, 'E4')!.f).toBe('=D4*(1+$G$1)');
    expect(val(doc, 'E3')).toBe(36);
  });
  it('refuses text that is not a formula, a formula that cannot be read, and a bad range', () => {
    const doc = table();
    expect(tool(doc, 'fill_formula', { range: 'E2:E4', formula: 'B2*C2' }).message).toContain('start with "="');
    expect(tool(doc, 'fill_formula', { range: 'E2:E4', formula: '=SUM(B2' }).ok).toBe(false);
    expect(tool(doc, 'fill_formula', { range: 'col E', formula: '=B2' }).message).toContain('B2:D10');
    expect(cell(doc, 'E2')).toBeUndefined();
  });
});

describe('format_cells', () => {
  it('sets looks and number formats without touching what the cells hold', () => {
    const doc = table();
    const r = tool(doc, 'format_cells', { range: 'A1:D1', bold: true, fill: '#1E3A8A', color: 'white', align: 'center', font: 'Georgia', size: 12 });
    expect(r.ok).toBe(true);
    expect(cell(doc, 'B1')).toMatchObject({ v: 'Qty', s: { bold: true, fill: '#1E3A8A', align: 'center', font: 'Georgia, serif', size: 12 } });
    tool(doc, 'format_cells', { range: 'C2:D5', number_format: 'currency', currency_symbol: '€' });
    expect(shown(doc, 'D5')).toBe('€47.20');
    tool(doc, 'format_cells', { range: 'D5', number_format: 'number', decimals: 0 });
    expect(shown(doc, 'D5')).toBe('47');
    tool(doc, 'format_cells', { range: 'D5', number_format: 'general' });
    expect(cell(doc, 'D5')).toEqual({ f: '=SUM(D2:D4)' });
    tool(doc, 'format_cells', { range: 'B2', number_format: 'percent', decimals: 1 });
    expect(shown(doc, 'B2')).toBe('400.0%');
  });
  it('turns formatting off again, clears it, and draws borders', () => {
    const doc = table();
    tool(doc, 'format_cells', { range: 'A1:D1', bold: true, italic: true, fill: 'yellow' });
    tool(doc, 'format_cells', { range: 'A1:D1', bold: false, fill: 'none' });
    expect(cell(doc, 'A1')!.s).toEqual({ italic: true });
    tool(doc, 'format_cells', { range: 'A1:D1', clear: true });
    expect(cell(doc, 'A1')).toEqual({ v: 'Item' });
    tool(doc, 'format_cells', { range: 'A1:B2', border: 'outer' });
    expect(cell(doc, 'A1')!.s!.border).toBe('tl');
    expect(cell(doc, 'B2')!.s!.border).toBe('br');
    tool(doc, 'format_cells', { range: 'A1:B2', border: 'none' });
    expect(cell(doc, 'A1')!.s).toBeUndefined();
  });
  it('formats a whole column, including cells that are still empty', () => {
    const doc = table();
    expect(tool(doc, 'format_cells', { range: 'C:C', number_format: 'currency' }).ok).toBe(true);
    expect(shown(doc, 'C3')).toBe('$3.00');
    expect(cell(doc, 'C60')).toEqual({ s: { format: { kind: 'currency', decimals: 2, symbol: '$' } } });
    expect(extent(doc, first(doc)).rows).toBe(5);
  });
  it('refuses a colour it does not know, a call that changes nothing, and a bad range', () => {
    const doc = table();
    expect(tool(doc, 'format_cells', { range: 'A1', color: 'sparkly' }).message).toContain('#RRGGBB');
    expect(tool(doc, 'format_cells', { range: 'A1' }).message).toContain('Nothing to change');
    expect(tool(doc, 'format_cells', { range: 'header', bold: true }).ok).toBe(false);
    expect(tool(doc, 'format_cells', { range: 'A1', align: 'justify' }).ok).toBe(false);
  });
});

describe('clear_cells', () => {
  it('empties cells and keeps formatting unless asked', () => {
    const doc = table();
    tool(doc, 'format_cells', { range: 'B2:B4', bold: true });
    expect(tool(doc, 'clear_cells', { range: 'B2:B3' }).message).toContain('Cleared 2 cells');
    expect(cell(doc, 'B2')).toEqual({ s: { bold: true } });
    expect(val(doc, 'B5')).toBe(6);
    tool(doc, 'clear_cells', { range: 'B4', what: 'formats' });
    expect(cell(doc, 'B4')).toEqual({ v: 6 });
    tool(doc, 'clear_cells', { range: 'B:B', what: 'all' });
    expect(cell(doc, 'B2')).toBeUndefined();
    expect(cell(doc, 'B1')).toBeUndefined();
    expect(tool(doc, 'clear_cells', { range: 'X1:Z5' }).changed).toEqual([]);
    expect(tool(doc, 'clear_cells', { range: 'everything' }).ok).toBe(false);
  });
});

describe('inserting and deleting rows and columns', () => {
  it('inserts rows and keeps every formula pointing at the same cells', () => {
    const doc = table();
    const r = tool(doc, 'insert_rows_columns', { what: 'rows', at: 3, count: 2 });
    expect(r.ok).toBe(true);
    expect(val(doc, 'A5')).toBe('Coffee');
    expect(cell(doc, 'D5')!.f).toBe('=B5*C5');
    expect(cell(doc, 'D7')!.f).toBe('=SUM(D2:D6)');
    expect(val(doc, 'D7')).toBe(47.2);
    expect(cell(doc, 'A3')).toBeUndefined();
  });
  it('inserts columns', () => {
    const doc = table();
    tool(doc, 'insert_rows_columns', { what: 'columns', at: 'B' });
    expect(val(doc, 'C1')).toBe('Qty');
    expect(cell(doc, 'E2')!.f).toBe('=C2*D2');
    expect(val(doc, 'E5')).toBe(47.2);
  });
  it('deletes rows: ranges shrink, and a formula that lost its cell shows #REF!', () => {
    const doc = table();
    tool(doc, 'set_cells', { start: 'F1', rows: [['=B3']] });
    const r = tool(doc, 'delete_rows_columns', { what: 'rows', at: 3 });
    expect(r.ok).toBe(true);
    expect(val(doc, 'A3')).toBe('Milk');
    expect(cell(doc, 'D4')!.f).toBe('=SUM(D2:D3)');
    expect(val(doc, 'D4')).toBe(17.2);
    expect(val(doc, 'F1')).toBe('#REF!');
  });
  it('deletes columns and moves custom widths with them', () => {
    const doc = table();
    tool(doc, 'resize_columns_rows', { columns: 'C', width: 180 });
    tool(doc, 'delete_rows_columns', { what: 'columns', at: 'A' });
    expect(val(doc, 'A1')).toBe('Qty');
    expect(cell(doc, 'C2')!.f).toBe('=A2*B2');
    expect(colWidth(doc, first(doc), 1)).toBe(180);
    expect(colWidth(doc, first(doc), 2)).toBe(100);
  });
  it('fixes formulas on other sheets too', () => {
    const doc = table();
    tool(doc, 'manage_sheets', { action: 'add', name: 'Summary' });
    tool(doc, 'set_cells', { sheet: 'Summary', start: 'A1', rows: [["='Sheet 1'!D5"]] });
    tool(doc, 'insert_rows_columns', { what: 'rows', at: 1 });
    expect(cell(doc, 'A1', 'Summary')!.f).toBe("='Sheet 1'!D6");
    expect(val(doc, 'A1', 'Summary')).toBe(47.2);
  });
  it('refuses a row given as a letter and a column given as a number', () => {
    const doc = table();
    expect(tool(doc, 'insert_rows_columns', { what: 'rows', at: 'C' }).message).toContain('row number');
    expect(tool(doc, 'delete_rows_columns', { what: 'columns', at: 3 }).message).toContain('column letter');
    expect(tool(doc, 'insert_rows_columns', { what: 'rows', at: 2, count: 0 }).ok).toBe(false);
    expect(val(doc, 'A2')).toBe('Tea');
  });
});

describe('sort_range', () => {
  it('sorts rows together, keeps a header on top, and keeps formulas pointing at their own row', () => {
    const doc = table();
    const r = tool(doc, 'sort_range', { range: 'A1:D4', by: 'B', descending: true });
    expect(r.ok).toBe(true);
    expect(r.message).toContain('header');
    expect([val(doc, 'A1'), val(doc, 'A2'), val(doc, 'A3'), val(doc, 'A4')]).toEqual(['Item', 'Coffee', 'Milk', 'Tea']);
    expect(cell(doc, 'D2')!.f).toBe('=B2*C2');
    expect(val(doc, 'D2')).toBe(30);
    expect(val(doc, 'D5')).toBe(47.2);
  });
  it('sorts text A to Z, numbers before text, blanks last, with a second column for ties', () => {
    const doc = new Y.Doc();
    tool(doc, 'set_cells', { start: 'A1', rows: [['pear', 2], ['Apple', 9], [null, 1], ['apple', 3], [10, 0], ['fig', 5]] });
    tool(doc, 'sort_range', { range: 'A1:B6', by: 'A', then_by: 'B', has_header: false });
    expect(['A1', 'A2', 'A3', 'A4', 'A5', 'A6'].map(a => val(doc, a))).toEqual([10, 'apple', 'Apple', 'fig', 'pear', null]);
    expect(val(doc, 'B2')).toBe(3);
    tool(doc, 'sort_range', { range: 'A1:B6', by: 'B', descending: true, has_header: false });
    expect(val(doc, 'A1')).toBe('Apple');
  });
  it('refuses a sort column outside the range, a column that is not a letter, and a single row', () => {
    const doc = table();
    expect(tool(doc, 'sort_range', { range: 'A1:C4', by: 'F' }).message).toContain('outside the range');
    expect(tool(doc, 'sort_range', { range: 'A1:C4', by: 'price' }).message).toContain('column letter');
    expect(tool(doc, 'sort_range', { range: 'A1:D2', by: 'A' }).message).toContain('at least two rows');
    expect(val(doc, 'A2')).toBe('Tea');
  });
});

describe('resize_columns_rows', () => {
  it('sets widths and heights and fits columns to their content', () => {
    const doc = table();
    tool(doc, 'set_cells', { start: 'A6', rows: [['A much longer label than the others in this column']] });
    expect(tool(doc, 'resize_columns_rows', { columns: 'B:C', width: 140, rows: '1', height: 32 }).ok).toBe(true);
    expect(colWidth(doc, first(doc), 1)).toBe(140);
    expect(colWidth(doc, first(doc), 2)).toBe(140);
    expect(rowHeight(doc, first(doc), 0)).toBe(32);
    tool(doc, 'resize_columns_rows', { columns: 'A', width: 'auto' });
    expect(colWidth(doc, first(doc), 0)).toBeGreaterThan(250);
  });
  it('refuses a call with nothing to size, or a size left out', () => {
    const doc = table();
    expect(tool(doc, 'resize_columns_rows', {}).ok).toBe(false);
    expect(tool(doc, 'resize_columns_rows', { columns: 'A:C' }).message).toContain('width');
    expect(tool(doc, 'resize_columns_rows', { rows: 'top', height: 30 }).ok).toBe(false);
    expect(tool(doc, 'resize_columns_rows', { columns: 'A', width: 5000 }).ok).toBe(false);
  });
});

describe('manage_sheets', () => {
  it('adds, renames, moves, copies and deletes sheets', () => {
    const doc = table();
    expect(tool(doc, 'manage_sheets', { action: 'add', name: 'Costs' }).ok).toBe(true);
    expect(sheetIds(doc).map(id => sheetName(doc, id))).toEqual(['Sheet 1', 'Costs']);
    tool(doc, 'manage_sheets', { action: 'move', sheet: 'Costs', position: 1 });
    expect(sheetName(doc, first(doc))).toBe('Costs');
    tool(doc, 'manage_sheets', { action: 'copy', sheet: 'Sheet 1', name: 'Backup' });
    expect(val(doc, 'D5', 'Backup')).toBe(47.2);
    expect(tool(doc, 'manage_sheets', { action: 'delete', sheet: 'Costs' }).ok).toBe(true);
    expect(sheetIds(doc).map(id => sheetName(doc, id))).toEqual(['Sheet 1', 'Backup']);
  });
  it('keeps formulas on other sheets working through a rename, and gives every sheet its own name', () => {
    const doc = table();
    tool(doc, 'manage_sheets', { action: 'add', name: 'Summary' });
    tool(doc, 'set_cells', { sheet: 'Summary', start: 'A1', rows: [["=SUM('Sheet 1'!D2:D4)"]] });
    tool(doc, 'manage_sheets', { action: 'rename', sheet: 'Sheet 1', name: 'Orders' });
    expect(cell(doc, 'A1', 'Summary')!.f).toBe('=SUM(Orders!D2:D4)');
    expect(val(doc, 'A1', 'Summary')).toBe(47.2);
    const again = tool(doc, 'manage_sheets', { action: 'add', name: 'orders' });
    expect(again.message).toContain('orders 2');
  });
  it('refuses to delete the last sheet, and says which sheets exist when one is not found', () => {
    const doc = table();
    expect(tool(doc, 'manage_sheets', { action: 'delete', sheet: 'Sheet 1' }).message).toContain('at least one sheet');
    expect(tool(doc, 'manage_sheets', { action: 'rename', sheet: 'Nope', name: 'X' }).message).toContain('"Sheet 1"');
    expect(tool(doc, 'manage_sheets', { action: 'rename', sheet: 'Sheet 1' }).message).toContain('name');
    expect(tool(doc, 'manage_sheets', { action: 'delete' }).ok).toBe(false);
    expect(tool(doc, 'manage_sheets', { action: 'hide', sheet: 'Sheet 1' }).ok).toBe(false);
  });
});

describe('what the model and the home screen see', () => {
  it('lists every sheet with its id, name, filled range and cells', () => {
    const doc = table();
    tool(doc, 'format_cells', { range: 'C2:C4', number_format: 'percent' });
    tool(doc, 'set_cells', { start: 'F1', rows: [['2026-03-01']] });
    const text = sheetKit.outline(doc);
    expect(text).toContain(`Sheet [${first(doc)}] "Sheet 1": filled range A1:F5`);
    expect(text).toContain('A2: "Tea" | B2: 4 | C2: 2.5 (shown as 250%) | D2: =B2*C2 → 10');
    expect(text).toMatch(/F1: .*2026.* \(date\)/);
  });
  it('cuts a long sheet short and says how to read the rest', () => {
    const doc = new Y.Doc();
    tool(doc, 'set_cells', { start: 'A1', rows: Array.from({ length: 300 }, (_, i) => [`Row ${i + 1}`, i]) });
    const text = sheetKit.outline(doc);
    expect(text).toContain('A80:');
    expect(text).not.toContain('A200:');
    expect(text).toContain('read_cells');
    expect(text.length).toBeLessThan(16_000);
  });
  it('makes a small preview and miniature', () => {
    const doc = table();
    tool(doc, 'format_cells', { range: 'A1:D1', bold: true, fill: '#1E3A8A' });
    expect(sheetKit.preview(doc)).toContain('Tea, 4, 2.5, 10');
    const t = sheetKit.thumb(doc) as { name: string; rows: unknown[][]; w: number[] };
    expect(t.name).toBe('Sheet 1');
    expect(t.rows[0]![0]).toEqual({ t: 'Item', b: 1, bg: '#1E3A8A' });
    expect(t.rows[1]![1]).toEqual({ t: '4', a: 'r' });
    expect(JSON.stringify(t).length).toBeLessThan(3000);
  });
  it('names changed cells so the editor can find them', () => {
    const doc = table();
    const r = tool(doc, 'format_cells', { range: 'B2:C3', bold: true });
    expect(parseId(r.changed[0]!)).toEqual({ sheet: first(doc), rect: { c0: 1, r0: 1, c1: 2, r1: 2 } });
    expect(parseId(first(doc))).toEqual({ sheet: first(doc), rect: null });
  });
});

describe('undo', () => {
  it('takes back everything one agent run did in a single step', () => {
    const doc = table();
    const before = JSON.stringify(cellsOf(doc, first(doc)).toJSON());
    const undo = new Y.UndoManager([doc.getMap('book')], { trackedOrigins: new Set([RUN]), captureTimeout: 600_000 });
    tool(doc, 'set_cells', { start: 'A7', rows: [['Tax', '=D5*0.2']] });
    tool(doc, 'format_cells', { range: 'A1:D1', bold: true, fill: 'blue' });
    tool(doc, 'insert_rows_columns', { what: 'rows', at: 2 });
    tool(doc, 'sort_range', { range: 'A1:D5', by: 'A' });
    tool(doc, 'resize_columns_rows', { columns: 'A', width: 200 });
    tool(doc, 'manage_sheets', { action: 'add', name: 'Extra' });
    expect(undo.undoStack).toHaveLength(1);
    undo.undo();
    expect(JSON.stringify(cellsOf(doc, first(doc)).toJSON())).toBe(before);
    expect(sheetIds(doc)).toHaveLength(1);
    expect(colWidth(doc, first(doc), 0)).toBe(100);
    undo.redo();
    expect(sheetIds(doc)).toHaveLength(2);
  });
});

describe('templates', () => {
  it('offers six, each with its own id and a category', () => {
    expect(SHEET_TEMPLATES).toHaveLength(6);
    expect(new Set(SHEET_TEMPLATES.map(t => t.id)).size).toBe(6);
    for (const t of SHEET_TEMPLATES) { expect(t.id).toMatch(/^sheet-/); expect(t.format).toBe('sheet'); expect(t.category).toBeTruthy(); expect(t.description.length).toBeGreaterThan(20); }
  });
  for (const t of SHEET_TEMPLATES) {
    it(`builds "${t.name}" with every step accepted and no cell showing an error`, () => {
      const doc = new Y.Doc();
      for (const [i, step] of t.steps.entries()) {
        const r = applyTool(sheetKit.tools, doc, step.tool, step.input, RUN);
        expect(r.ok, `step ${i + 1} (${step.tool}): ${r.message}`).toBe(true);
      }
      const built = fromTemplate(sheetKit, t), calc = calcFor(built);
      let formulas = 0;
      for (const id of sheetIds(built)) {
        expect(sheetName(built, id)).not.toBe('Sheet 1');
        cellsOf(built, id).forEach((d, k) => {
          const p = parseCell(k)!, v = calc.value(id, p.c, p.r);
          if (d.f) formulas++;
          expect(v instanceof FErr ? `${k}: ${d.f} → ${v.code}` : '', `${sheetName(built, id)}!${k}`).toBe('');
        });
      }
      expect(formulas).toBeGreaterThan(8);
      expect(JSON.stringify(sheetKit.thumb(built)).length).toBeLessThan(3200);
      expect(sheetKit.preview(built).length).toBeGreaterThan(40);
    });
  }
  it('works out the numbers a person would expect', () => {
    const budget = fromTemplate(sheetKit, SHEET_TEMPLATES.find(t => t.id === 'sheet-monthly-budget')!);
    expect(val(budget, 'B8')).toBe(4900);
    expect(val(budget, 'B20')).toBe(3340);
    expect(val(budget, 'B22')).toBe(1560);
    expect(shown(budget, 'B2')).toBe('Jan 2027');
    const invoice = fromTemplate(sheetKit, SHEET_TEMPLATES.find(t => t.id === 'sheet-invoice')!);
    expect(val(invoice, 'E18')).toBe(8810);
    expect(shown(invoice, 'E21')).toBe('£10,572.00');
    expect(shown(invoice, 'E4')).toBe('13 Feb 2027');
    const pipe = fromTemplate(sheetKit, SHEET_TEMPLATES.find(t => t.id === 'sheet-sales-pipeline')!);
    expect(val(pipe, 'F7', 'Pipeline')).toBe(0.75);
    expect(val(pipe, 'C4', 'Pipeline')).toBe(59500);
    const cash = fromTemplate(sheetKit, SHEET_TEMPLATES.find(t => t.id === 'sheet-cash-flow-forecast')!);
    expect(val(cash, 'C5')).toBe(val(cash, 'B20'));
    expect(shown(cash, 'M4')).toBe('Dec 2027');
    expect(val(cash, 'N8')).toBeGreaterThan(42000 * 12);
  });
});

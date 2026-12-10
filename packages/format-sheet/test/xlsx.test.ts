// Excel and CSV files: every template survives a trip out to .xlsx and back, the file itself is laid out the way
// Excel expects, and files that are not workbooks are refused in words a person can act on.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { applyTool, fromTemplate } from '@telloffice/kernel/kit';
import {
  FErr, SHEET_TEMPLATES, calcFor, cellsOf, colWidth, extent, filterOf, findSheet, freezeOf, getCell, hiddenRows, mergesOf, parseCell, rangeName, rowHeight, rulesOf, sheetIds, sheetKit, sheetName, type Scalar,
} from '../src/index.ts';
import { formatCode, fromCsv, fromXlsx, parseCsv, readFormatCode, sniffDelimiter, toXlsx } from '../src/xlsx.ts';

const RUN = { run: 'test' };
/** Runs one of the agent's tools and fails the test there and then if the tool refused. */
function tool(doc: Y.Doc, name: string, input: Record<string, unknown>) {
  const r = applyTool(sheetKit.tools, doc, name, input, RUN);
  if (!r.ok) throw new Error(`${name} refused: ${r.message}`);
  return r;
}
const blank = () => { const doc = new Y.Doc(); sheetKit.init(doc); return doc; };
const back = (doc: Y.Doc) => { const next = new Y.Doc(); fromXlsx(toXlsx(doc), next); return next; };
const val = (doc: Y.Doc, at: string, sheet?: string): Scalar | string => { const id = findSheet(doc, sheet)!, p = parseCell(at)!, v = calcFor(doc).value(id, p.c, p.r); return v instanceof FErr ? v.code : v; };
const cell = (doc: Y.Doc, at: string, sheet?: string) => { const p = parseCell(at)!; return getCell(doc, findSheet(doc, sheet)!, p.c, p.r); };
/** Everything a person would see: per sheet, each cell's formula or value, what it works out to, and its look. */
function picture(doc: Y.Doc) {
  const calc = calcFor(doc);
  return sheetIds(doc).map(id => {
    const cells: Record<string, unknown> = {};
    cellsOf(doc, id).forEach((d, k) => {
      const p = parseCell(k)!, v = calc.value(id, p.c, p.r);
      cells[k] = { f: d.f, v: v instanceof FErr ? v.code : typeof v === 'number' ? Math.round(v * 1e9) / 1e9 : v, s: d.s };
    });
    const e = extent(doc, id, true);
    return {
      name: sheetName(doc, id), cells: Object.fromEntries(Object.entries(cells).sort()),
      merges: mergesOf(doc, id).map(rangeName).sort(), freeze: freezeOf(doc, id), filter: filterOf(doc, id),
      hidden: [...hiddenRows(doc, id, calc)].sort((a, b) => a - b),
      rules: rulesOf(doc, id).map(({ id: _id, ...rule }) => rule),
      widths: Array.from({ length: e.cols }, (_, c) => Math.round(colWidth(doc, id, c))), heights: Array.from({ length: e.rows }, (_, r) => Math.round(rowHeight(doc, id, r))),
    };
  });
}
const parts = (bytes: Uint8Array) => Object.fromEntries(Object.entries(unzipSync(bytes)).map(([k, v]) => [k, strFromU8(v)]));

describe('Excel files', () => {
  for (const t of SHEET_TEMPLATES) {
    it(`brings the "${t.name}" template back as it left`, () => {
      const doc = fromTemplate(sheetKit, t);
      expect(picture(back(doc))).toEqual(picture(doc));
    });
  }

  it('carries values, formulas, formats, sizes, merged cells, frozen panes, the filter and rules', () => {
    const doc = blank();
    const main = sheetName(doc, sheetIds(doc)[0]!);
    tool(doc, 'set_cells', { start: 'A1', rows: [['Item', 'Qty', 'Price', 'Total', 'Due', 'Share'], ['Pens & <ink>', 300, 1.2, '=B2*C2', '2026-03-01', 0.25], ['Bags "L"', 40, 28, '=B3*C3', '2026-04-15', 0.75], ['Total', null, null, '=SUM(D2:D3)', null, null]] });
    tool(doc, 'format_cells', { range: 'A1:F1', bold: true, fill: '#EFE9DC', align: 'center', border: 'bottom' });
    tool(doc, 'format_cells', { range: 'C2:D4', number_format: 'currency', currency_symbol: '€', decimals: 2 });
    tool(doc, 'format_cells', { range: 'F2:F3', number_format: 'percent', decimals: 1 });
    tool(doc, 'format_cells', { range: 'A2:A3', italic: true, color: '#B42318', font: 'Georgia', size: 12, wrap: true });
    tool(doc, 'resize_columns_rows', { columns: 'A', width: 180, rows: '1', height: 36 });
    tool(doc, 'insert_rows_columns', { what: 'rows', at: 1 });
    tool(doc, 'set_cells', { start: 'A1', rows: [['Orders']] });
    tool(doc, 'merge_cells', { range: 'A1:F1', align: 'center' });
    tool(doc, 'freeze_panes', { rows: 2, columns: 1 });
    tool(doc, 'set_filter', { range: 'A2:F5' });
    tool(doc, 'set_filter', { column: 'B', condition: 'greater', value: 100 });
    tool(doc, 'conditional_format', { range: 'D3:D4', rule: 'greater', value: 500, fill: '#DCFCE7', color: '#166534', bold: true });
    tool(doc, 'conditional_format', { range: 'B3:B4', rule: 'scale' });
    tool(doc, 'manage_sheets', { action: 'add', name: "Q1 summary" });
    tool(doc, 'set_cells', { sheet: "Q1 summary", start: 'A1', rows: [['Order value', `='${main}'!D5`], [true, '=IF(B1>1000,"big","small")']] });

    const next = back(doc);
    expect(picture(next)).toEqual(picture(doc));
    expect(val(next, 'D5')).toBe(1480);
    expect(val(next, 'B1', "Q1 summary")).toBe(1480);
    expect(val(next, 'B2', "Q1 summary")).toBe('big');
    expect(cell(next, 'A3')?.v).toBe('Pens & <ink>');
    expect(cell(next, 'C3')?.s?.format).toEqual({ kind: 'currency', symbol: '€', decimals: 2 });
    expect([...hiddenRows(next, sheetIds(next)[0]!, calcFor(next))]).toEqual([3, 4]); // Bags (40) and the Total row, which has no quantity
    expect(rulesOf(next, sheetIds(next)[0]!).map(r => r.kind)).toEqual(['greater', 'scale']);
    // A formula still follows its cells after the trip.
    tool(next, 'set_cells', { start: 'B3', rows: [[500]] });
    expect(val(next, 'B1', "Q1 summary")).toBe(1720);
  });

  it('writes the parts Excel looks for, with saved results beside each formula', () => {
    const doc = blank();
    tool(doc, 'set_cells', { start: 'A1', rows: [['a', 2, '=B1*2', '=1/0', '=XLOOKUP("a",A1:A1,B1:B1)']] });
    tool(doc, 'manage_sheets', { action: 'rename', sheet: sheetName(doc, sheetIds(doc)[0]!), name: 'Plan 2026 Q1 (draft) with a name too long for Excel' });
    const p = parts(toXlsx(doc));
    expect(Object.keys(p).sort()).toEqual(['[Content_Types].xml', '_rels/.rels', 'xl/_rels/workbook.xml.rels', 'xl/sharedStrings.xml', 'xl/styles.xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml']);
    const sheet = p['xl/worksheets/sheet1.xml']!;
    expect(sheet).toContain('<c r="C1"><f>B1*2</f><v>4</v></c>');
    expect(sheet).toContain('<c r="D1" t="e"><f>1/0</f><v>#DIV/0!</v></c>');
    expect(sheet).toContain('<f>_xlfn.XLOOKUP("a",A1:A1,B1:B1)</f>');
    expect(sheet).toContain('<c r="A1" t="s"><v>0</v></c>');
    const name = /<sheet name="([^"]+)"/.exec(p['xl/workbook.xml']!)![1]!;
    expect(name.length).toBeLessThanOrEqual(31);
    expect(name).not.toMatch(/[[\]:*?/\\]/);
    for (const xml of Object.values(p)) expect(xml.startsWith('<?xml')).toBe(true);
  });

  it('reads a workbook another program wrote', () => {
    const sheet = `<?xml version="1.0"?><x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:sheetViews><x:sheetView workbookViewId="0"><x:pane ySplit="1" topLeftCell="A2" state="frozen"/></x:sheetView></x:sheetViews><x:cols><x:col min="1" max="1" width="30" customWidth="1"/></x:cols><x:sheetData>`
      + `<x:row r="1"><x:c r="A1" t="s" s="1"><x:v>0</x:v></x:c><x:c r="B1" t="inlineStr"><x:is><x:t>Amount</x:t></x:is></x:c><x:c r="C1" t="s"><x:v>1</x:v></x:c></x:row>`
      + `<x:row r="2"><x:c r="A2" t="str"><x:v>Rent &amp; rates</x:v></x:c><x:c r="B2" s="2"><x:v>1200.5</x:v></x:c><x:c r="C2" s="3"><x:v>46082</x:v></x:c></x:row>`
      + `<x:row r="3"><x:c r="A3" t="b"><x:v>1</x:v></x:c><x:c r="B3"><x:f t="shared" ref="B3:B4" si="0">B2*2</x:f><x:v>2401</x:v></x:c><x:c r="C3"><x:f>WEBSERVICE("http://example.com")</x:f><x:v>7</x:v></x:c></x:row>`
      + `<x:row r="4"><x:c r="B4"><x:f t="shared" si="0"/><x:v>4802</x:v></x:c><x:c r="C4"><x:f>_xlfn.IFS(B4&gt;1,"yes")</x:f><x:v>yes</x:v></x:c></x:row>`
      + `</x:sheetData><x:mergeCells count="1"><x:mergeCell ref="A5:C5"/></x:mergeCells></x:worksheet>`;
    const styles = `<?xml version="1.0"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="[$£-809]#,##0.00"/></numFmts>`
      + `<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color theme="4"/><name val="Calibri"/></font></fonts>`
      + `<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF2CC"/></patternFill></fill></fills>`
      + `<borders count="1"><border><left/><right/><top/><bottom/></border></borders><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0"/></cellXfs></styleSheet>`;
    const file = zipSync({
      '[Content_Types].xml': strToU8('<Types/>'),
      '_rels/.rels': strToU8('<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="/xl/workbook.xml"/></Relationships>'),
      'xl/workbook.xml': strToU8('<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Costs" sheetId="1" r:id="rId7"/></sheets></workbook>'),
      'xl/_rels/workbook.xml.rels': strToU8('<Relationships><Relationship Id="rId7" Type="http://x/worksheet" Target="worksheets/data.xml"/><Relationship Id="rId8" Type="http://x/styles" Target="styles.xml"/><Relationship Id="rId9" Type="http://x/sharedStrings" Target="strings.xml"/></Relationships>'),
      'xl/worksheets/data.xml': strToU8(sheet), 'xl/styles.xml': strToU8(styles),
      'xl/strings.xml': strToU8('<sst><si><t>Item</t></si><si><r><t>Due</t></r><r><t xml:space="preserve"> date</t></r><rPh><t>ignored</t></rPh></si></sst>'),
      'xl/media/image1.png': new Uint8Array([1, 2, 3]),
    });
    const doc = new Y.Doc();
    fromXlsx(file, doc);
    const id = sheetIds(doc)[0]!;
    expect(sheetName(doc, id)).toBe('Costs');
    expect(cell(doc, 'A1')).toEqual({ v: 'Item', s: { bold: true, color: '#4472C4', fill: '#FFF2CC' } });
    expect(cell(doc, 'B1')?.v).toBe('Amount');
    expect(cell(doc, 'C1')?.v).toBe('Due date');
    expect(cell(doc, 'A2')?.v).toBe('Rent & rates');
    expect(cell(doc, 'B2')).toEqual({ v: 1200.5, s: { format: { kind: 'currency', symbol: '£', decimals: 2 } } });
    expect(cell(doc, 'C2')?.s?.format?.kind).toBe('date');
    expect(cell(doc, 'A3')?.v).toBe(true);
    expect(cell(doc, 'B3')?.f).toBe('=B2*2');
    expect(cell(doc, 'B4')?.f).toBe('=B3*2');
    expect(val(doc, 'B4')).toBe(4802);
    // A function TellOffice does not have keeps the number the file had saved; one it has under another spelling works.
    expect(cell(doc, 'C3')).toEqual({ v: 7 });
    expect(val(doc, 'C4')).toBe('yes');
    expect(freezeOf(doc, id)).toEqual({ rows: 1, cols: 0 });
    expect(mergesOf(doc, id).map(rangeName)).toEqual(['A5:C5']);
    expect(Math.round(colWidth(doc, id, 0))).toBe(210);
  });

  it('refuses what is not a workbook, in words a person can act on', () => {
    const read = (bytes: Uint8Array) => { try { fromXlsx(bytes, new Y.Doc()); return 'opened'; } catch (e) { return (e as Error).message; } };
    expect(read(strToU8('Item,Qty\nPens,3'))).toMatch(/not an Excel workbook/);
    expect(read(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0]))).toMatch(/older Excel file|password/);
    expect(read(new Uint8Array([0x50, 0x4b, 3, 4, 9, 9, 9, 9, 9, 9]))).toMatch(/damaged/);
    expect(read(zipSync({ 'word/document.xml': strToU8('<w:document/>') }))).toMatch(/Word document/);
    expect(read(zipSync({ 'notes.xml': strToU8('<a/>') }))).toMatch(/no workbook inside/);
  });

  it('turns number formats into Excel codes and back', () => {
    for (const f of [{ kind: 'number', decimals: 0, thousands: true }, { kind: 'number', decimals: 3, thousands: false }, { kind: 'currency', symbol: '$', decimals: 2 }, { kind: 'currency', symbol: '₹', decimals: 0 }, { kind: 'percent', decimals: 1 }, { kind: 'date', pattern: 'd mmm yyyy' }, { kind: 'text' }] as const)
      expect(readFormatCode(formatCode(f)!)).toEqual(f);
    expect(formatCode(undefined)).toBeNull();
    expect(readFormatCode('General')).toBeUndefined();
    expect(readFormatCode('_("$"* #,##0.00_);_("$"* \\(#,##0.00\\);_("$"* "-"??_);_(@_)')).toEqual({ kind: 'currency', symbol: '$', decimals: 2 });
    expect(readFormatCode('[$-409]mmmm d, yyyy;@')).toEqual({ kind: 'date', pattern: 'mmmm d, yyyy' });
    expect(readFormatCode('0.00E+00')).toBeUndefined();
  });
});

describe('CSV files', () => {
  const open = (text: string | Uint8Array) => { const doc = new Y.Doc(); fromCsv(typeof text === 'string' ? strToU8(text) : text, doc); return doc; };

  it('types each field the way typing it into a cell would', () => {
    const doc = open('﻿Item,Qty,Price,Code,Note\r\n"Pens, blue",300,$1.20,00123,"said ""hi""\nthere"\r\nBags,40,28,12345678901234567890,=B2+B3\r\n\r\n');
    expect(sheetIds(doc)).toHaveLength(1);
    expect(cell(doc, 'A2')?.v).toBe('Pens, blue');
    expect(cell(doc, 'B2')?.v).toBe(300);
    expect(cell(doc, 'C2')?.v).toBe(1.2);
    expect(cell(doc, 'C2')?.s?.format?.kind).toBe('currency');
    expect(cell(doc, 'D2')?.v).toBe('00123');
    expect(cell(doc, 'D3')?.v).toBe('12345678901234567890');
    expect(cell(doc, 'E2')?.v).toBe('said "hi"\nthere');
    expect(val(doc, 'E3')).toBe(340);
    expect(cell(doc, 'A1')?.s?.bold).toBe(true);
    expect(extent(doc, sheetIds(doc)[0]!).rows).toBe(3);
  });

  it('finds the separator, and reads a comma as the decimal mark where semicolons separate', () => {
    expect(sniffDelimiter('a,b,c\n1,2,3')).toBe(',');
    expect(sniffDelimiter('a;b;c\n1,5;2;3')).toBe(';');
    expect(sniffDelimiter('a\tb\n"x, y"\t2')).toBe('\t');
    expect(parseCsv('a;"b;c";d\n1;;', ';')).toEqual([['a', 'b;c', 'd'], ['1', '', '']]);
    const doc = open('Posten;Betrag\nMiete;1.200,50\nStrom;80,25');
    expect(cell(doc, 'B2')?.v).toBe(1200.5);
    expect(cell(doc, 'B3')?.v).toBe(80.25);
  });

  it('reads older encodings and refuses what is not text', () => {
    expect(cell(open(new Uint8Array([0x43, 0x61, 0x66, 0xe9, 0x2c, 0x31])), 'A1')?.v).toBe('Café');
    const wide = new Uint8Array([0xff, 0xfe, ...[...'a,b'].flatMap(ch => [ch.charCodeAt(0), 0])]);
    expect(cell(open(wide), 'B1')?.v).toBe('b');
    expect(() => open(new Uint8Array(200))).toThrow(/not text/);
  });
});

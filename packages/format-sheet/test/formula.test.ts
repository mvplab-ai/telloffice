// The formula engine on its own: no workbook, just a grid of cells held in a plain object.
import { describe, expect, it } from 'vitest';
import { Calc, FErr, adjustFormula, cellKey, display, parseCell, parseInput, renameSheetRefs, shiftFormula, toSerial, type Prim, type Scalar } from '../src/model.ts';

type Cells = Record<string, Prim>;
/** A calculator over named sheets of "A1": value-or-formula. */
function calcOver(sheets: Record<string, Cells>, now = new Date(2026, 11, 9, 10, 30).getTime()): Calc {
  const raw = (s: string, c: number, r: number) => {
    const v = sheets[s]?.[cellKey(c, r)];
    return v === undefined ? undefined : typeof v === 'string' && v.startsWith('=') ? { f: v } : { v };
  };
  return new Calc({
    sheetId: n => Object.keys(sheets).find(k => k.toLowerCase() === n.toLowerCase()) ?? null,
    raw,
    extent: s => { let rows = 0, cols = 0; for (const k of Object.keys(sheets[s] ?? {})) { const p = parseCell(k)!; rows = Math.max(rows, p.r + 1); cols = Math.max(cols, p.c + 1); } return { rows, cols }; },
  }, now);
}
const DATA: Cells = {
  A1: 'Item', B1: 'Qty', C1: 'Price', D1: 'Region',
  A2: 'Tea', B2: 4, C2: 2.5, D2: 'North',
  A3: 'Coffee', B3: 10, C3: 3, D3: 'South',
  A4: 'Milk', B4: 6, C4: 1.2, D4: 'North',
  A5: 'Sugar', B5: 1, C5: 0.8, D5: 'East',
};
const ev = (f: string, cells: Cells = DATA, others: Record<string, Cells> = {}): Scalar => calcOver({ S: cells, ...others }).run(f, 'S', 25, 99);
const code = (v: Scalar) => (v instanceof FErr ? v.code : v);

describe('arithmetic and operators', () => {
  it('follows the usual order of operations', () => {
    expect(ev('=1+2*3')).toBe(7);
    expect(ev('=(1+2)*3')).toBe(9);
    expect(ev('=2^3^2')).toBe(64);
    expect(ev('=-2^2')).toBe(4);
    expect(ev('=10-4-3')).toBe(3);
    expect(ev('=50%*200')).toBe(100);
    expect(ev('=1.5e2+.5')).toBe(150.5);
  });
  it('joins text and compares values', () => {
    expect(ev('="a"&"b"&1')).toBe('ab1');
    expect(ev('="say ""hi"""')).toBe('say "hi"');
    expect(ev('=3>2')).toBe(true);
    expect(ev('="apple"="APPLE"')).toBe(true);
    expect(ev('=1<>1')).toBe(false);
    expect(ev('=2<="a"')).toBe(true);
    expect(ev('=TRUE')).toBe(true);
  });
  it('treats text that looks like a number as one, and empty cells as zero', () => {
    expect(ev('="3"+4')).toBe(7);
    expect(ev('=Z50+1')).toBe(1);
    expect(ev('=B2*C2')).toBe(10);
  });
  it('reports the standard errors', () => {
    expect(code(ev('=1/0'))).toBe('#DIV/0!');
    expect(code(ev('=NOSUCH(1)'))).toBe('#NAME?');
    expect(code(ev('=banana'))).toBe('#NAME?');
    expect(code(ev('="x"+1'))).toBe('#VALUE!');
    expect(code(ev('=Missing!A1'))).toBe('#REF!');
    expect(code(ev('=VLOOKUP("Nope",A2:C5,2,FALSE)'))).toBe('#N/A');
    expect(code(ev('=1+'))).toBe('#ERROR!');
    expect(code(ev('=SUM(1,2'))).toBe('#ERROR!');
    expect(code(ev('=#REF!+1'))).toBe('#REF!');
    expect(code(ev('=SQRT(-1)'))).toBe('#NUM!');
  });
  it('catches formulas that depend on themselves', () => {
    const c = calcOver({ S: { A1: '=B1+1', B1: '=A1+1', C1: '=C1', D1: '=A1' } });
    expect(code(c.value('S', 0, 0))).toBe('#CYCLE!');
    expect(code(c.value('S', 2, 0))).toBe('#CYCLE!');
    expect(code(c.value('S', 3, 0))).toBe('#CYCLE!');
  });
  it('follows chains of formulas and remembers results', () => {
    const cells: Cells = { A1: 1 };
    for (let r = 2; r <= 400; r++) cells[`A${r}`] = `=A${r - 1}+1`;
    expect(calcOver({ S: cells }).value('S', 0, 399)).toBe(400);
  });
});

describe('references', () => {
  it('reads ranges, whole columns, whole rows and other sheets', () => {
    expect(ev('=SUM(B2:B5)')).toBe(21);
    expect(ev('=SUM(B:B)')).toBe(21);
    expect(ev('=SUM(2:2)')).toBe(6.5);
    expect(ev('=SUM($B$2:B$5)')).toBe(21);
    expect(ev('=SUM(B5:B2)')).toBe(21);
    expect(ev('=Other!A1*2', DATA, { Other: { A1: 21 } })).toBe(42);
    expect(ev("='Q1 plan'!A1+SUM('Q1 plan'!A:A)", DATA, { 'Q1 plan': { A1: 5, A2: 6 } })).toBe(16);
    expect(ev('=other!a1', DATA, { Other: { A1: 3 } })).toBe(3);
  });
  it('moves relative references when a formula is copied, and keeps $ parts', () => {
    expect(shiftFormula('=B2*C2', 0, 1)).toBe('=B3*C3');
    expect(shiftFormula('=B2*$F$1+$A2+B$1', 2, 3)).toBe('=D5*$F$1+$A5+D$1');
    expect(shiftFormula('=SUM(A1:B2)&"A1"', 1, 1)).toBe('=SUM(B2:C3)&"A1"');
    expect(shiftFormula('=A1', -1, 0)).toBe('=#REF!');
    expect(shiftFormula('=SUM(A:A)+SUM(2:3)', 1, 1)).toBe('=SUM(B:B)+SUM(3:4)');
    expect(shiftFormula("=Costs!B2+'My sheet'!C3", 0, 2)).toBe("=Costs!B4+'My sheet'!C5");
    expect(shiftFormula('=LOG10(A1)', 0, 1)).toBe('=LOG10(A2)');
  });
  it('rewrites references when rows are inserted or deleted', () => {
    expect(adjustFormula('=SUM(B2:B9)', 'S', 'S', 'row', 4, 2)).toBe('=SUM(B2:B11)');
    expect(adjustFormula('=B5+B1', 'S', 'S', 'row', 2, 1)).toBe('=B6+B1');
    expect(adjustFormula('=$B$5', 'S', 'S', 'row', 0, 3)).toBe('=$B$8');
    expect(adjustFormula('=SUM(B2:B9)', 'S', 'S', 'row', 3, -2)).toBe('=SUM(B2:B7)');
    expect(adjustFormula('=B4', 'S', 'S', 'row', 3, -1)).toBe('=#REF!');
    expect(adjustFormula('=SUM(B2:B4)', 'S', 'S', 'row', 1, -3)).toBe('=SUM(#REF!)');
    expect(adjustFormula('=SUM(B2:B9)', 'S', 'S', 'row', 0, -3)).toBe('=SUM(B1:B6)');
    expect(adjustFormula('=SUM(B2:B9)', 'S', 'S', 'row', 6, -10)).toBe('=SUM(B2:B6)');
    expect(adjustFormula('=SUM(B:B)', 'S', 'S', 'row', 2, 4)).toBe('=SUM(B:B)');
  });
  it('rewrites references when columns are inserted or deleted', () => {
    expect(adjustFormula('=C1+A1', 'S', 'S', 'col', 1, 1)).toBe('=D1+A1');
    expect(adjustFormula('=SUM(A1:D1)', 'S', 'S', 'col', 1, -2)).toBe('=SUM(A1:B1)');
    expect(adjustFormula('=SUM(B:D)', 'S', 'S', 'col', 0, 1)).toBe('=SUM(C:E)');
    expect(adjustFormula('=C1', 'S', 'S', 'col', 2, -1)).toBe('=#REF!');
  });
  it('only touches references to the sheet that changed', () => {
    expect(adjustFormula('=A5+Other!A5', 'S', 'Other', 'row', 0, 1)).toBe('=A5+Other!A6');
    expect(adjustFormula('=A5+Other!A5', 'S', 'S', 'row', 0, 1)).toBe('=A6+Other!A5');
  });
  it('follows a sheet that is renamed', () => {
    expect(renameSheetRefs('=SUM(Costs!B2:B9)+A1', 'costs', 'Spend 2027')).toBe("=SUM('Spend 2027'!B2:B9)+A1");
    expect(renameSheetRefs("='Old one'!A1", 'Old one', 'New')).toBe('=New!A1');
    expect(renameSheetRefs('=Keep!A1', 'Costs', 'X')).toBe('=Keep!A1');
  });
});

describe('functions', () => {
  it('adds up and counts', () => {
    expect(ev('=SUM(B2:B5, 10, "5")')).toBe(36);
    expect(ev('=AVERAGE(B2:B5)')).toBe(5.25);
    expect(ev('=MIN(B2:B5)')).toBe(1);
    expect(ev('=MAX(B2:B5, 99)')).toBe(99);
    expect(ev('=COUNT(A1:D5)')).toBe(8);
    expect(ev('=COUNTA(A1:D5)')).toBe(20);
    expect(ev('=COUNTBLANK(A1:E5)')).toBe(5);
    expect(ev('=MEDIAN(B2:B5)')).toBe(5);
    expect(ev('=PRODUCT(B2:B3)')).toBe(40);
    expect(ev('=SUM(A1:A5)')).toBe(0);
    expect(code(ev('=AVERAGE(A1:A5)'))).toBe('#DIV/0!');
  });
  it('rounds', () => {
    expect(ev('=ROUND(2.345, 2)')).toBe(2.35);
    expect(ev('=ROUND(1.005, 2)')).toBe(1.01);
    expect(ev('=ROUND(-2.5, 0)')).toBe(-3);
    expect(ev('=ROUND(1234, -2)')).toBe(1200);
    expect(ev('=ROUNDUP(2.301, 1)')).toBe(2.4);
    expect(ev('=ROUNDDOWN(2.39, 1)')).toBe(2.3);
    expect(ev('=INT(-2.5)')).toBe(-3);
    expect(ev('=ABS(-4)+SQRT(16)+POWER(2,3)+MOD(10,3)+MOD(-1,3)')).toBe(19);
  });
  it('decides', () => {
    expect(ev('=IF(B2>3,"big","small")')).toBe('big');
    expect(ev('=IF(B2>30,"big")')).toBe(false);
    expect(ev('=IF(TRUE,1,1/0)')).toBe(1);
    expect(ev('=IFS(B2>5,"a",B2>3,"b",TRUE,"c")')).toBe('b');
    expect(ev('=AND(B2>1,B3>1)')).toBe(true);
    expect(ev('=OR(B2>100,B3>100)')).toBe(false);
    expect(ev('=NOT(TRUE)')).toBe(false);
    expect(ev('=IFERROR(1/0,"none")')).toBe('none');
    expect(ev('=IFERROR(VLOOKUP("x",A2:B5,2,FALSE),0)')).toBe(0);
    expect(ev('=IFERROR(5,"none")')).toBe(5);
    expect(ev('=ISBLANK(Z9)')).toBe(true);
    expect(ev('=ISNUMBER(B2)')).toBe(true);
    expect(ev('=ISTEXT(A2)')).toBe(true);
    expect(ev('=ISTEXT(B2)')).toBe(false);
  });
  it('adds up and counts by condition', () => {
    expect(ev('=SUMIF(D2:D5,"North",B2:B5)')).toBe(10);
    expect(ev('=SUMIF(B2:B5,">4")')).toBe(16);
    expect(ev('=SUMIFS(B2:B5,D2:D5,"North",C2:C5,">2")')).toBe(4);
    expect(ev('=COUNTIF(D2:D5,"north")')).toBe(2);
    expect(ev('=COUNTIF(D2:D5,"<>North")')).toBe(2);
    expect(ev('=COUNTIF(A2:A5,"*e*")')).toBe(2);
    expect(ev('=COUNTIF(B2:B5,">="&6)')).toBe(2);
    expect(ev('=COUNTIFS(D2:D5,"North",B2:B5,">5")')).toBe(1);
    expect(ev('=AVERAGEIF(D2:D5,"North",B2:B5)')).toBe(5);
  });
  it('looks things up', () => {
    expect(ev('=VLOOKUP("Milk",A2:C5,3,FALSE)')).toBe(1.2);
    expect(ev('=VLOOKUP("milk",A:C,2,0)')).toBe(6);
    expect(ev('=VLOOKUP(7,B8:C10,2)', { B8: 0, C8: 'low', B9: 5, C9: 'mid', B10: 10, C10: 'high' })).toBe('mid');
    expect(ev('=HLOOKUP("Price",A1:D5,3,FALSE)')).toBe(3);
    expect(ev('=XLOOKUP("Coffee",A2:A5,C2:C5)')).toBe(3);
    expect(ev('=XLOOKUP("Nope",A2:A5,C2:C5,"missing")')).toBe('missing');
  });
  it('uses the match mode and the search mode of XLOOKUP', () => {
    const dup = { A1: 'Tea', B1: 1, A2: 'Milk', B2: 2, A3: 'Tea', B3: 3, A4: 'T*', B4: 4 };
    expect(ev('=XLOOKUP("Tea",A1:A3,B1:B3)', dup)).toBe(1);
    expect(ev('=XLOOKUP("Tea",A1:A3,B1:B3,,0,1)', dup)).toBe(1);
    expect(ev('=XLOOKUP("Tea",A1:A3,B1:B3,,0,-1)', dup)).toBe(3); // last to first
    expect(ev('=XLOOKUP("T*",A1:A4,B1:B4)', dup)).toBe(4); // match mode 0: the * is plain text
    expect(ev('=XLOOKUP("M*",A1:A4,B1:B4,,2)', dup)).toBe(2); // match mode 2: the * is a wildcard
    const sorted = { A1: 1, B1: 'a', A2: 5, B2: 'b', A3: 9, B3: 'c' };
    expect(ev('=XLOOKUP(6,A1:A3,B1:B3,,-1)', sorted)).toBe('b');
    expect(ev('=XLOOKUP(6,A1:A3,B1:B3,,1)', sorted)).toBe('c');
    expect(ev('=XLOOKUP(6,A1:A3,B1:B3,,-1,2)', sorted)).toBe('b'); // binary search over sorted keys
    expect(code(ev('=XLOOKUP("Tea",A1:A3,B1:B3,,0,3)', dup))).toBe('#VALUE!');
    expect(code(ev('=XLOOKUP("Tea",A1:A3,B1:B3,,5)', dup))).toBe('#VALUE!');
  });
  it('looks things up by position', () => {
    expect(ev('=INDEX(A2:C5,2,1)')).toBe('Coffee');
    expect(ev('=MATCH("Milk",A2:A5,0)')).toBe(3);
    expect(ev('=INDEX(C2:C5,MATCH("Sugar",A2:A5,0))')).toBe(0.8);
    expect(code(ev('=INDEX(A2:C5,9,1)'))).toBe('#REF!');
  });
  it('works with text', () => {
    expect(ev('=CONCAT(A2," ",A3)')).toBe('Tea Coffee');
    expect(ev('=CONCATENATE("a","b")')).toBe('ab');
    expect(ev('=TEXTJOIN(", ",TRUE,A2:A5)')).toBe('Tea, Coffee, Milk, Sugar');
    expect(ev('=LEFT("Hello",2)&RIGHT("Hello",3)&MID("Hello",2,3)')).toBe('Helloell');
    expect(ev('=LEN("Hello")')).toBe(5);
    expect(ev('=UPPER("ab")&LOWER("CD")')).toBe('ABcd');
    expect(ev('=PROPER("jane o\'neil-smith")')).toBe("Jane O'neil-Smith");
    expect(ev('=TRIM("  a   b  ")')).toBe('a b');
    expect(ev('=SUBSTITUTE("a-b-c","-","+")')).toBe('a+b+c');
    expect(ev('=SUBSTITUTE("a-b-c","-","+",2)')).toBe('a-b+c');
    expect(ev('=FIND("b","abc")')).toBe(2);
    expect(code(ev('=FIND("z","abc")'))).toBe('#VALUE!');
    expect(ev('=VALUE("1,200.5")')).toBe(1200.5);
    expect(ev('=TEXT(1234.5,"#,##0.00")')).toBe('1,234.50');
    expect(ev('=TEXT(0.256,"0.0%")')).toBe('25.6%');
    expect(ev('=TEXT(DATE(2026,3,5),"yyyy-mm-dd")')).toBe('2026-03-05');
  });
  it('works with dates', () => {
    expect(ev('=TODAY()')).toBe(toSerial(2026, 12, 9));
    expect(ev('=NOW()>TODAY()')).toBe(true);
    expect(ev('=DATE(2026,1,31)')).toBe(toSerial(2026, 1, 31));
    expect(ev('=YEAR(DATE(2026,3,5))*10000+MONTH(DATE(2026,3,5))*100+DAY(DATE(2026,3,5))')).toBe(20260305);
    expect(ev('=WEEKDAY(DATE(2026,12,9))')).toBe(4);
    expect(ev('=EDATE(DATE(2026,1,31),1)')).toBe(toSerial(2026, 2, 28));
    expect(ev('=EOMONTH(DATE(2026,1,15),1)')).toBe(toSerial(2026, 2, 28));
    expect(ev('=DAYS(DATE(2026,3,1),DATE(2026,2,1))')).toBe(28);
    expect(ev('=DAYS("2026-03-01","2026-02-01")')).toBe(28);
    expect(ev('=DATE(2026,12,25)-TODAY()')).toBe(16);
  });
  it('does money and statistics', () => {
    expect(ev('=ROUND(PMT(0.05/12,360,200000),2)')).toBe(-1073.64);
    expect(ev('=ROUND(NPV(0.1,100,100,100),2)')).toBe(248.69);
    expect(ev('=SUMPRODUCT(B2:B5,C2:C5)')).toBe(48);
    expect(ev('=SUMPRODUCT((D2:D5="North")*B2:B5)')).toBe(10);
    expect(ev('=RANK(6,B2:B5)')).toBe(2);
    expect(ev('=RANK(6,B2:B5,1)')).toBe(3);
    expect(ev('=LARGE(B2:B5,2)')).toBe(6);
    expect(ev('=SMALL(B2:B5,2)')).toBe(4);
    expect(ev('=ROUND(STDEV(B2:B5),4)')).toBe(3.7749);
    expect(ev('=VAR(B2:B5)')).toBe(14.25);
  });
  it('lets an error inside a range reach the result', () => {
    expect(code(ev('=SUM(A1:A2)', { A1: 1, A2: '=1/0' }))).toBe('#DIV/0!');
    expect(ev('=IFERROR(SUM(A1:A2),-1)', { A1: 1, A2: '=1/0' })).toBe(-1);
  });
});

describe('typing and showing values', () => {
  it('reads what a person types', () => {
    expect(parseInput('=SUM(A1:A3)')).toEqual({ f: '=SUM(A1:A3)' });
    expect(parseInput('1,234.50').v).toBe(1234.5);
    expect(parseInput('25%')).toMatchObject({ v: 0.25, format: { kind: 'percent' } });
    expect(parseInput('$1,200')).toMatchObject({ v: 1200, format: { kind: 'currency', symbol: '$' } });
    expect(parseInput('2026-03-01')).toMatchObject({ v: toSerial(2026, 3, 1), format: { kind: 'date' } });
    expect(parseInput('true').v).toBe(true);
    expect(parseInput("'007").v).toBe('007');
    expect(parseInput('Rent').v).toBe('Rent');
    expect(parseInput('INV-2027-014').v).toBe('INV-2027-014');
  });
  it('shows numbers the way their format says', () => {
    expect(display(1234.5, { kind: 'currency', decimals: 2, symbol: '$' })).toBe('$1,234.50');
    expect(display(-1234.5, { kind: 'currency', decimals: 0, symbol: '£' })).toBe('-£1,235');
    expect(display(0.256, { kind: 'percent', decimals: 1 })).toBe('25.6%');
    expect(display(1234567.891, { kind: 'number', decimals: 2, thousands: true })).toBe('1,234,567.89');
    expect(display(toSerial(2026, 3, 5), { kind: 'date', pattern: 'd mmm yyyy' })).toBe('5 Mar 2026');
    expect(display(0.1 + 0.2)).toBe('0.3');
    expect(display(true)).toBe('TRUE');
    expect(display(null)).toBe('');
    expect(display(new FErr('#REF!'))).toBe('#REF!');
  });
});

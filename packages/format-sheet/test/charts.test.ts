// Charts without a browser or a model: how a range is read into series, how the drawing is laid out,
// what each tool stores and refuses, and how charts keep up when rows and columns come and go.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { applyTool, fromTemplate } from '@telloffice/kernel/kit';
import {
  CHART_PALETTES, CHART_TYPES, SHEET_TEMPLATES, addChart, calcFor, cellCorner, changeChart, chartAnchor, chartColours, chartLines, chartPartId, chartPlace, chartScene, chartStore, chartSvg, copySheet, deleteSheet,
  drawChart, findChart, findSheet, getChart, listCharts, niceScale, parseAreas, readChart, sceneSvg, setSize, sheetIds, sheetKit, shiftLines,
  type ChartData, type ChartType, type Mark,
} from '../src/index.ts';

const RUN = { run: 'test' };
type V = string | number | boolean | null;
const tool = (doc: Y.Doc, name: string, input: Record<string, unknown>) => applyTool(sheetKit.tools, doc, name, input, RUN);
const first = (doc: Y.Doc) => sheetIds(doc)[0]!;
function sheet(rows: V[][], start = 'A1'): Y.Doc {
  const doc = new Y.Doc();
  const r = tool(doc, 'set_cells', { start, rows });
  expect(r.ok, r.message).toBe(true);
  return doc;
}
const chart = (range: string | null, type: ChartType = 'column', more: Partial<ChartData> = {}): ChartData => ({ type, range, x: 0, y: 0, w: 480, h: 300, ...more });
const read = (doc: Y.Doc, range: string | null, type: ChartType = 'column', more: Partial<ChartData> = {}) => readChart(doc, first(doc), chart(range, type, more));
const draw = (doc: Y.Doc, range: string, type: ChartType = 'column', more: Partial<ChartData> = {}) => { const d = chart(range, type, more); return drawChart(d, readChart(doc, first(doc), d)); };
const texts = (marks: Mark[]) => marks.flatMap(m => (m.t === 'text' ? [m.s] : []));
const sound = (svg: string) => { expect(svg.startsWith('<svg')).toBe(true); expect(svg).not.toMatch(/NaN|undefined|Infinity/); };
const add = (doc: Y.Doc, input: Record<string, unknown>) => { const r = tool(doc, 'add_chart', input); expect(r.ok, r.message).toBe(true); return /chart (c_[a-z0-9]{4})/.exec(r.message)![1]!; };
const SALES: V[][] = [['Month', 'Sales', 'Costs'], ['Jan', 100, 60], ['Feb', 120, 75], ['Mar', 90, 80]];

describe('reading a range into series', () => {
  it('takes a header row as the series names and a first column of words as the labels', () => {
    const r = read(sheet(SALES), 'A1:C4');
    expect(r.problem).toBeUndefined();
    expect([r.headers, r.labels, r.seriesIn]).toEqual([true, true, 'columns']);
    expect(r.categories).toEqual(['Jan', 'Feb', 'Mar']);
    expect(r.series.map(s => [s.name, s.values])).toEqual([['Sales', [100, 120, 90]], ['Costs', [60, 75, 80]]]);
    expect(r.series[0]!.colour).toBe(CHART_PALETTES[0]!.colours[0]);
    expect(r.notes).toEqual([]);
  });
  it('reads bare numbers as data, with numbered points and series', () => {
    const r = read(sheet(SALES), 'B2:C4');
    expect([r.headers, r.labels]).toEqual([false, false]);
    expect(r.categories).toEqual(['1', '2', '3']);
    expect(r.series.map(s => s.name)).toEqual(['Series 1', 'Series 2']);
    expect(r.series[0]!.values).toEqual([100, 120, 90]);
  });
  it('sees years down the side as labels, not as amounts', () => {
    const r = read(sheet([['Year', 'Revenue'], [2021, 10], [2022, 12], [2023, 15]]), 'A1:B4');
    expect([r.headers, r.labels, r.ordered]).toEqual([true, true, true]);
    expect(r.categories).toEqual(['2021', '2022', '2023']);
    expect(r.series).toHaveLength(1);
    expect(r.series[0]!.name).toBe('Revenue');
  });
  it('takes an empty corner beside named columns to mean the first column is labels', () => {
    const r = read(sheet([[null, 'North', 'South'], [10, 5, 6], [20, 7, 8], [30, 9, 4]]), 'A1:C4');
    expect([r.headers, r.labels]).toEqual([true, true]);
    expect(r.categories).toEqual(['10', '20', '30']);
    expect(r.series.map(s => s.name)).toEqual(['North', 'South']);
  });
  it('draws one column of numbers under its heading as one series', () => {
    const r = read(sheet([['Sales'], [4], [8], [6]]), 'A1:A4');
    expect([r.headers, r.labels]).toEqual([true, false]);
    expect(r.series.map(s => [s.name, s.values])).toEqual([['Sales', [4, 8, 6]]]);
  });
  it('turns a wide table on its side: periods along the top become the points', () => {
    const doc = sheet([[null, 'Jan', 'Feb', 'Mar', 'Apr'], ['Sales', 1, 2, 3, 4], ['Costs', 2, 3, 4, 5]]);
    const r = read(doc, 'A1:E3');
    expect(r.seriesIn).toBe('rows');
    expect(r.categories).toEqual(['Jan', 'Feb', 'Mar', 'Apr']);
    expect(r.series.map(s => [s.name, s.values])).toEqual([['Sales', [1, 2, 3, 4]], ['Costs', [2, 3, 4, 5]]]);
    const forced = read(doc, 'A1:E3', 'column', { seriesIn: 'columns' });
    expect(forced.seriesIn).toBe('columns');
    expect(forced.categories).toEqual(['Sales', 'Costs']);
    expect(forced.series.map(s => s.name)).toEqual(['Jan', 'Feb', 'Mar', 'Apr']);
  });
  it('leaves a gap for an empty cell and for text or an error where a number belongs, and says so', () => {
    const doc = sheet([['Month', 'Sales', 'Costs'], ['Jan', 100, 60], ['Feb', null, 'tbc'], ['Mar', 90, '=1/0'], ['Apr', 70, 50]]);
    const r = read(doc, 'A1:C5');
    expect(r.series[0]!.values).toEqual([100, null, 90, 70]);
    expect(r.series[1]!.values).toEqual([60, null, null, 50]);
    expect(r.categories).toEqual(['Jan', 'Feb', 'Mar', 'Apr']);
    expect(r.notes.join(' ')).toMatch(/1 cell holds text where a number was expected/);
    expect(r.notes.join(' ')).toMatch(/1 cell shows an error/);
  });
  it('leaves out a column with no numbers at all and names it', () => {
    const r = read(sheet([['Item', 'Qty', 'Comment'], ['Tea', 4, 'fine'], ['Milk', 6, 'low']]), 'A1:C3');
    expect(r.series.map(s => s.name)).toEqual(['Qty']);
    expect(r.notes).toEqual(['"Comment" has no numbers and was left out']);
  });
  it('stops at the filled rows of a whole-column range and drops rows with nothing in them', () => {
    const doc = sheet([...SALES, [], [], ['A note under the table']]);
    const r = read(doc, 'A:C');
    expect(r.categories).toEqual(['Jan', 'Feb', 'Mar']);
    expect(r.series[1]!.values).toEqual([60, 75, 80]);
  });
  it('joins blocks that are apart, and refuses blocks that do not line up', () => {
    const doc = sheet(SALES);
    const r = read(doc, 'A1:A4,C1:C4');
    expect(r.series.map(s => [s.name, s.values])).toEqual([['Costs', [60, 75, 80]]]);
    expect(r.categories).toEqual(['Jan', 'Feb', 'Mar']);
    expect(read(doc, 'A1:A4,C1:C3').problem).toMatch(/do not line up/);
    expect(parseAreas('A1:B2, D1:D2')).toHaveLength(2);
    expect(parseAreas('A1:B2,nope')).toBeNull();
  });
  it('carries the number format of the cells and honours a say-so over its own guess', () => {
    const doc = sheet(SALES);
    expect(tool(doc, 'format_cells', { range: 'B2:B4', number_format: 'currency', decimals: 0 }).ok).toBe(true);
    const r = read(doc, 'A1:C4');
    expect(r.series[0]!.format?.kind).toBe('currency');
    expect(r.series[1]!.format).toBeUndefined();
    const plain = read(doc, 'B2:C4', 'column', { headers: true, labels: true });
    expect(plain.series.map(s => [s.name, s.values])).toEqual([['60', [75, 80]]]);
    expect(plain.categories).toEqual(['$120', '$90']); // labels are shown the way their cells show them
  });
  it('uses the first column of a scatter as the place along the bottom', () => {
    const r = read(sheet([['Height', 'Weight'], [150, 52], [160, 61], [null, 70], [175, 74]]), 'A1:B5', 'scatter');
    expect(r.xs).toEqual([150, 160, null, 175]);
    expect(r.series.map(s => [s.name, s.values])).toEqual([['Weight', [52, 61, 70, 74]]]);
    const named = read(sheet(SALES), 'A1:C4', 'scatter');
    expect(named.xs).toEqual([1, 2, 3]);
    expect(named.notes.join(' ')).toMatch(/spread evenly/);
  });
  it('says what is missing instead of drawing nothing', () => {
    const doc = sheet(SALES);
    expect(read(doc, 'F1:G9').problem).toMatch(/^Nothing to draw yet: F1:G9 is empty/);
    expect(read(doc, 'A1:A4').problem).toMatch(/A1:A4 has no numbers to draw/);
    expect(read(doc, null).problem).toMatch(/were deleted/);
    expect(read(doc, 'not a range').problem).toMatch(/is not a range/);
    expect(readChart(doc, 'nope', chart('A1:C4')).problem).toMatch(/sheet/);
  });
});

describe('laying a chart out', () => {
  it('steps an axis at round numbers and keeps zero on it', () => {
    expect(niceScale(0, 87).ticks).toEqual([0, 20, 40, 60, 80, 100]);
    expect(niceScale(12, 87).lo).toBe(0);
    expect(niceScale(-35, 80).ticks).toEqual([-50, -25, 0, 25, 50, 75, 100]);
    expect(niceScale(0.02, 0.31).ticks).toEqual([0, 0.1, 0.2, 0.3, 0.4]);
    expect(niceScale(0, 3, 5, true, true).ticks).toEqual([0, 1, 2, 3]);
    expect(niceScale(1040, 1090, 5, false).ticks).toEqual([1040, 1050, 1060, 1070, 1080, 1090]);
    const same = niceScale(5, 5, 5, false);
    expect(same.hi).toBeGreaterThan(same.lo);
    expect(niceScale(NaN, NaN).ticks.every(Number.isFinite)).toBe(true);
    expect(niceScale(0, 0).hi).toBeGreaterThan(0);
  });
  for (const type of CHART_TYPES) {
    it(`draws a ${type} chart as a sound picture with a title and its numbers`, () => {
      const doc = sheet(SALES), s = draw(doc, 'A1:C4', type, { title: 'Sales & costs <2027>', dataLabels: true, xTitle: 'Month', yTitle: 'Dollars' });
      const svg = sceneSvg(s);
      sound(svg);
      expect(svg).toContain('Sales &amp; costs &lt;2027&gt;');
      expect(s.marks.length).toBeGreaterThan(8);
      expect(s.marks.every(m => m.t !== 'text' || (m.x >= 0 && m.x <= s.w && m.y >= 0 && m.y <= s.h))).toBe(true);
      expect(texts(s.marks).some(t => t === 'Sales' || t === 'Jan')).toBe(true);
    });
  }
  it('draws bars below the line for amounts under zero', () => {
    const s = draw(sheet([['Month', 'Profit'], ['Jan', 40], ['Feb', -25], ['Mar', 10]]), 'A1:B4');
    sound(sceneSvg(s));
    expect(texts(s.marks)).toEqual(expect.arrayContaining(['-40', '0', '40']));
    const bars = s.marks.filter(m => m.t === 'rect' && m.tip);
    expect(bars).toHaveLength(3);
    const [jan, feb] = bars as Extract<Mark, { t: 'rect' }>[];
    expect(feb!.y).toBeGreaterThan(jan!.y); // the February bar hangs from the zero line, the January bar stands on it
    expect(Math.abs(feb!.y - (jan!.y + jan!.h))).toBeLessThan(1.5);
  });
  it('stacks amounts above and below zero separately', () => {
    const s = draw(sheet([['Q', 'In', 'Out'], ['Q1', 30, -10], ['Q2', 50, -20]]), 'A1:C3', 'stacked_column');
    sound(sceneSvg(s));
    expect(texts(s.marks)).toEqual(expect.arrayContaining(['-20', '0', '40']));
    expect(s.marks.filter(m => m.t === 'rect' && m.tip)).toHaveLength(4);
  });
  it('shows the cells\' own number format on the axis and in the labels', () => {
    const doc = sheet([['Item', 'Share'], ['Tea', 0.25], ['Milk', 0.4]]);
    tool(doc, 'format_cells', { range: 'B2:B3', number_format: 'percent' });
    const s = draw(doc, 'A1:B3', 'column', { dataLabels: true });
    expect(texts(s.marks)).toEqual(expect.arrayContaining(['0%', '10%', '40%', '25%']));
    const money = sheet([['Item', 'Price'], ['Tea', 1200], ['Milk', 2600]]);
    tool(money, 'format_cells', { range: 'B2:B3', number_format: 'currency', decimals: 2 });
    expect(texts(draw(money, 'A1:B3').marks)).toEqual(expect.arrayContaining(['$0', '$1,000', '$3,000']));
  });
  it('leans long names and thins out crowded numbered points rather than cutting labels off', () => {
    const names = sheet([['City', 'People'], ...['Northampton', 'Southampton', 'Wolverhampton', 'Littlehampton', 'Okehampton', 'Minchinhampton', 'Roehampton', 'Bridgehampton'].map((n, i): V[] => [n, 10 + i])]);
    const leaning = draw(names, 'A1:B9').marks.filter(m => m.t === 'text' && m.turn === -40);
    expect(leaning).toHaveLength(8);
    const years = sheet([['Year', 'Rain'], ...Array.from({ length: 120 }, (_, i): V[] => [1900 + i, 50 + (i % 9)])]);
    const s = draw(years, 'A1:B121', 'line');
    const shown = texts(s.marks).filter(t => /^(19|20)\d\d$/.test(t));
    expect(shown.length).toBeGreaterThan(3);
    expect(shown.length).toBeLessThan(20);
    expect(s.marks.some(m => m.t === 'text' && m.turn)).toBe(false);
  });
  it('copes with one series, many series and many points', () => {
    const one = draw(sheet([['Item', 'Qty'], ['Tea', 4]]), 'A1:B2');
    expect(one.marks.filter(m => m.t === 'rect' && m.tip)).toHaveLength(1);
    expect(texts(one.marks)).not.toContain('Qty'); // one series needs no legend
    const wide: V[][] = [['Month', ...Array.from({ length: 30 }, (_, i) => `Product ${i + 1}`)], ...['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug'].map((m, r): V[] => [m, ...Array.from({ length: 30 }, (_, i) => r + i)])];
    const doc = sheet(wide), many = read(doc, 'A1:AE33', 'line');
    expect(many.series).toHaveLength(24);
    expect(many.notes.join(' ')).toMatch(/only the first 24 of 30 series/);
    const s = draw(doc, 'A1:AE33', 'line');
    sound(sceneSvg(s));
    expect(texts(s.marks).some(t => /^\+\d+ more$/.test(t))).toBe(true);
    const long = sheet([['n', 'v'], ...Array.from({ length: 3000 }, (_, i): V[] => [i + 1, Math.round(100 + 40 * Math.sin(i / 50))])]);
    for (const type of ['line', 'column', 'scatter', 'bar'] as const) {
      const svg = sceneSvg(draw(long, 'A1:B3001', type));
      sound(svg);
      expect(svg.length).toBeLessThan(400_000);
    }
  });
  it('breaks a line at an empty cell and still marks a point that stands alone', () => {
    const s = draw(sheet([['M', 'V'], ['a', 1], ['b', 2], ['c', null], ['d', 4], ['e', null], ['f', 6], ['g', 7]]), 'A1:B8', 'line');
    expect(s.marks.filter(m => m.t === 'path' && m.stroke)).toHaveLength(2);
    expect(s.marks.filter(m => m.t === 'dot')).toHaveLength(5);
  });
  it('draws a pie from the amounts above zero, groups a long tail and shows shares', () => {
    const s = draw(sheet([['Item', 'Sold'], ['Tea', 50], ['Milk', 30], ['Bad', -5], ['None', 0], ['Jam', 20]]), 'A1:B6', 'pie', { dataLabels: true });
    expect(s.marks.filter(m => m.t === 'path')).toHaveLength(3);
    expect(texts(s.marks)).toEqual(expect.arrayContaining(['Tea', 'Milk', 'Jam', '50%', '30%', '20%']));
    const tail = draw(sheet([['Item', 'Sold'], ...Array.from({ length: 15 }, (_, i): V[] => [`Item ${i + 1}`, 15 - i])]), 'A1:B16', 'doughnut');
    expect(tail.marks.filter(m => m.t === 'path')).toHaveLength(10);
    expect(texts(tail.marks)).toEqual(expect.arrayContaining(['Other', 'Total', '120']));
    const whole = draw(sheet([['Item', 'Sold'], ['Tea', 5]]), 'A1:B2', 'doughnut');
    sound(sceneSvg(whole));
    expect(texts(draw(sheet([['Item', 'Sold'], ['Tea', -5], ['Milk', 0]]), 'A1:B3', 'pie').marks).join(' ')).toMatch(/needs amounts above zero/);
  });
  it('puts the legend where it is asked, or leaves it off', () => {
    const doc = sheet(SALES), key = (m: Mark) => m.t === 'text' && m.s === 'Costs';
    const bottom = draw(doc, 'A1:C4').marks.find(key) as Extract<Mark, { t: 'text' }>, top = draw(doc, 'A1:C4', 'column', { legend: 'top' }).marks.find(key) as Extract<Mark, { t: 'text' }>;
    const right = draw(doc, 'A1:C4', 'column', { legend: 'right' }).marks.find(key) as Extract<Mark, { t: 'text' }>;
    expect(bottom.y).toBeGreaterThan(250);
    expect(top.y).toBeLessThan(40);
    expect(right.x).toBeGreaterThan(380);
    expect(draw(doc, 'A1:C4', 'column', { legend: 'none' }).marks.some(key)).toBe(false);
  });
  it('takes its colours from the shared set, in a named palette or a list of its own', () => {
    const shared = /^#[0-9A-F]{6}$/;
    for (const p of CHART_PALETTES) { expect(p.colours.length).toBeGreaterThan(4); expect(p.colours.every(c => shared.test(c))).toBe(true); }
    expect(chartColours({ palette: 'warm' }, 2)).toEqual(CHART_PALETTES.find(p => p.id === 'warm')!.colours.slice(0, 2));
    expect(chartColours({ colours: ['#111111', '#222222'] }, 3).slice(0, 2)).toEqual(['#111111', '#222222']);
    expect(new Set(chartColours({}, 30)).size).toBeGreaterThan(20);
    const s = draw(sheet(SALES), 'A1:C4', 'column', { colours: ['#123456'] });
    expect(s.marks.some(m => m.t === 'rect' && m.fill === '#123456')).toBe(true);
  });
  it('writes a message in the box when there is nothing to draw', () => {
    const doc = sheet(SALES), s = draw(doc, 'H1:J9', 'line', { title: 'Later' });
    sound(sceneSvg(s));
    expect(texts(s.marks).join(' ')).toMatch(/Later Nothing to draw yet: H1:J9 is empty/);
  });
  it('gives a standalone picture of a stored chart, sized as stored', () => {
    const doc = sheet(SALES), id = add(doc, { range: 'A1:C4', type: 'bar', title: 'Sales', width: 600, height: 320 });
    const svg = chartSvg(doc, first(doc), id);
    sound(svg);
    expect(svg).toContain('width="600" height="320"');
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('Figtree');
    expect(chartSvg(doc, first(doc), 'c_none')).toBe('');
    expect(chartScene(doc, first(doc), id, { w: 300, h: 200 })!.w).toBe(300);
  });
});

describe('the chart tools', () => {
  it('adds a chart beside its data and reports how it read the range', () => {
    const doc = sheet(SALES), r = tool(doc, 'add_chart', { range: 'A1:C4', type: 'line', title: 'Sales and costs' });
    expect(r.ok, r.message).toBe(true);
    const [[id, d]] = listCharts(doc, first(doc)) as [[string, ChartData]];
    expect(id).toMatch(/^c_[a-z0-9]{4}$/);
    expect(r.changed).toEqual([chartPartId(first(doc), id)]);
    expect(r.changed[0]).toBe(`${first(doc)}!chart:${id}`);
    expect(d).toEqual({ type: 'line', range: 'A1:C4', title: 'Sales and costs', x: 320, y: 0, w: 480, h: 300, at: { col: 3, row: 0, dx: 20, dy: 0, x: 320, y: 0 } });
    expect(r.message).toContain(`Added chart ${id} on "Sheet 1": a line chart of A1:C4 titled "Sales and costs", at D1.`);
    expect(r.message).toContain('2 series (Sales, Costs) over 3 points');
    expect(r.message).toContain('first row read as their names, first column read as the labels');
  });
  it('keeps a second chart clear of the first and of filled cells', () => {
    const doc = sheet([...SALES.map(r => [...r, null, null, 'x'])]);
    add(doc, { range: 'A1:C4', type: 'column' });
    add(doc, { range: 'A1:C4', type: 'pie' });
    const [a, b] = listCharts(doc, first(doc)).map(([, d]) => d).sort((p, q) => p.x - q.x);
    expect(a!.x).toBe(620); // past column F, which holds text
    expect(b!.x).toBe(a!.x + a!.w + 20);
  });
  it('takes every option, an anchor cell and a size', () => {
    const doc = sheet(SALES);
    const id = add(doc, { range: 'A1:C4', type: 'stacked_column', title: 'T', series_in: 'columns', first_row_is_headers: true, first_column_is_labels: true, legend: 'right', x_axis_title: 'Month', y_axis_title: 'Dollars', data_labels: true, colours: ['teal', '#abc'], anchor: 'F3', width: 640, height: 360 });
    expect(getChart(doc, first(doc), id)).toEqual({ type: 'stacked_column', range: 'A1:C4', title: 'T', seriesIn: 'columns', headers: true, labels: true, legend: 'right', xTitle: 'Month', yTitle: 'Dollars', dataLabels: true, colours: ['#0F766E', '#AABBCC'], x: 500, y: 48, w: 640, h: 360, at: { col: 5, row: 2, dx: 0, dy: 0, x: 500, y: 48 } });
    expect(chartAnchor(doc, first(doc), getChart(doc, first(doc), id)!)).toEqual({ c: 5, r: 2 });
  });
  it('finds the sheet from the range or the sheet name', () => {
    const doc = sheet(SALES);
    tool(doc, 'manage_sheets', { action: 'add', name: 'Data' });
    tool(doc, 'set_cells', { sheet: 'Data', start: 'A1', rows: [['K', 'V'], ['a', 1], ['b', 2]] });
    const data = findSheet(doc, 'Data')!;
    add(doc, { range: 'Data!A1:B3', type: 'bar' });
    add(doc, { sheet: 'Data', range: 'A1:B3', type: 'pie' });
    expect(listCharts(doc, data)).toHaveLength(2);
    expect(listCharts(doc, first(doc))).toHaveLength(0);
  });
  it('refuses what it cannot chart, with a reason, and stores nothing', () => {
    const doc = sheet(SALES), no = (input: Record<string, unknown>, why: RegExp) => { const r = tool(doc, 'add_chart', input); expect(r.ok).toBe(false); expect(r.message).toMatch(why); expect(r.changed).toEqual([]); };
    no({ sheet: 'Nowhere', range: 'A1:C4', type: 'line' }, /no sheet called "Nowhere".*"Sheet 1"/);
    no({ range: 'the sales', type: 'line' }, /not a range I can chart/);
    no({ range: 'A1:A4,C1:C3', type: 'line' }, /No chart was added.*do not line up/);
    no({ range: 'H1:J5', type: 'line' }, /No chart was added\. H1:J5 is empty/);
    no({ range: 'A1:A4', type: 'line' }, /has no numbers to draw/);
    no({ range: 'A1:C4', type: 'line', anchor: 'G2:H9' }, /is not a cell/);
    no({ range: 'A1:C4', type: 'line', colours: ['teal', 'sparkly'] }, /"sparkly" is not a colour/);
    no({ range: 'A1:C4', type: 'spider' }, /not valid/);
    no({ range: 'A1:C4', type: 'line', width: 20 }, /not valid/);
    no({ type: 'line' }, /not valid/);
    expect(listCharts(doc, first(doc))).toHaveLength(0);
  });
  it('changes only what is named, and says what changed', () => {
    const doc = sheet(SALES), id = add(doc, { range: 'A1:C4', type: 'column', title: 'Sales', legend: 'top' });
    const r = tool(doc, 'change_chart', { chart: id, type: 'bar', title: 'Sales by month', data_labels: true });
    expect(r.ok, r.message).toBe(true);
    expect(r.changed).toEqual([chartPartId(first(doc), id)]);
    expect(r.message).toContain(`Changed chart ${id} on "Sheet 1": type to bar; title to "Sales by month"; data labels.`);
    expect(getChart(doc, first(doc), id)).toMatchObject({ type: 'bar', range: 'A1:C4', title: 'Sales by month', legend: 'top', dataLabels: true, x: 320, y: 0 });
    const moved = tool(doc, 'change_chart', { chart: `${first(doc)}!chart:${id}`, range: 'A1:B4', anchor: 'H10', width: 400, height: 240 });
    expect(moved.message).toContain('range to A1:B4; moved to H10; size to 400 by 240');
    expect(moved.message).toContain('1 series (Sales) over 3 points');
    expect(getChart(doc, first(doc), id)).toMatchObject({ range: 'A1:B4', x: 700, y: 216, w: 400, h: 240 });
    const cleared = tool(doc, 'change_chart', { chart: 'Sales by month', title: '', legend: 'auto', data_labels: false, first_row_is_headers: false });
    expect(cleared.ok, cleared.message).toBe(true);
    const now = getChart(doc, first(doc), id)!;
    expect('title' in now || 'legend' in now || 'dataLabels' in now).toBe(false);
    expect(now.headers).toBe(false);
    expect(tool(doc, 'change_chart', { chart: id, first_row_is_headers: 'auto', palette: 'cool' }).ok).toBe(true);
    expect(getChart(doc, first(doc), id)).toEqual({ type: 'bar', range: 'A1:B4', palette: 'cool', x: 700, y: 216, w: 400, h: 240, at: { col: 7, row: 9, dx: 0, dy: 0, x: 700, y: 216 } });
  });
  it('lets a chart be pointed at cells with nothing to draw, and warns', () => {
    const doc = sheet(SALES), id = add(doc, { range: 'A1:C4', type: 'column' });
    const r = tool(doc, 'change_chart', { chart: id, range: 'H1:H5' });
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/It cannot draw yet\. Nothing to draw yet: H1:H5 is empty/);
  });
  it('refuses a change it cannot make', () => {
    const doc = sheet(SALES), id = add(doc, { range: 'A1:C4', type: 'column', title: 'Sales' });
    tool(doc, 'manage_sheets', { action: 'add', name: 'Other' });
    const no = (input: Record<string, unknown>, why: RegExp) => { const r = tool(doc, 'change_chart', input); expect(r.ok).toBe(false); expect(r.message).toMatch(why); };
    no({ chart: 'c_zzzz', type: 'line' }, new RegExp(`no chart called "c_zzzz"\\. The charts are: ${id} \\(column, "Sales", on "Sheet 1"\\)`));
    no({ chart: id }, /Nothing to change was given/);
    no({ chart: id, range: 'bad range' }, /not a range I can chart/);
    no({ chart: id, range: 'Other!A1:B3' }, /draws cells of its own sheet/);
    no({ chart: id, type: 'radar' }, /not valid/);
    no({ chart: id, palette: 'neon' }, /not valid/);
    no({ type: 'line' }, /not valid/);
    const same = tool(doc, 'change_chart', { chart: id, type: 'column' });
    expect(same.ok).toBe(true);
    expect(same.message).toMatch(/already like that/);
    expect(same.changed).toEqual([]);
    expect(getChart(doc, first(doc), id)!.type).toBe('column');
  });
  it('removes a chart and leaves its cells alone', () => {
    const doc = sheet(SALES), id = add(doc, { range: 'A1:C4', type: 'column', title: 'Sales' });
    const r = tool(doc, 'remove_chart', { chart: id });
    expect(r.ok).toBe(true);
    expect(r.message).toBe(`Removed chart ${id} ("Sales") from "Sheet 1". Its cells are as they were.`);
    expect(r.changed).toEqual([chartPartId(first(doc), id)]);
    expect(listCharts(doc, first(doc))).toHaveLength(0);
    expect(calcFor(doc).value(first(doc), 1, 1)).toBe(100);
    const again = tool(doc, 'remove_chart', { chart: id });
    expect(again.ok).toBe(false);
    expect(again.message).toMatch(/There are no charts in this workbook yet/);
    expect(tool(doc, 'remove_chart', {}).ok).toBe(false);
  });
  it('is undone as one step with the rest of a run', () => {
    const doc = sheet(SALES), undo = new Y.UndoManager(doc.getMap('book'), { trackedOrigins: new Set([RUN]) });
    add(doc, { range: 'A1:C4', type: 'column' });
    expect(listCharts(doc, first(doc))).toHaveLength(1);
    undo.undo();
    expect(listCharts(doc, first(doc))).toHaveLength(0);
  });
  it('are tools the kit offers, each described well enough to choose a type', () => {
    const names = sheetKit.tools.map(t => t.name);
    expect(names).toEqual(expect.arrayContaining(['add_chart', 'change_chart', 'remove_chart']));
    const addTool = sheetKit.tools.find(t => t.name === 'add_chart')!;
    for (const type of CHART_TYPES) expect(addTool.description).toContain(type);
    expect(sheetKit.system).toContain('add_chart');
  });
});

describe('a chart made by hand', () => {
  it('stores the same thing the tool stores', () => {
    const a = sheet(SALES), b = sheet(SALES);
    const id = add(a, { range: 'A1:C4', type: 'area', title: 'Sales', legend: 'bottom' });
    let mine = '';
    b.transact(() => { mine = addChart(b, first(b), { range: 'A1:C4', type: 'area', title: 'Sales', legend: 'bottom' }); }, 'hand');
    expect(getChart(b, first(b), mine)).toEqual(getChart(a, first(a), id));
    b.transact(() => { changeChart(b, first(b), mine, { title: null, x: 40.4, y: -5, w: 50, h: 9000 }); }, 'hand');
    expect(getChart(b, first(b), mine)).toEqual({ type: 'area', range: 'A1:C4', legend: 'bottom', x: 40, y: 0, w: 200, h: 1200, at: { col: 0, row: 0, dx: 40, dy: 0, x: 40, y: 0 } });
    expect(findChart(b, mine)!.sheet).toBe(first(b));
    expect(changeChart(b, first(b), 'c_none', { title: 'x' })).toBeNull();
  });
  it('sits in the sheet\'s own pixels, whatever the column widths', () => {
    const doc = sheet(SALES), id = first(doc);
    doc.transact(() => { setSize(doc, id, 'col', 1, 200); setSize(doc, id, 'row', 0, 40); });
    expect(cellCorner(doc, id, { c: 3, r: 2 })).toEqual({ x: 400, y: 64 });
    expect(chartAnchor(doc, id, { x: 399, y: 63 })).toEqual({ c: 2, r: 1 });
    expect(chartAnchor(doc, id, { x: 400, y: 64 })).toEqual({ c: 3, r: 2 });
    expect(chartAnchor(doc, id, { x: 150, y: 10 })).toEqual({ c: 1, r: 0 });
  });
});

describe('rows and columns coming and going', () => {
  const made = (range = 'A1:C4', anchor = 'F6') => { const doc = sheet(SALES), id = add(doc, { range, type: 'column', anchor }); return { doc, id, at: () => getChart(doc, first(doc), id)! }; };
  it('follows rows inserted above and inside its range, and moves down with the cells under it', () => {
    const { doc, at } = made();
    doc.transact(() => shiftLines(doc, first(doc), 'row', 0, 2));
    expect(at().range).toBe('A3:C6');
    expect([at().x, at().y]).toEqual([500, 120 + 48]);
    doc.transact(() => shiftLines(doc, first(doc), 'row', 4, 1));
    expect(at().range).toBe('A3:C7');
    expect(at().y).toBe(192); // the chart sits below row 5, so it moved down again
    expect(read(doc, at().range).series[0]!.values).toEqual([100, 120, 90]);
    doc.transact(() => shiftLines(doc, first(doc), 'row', 30, 3));
    expect(at().range).toBe('A3:C7');
    expect(at().y).toBe(192);
  });
  it('follows columns too', () => {
    const { doc, at } = made();
    doc.transact(() => shiftLines(doc, first(doc), 'col', 1, 1));
    expect(at().range).toBe('A1:D4');
    expect(at().x).toBe(600);
    doc.transact(() => shiftLines(doc, first(doc), 'col', 0, -1));
    expect(at().range).toBe('A1:C4');
    expect(at().x).toBe(500);
  });
  it('shrinks when part of its range is deleted and keeps drawing the rest', () => {
    const { doc, at } = made();
    doc.transact(() => shiftLines(doc, first(doc), 'row', 2, -1));
    expect(at().range).toBe('A1:C3');
    expect(read(doc, at().range).categories).toEqual(['Jan', 'Mar']);
    doc.transact(() => shiftLines(doc, first(doc), 'row', 0, -1));
    expect(at().range).toBe('A1:C2');
    expect(at().y).toBe(120 - 48);
  });
  it('says so when all of its range is deleted, and can be given a new one', () => {
    const { doc, id, at } = made();
    doc.transact(() => shiftLines(doc, first(doc), 'row', 0, -4));
    expect(at().range).toBeNull();
    expect(readChart(doc, first(doc), at()).problem).toMatch(/The cells this chart was drawn from were deleted/);
    sound(chartSvg(doc, first(doc), id));
    expect(chartSvg(doc, first(doc), id)).toContain('were deleted');
    expect(sheetKit.outline(doc)).toContain(`chart ${id}: column, its cells were deleted, no title, at F2 (cannot draw:`);
    tool(doc, 'set_cells', { start: 'A1', rows: SALES });
    expect(tool(doc, 'change_chart', { chart: id, range: 'A1:C4' }).ok).toBe(true);
    expect(readChart(doc, first(doc), at()).problem).toBeUndefined();
  });
  it('moves each block of a range in several blocks, and drops a block that is deleted', () => {
    const { doc, at } = made('A1:A4,C1:C4');
    doc.transact(() => shiftLines(doc, first(doc), 'col', 1, 2));
    expect(at().range).toBe('A1:A4,E1:E4');
    doc.transact(() => shiftLines(doc, first(doc), 'col', 4, -1));
    expect(at().range).toBe('A1:A4');
    const whole = made('A:C');
    whole.doc.transact(() => shiftLines(whole.doc, first(whole.doc), 'row', 1, -2));
    expect(whole.at().range).toBe('A:C');
    whole.doc.transact(() => shiftLines(whole.doc, first(whole.doc), 'col', 0, 1));
    expect(whole.at().range).toBe('B:D');
  });
  it('moves with a column left of it and a row above it, and stays on the same anchor cell', () => {
    const { doc, at } = made();
    expect([at().x, at().y]).toEqual([500, 120]);
    expect(at().at).toEqual({ col: 5, row: 5, dx: 0, dy: 0, x: 500, y: 120 });
    expect(chartAnchor(doc, first(doc), at())).toEqual({ c: 5, r: 5 });
    doc.transact(() => setSize(doc, first(doc), 'col', 1, 160));
    expect([at().x, at().y]).toEqual([500, 120]);
    expect(chartPlace(doc, first(doc), at())).toEqual({ x: 560, y: 120, w: 480, h: 300 });
    expect(chartAnchor(doc, first(doc), at())).toEqual({ c: 5, r: 5 });
    doc.transact(() => setSize(doc, first(doc), 'row', 0, 48));
    expect([at().x, at().y]).toEqual([500, 120]);
    expect(chartPlace(doc, first(doc), at())).toEqual({ x: 560, y: 144, w: 480, h: 300 });
    expect(chartAnchor(doc, first(doc), at())).toEqual({ c: 5, r: 5 });
    expect([at().w, at().h]).toEqual([480, 300]);
  });
  it('stays put when a column right of it or a row below it is resized', () => {
    const { doc, at } = made();
    doc.transact(() => { setSize(doc, first(doc), 'col', 8, 180); setSize(doc, first(doc), 'row', 20, 40); });
    expect([at().x, at().y, at().w, at().h]).toEqual([500, 120, 480, 300]);
    expect(chartAnchor(doc, first(doc), at())).toEqual({ c: 5, r: 5 });
  });
  it('keeps its size when a column or row inside its span is resized, and stays on the same anchor', () => {
    const { doc, at } = made();
    doc.transact(() => { setSize(doc, first(doc), 'col', 5, 160); setSize(doc, first(doc), 'row', 5, 48); });
    expect([at().x, at().y, at().w, at().h]).toEqual([500, 120, 480, 300]);
    expect(chartAnchor(doc, first(doc), at())).toEqual({ c: 5, r: 5 });
  });
  it('follows the agent resize tool and undoes with the size change', () => {
    const { doc, at } = made();
    const undo = new Y.UndoManager(doc.getMap('book'), { trackedOrigins: new Set([RUN]) });
    expect(tool(doc, 'resize_columns_rows', { columns: 'B', width: 160 }).ok).toBe(true);
    expect(at().x).toBe(500);
    expect(chartPlace(doc, first(doc), at()).x).toBe(560);
    expect(chartAnchor(doc, first(doc), at())).toEqual({ c: 5, r: 5 });
    undo.undo();
    expect(chartPlace(doc, first(doc), at()).x).toBe(500);
    expect(chartAnchor(doc, first(doc), at())).toEqual({ c: 5, r: 5 });
    undo.redo();
    expect(chartPlace(doc, first(doc), at()).x).toBe(560);
  });
  it('keeps both column sizes and the chart anchor when two editors resize at once', () => {
    const { doc, id } = made();
    const other = new Y.Doc();
    Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
    doc.transact(() => setSize(doc, first(doc), 'col', 1, 160));
    other.transact(() => setSize(other, first(other), 'col', 2, 180));
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(other));
    Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
    const chart = getChart(doc, first(doc), id)!;
    expect(chart.x).toBe(500);
    expect(chartPlace(doc, first(doc), chart).x).toBe(640);
    expect(chartAnchor(doc, first(doc), chart)).toEqual({ c: 5, r: 5 });
    expect(chartPlace(other, first(other), getChart(other, first(other), id)!).x).toBe(640);
  });
  it('keeps a concurrent move on its cell when the other editor resizes a column', () => {
    const { doc, id } = made();
    const other = new Y.Doc();
    Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
    doc.transact(() => setSize(doc, first(doc), 'col', 1, 160));
    other.transact(() => changeChart(other, first(other), id, { x: 520, y: 120 }));
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(other));
    Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
    const chart = getChart(doc, first(doc), id)!;
    expect(chart.at).toEqual({ col: 5, row: 5, dx: 20, dy: 0, x: 520, y: 120 });
    expect(chartAnchor(doc, first(doc), chart)).toEqual({ c: 5, r: 5 });
    expect(chartPlace(doc, first(doc), chart).x).toBe(580);
  });
  it('follows a move made by older code that keeps the old anchor', () => {
    const { doc, id, at } = made(), charts = () => (doc.getMap('book').get('sheets') as Y.Map<Y.Map<Y.Map<ChartData>>>).get(first(doc))!.get('charts') as Y.Map<ChartData>;
    doc.transact(() => charts().set(id, { ...at(), x: 700 }));
    expect([chartPlace(doc, first(doc), at()).x, chartAnchor(doc, first(doc), at())]).toEqual([700, { c: 7, r: 5 }]);
    doc.transact(() => changeChart(doc, first(doc), id, { x: 700, y: 120 }));
    expect(at().at).toEqual({ col: 7, row: 5, dx: 0, dy: 0, x: 700, y: 120 });
  });
  it('follows an insert made by older code that keeps the old anchor', () => {
    const { doc, id, at } = made();
    doc.transact(() => ((doc.getMap('book').get('sheets') as Y.Map<Y.Map<Y.Map<ChartData>>>).get(first(doc))!.get('charts') as Y.Map<ChartData>).set(id, { ...at(), x: 600 }));
    expect([chartPlace(doc, first(doc), at()).x, chartAnchor(doc, first(doc), at())]).toEqual([600, { c: 6, r: 5 }]);
  });
  it('leaves an old chart without an anchor on its stored pixels after a resize', () => {
    const { doc, id, at } = made();
    doc.transact(() => {
      const { at: _anchor, ...rest } = at();
      ((doc.getMap('book').get('sheets') as Y.Map<Y.Map<Y.Map<ChartData>>>).get(first(doc))!.get('charts') as Y.Map<ChartData>).set(id, rest);
    });
    doc.transact(() => setSize(doc, first(doc), 'col', 1, 160));
    expect(at().x).toBe(500);
    expect(chartPlace(doc, first(doc), at())).toEqual({ x: 500, y: 120, w: 480, h: 300 });
  });
  it('sits on the visible grid when a row above it is hidden, and stores a drag back in unhidden pixels', () => {
    const { doc, at } = made();
    const view = {
      x: (c: number) => c * 100,
      y: (r: number) => (r <= 2 ? r * 24 : (r - 1) * 24),
      col: (px: number) => Math.max(0, Math.floor(px / 100)),
      row: (px: number) => { const r = Math.max(0, Math.floor(px / 24)); return r >= 2 ? r + 1 : r; },
    };
    expect(chartPlace(doc, first(doc), at(), view)).toEqual({ x: 500, y: 96, w: 480, h: 300 });
    expect(chartStore(doc, first(doc), 500, 96, view)).toEqual({ x: 500, y: 120 });
    expect(chartPlace(doc, first(doc), at())).toEqual({ x: 500, y: 120, w: 480, h: 300 });
  });
  it('goes through the agent\'s own row and column tools', () => {
    const { doc, at } = made();
    expect(tool(doc, 'insert_rows_columns', { what: 'rows', at: 1, count: 1 }).ok).toBe(true);
    expect(at().range).toBe('A2:C5');
    expect(tool(doc, 'delete_rows_columns', { what: 'columns', at: 'B', count: 1 }).ok).toBe(true);
    expect(at().range).toBe('A2:B5');
  });
});

describe('charts in the listing the model reads', () => {
  it('lists each chart under its sheet with its id, type, range, title and place', () => {
    const doc = sheet(SALES), a = add(doc, { range: 'A1:C4', type: 'line', title: 'Revenue by month', anchor: 'G2' }), b = add(doc, { range: 'A1:A4,C1:C4', type: 'stacked_column', anchor: 'G20' });
    const text = sheetKit.outline(doc);
    expect(text).toContain(`chart ${a}: line, A1:C4, "Revenue by month", at G2`);
    expect(text).toContain(`chart ${b}: stacked column, A1:A4,C1:C4, no title, at G20`);
    expect(text.indexOf('A4:')).toBeLessThan(text.indexOf(`chart ${a}`));
    expect(chartLines(doc, first(doc)).split('\n')).toHaveLength(2);
    expect(chartLines(sheet(SALES), first(doc))).toBe('');
    expect(findChart(doc, 'revenue by month')!.id).toBe(a);
    expect(findChart(doc, `[${b}]`)!.id).toBe(b);
    expect(findChart(doc, 'nothing like it')).toBeNull();
  });
  it('lists a chart on a sheet with no cells, saying why it cannot draw', () => {
    const doc = sheet(SALES), id = add(doc, { range: 'A1:C4', type: 'column' });
    tool(doc, 'clear_cells', { range: 'A1:C4' });
    expect(sheetKit.outline(doc)).toContain(`empty\nchart ${id}: column, A1:C4, no title, at D1 (cannot draw: Nothing to draw yet: A1:C4 is empty.`);
  });
});

describe('charts and their sheet', () => {
  it('are copied with the sheet under new ids, and go when the sheet goes', () => {
    const doc = sheet(SALES), id = add(doc, { range: 'A1:C4', type: 'column', title: 'Sales' });
    let copy = '';
    doc.transact(() => { copy = copySheet(doc, first(doc)); });
    const [[copied, d]] = listCharts(doc, copy) as [[string, ChartData]];
    expect(copied).not.toBe(id);
    expect(d).toEqual(getChart(doc, first(doc), id));
    expect(readChart(doc, copy, d).series[0]!.values).toEqual([100, 120, 90]);
    doc.transact(() => deleteSheet(doc, copy));
    expect(findChart(doc, copied)).toBeNull();
    expect(findChart(doc, id)!.sheet).toBe(first(doc));
  });
  it('redraw from the cells as they are now', () => {
    const doc = sheet(SALES), id = add(doc, { range: 'A1:C4', type: 'column', data_labels: true });
    expect(chartSvg(doc, first(doc), id)).toContain('>120<');
    tool(doc, 'set_cells', { start: 'B3', rows: [[345]] });
    expect(chartSvg(doc, first(doc), id)).toContain('>345<');
  });
});

describe('the cash flow template', () => {
  it('comes with a chart of the closing balance, read from months that run across', () => {
    const doc = fromTemplate(sheetKit, SHEET_TEMPLATES.find(t => t.id === 'sheet-cash-flow-forecast')!), id = first(doc);
    const [[cid, d]] = listCharts(doc, id) as [[string, ChartData]];
    const r = readChart(doc, id, d);
    expect(r.problem).toBeUndefined();
    expect([r.seriesIn, r.headers, r.labels]).toEqual(['rows', true, true]);
    expect(r.series.map(s => s.name)).toEqual(['Closing balance']);
    expect(r.categories).toHaveLength(12);
    expect(r.categories[0]).toBe('Jan 2027');
    expect(r.series[0]!.values.every(v => typeof v === 'number')).toBe(true);
    expect(chartAnchor(doc, id, d)).toEqual({ c: 0, r: 25 });
    sound(chartSvg(doc, id, cid));
  });
});

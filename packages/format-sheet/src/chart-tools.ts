// The agent's tools for charts: add one, change one, remove one. They store exactly what a person's hands store
// through the chart editor, and each answer says how the range was read so a wrong guess can be put right.
import type * as Y from 'yjs';
import { z } from 'zod';
import { fail, type FormatTool, type ToolResult } from '@telloffice/kernel/kit';
import { colour } from '@telloffice/kernel/look';
import { cellKey, parseCell } from './ref.ts';
import { calcFor, ensureBook, findSheet, sheetIds, sheetName } from './book.ts';
import {
  CHART_PALETTES, CHART_SIZE, CHART_TYPES, CHART_TYPE_LABELS, LEGEND_PLACES, addChart, areasName, changeChart, chartAnchor, chartPartId, chartSummary, findChart, listCharts,
  parseAreas, readChart, removeChart, type ChartData, type ChartPatch, type ChartType, type LegendPlace,
} from './charts.ts';

const ok = (message: string, changed: string[] = []): ToolResult => ({ ok: true, message, changed });
const quote = (s: string) => JSON.stringify(s);
const sheetList = (doc: Y.Doc) => sheetIds(doc).map(id => `${quote(sheetName(doc, id))} [${id}]`).join(', ');
const kind = (t: ChartType) => CHART_TYPE_LABELS[t].toLowerCase();
const article = (t: ChartType) => (t === 'area' ? 'an' : 'a');
const badRange = (text: string) => `${quote(text)} is not a range I can chart. Write it like A1:D13, with the header row and the label column inside it. When the labels and the numbers are apart, join the blocks with a comma: A1:A13,D1:D13.`;
const WHEN = 'column: compare amounts across a few categories. stacked_column: the parts of each category add up to a whole worth seeing. bar: long category names, or a ranking. line: change over time, many points, or several series to compare. area: one or two series over time where the amount under the line matters. pie or doughnut: the shares of one total, with about eight slices at most and nothing below zero. scatter: how two columns of numbers relate; the first column is the position along the bottom.';

const options = {
  title: z.string().max(120).optional().describe('Shown above the chart. Say what it shows, as in "Revenue by month". An empty text takes the title off.'),
  series_in: z.enum(['auto', 'columns', 'rows']).optional().describe('Whether each series is a column of the range (the usual table) or a row (months running across). Leave out to have it worked out.'),
  first_row_is_headers: z.union([z.boolean(), z.literal('auto')]).optional().describe('Whether the first row (first column when series are in rows) holds the series names. Leave out to have it worked out from the cells.'),
  first_column_is_labels: z.union([z.boolean(), z.literal('auto')]).optional().describe('Whether the first column (first row when series are in rows) holds the labels of the points. Leave out to have it worked out from the cells.'),
  legend: z.enum(['auto', ...LEGEND_PLACES]).optional().describe('Where the key to the colours goes. Left out, it sits under a chart with several series and is not drawn for one.'),
  x_axis_title: z.string().max(80).optional().describe('A caption along the bottom, such as "Month". Not drawn on pie and doughnut charts.'),
  y_axis_title: z.string().max(80).optional().describe('A caption up the side, such as "Sales in dollars".'),
  data_labels: z.boolean().optional().describe('Write each amount beside its bar, point or slice. Good for a few points, crowded for many.'),
  palette: z.enum(CHART_PALETTES.map(p => p.id) as [string, ...string[]]).optional().describe('A ready set of colours: classic has many distinct colours; the ones named after a colour are shades of it.'),
  colours: z.array(z.string()).max(12).optional().describe('Your own colours for the series in order, as names (teal, navy, orange) or "#RRGGBB". Use instead of palette, for example to match the colours of the table.'),
};
type Options = { title?: string; series_in?: 'auto' | 'columns' | 'rows'; first_row_is_headers?: boolean | 'auto'; first_column_is_labels?: boolean | 'auto'; legend?: 'auto' | LegendPlace; x_axis_title?: string; y_axis_title?: string; data_labels?: boolean; palette?: string; colours?: string[] };
type Place = { anchor?: string; width?: number; height?: number };
const placeArgs = {
  anchor: z.string().optional().describe('The cell its top-left corner sits on, for example G2. Leave out to put a new chart just right of its data.'),
  width: z.number().min(CHART_SIZE.minW).max(CHART_SIZE.maxW).optional().describe(`In pixels. The usual chart is ${CHART_SIZE.w} wide.`),
  height: z.number().min(CHART_SIZE.minH).max(CHART_SIZE.maxH).optional().describe(`In pixels. The usual chart is ${CHART_SIZE.h} tall.`),
};

/** The options of a tool call as they are stored. A text comes back when one of them cannot be used. */
function patchOf(input: Options & Place): ChartPatch | string {
  const p: ChartPatch = {};
  if (input.title !== undefined) p.title = input.title.trim() || null;
  if (input.series_in !== undefined) p.seriesIn = input.series_in === 'auto' ? null : input.series_in;
  if (input.first_row_is_headers !== undefined) p.headers = input.first_row_is_headers === 'auto' ? null : input.first_row_is_headers;
  if (input.first_column_is_labels !== undefined) p.labels = input.first_column_is_labels === 'auto' ? null : input.first_column_is_labels;
  if (input.legend !== undefined) p.legend = input.legend === 'auto' ? null : input.legend;
  if (input.x_axis_title !== undefined) p.xTitle = input.x_axis_title.trim() || null;
  if (input.y_axis_title !== undefined) p.yTitle = input.y_axis_title.trim() || null;
  if (input.data_labels !== undefined) p.dataLabels = input.data_labels || null;
  if (input.palette !== undefined) { p.palette = input.palette === 'classic' ? null : input.palette; if (input.colours === undefined) p.colours = null; }
  if (input.colours !== undefined) {
    const list: string[] = [];
    for (const name of input.colours) { const c = colour(name); if (!c) return `${quote(name)} is not a colour I know. Use a name such as teal, navy, orange, green, purple, red or grey, or "#RRGGBB".`; list.push(c); }
    p.colours = list.length ? list : null;
  }
  if (input.anchor !== undefined) { const at = parseCell(input.anchor.trim().replace(/\$/g, '')); if (!at) return `${quote(input.anchor)} is not a cell. Give the anchor as one cell, such as G2.`; p.at = at; }
  if (input.width !== undefined) p.w = input.width;
  if (input.height !== undefined) p.h = input.height;
  return p;
}
const spot = (doc: Y.Doc, sheet: string, d: ChartData) => { const at = chartAnchor(doc, sheet, d); return cellKey(at.c, at.r); };
function chartList(doc: Y.Doc): string {
  const all = sheetIds(doc).flatMap(s => listCharts(doc, s).map(([id, d]) => `${id} (${kind(d.type)}${d.title ? `, ${quote(d.title)}` : ''}, on ${quote(sheetName(doc, s))})`));
  return all.length ? `The charts are: ${all.join('; ')}.` : 'There are no charts in this workbook yet; add one with add_chart.';
}

const addTool: FormatTool = {
  name: 'add_chart', label: 'Drawing a chart',
  description: `Draw a chart from a table of cells. It sits on the sheet beside its data and redraws itself whenever those cells change, so never build a chart out of cells or type its numbers twice. Give the range with its header row and its label column inside it, as in A1:D13, and leave total rows out. Which type to use. ${WHEN} Give it a title that says what it shows.`,
  schema: z.object({
    sheet: z.string().optional().describe('Sheet name or id. Leave out to use the first sheet.'),
    range: z.string().describe('The cells to draw, for example A1:D13. Join blocks that are apart with a comma, as in A1:A13,D1:D13 for the labels and the fourth column.'),
    type: z.enum(CHART_TYPES),
    ...options, ...placeArgs,
  }),
  run(doc, input: { sheet?: string; range: string; type: ChartType } & Options & Place) {
    ensureBook(doc);
    const bang = input.range.lastIndexOf('!'), ref = bang > 0 ? input.range.slice(0, bang) : input.sheet, text = bang > 0 ? input.range.slice(bang + 1) : input.range;
    const sheet = findSheet(doc, ref);
    if (!sheet) return fail(`There is no sheet called ${quote(ref ?? '')}. The sheets are: ${sheetList(doc)}. Use one of those names.`);
    const areas = parseAreas(text);
    if (!areas) return fail(badRange(text));
    const patch = patchOf(input);
    if (typeof patch === 'string') return fail(patch);
    const name = sheetName(doc, sheet), range = areasName(areas);
    const draft: ChartData = { type: input.type, range, x: 0, y: 0, w: CHART_SIZE.w, h: CHART_SIZE.h, ...(patch.seriesIn ? { seriesIn: patch.seriesIn } : {}), ...(typeof patch.headers === 'boolean' ? { headers: patch.headers } : {}), ...(typeof patch.labels === 'boolean' ? { labels: patch.labels } : {}) };
    const first = readChart(doc, sheet, draft, calcFor(doc));
    if (first.problem) return fail(`No chart was added. ${first.problem.replace(/^Nothing to draw yet: /, '')} Fill the cells first, or give the range that holds the numbers.`);
    const id = addChart(doc, sheet, { ...patch, type: input.type, range });
    const made = listCharts(doc, sheet).find(([k]) => k === id)![1];
    return ok(`Added chart ${id} on ${quote(name)}: ${article(made.type)} ${kind(made.type)} chart of ${range}${made.title ? ` titled ${quote(made.title)}` : ''}, at ${spot(doc, sheet, made)}. ${chartSummary(made, readChart(doc, sheet, made, calcFor(doc)))}`, [chartPartId(sheet, id)]);
  },
};

const changeTool: FormatTool = {
  name: 'change_chart', label: 'Changing a chart',
  description: `Change a chart that is already on a sheet: its type, range, title, options, place or size. Name it by the id in the listing, as in c_ab12. Give only what should change; everything else stays as it is. When the cells behind a chart change you do not need this tool, because a chart redraws itself. Which type to use. ${WHEN}`,
  schema: z.object({
    chart: z.string().describe('The chart id from the listing, for example c_ab12.'),
    range: z.string().optional().describe('New cells to draw, on the chart\'s own sheet.'),
    type: z.enum(CHART_TYPES).optional(),
    ...options, ...placeArgs,
  }),
  run(doc, input: { chart: string; range?: string; type?: ChartType } & Options & Place) {
    const hit = findChart(doc, input.chart);
    if (!hit) return fail(`There is no chart called ${quote(input.chart)}. ${chartList(doc)}`);
    const name = sheetName(doc, hit.sheet), patch = patchOf(input);
    if (typeof patch === 'string') return fail(patch);
    if (input.type) patch.type = input.type;
    if (input.range !== undefined) {
      const bang = input.range.lastIndexOf('!'), text = bang > 0 ? input.range.slice(bang + 1) : input.range;
      if (bang > 0 && findSheet(doc, input.range.slice(0, bang)) !== hit.sheet) return fail(`A chart draws cells of its own sheet, and ${hit.id} is on ${quote(name)}. Give a range on that sheet, or remove this chart and add one on the other sheet.`);
      const areas = parseAreas(text);
      if (!areas) return fail(badRange(text));
      patch.range = areasName(areas);
    }
    if (!Object.keys(patch).length) return fail('Nothing to change was given. Say what should change: type, range, title, legend, axis titles, data labels, colours, anchor, width or height.');
    const was = hit.data, now = changeChart(doc, hit.sheet, hit.id, patch);
    if (!now) return fail(`There is no chart called ${quote(input.chart)}. ${chartList(doc)}`);
    if (JSON.stringify(was) === JSON.stringify(now)) return ok(`Chart ${hit.id} on ${quote(name)} was already like that; nothing changed.`);
    const said: string[] = [];
    if (was.type !== now.type) said.push(`type to ${kind(now.type)}`);
    if (was.range !== now.range) said.push(`range to ${now.range}`);
    if (was.title !== now.title) said.push(now.title ? `title to ${quote(now.title)}` : 'title removed');
    if (was.x !== now.x || was.y !== now.y) said.push(`moved to ${spot(doc, hit.sheet, now)}`);
    if (was.w !== now.w || was.h !== now.h) said.push(`size to ${now.w} by ${now.h}`);
    const rest = (['headers', 'labels', 'seriesIn', 'legend', 'xTitle', 'yTitle', 'dataLabels', 'palette', 'colours'] as const).filter(k => JSON.stringify(was[k]) !== JSON.stringify(now[k]));
    const words: Record<(typeof rest)[number], string> = { headers: 'headers', labels: 'labels', seriesIn: 'series direction', legend: 'legend', xTitle: 'bottom axis title', yTitle: 'side axis title', dataLabels: 'data labels', palette: 'colours', colours: 'colours' };
    if (rest.length) said.push([...new Set(rest.map(k => words[k]))].join(', '));
    return ok(`Changed chart ${hit.id} on ${quote(name)}: ${said.join('; ')}. ${chartSummary(now, readChart(doc, hit.sheet, now, calcFor(doc)))}`, [chartPartId(hit.sheet, hit.id)]);
  },
};

const removeTool: FormatTool = {
  name: 'remove_chart', label: 'Removing a chart',
  description: 'Take a chart off its sheet. The cells it was drawn from are not touched. Name it by the id in the listing, as in c_ab12.',
  schema: z.object({ chart: z.string().describe('The chart id from the listing, for example c_ab12.') }),
  run(doc, input: { chart: string }) {
    const hit = findChart(doc, input.chart);
    if (!hit) return fail(`There is no chart called ${quote(input.chart)}. ${chartList(doc)}`);
    removeChart(doc, hit.sheet, hit.id);
    return ok(`Removed chart ${hit.id}${hit.data.title ? ` (${quote(hit.data.title)})` : ''} from ${quote(sheetName(doc, hit.sheet))}. Its cells are as they were.`, [chartPartId(hit.sheet, hit.id)]);
  },
};

export const CHART_TOOLS: FormatTool[] = [addTool, changeTool, removeTool];
/** A line for the system prompt, so the model knows charts exist and how they are listed. */
export const CHART_PROMPT_NOTE = 'Charts: when the person asks for a chart, graph or plot, or asks for a report or dashboard where a picture makes the table clearer, draw it with add_chart from the table\'s range. Charts on a sheet are listed under its rows, as in "chart c_ab12: line, A1:D13, "Revenue by month", at G2"; use that id with change_chart and remove_chart. A chart follows its cells by itself: to change what it shows, change the cells.';

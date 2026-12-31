// The agent's tools for a deck. Each does one small thing, names slides and parts by id, and says exactly what it changed.
import * as Y from 'yjs';
import { z } from 'zod';
import { fail, type FormatTool, type ToolResult } from '@telloffice/kernel/kit';
import { FONT_NAMES_NOTE, colour } from '@telloffice/kernel/look';
import { CHARTS, H, SHAPES, TOKENS, TRANSITIONS, W, chartOf, type Part } from './types.ts';
import { LAYOUTS, layoutOf, type Content } from './layouts.ts';
import { THEMES, themeOf } from './themes.ts';
import { MAX_PARTS, MAX_SLIDES, addPart, addSlide, applyContent, deleteSlide, duplicateSlide, ensureDeck, findPart, findSlide, fromOf, getSlide, getSlides, moveSlide, orderPart, readChartLink, readLinked, removePart, setBackground, setNotes, setSteps, setTheme, setTransition, slideIds, tabAllowed, themeId, updatePart } from './deck.ts';
import { drawSlide } from './render.ts';
import { partLine, slideText } from './outline.ts';

const ok = (message: string, changed: string[] = []): ToolResult => ({ ok: true, message, changed });
const slideRef = z.union([z.string(), z.number()]).describe('The id of a slide (it starts with sl_), or its number in the deck: 1 is the first slide.');
const noSlide = (doc: Y.Doc, ref: unknown) => `There is no slide ${JSON.stringify(ref)}. The deck has ${slideIds(doc).length} slide${slideIds(doc).length === 1 ? '' : 's'}${slideIds(doc).length ? `: ${slideIds(doc).map((id, i) => `${i + 1} [${id}]`).join(', ')}` : ''}.`;
const number = (doc: Y.Doc, id: string) => slideIds(doc).indexOf(id) + 1;
const ASSET = /^\/api\/assets\/[\w-]+$/;
const TEXT_NOTE = 'Text is light Markdown: start a line with "- " for a bullet (two spaces before it for a bullet one level in), "1. " for a numbered item, and use **bold**, *italic* and [a link](https://example.com). Put each paragraph on its own line.';

// ----- the words of a slide, shared by add_slide and set_slide
const words = (what: string) => z.string().max(4000).optional().describe(what);
const content = {
  title: words('The title of the slide. Keep it short: one line is best.'),
  subtitle: words('A line below the title. For the layouts title, section and closing.'),
  body: words(`The main text. ${TEXT_NOTE}`),
  left: words('The text of the left column. For the layouts two-columns and comparison.'),
  right: words('The text of the right column.'),
  left_heading: words('The heading of the left column. For the layout comparison.'),
  right_heading: words('The heading of the right column.'),
  picture: z.string().max(300).optional().describe('A picture that this server keeps: an address that starts with /api/assets/. You cannot get a picture from the web. Leave it out to make a place that the person fills.'),
  picture_alt: words('A few words that say what the picture shows, or what picture the person must add.'),
  caption: words('A line below a picture. For the layout picture.'),
  number: words('The large number, with its unit: "42%", "$1.2M", "3x". For the layout big-number.'),
  label: words('What the number counts. For the layout big-number.'),
  quote: words('The quoted words, with no quote marks. For the layout quote.'),
  attribution: words('Who said it. For the layout quote.'),
  items: z.array(z.object({ heading: z.string().max(200).optional(), text: z.string().max(1000).optional() })).max(5).optional().describe('For the layouts cards (2 to 4 items) and steps (3 to 5 items, in order): each item has a short heading and a few words of text.'),
  rows: z.array(z.array(z.string().max(300)).max(8)).max(12).optional().describe('For the layout table: the rows, each a list of cell texts. 8 columns and 12 rows at most.'),
  header: z.boolean().optional().describe('For the layout table: false when the first row is not a heading row.'),
};
type ContentInput = { [K in keyof typeof content]?: unknown };
/** The content fields of an input, or the reason they cannot be used. */
function contentFrom(input: ContentInput): Content | string {
  const c: Record<string, unknown> = {};
  for (const k of Object.keys(content)) if ((input as Record<string, unknown>)[k] !== undefined) c[k] = (input as Record<string, unknown>)[k];
  if (typeof c.picture === 'string' && c.picture && !ASSET.test(c.picture)) return 'A picture must be one that this server keeps: an address that starts with /api/assets/. You cannot use a picture from the web. To make a place for a picture that the person fills, leave out "picture" and say what it must show in "picture_alt".';
  return c as Content;
}
const layoutArg = z.string().describe(`How the slide is laid out. One of: ${LAYOUTS.map(l => `${l.id} (${l.description}; takes ${l.uses.filter(u => u !== 'header' && u !== 'picture_alt').join(', ') || 'nothing'})`).join('; ')}.`);
const noLayout = (id: string) => `There is no layout called ${JSON.stringify(id)}. The layouts are: ${LAYOUTS.map(l => l.id).join(', ')}.`;
/** What the slide holds after a change, and a warning for each text that is too long for its box. */
function report(doc: Y.Doc, id: string): string {
  const slide = getSlide(doc, id)!, drawn = drawSlide(themeOf(themeId(doc)), slide), over = drawn.parts.filter(p => p.over && p.role !== 'deco');
  const parts = slide.parts.filter(p => p.role !== 'deco').map(p => `${p.role ?? p.kind} [${p.id}]`).join(', ');
  const unused = unusedNote(slide.layout, slide);
  return `${parts ? ` Its parts: ${parts}.` : ''}${over.length ? ` Too long for its box, even at the smallest size: ${over.map(p => `${p.role ?? p.kind} [${p.id}]`).join(', ')}. Use fewer words, or put the rest on a new slide.` : ''}${unused}`;
}
function unusedNote(layoutId: string, slide: { parts: Part[] }): string {
  const free = slide.parts.filter(p => !p.role && p.kind === 'text').length;
  return layoutId !== 'blank' && free > 3 ? ' This slide has many free text parts; a layout keeps text in line better.' : '';
}

const readSlides: FormatTool = {
  name: 'read_slides', label: 'Reading the deck',
  description: 'Read slides in full: each part with its id, its place and all its text, and the speaker notes. Use it to check your work, or to see text that the listing in the prompt cut short. Changes nothing.',
  schema: z.object({ slides: z.array(slideRef).max(40).optional().describe('The slides to read. Leave out to read all of them.') }),
  run(doc, input: { slides?: (string | number)[] }) {
    const all = getSlides(doc);
    if (!all.length) return ok('The deck has no slides.');
    const want = input.slides?.length ? input.slides.map(r => findSlide(doc, r)) : all.map(s => s.id);
    const bad = input.slides?.find((r, i) => !want[i]);
    if (bad !== undefined) return fail(noSlide(doc, bad));
    const theme = themeOf(themeId(doc));
    return ok(`Theme: ${theme.id}. The page is ${W} wide and ${H} high.\n${(want as string[]).map(id => slideText(getSlide(doc, id)!, number(doc, id), true)).join('\n')}`.slice(0, 40_000));
  },
};

const addSlideTool: FormatTool = {
  name: 'add_slide', label: 'Adding a slide',
  description: `Add one slide. Name a layout and give its words; the layout puts each part in its place, and text that is long gets a smaller size so that it stays in its box. ${TEXT_NOTE} One idea for each slide: at most 5 bullets of at most 12 words. Put the detail in the notes.`,
  schema: z.object({ layout: layoutArg, ...content, notes: z.string().max(10_000).optional().describe('Speaker notes: what the person says on this slide. The audience does not see them.'), after: z.union([slideRef, z.enum(['start', 'end'])]).optional().describe('The slide that the new slide follows, or "start" or "end". The default is "end".') }),
  run(doc, input: ContentInput & { layout: string; notes?: string; after?: string | number }) {
    ensureDeck(doc);
    const layout = layoutOf(input.layout);
    if (!layout) return fail(noLayout(input.layout));
    if (slideIds(doc).length >= MAX_SLIDES) return fail(`A deck holds ${MAX_SLIDES} slides at most.`);
    const c = contentFrom(input);
    if (typeof c === 'string') return fail(c);
    let index: number | undefined;
    if (input.after === 'start') index = 0;
    else if (input.after !== undefined && input.after !== 'end') { const at = findSlide(doc, input.after); if (!at) return fail(noSlide(doc, input.after)); index = slideIds(doc).indexOf(at) + 1; }
    const made = addSlide(doc, layout.id, c, { index, notes: input.notes });
    return ok(`Added slide ${number(doc, made.id)} [${made.id}] with the layout ${layout.id}.${report(doc, made.id)}`, [made.id]);
  },
};

const setSlide: FormatTool = {
  name: 'set_slide', label: 'Changing a slide',
  description: 'Change one slide: its words, its layout, its speaker notes, its background, its transition, or the parts that appear as steps. Give only what changes. An empty text ("") takes that piece away. A new layout puts the parts in new places and keeps the words. Parts keep their ids.',
  schema: z.object({ slide: slideRef, layout: layoutArg.optional(), ...content, notes: z.string().max(10_000).optional().describe('New speaker notes. They replace the old notes.'), background: z.string().optional().describe(`The background of this slide: a colour of the theme (${TOKENS.filter(t => t !== 'on-accent' && t !== 'line' && t !== 'ink' && t !== 'muted').join(', ')}), a colour as #RRGGBB, or "default" for the background of the theme.`), transition: z.enum(TRANSITIONS).optional().describe('How this slide enters in present mode: none, fade or slide. A missing value is fade.'), steps: z.array(z.string()).max(80).optional().describe('Part ids that appear one at a time in present mode, in this order. An empty list shows every part at once.') }),
  run(doc, input: ContentInput & { slide: string | number; layout?: string; notes?: string; background?: string; transition?: (typeof TRANSITIONS)[number]; steps?: string[] }) {
    const id = findSlide(doc, input.slide);
    if (!id) return fail(noSlide(doc, input.slide));
    if (input.layout !== undefined && !layoutOf(input.layout)) return fail(noLayout(input.layout));
    if (input.steps !== undefined) {
      const have = new Set(getSlide(doc, id)!.parts.map(p => p.id)), bad = input.steps.find(x => !have.has(x));
      if (bad) return fail(`There is no part ${JSON.stringify(bad)} on slide ${number(doc, id)}. Read the deck for the ids.`);
    }
    const c = contentFrom(input);
    if (typeof c === 'string') return fail(c);
    let background: string | null | undefined;
    if (input.background !== undefined) {
      background = (TOKENS as readonly string[]).includes(input.background) ? input.background : colour(input.background);
      if (background === undefined) return fail(`${JSON.stringify(input.background)} is not a colour I know. Use a colour of the theme (accent, surface, background), a value such as #1F2937, or "default".`);
    }
    const did: string[] = [], changed = new Set<string>();
    if (Object.keys(c).length || input.layout !== undefined) {
      const r = applyContent(doc, id, c, input.layout);
      for (const x of [...r.added, ...r.changed]) changed.add(x);
      if (input.layout !== undefined) did.push(`layout ${input.layout}`);
      if (r.added.length || r.changed.length || r.removed.length) did.push(`${r.added.length + r.changed.length} part${r.added.length + r.changed.length === 1 ? '' : 's'} set${r.removed.length ? `, ${r.removed.length} removed` : ''}`);
    }
    if (input.notes !== undefined) { setNotes(doc, id, input.notes); did.push('notes'); }
    if (background !== undefined) { setBackground(doc, id, background); did.push('background'); }
    if (input.transition !== undefined) { setTransition(doc, id, input.transition); did.push(`transition ${input.transition}`); }
    if (input.steps !== undefined) { setSteps(doc, id, input.steps); did.push(input.steps.length ? `steps ${input.steps.join(', ')}` : 'no steps'); }
    if (!did.length) return fail('Nothing to change: give a layout, some words, notes, a background, a transition or steps.');
    return ok(`Changed slide ${number(doc, id)} [${id}]: ${did.join('; ')}.${report(doc, id)}`, [id, ...changed]);
  },
};

// ----- parts that are put on a slide freely
const look = {
  size: z.number().min(6).max(300).optional().describe('The size of the text in points. With shrink, it is the largest size.'),
  shrink: z.boolean().optional().describe('true (the default for the parts of a layout) makes long text smaller so that it stays in its box.'),
  color: z.string().optional().describe(`The colour of the text: a colour of the theme (${TOKENS.join(', ')}), a name such as red or navy, or #RRGGBB.`),
  fill: z.string().optional().describe('The colour inside a shape or behind a text, as for color. "none" takes it off.'),
  line: z.string().optional().describe('The colour of the outline of a shape, or of a line. "none" takes it off.'),
  line_width: z.number().min(0).max(40).optional().describe('How thick the outline is, in points.'),
  bold: z.boolean().optional(), italic: z.boolean().optional(),
  font: z.string().max(60).optional().describe(`"heading" or "body" for the fonts of the theme, or a font name. ${FONT_NAMES_NOTE}`),
  align: z.enum(['left', 'center', 'right']).optional(), valign: z.enum(['top', 'middle', 'bottom']).optional().describe('Where the text is in its box, from top to bottom.'),
};
const place = { x: z.number().describe(`From the left edge of the page, which is ${W} wide.`), y: z.number().describe(`From the top edge of the page, which is ${H} high.`), w: z.number().positive().describe('The width.'), h: z.number().positive().describe('The height.') };
/** The look fields of an input as the deck stores them, or the reason one is not right. */
function lookFrom(input: Record<string, unknown>): Record<string, unknown> | string {
  const out: Record<string, unknown> = {};
  for (const k of ['size', 'shrink', 'bold', 'italic', 'align', 'valign'] as const) if (input[k] !== undefined) out[k] = input[k];
  if (input.line_width !== undefined) out.lineWidth = input.line_width;
  if (typeof input.font === 'string') out.font = input.font.trim() || null;
  for (const k of ['color', 'fill', 'line'] as const) {
    const v = input[k];
    if (typeof v !== 'string') continue;
    const c = (TOKENS as readonly string[]).includes(v.trim().toLowerCase()) ? v.trim().toLowerCase() : colour(v, k === 'fill');
    if (c === undefined) return `${JSON.stringify(v)} is not a colour I know. Use a colour of the theme (${TOKENS.join(', ')}), a name such as red, blue or grey, or a value such as #1F2937.`;
    out[k] = c;
  }
  return out;
}

const addElement: FormatTool = {
  name: 'add_element', label: 'Adding to a slide',
  description: `Put one more part on a slide at a place that you give: a text box, a shape, a place for a picture, a table, or a chart. A table or a chart can follow a range of a sheet tab in this file with from_tab and from_range. Use it for what no layout has, such as a label on a picture or an arrow. For the usual title and text of a slide, use add_slide and set_slide, because a layout keeps them in line. The page is ${W} wide and ${H} high, and 56 from each side is a good margin.`,
  schema: z.object({ slide: slideRef, kind: z.enum(['text', 'shape', 'image', 'table', 'chart']), ...place, text: z.string().max(4000).optional().describe(`For a text box, or words inside a shape. ${TEXT_NOTE}`), shape: z.enum(SHAPES).optional().describe('For a shape. A line and an arrow go from the top-left corner of the box to its bottom-right corner.'), picture: content.picture, picture_alt: content.picture_alt, rows: content.rows, header: content.header, from_tab: z.string().max(40).optional().describe('For a table or a chart: the id of a sheet tab in this file. The part then shows that range and follows it.'), from_sheet: z.string().max(60).optional().describe('For a linked table or chart: the sheet id or name. Leave out for the first sheet.'), from_range: z.string().max(40).optional().describe('For a linked table or chart: the cells, such as A1:B4. A table shows 12 rows and 8 columns at most. A chart draws at most 5000 points and 24 series, and says so.'), chart: z.enum(CHARTS).optional().describe('For a chart: column, stacked_column, bar, line, area, pie, doughnut or scatter. The default is column.'), ...look }),
  run(doc, input: Record<string, any>) {
    const id = findSlide(doc, input.slide);
    if (!id) return fail(noSlide(doc, input.slide));
    if (getSlide(doc, id)!.parts.length >= MAX_PARTS) return fail(`A slide holds ${MAX_PARTS} parts at most.`);
    const style = lookFrom(input);
    if (typeof style === 'string') return fail(style);
    if (input.kind === 'text' && !input.text?.trim()) return fail('A text box needs "text".');
    const wantsLink = (input.kind === 'table' || input.kind === 'chart') && (input.from_tab || input.from_range);
    const link = wantsLink ? fromOf({ tab: input.from_tab, sheet: input.from_sheet ?? '', range: input.from_range }) : undefined;
    if (wantsLink && !link) return fail(`A linked ${input.kind} needs from_tab as a tab id that starts with t_, and from_range as cells such as A1:B4.`);
    if (input.kind === 'chart' && !link) return fail('A chart needs from_tab as a tab id that starts with t_, and from_range as cells such as A1:B4.');
    if (link && !tabAllowed(link.tab, doc)) return fail(`A linked ${input.kind} can only follow a sheet tab of this file.`);
    if (input.kind === 'table' && !link && !input.rows?.length) return fail('A table needs "rows".');
    if (input.picture && !ASSET.test(input.picture)) return fail('A picture must be one that this server keeps: an address that starts with /api/assets/. Leave out "picture" and give "picture_alt" to make a place that the person fills.');
    const chart = input.kind === 'chart' ? (chartOf(input.chart) ?? 'column') : undefined;
    const part = addPart(doc, id, { kind: input.kind, x: input.x, y: input.y, w: input.w, h: input.h, ...(input.text !== undefined && input.kind !== 'image' && input.kind !== 'table' && input.kind !== 'chart' ? { text: input.text } : {}), ...(input.kind === 'shape' ? { shape: input.shape ?? 'rectangle' } : {}), ...(input.kind === 'image' ? { ...(input.picture ? { url: input.picture } : {}), alt: input.picture_alt ?? '', fit: 'cover' as const } : {}), ...(input.kind === 'table' ? { rows: link ? readLinked(link, doc) : input.rows, header: input.header !== false, ...(link ? { from: link } : {}) } : {}), ...(input.kind === 'chart' ? { chart, from: link } : {}), ...style } as Omit<Part, 'id'>);
    const shown = getSlide(doc, id)!.parts.find(p => p.id === part.id) ?? part;
    return ok(`Added ${partLine(shown)} on slide ${number(doc, id)} [${id}].`, [part.id]);
  },
};

const updateElement: FormatTool = {
  name: 'update_element', label: 'Changing a part',
  description: 'Change one part of a slide by its id: its text, its place and size, its look, or what is in front. Give only what changes. Use it for a part that add_element made, or to give one part of a layout its own look. To change the words of a slide, set_slide is the better tool.',
  schema: z.object({ id: z.string().describe('The id of the part (it starts with el_).'), x: place.x.optional(), y: place.y.optional(), w: place.w.optional(), h: place.h.optional(), text: z.string().max(4000).optional(), picture: content.picture, picture_alt: content.picture_alt, rows: content.rows, header: content.header, from_tab: z.string().max(40).optional().describe('For a table or a chart: the id of a sheet tab in this file. Give from_range with it.'), from_sheet: z.string().max(60).optional().describe('For a linked table or chart: the sheet id or name.'), from_range: z.string().max(40).optional().describe('For a linked table or chart: the cells, such as A1:B4.'), chart: z.enum(CHARTS).optional().describe('For a chart: column, stacked_column, bar, line, area, pie, doughnut or scatter.'), unlink: z.boolean().optional().describe('For a linked table or chart: true keeps the current cells or picture and stops following the sheet.'), ...look, order: z.enum(['front', 'back', 'forward', 'backward']).optional().describe('Put the part in front of the other parts, or behind them.') }),
  run(doc, input: Record<string, any>) {
    const at = findPart(doc, input.id);
    if (!at) return fail(`There is no part with the id ${JSON.stringify(input.id)}. Read the deck for the ids.`);
    const style = lookFrom(input);
    if (typeof style === 'string') return fail(style);
    if (input.picture && !ASSET.test(input.picture)) return fail('A picture must be one that this server keeps: an address that starts with /api/assets/.');
    const patch: Record<string, unknown> = { ...style };
    for (const k of ['x', 'y', 'w', 'h', 'text', 'rows', 'header'] as const) if (input[k] !== undefined) patch[k] = input[k];
    if (input.picture !== undefined) patch.url = input.picture || null;
    if (input.picture_alt !== undefined) patch.alt = input.picture_alt;
    if (input.chart !== undefined) {
      if (at.part.kind !== 'chart') return fail('Only a chart has a chart type.');
      if (!chartOf(input.chart)) return fail('A chart type is column, stacked_column, bar, line, area, pie, doughnut or scatter.');
      patch.chart = input.chart;
    }
    if (input.unlink) {
      const link = fromOf(at.part.from);
      if ((at.part.kind !== 'table' && at.part.kind !== 'chart') || !link) return fail('That part is not a table or a chart that follows a sheet.');
      patch.from = null;
      if (at.part.kind === 'table') patch.rows = readLinked(link, doc);
      else { const drawn = readChartLink(link, chartOf(at.part.chart) ?? 'column', doc, at.part.w, at.part.h); patch.url = drawn.svg; patch.alt = drawn.summary; }
    } else if (input.from_tab !== undefined || input.from_range !== undefined || input.from_sheet !== undefined) {
      if (at.part.kind !== 'table' && at.part.kind !== 'chart') return fail('Only a table or a chart can follow a sheet.');
      const cur = fromOf(at.part.from), link = fromOf({ tab: input.from_tab ?? cur?.tab, sheet: input.from_sheet ?? cur?.sheet ?? '', range: input.from_range ?? cur?.range });
      if (!link) return fail(`A linked ${at.part.kind} needs from_tab as a tab id that starts with t_, and from_range as cells such as A1:B4.`);
      if (!tabAllowed(link.tab, doc)) return fail(`A linked ${at.part.kind} can only follow a sheet tab of this file.`);
      patch.from = link;
    }
    if (!Object.keys(patch).length && !input.order) return fail('Nothing to change: give a text, a place, a look or an order.');
    const part = Object.keys(patch).length ? updatePart(doc, input.id, patch)! : at.part;
    if (input.order) orderPart(doc, input.id, input.order);
    const shown = getSlide(doc, at.slide)!.parts.find(p => p.id === part.id) ?? part;
    const over = drawSlide(themeOf(themeId(doc)), getSlide(doc, at.slide)!).parts.find(p => p.id === part.id)?.over;
    return ok(`Changed ${partLine(shown)} on slide ${number(doc, at.slide)}.${over ? ' The text is too long for the box, even at the smallest size: use fewer words or make the box larger.' : ''}`, [part.id]);
  },
};

const deleteElements: FormatTool = {
  name: 'delete_elements', label: 'Removing parts',
  description: 'Remove parts from slides by their ids. To remove a full slide, use delete_slides.',
  schema: z.object({ ids: z.array(z.string()).min(1).max(60) }),
  run(doc, input: { ids: string[] }) {
    const gone = input.ids.filter(id => removePart(doc, id)), missing = input.ids.filter(id => !gone.includes(id));
    if (!gone.length) return fail(`None of those parts exist: ${missing.join(', ')}. Read the deck for the ids.`);
    return ok(`Removed ${gone.length} part${gone.length === 1 ? '' : 's'}.${missing.length ? ` Not found: ${missing.join(', ')}.` : ''}`);
  },
};

const moveSlideTool: FormatTool = {
  name: 'move_slide', label: 'Moving a slide',
  description: 'Move one slide to a new position in the deck.',
  schema: z.object({ slide: slideRef, position: z.number().int().min(1).describe('The new number of the slide: 1 makes it the first.') }),
  run(doc, input: { slide: string | number; position: number }) {
    const id = findSlide(doc, input.slide);
    if (!id) return fail(noSlide(doc, input.slide));
    moveSlide(doc, id, input.position - 1);
    return ok(`Slide [${id}] is now number ${number(doc, id)} of ${slideIds(doc).length}.`, [id]);
  },
};
const duplicateSlideTool: FormatTool = {
  name: 'duplicate_slide', label: 'Copying a slide',
  description: 'Make a copy of a slide, directly after it. Use it to make a second slide with the same layout and look, then change the words with set_slide.',
  schema: z.object({ slide: slideRef }),
  run(doc, input: { slide: string | number }) {
    const id = findSlide(doc, input.slide);
    if (!id) return fail(noSlide(doc, input.slide));
    if (slideIds(doc).length >= MAX_SLIDES) return fail(`A deck holds ${MAX_SLIDES} slides at most.`);
    const copy = duplicateSlide(doc, id);
    return ok(`Copied slide ${number(doc, id)}. The copy is slide ${number(doc, copy)} [${copy}].${report(doc, copy)}`, [copy]);
  },
};
const deleteSlides: FormatTool = {
  name: 'delete_slides', label: 'Removing slides',
  description: 'Remove slides from the deck.',
  schema: z.object({ slides: z.array(slideRef).min(1).max(100) }),
  run(doc, input: { slides: (string | number)[] }) {
    const ids = input.slides.map(r => findSlide(doc, r)), bad = input.slides.find((_, i) => !ids[i]);
    if (bad !== undefined) return fail(noSlide(doc, bad));
    for (const id of new Set(ids as string[])) deleteSlide(doc, id);
    return ok(`Removed ${new Set(ids).size} slide${new Set(ids).size === 1 ? '' : 's'}. The deck has ${slideIds(doc).length} now.`);
  },
};
const setThemeTool: FormatTool = {
  name: 'set_theme', label: 'Changing the theme',
  description: `Change the theme of the deck: its fonts and colours. Each slide follows. The themes are: ${THEMES.map(t => `${t.id} (${t.description})`).join('; ')}.`,
  schema: z.object({ theme: z.string() }),
  run(doc, input: { theme: string }) {
    const theme = THEMES.find(t => t.id === input.theme.trim().toLowerCase() || t.name.toLowerCase() === input.theme.trim().toLowerCase());
    if (!theme) return fail(`There is no theme called ${JSON.stringify(input.theme)}. The themes are: ${THEMES.map(t => t.id).join(', ')}.`);
    setTheme(doc, theme.id);
    return ok(`The theme is now ${theme.id}: ${theme.description}.`, slideIds(doc));
  },
};

export const SLIDES_TOOLS: FormatTool[] = [readSlides, addSlideTool, setSlide, addElement, updateElement, deleteElements, moveSlideTool, duplicateSlideTool, deleteSlides, setThemeTool];

export const SLIDES_SYSTEM_PROMPT = `You work in a deck of slides. A person presents it to other people, so each slide must be clear from the back of a room.

How a deck works:
- A deck has slides in order. Each slide has an id that starts with sl_, and you can also name a slide by its number.
- A slide has a layout and parts. A part has an id that starts with el_. The parts of a layout have a job: title, body, left, right and so on.
- The theme sets the fonts and the colours of all slides. Do not set a font or a colour on a part unless the person asks for it.
- The page is ${W} wide and ${H} high.
- A slide can have a transition (none, fade or slide) and steps: part ids that appear one at a time in present mode. Set them with set_slide.
- A table or a chart can follow a range of a sheet tab in this file. Give add_element from_tab and from_range. For a chart, also give chart. read_slides shows the link, the type and the current values. Change the link with update_element, or set unlink to keep the current picture and stop following.

How to make good slides:
- Build each slide with add_slide and a layout. The layout puts the parts in line and keeps text in its box. Use add_element only for what no layout has.
- One idea for each slide. A title of a few words. At most 5 bullets, each at most 12 words. Whole sentences belong in the notes.
- Use different layouts in one deck: a title slide first, a section slide between parts, big-number for one figure, comparison for two options, steps for a process, cards for three or four points, quote for a quotation, closing at the end.
- Put what the person says in "notes", for each slide that needs it.
- You cannot get pictures. For a picture, use a picture layout and say in picture_alt what the picture must show. The person then adds it.
- When a tool says that a text is too long for its box, shorten the text or move some of it to a new slide.
- Numbers and facts come from the person or from the other tabs. Do not invent figures. If you need a figure that you do not have, write a clear placeholder such as "[add revenue]".

After you change the deck, say in one or two sentences what you did. Do not list each slide again.`;

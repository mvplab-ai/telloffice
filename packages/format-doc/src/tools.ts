// Agent tools for the Doc format. Each tool does one small thing, names blocks by stable id,
// and reports exactly what it changed. A bad call returns a plain message the model can act on.
import * as Y from 'yjs';
import { z } from 'zod';
import { BLOCK_TYPES, IMAGE_ALIGN, buildBlock, describe, findBlock, fragment, imageUrlOk, imageWidth, outline, plain, textNodes, topLevel, type BlockInput } from './model.ts';
import { MAX_COLS, MAX_ROWS, addColumn, addRow, grid, pipeRows, removeColumn, removeRow, setCell, setHeader, styleCells } from './table.ts';
import { FONT_NAMES_NOTE } from '@telloffice/kernel/look';
import { fontCss } from '@telloffice/kernel/look';
import { ALIGNMENTS, type Look, applyLook, colour, contentWidth, fontAround, formatBlock, formatRange, lookOf, paraBoxProblem, readParaBox, takeDocFont, type Alignment, type TextFormat } from './format.ts';
import { replaceInBlock } from './find.ts';
import { readStylesTool, setStyleTool } from './styles.ts';
import { readPageTool, setPageTool } from './page.ts';
import { readColumnsTool, setColumnsTool } from './columns.ts';

import { applyTool as apply, fail, type FormatTool, type ToolResult } from '@telloffice/kernel/kit';
export type { ToolResult };
export type DocTool<I = any> = FormatTool<I> & { readOnly?: boolean };

const IMAGE_URL = 'The address of the picture: one that starts with /api/assets/ (a file already stored with this document), or an https:// address';
const IMAGE_WIDTH = 'How wide the picture is: a share of the page width such as "50%", or pixels such as "320px". Leave out for its own size';
const block = z.object({
  type: z.enum(BLOCK_TYPES).describe('Kind of block'),
  text: z.string().optional().describe('Text for paragraph, heading, quote or code. Light Markdown is allowed inline: **bold**, *italic*, ~~struck through~~, <u>underlined</u>, `code`, [label](url). Do not put a leading # on headings'),
  level: z.number().int().min(1).max(3).optional().describe('Heading level 1 to 3. Only for headings'),
  items: z.array(z.string()).optional().describe('List items, one string per item. Only for bullet_list, numbered_list and checklist. Start an item with two spaces to put it one level under the item before it. For a checklist, start an item with [ ] or [x] to set the box; leave the mark out for an unticked item'),
  rows: z.array(z.array(z.string())).max(MAX_ROWS).optional().describe('Only for table: the rows, each an array of cell text, every row the same length. Cells take the same light Markdown as text. Give numbers and money as they should read, for example "£1,200"'),
  header: z.boolean().optional().describe('Only for table: false when the first row is not a header row. Left out, the first row is the header row'),
  url: z.string().optional().describe(`Only for image. ${IMAGE_URL}`),
  alt: z.string().optional().describe('Only for image: one sentence that says what the picture shows, for people who cannot see it'),
  caption: z.string().optional().describe('Only for image: a line shown under the picture'),
  width: z.union([z.string(), z.number()]).optional().describe(`Only for image. ${IMAGE_WIDTH}`),
  align: z.enum(ALIGNMENTS).optional().describe('Alignment. Leave out for the normal left alignment (a picture is centred unless told otherwise)'),
  font: z.string().optional().describe('Font name for this block. Leave out so the block uses the document font, unless a different font was asked for'),
  size: z.number().min(1).max(200).optional().describe('Font size in points. Leave out for the normal size of this kind of block'),
  color: z.string().optional().describe('Text colour as #RRGGBB or a plain name. Leave out for the normal colour'),
});
/** What is wrong with a block that was asked for, in words the model can act on, or null when it can be built. */
function problem(b: BlockInput): string | null {
  if (b.type === 'table') {
    const rows = b.rows?.length ? b.rows : pipeRows(b.text ?? '');
    if (!rows?.length) return 'A table needs "rows": an array of rows, each an array of cell text, for example [["Item","Cost"],["Design","£1,200"]].';
    if (Math.max(...rows.map(r => r.length)) > MAX_COLS) return `A table can have ${MAX_COLS} columns at most.`;
  }
  if (b.type === 'image') {
    if (!b.url?.trim()) return 'An image needs "url". Use the address the person gave, or one that starts with /api/assets/. If there is no picture to use, say so instead of inventing an address.';
    if (!imageUrlOk(b.url)) return `"${b.url.slice(0, 80)}" cannot be used as a picture. ${IMAGE_URL}.`;
    if (imageWidth(b.width) === undefined) return `"${b.width}" is not a width I can use. Give a share of the page such as "50%" or pixels such as "320px".`;
  }
  return null;
}
/** The look a new block asked for, or a message when its colour cannot be used. */
function lookFor(b: BlockInput): Look | string {
  const look: Look = {};
  if (b.align && b.align !== 'left') look.align = b.align;
  if (b.font) look.font = fontCss(b.font);
  if (b.size) look.size = `${b.size}pt`;
  if (b.color) { const c = colour(b.color); if (c === undefined) return `"${b.color}" is not a colour I can use. Give #RRGGBB or a plain name such as red, blue, green, grey.`; if (c) look.color = c; }
  return look;
}
const where = z.string().describe('Where to put it: the id of the block it should follow, or "start", or "end"');

const ids = (doc: Y.Doc) => topLevel(doc).map(n => String(n.getAttribute('id'))).join(', ') || '(none)';
function position(doc: Y.Doc, after: string): number | string {
  if (after === 'start') return 0;
  if (after === 'end') {
    // New content goes before any empty paragraphs left at the bottom, so the page does not gain blank lines above it.
    const all = fragment(doc).toArray();
    let at = all.length;
    while (at > 0) { const n = all[at - 1]; if (n instanceof Y.XmlElement && n.nodeName === 'paragraph' && textNodes(n).every(t => t.length === 0)) at--; else break; }
    return at;
  }
  const hit = findBlock(doc, after);
  return hit ? hit.index + 1 : `No block has the id "${after}". Use "start", "end" or one of: ${ids(doc)}`;
}

export const readDocument: DocTool<Record<string, never>> = {
  name: 'read_document', label: 'Reading the document', readOnly: true,
  description: 'Return the current document as one line per block, each starting with its id in square brackets. Call this again if you are unsure what the document looks like after your edits.',
  schema: z.object({}),
  run: doc => ({ ok: true, message: outline(doc), changed: [] }),
};

export const insertBlocks: DocTool<{ after: string; blocks: BlockInput[] }> = {
  name: 'insert_blocks', label: 'Writing',
  description: 'Add one or more new blocks, in order, after an existing block or at the start or end. Use one call for a run of consecutive blocks.',
  schema: z.object({ after: where, blocks: z.array(block).min(1) }),
  run(doc, { after, blocks }) {
    const at = position(doc, after);
    if (typeof at === 'string') return fail(at);
    const wrong = blocks.map(problem).find(Boolean);
    if (wrong) return fail(wrong);
    const looks = blocks.map(lookFor), bad = looks.find(l => typeof l === 'string');
    if (typeof bad === 'string') return fail(bad);
    const nodes = blocks.map(b => buildBlock(b)), prev = at > 0 ? fragment(doc).get(at - 1) : null, cols = prev instanceof Y.XmlElement ? prev.getAttribute('cols') : null, line = prev instanceof Y.XmlElement ? prev.getAttribute('colLine') : null;
    fragment(doc).insert(at, nodes);
    nodes.forEach((n, i) => {
      if (!(n instanceof Y.XmlElement)) return;
      const look = looks[i] as Look;
      applyLook(n, look);
      if (n.nodeName === 'table') takeDocFont(n, look.font ?? fontAround(topLevel(doc), at + i));
      if (cols === '2' || cols === '3') { n.setAttribute('cols', cols); if (line === 'on') n.setAttribute('colLine', 'on'); }
    });
    const made = nodes.map(n => String(n.getAttribute('id')));
    return { ok: true, message: `Inserted ${made.length} block(s) with ids: ${made.join(', ')}`, changed: made };
  },
};

export const replaceBlock: DocTool<{ id: string; block: BlockInput }> = {
  name: 'replace_block', label: 'Rewriting',
  description: 'Replace the whole content of one block, keeping its id and position. Use this to rewrite a paragraph, change a block type, or rewrite a list. To change part of a table use edit_table, and to change a picture use edit_image.',
  schema: z.object({ id: z.string(), block }),
  run(doc, { id, block: input }) {
    const hit = findBlock(doc, id);
    if (!hit) return fail(`No block has the id "${id}". Existing ids: ${ids(doc)}`);
    const wrong = problem(input);
    if (wrong) return fail(wrong);
    const asked = lookFor(input);
    if (typeof asked === 'string') return fail(asked);
    const look = { ...lookOf(hit.node), ...asked }, held = { cols: hit.node.getAttribute('cols'), line: hit.node.getAttribute('colLine') }; // look and columns the block already had
    fragment(doc).insert(hit.index, [buildBlock(input, id)]);
    fragment(doc).delete(hit.index + 1, 1);
    const fresh = fragment(doc).get(hit.index);
    if (fresh instanceof Y.XmlElement) { applyLook(fresh, look); if (held.cols === '2' || held.cols === '3') { fresh.setAttribute('cols', held.cols); if (held.line === 'on') fresh.setAttribute('colLine', 'on'); } }
    return { ok: true, message: `Replaced block ${id}`, changed: [id] };
  },
};

export const editText: DocTool<{ id: string; find: string; replace: string; all?: boolean; match_case?: boolean; whole_word?: boolean }> = {
  name: 'edit_text', label: 'Editing',
  description: 'Change part of the text inside one block and leave the rest of the block untouched. "find" is literal text without Markdown marks: ".", "*" and "$" have no special meaning. Prefer this over replace_block for small edits.',
  schema: z.object({
    id: z.string(), find: z.string().min(1), replace: z.string(),
    all: z.boolean().optional().describe('Replace every match in the block. Default: only the first'),
    match_case: z.boolean().optional().describe('Match upper and lower case. Default: true'),
    whole_word: z.boolean().optional().describe('Match only a whole word. Default: false'),
  }),
  run(doc, { id, find, replace, all, match_case, whole_word }) {
    const hit = findBlock(doc, id);
    if (!hit) return fail(`No block has the id "${id}". Existing ids: ${ids(doc)}`);
    const count = replaceInBlock(hit.node, find, replace, { all, matchCase: match_case !== false, wholeWord: !!whole_word });
    if (!count) return fail(`The text "${find}" is not in block ${id}. Its text is: ${describe(hit.node).text}`);
    return { ok: true, message: `Changed ${count} place(s) in block ${id}`, changed: [id] };
  },
};

export const deleteBlocks: DocTool<{ ids: string[] }> = {
  name: 'delete_blocks', label: 'Removing',
  description: 'Delete one or more blocks by id.',
  schema: z.object({ ids: z.array(z.string()).min(1) }),
  run(doc, { ids: list }) {
    const gone: string[] = [], missing: string[] = [];
    for (const id of list) { const hit = findBlock(doc, id); if (hit) { fragment(doc).delete(hit.index, 1); gone.push(id); } else missing.push(id); }
    if (!gone.length) return fail(`None of those ids exist. Existing ids: ${ids(doc)}`);
    return { ok: true, message: `Deleted ${gone.join(', ')}${missing.length ? `. Not found: ${missing.join(', ')}` : ''}`, changed: gone };
  },
};

export const moveBlock: DocTool<{ id: string; after: string }> = {
  name: 'move_block', label: 'Rearranging',
  description: 'Move one block to a new place, keeping its id and content.',
  schema: z.object({ id: z.string(), after: where }),
  run(doc, { id, after }) {
    const hit = findBlock(doc, id);
    if (!hit) return fail(`No block has the id "${id}". Existing ids: ${ids(doc)}`);
    if (after === id) return fail('A block cannot be moved after itself.');
    const copy = hit.node.clone();
    fragment(doc).delete(hit.index, 1);
    const at = position(doc, after);
    if (typeof at === 'string') { fragment(doc).insert(hit.index, [copy]); return fail(at); }
    fragment(doc).insert(at, [copy]);
    return { ok: true, message: `Moved block ${id}`, changed: [id] };
  },
};

interface FormatInput { ids: string[]; find?: string; occurrence?: number; bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; superscript?: boolean; subscript?: boolean; font?: string; size?: number; color?: string; highlight?: string; align?: Alignment; line_spacing?: number; left_indent?: number | null; right_indent?: number | null; first_line?: number | null; hanging?: number | null; space_before?: number | null; space_after?: number | null; clear?: boolean }
export const format: DocTool<FormatInput> = {
  name: 'format', label: 'Formatting',
  description: `Change how text looks without changing the words: font, size, colour, highlight, bold, italic, underline, strikethrough, superscript, subscript, alignment, line spacing, indents and paragraph spacing. Applies to whole blocks, or with "find" only to that phrase inside them. Give only the fields you want to change. ${FONT_NAMES_NOTE}`,
  schema: z.object({
    ids: z.array(z.string()).min(1).describe('Ids of the blocks to format, or ["all"] for the whole document'),
    find: z.string().min(1).optional().describe('Format only this exact phrase (every place it appears in those blocks), written without Markdown marks. Leave out to format the whole blocks'),
    occurrence: z.number().int().min(1).optional().describe('With "find": format only this match, counting from 1 across those blocks in order. Use it when the phrase appears more than once and only one place is meant, for example the 2 in H2O but not the 2 in 2025'),
    bold: z.boolean().optional(), italic: z.boolean().optional(), underline: z.boolean().optional(), strike: z.boolean().optional().describe('Strikethrough'),
    superscript: z.boolean().optional().describe('Raised small text, as in x²'), subscript: z.boolean().optional().describe('Lowered small text, as in H₂O'),
    font: z.string().optional().describe('Font name, or "default" to go back to the document font'),
    size: z.number().min(0).max(200).optional().describe('Font size in points, for example 11, 14 or 24. 0 goes back to the normal size'),
    color: z.string().optional().describe('Text colour as #RRGGBB or a plain name such as red, blue, green, grey. "default" removes it'),
    highlight: z.string().optional().describe('Highlight colour behind the text, as #RRGGBB or yellow, green, blue, pink, orange. "none" removes it'),
    align: z.enum(ALIGNMENTS).optional().describe('Paragraph alignment'),
    line_spacing: z.number().min(0).max(4).optional().describe('Line spacing, for example 1, 1.15, 1.5 or 2. 0 goes back to normal'),
    left_indent: z.number().nullable().optional().describe('Left indent in inches. 0 or null clears it'),
    right_indent: z.number().nullable().optional().describe('Right indent in inches. 0 or null clears it'),
    first_line: z.number().nullable().optional().describe('First-line indent in inches. 0 or null clears it. Cannot be set with hanging'),
    hanging: z.number().nullable().optional().describe('Hanging indent in inches. 0 or null clears it. Cannot be set with first_line. Needs a left indent at least this large'),
    space_before: z.number().nullable().optional().describe('Space before the paragraph in inches, from 0 to 2. null goes back to the default gap'),
    space_after: z.number().nullable().optional().describe('Space after the paragraph in inches, from 0 to 2. null goes back to the default gap'),
    clear: z.boolean().optional().describe('First remove all character formatting (links are kept), then apply the other fields'),
  }),
  run(doc, input) {
    const style: TextFormat = {};
    for (const k of ['bold', 'italic', 'underline', 'strike', 'superscript', 'subscript', 'clear'] as const) if (input[k] !== undefined) style[k] = input[k];
    if (input.font !== undefined) style.font = /^(default|none|auto|automatic|)$/i.test(input.font.trim()) ? null : input.font;
    if (input.size !== undefined) style.size = input.size || null;
    for (const k of ['color', 'highlight'] as const) {
      if (input[k] === undefined) continue;
      const c = colour(input[k], k === 'highlight');
      if (c === undefined) return fail(`"${input[k]}" is not a colour I can use. Give #RRGGBB or a plain name such as red, blue, green, yellow, grey.`);
      style[k] = c;
    }
    const hasText = Object.keys(style).length > 0, hasBox = input.left_indent !== undefined || input.right_indent !== undefined || input.first_line !== undefined || input.hanging !== undefined || input.space_before !== undefined || input.space_after !== undefined, hasBlock = input.align !== undefined || input.line_spacing !== undefined || hasBox;
    if (!hasText && !hasBlock) return fail('Nothing to change: give at least one of bold, italic, underline, strike, superscript, subscript, font, size, color, highlight, align, line_spacing, left_indent, right_indent, first_line, hanging, space_before, space_after or clear.');
    if (hasBox && input.find) return fail('Indents and paragraph spacing apply to whole paragraphs or headings. Leave out "find".');
    if (input.first_line && input.hanging) return fail('First-line indent and hanging indent cannot both be set.');
    const everything = input.ids.length === 1 && input.ids[0]!.toLowerCase() === 'all';
    const nodes = everything ? topLevel(doc) : input.ids.map(id => findBlock(doc, id)?.node).filter((n): n is Y.XmlElement => !!n);
    const missing = everything ? [] : input.ids.filter(id => !findBlock(doc, id));
    if (!nodes.length) return fail(`None of those ids exist. Existing ids: ${ids(doc)}`);
    const width = contentWidth(doc);
    if (hasBox) for (const node of nodes) {
      if (node.nodeName !== 'paragraph' && node.nodeName !== 'heading') continue;
      const cur = readParaBox(node, width), next = { ...cur };
      const put = (k: 'left' | 'right' | 'first' | 'hang' | 'before' | 'after', v: number | null | undefined, zeroClears: boolean) => { if (v === undefined) return; if (v === null || (zeroClears && !v)) delete next[k]; else next[k] = v; };
      put('left', input.left_indent, true); put('right', input.right_indent, true); put('first', input.first_line, true); put('hang', input.hanging, true); put('before', input.space_before, false); put('after', input.space_after, false);
      if (input.first_line) delete next.hang; if (input.hanging) delete next.first;
      const problem = paraBoxProblem(next, width); if (problem) return fail(problem);
    }
    const changed: string[] = [];
    let places = 0, seen = 0;
    for (const node of nodes) {
      let touched = false;
      if (hasBlock && !input.find) { formatBlock(node, { align: input.align, lineSpacing: input.line_spacing === undefined ? undefined : input.line_spacing || null, left: input.left_indent, right: input.right_indent, first: input.first_line, hang: input.hanging, before: input.space_before, after: input.space_after }); if (input.align !== undefined || input.line_spacing !== undefined || ((node.nodeName === 'paragraph' || node.nodeName === 'heading') && hasBox)) touched = true; }
      if (hasText) for (const t of textNodes(node)) {
        if (!input.find) { if (t.length) { formatRange(t, 0, t.length, style); touched = true; } continue; }
        const text = plain(t);
        for (let i = text.indexOf(input.find); i >= 0; i = text.indexOf(input.find, i + input.find.length)) {
          seen++;
          if (input.occurrence && seen !== input.occurrence) continue;
          formatRange(t, i, input.find.length, style); places++; touched = true;
        }
      }
      if (touched) changed.push(String(node.getAttribute('id')));
    }
    if (input.find && seen && !places) return fail(`"${input.find}" appears ${seen} time(s) there, so there is no occurrence ${input.occurrence}.`);
    if (input.find && !places) return fail(`The text "${input.find}" is not in ${everything ? 'the document' : 'those blocks'}. "find" must match the words exactly, without Markdown marks.`);
    const note = missing.length ? `. Not found: ${missing.join(', ')}` : '';
    return { ok: true, message: input.find ? `Formatted "${input.find}" in ${places} place(s)${note}` : `Formatted ${changed.length} block(s)${note}`, changed };
  },
};

const TABLE_ACTIONS = ['set_cell', 'add_row', 'remove_row', 'add_column', 'remove_column', 'set_header', 'style_cells'] as const;
interface TableEdit { id: string; action: (typeof TABLE_ACTIONS)[number]; row?: number; column?: number; text?: string; cells?: string[]; header?: boolean; fill?: string; align?: Alignment }
export const editTable: DocTool<TableEdit> = {
  name: 'edit_table', label: 'Editing the table',
  description: 'Change one thing in an existing table and leave the rest of it alone: the text of a cell, a row or column added or removed, the header row, or the fill colour and alignment of cells. Rows and columns are counted from 1, as in the document listing. Call it once per change.',
  schema: z.object({
    id: z.string().describe('Id of the table block'),
    action: z.enum(TABLE_ACTIONS).describe('set_cell: put "text" in the cell at "row" and "column". add_row: add a row that becomes row number "row" (left out: at the bottom), filled from "cells". remove_row: delete row "row". add_column: add a column that becomes column number "column" (left out: at the right), filled from "cells", one per row from the top. remove_column: delete column "column". set_header: make row 1 a header row or not, from "header". style_cells: set "fill" and "align" on the cell at "row" and "column", on a whole row (only "row"), a whole column (only "column"), or every cell (neither)'),
    row: z.number().int().min(1).optional(), column: z.number().int().min(1).optional(),
    text: z.string().optional().describe('For set_cell: the new text of the cell. The same light Markdown as in other blocks'),
    cells: z.array(z.string()).optional().describe('For add_row and add_column: the text of the new cells, in order'),
    header: z.boolean().optional().describe('For set_header'),
    fill: z.string().optional().describe('For style_cells: background colour of the cells as #RRGGBB or a plain name such as yellow, green, blue, grey. "none" removes it'),
    align: z.enum(ALIGNMENTS).optional().describe('For style_cells: alignment of the text in the cells'),
  }),
  run(doc, input) {
    const hit = findBlock(doc, input.id);
    if (!hit) return fail(`No block has the id "${input.id}". Existing ids: ${ids(doc)}`);
    if (hit.node.nodeName !== 'table') return fail(`Block ${input.id} is not a table. Use edit_text or replace_block for it.`);
    const t = hit.node, row = input.row === undefined ? undefined : input.row - 1, col = input.column === undefined ? undefined : input.column - 1;
    let wrong: string | null, done: string;
    switch (input.action) {
      case 'set_cell':
        if (row === undefined || col === undefined || input.text === undefined) return fail('set_cell needs "row", "column" and "text".');
        wrong = setCell(t, row, col, input.text); done = `Set the cell at row ${input.row}, column ${input.column}`; break;
      case 'add_row': wrong = addRow(t, row, input.cells); done = 'Added a row'; break;
      case 'remove_row':
        if (row === undefined) return fail('remove_row needs "row".');
        wrong = removeRow(t, row); done = `Removed row ${input.row}`; break;
      case 'add_column': wrong = addColumn(t, col, input.cells); done = 'Added a column'; break;
      case 'remove_column':
        if (col === undefined) return fail('remove_column needs "column".');
        wrong = removeColumn(t, col); done = `Removed column ${input.column}`; break;
      case 'set_header':
        if (input.header === undefined) return fail('set_header needs "header": true or false.');
        wrong = setHeader(t, input.header); done = input.header ? 'Row 1 is now the header row' : 'Row 1 is now an ordinary row'; break;
      default: {
        if (input.fill === undefined && input.align === undefined) return fail('style_cells needs "fill" or "align".');
        const fill = input.fill === undefined ? undefined : colour(input.fill, true);
        if (input.fill !== undefined && fill === undefined) return fail(`"${input.fill}" is not a colour I can use. Give #RRGGBB or a plain name such as yellow, green, blue, grey.`);
        wrong = styleCells(t, { row, col }, { fill, align: input.align }); done = 'Styled the cells';
      }
    }
    if (wrong) return fail(wrong);
    const g = grid(t);
    return { ok: true, message: `${done} in table ${input.id}. It now has ${g.rows} row(s) and ${g.cols} column(s).`, changed: [input.id] };
  },
};

interface ImageEdit { id: string; url?: string; alt?: string; caption?: string; width?: string | number; align?: (typeof IMAGE_ALIGN)[number] }
export const editImage: DocTool<ImageEdit> = {
  name: 'edit_image', label: 'Changing the picture',
  description: 'Change a picture that is already in the document: its size, where it sits, its caption, its alt text, or the picture itself. Give only the fields you want to change.',
  schema: z.object({
    id: z.string().describe('Id of the image block'),
    url: z.string().optional().describe(`Show a different picture. ${IMAGE_URL}`),
    alt: z.string().optional().describe('What the picture shows, for people who cannot see it. "" removes it'),
    caption: z.string().optional().describe('The line under the picture. "" removes it'),
    width: z.union([z.string(), z.number()]).optional().describe(`${IMAGE_WIDTH}; "auto" goes back to its own size`),
    align: z.enum(IMAGE_ALIGN).optional().describe('Where the picture sits on the page'),
  }),
  run(doc, input) {
    const hit = findBlock(doc, input.id);
    if (!hit) return fail(`No block has the id "${input.id}". Existing ids: ${ids(doc)}`);
    if (hit.node.nodeName !== 'image') return fail(`Block ${input.id} is not an image.`);
    const { url, alt, caption, width, align } = input;
    if (url === undefined && alt === undefined && caption === undefined && width === undefined && align === undefined) return fail('Nothing to change: give at least one of url, alt, caption, width or align.');
    if (url !== undefined && !imageUrlOk(url)) return fail(`"${url.slice(0, 80)}" cannot be used as a picture. ${IMAGE_URL}.`);
    const w = width === undefined ? undefined : imageWidth(width);
    if (width !== undefined && w === undefined) return fail(`"${width}" is not a width I can use. Give a share of the page such as "50%", pixels such as "320px", or "auto".`);
    const set = (k: string, v: string | null | undefined) => { if (v === undefined) return; if (v) hit.node.setAttribute(k, v); else hit.node.removeAttribute(k); };
    set('src', url?.trim()); set('alt', alt?.trim()); set('caption', caption?.trim()); set('width', w); set('align', align);
    return { ok: true, message: `Changed the picture ${input.id}`, changed: [input.id] };
  },
};

export const DOC_TOOLS: DocTool[] = [readDocument, insertBlocks, replaceBlock, editText, editTable, editImage, format, deleteBlocks, moveBlock, readStylesTool, setStyleTool, readPageTool, setPageTool, readColumnsTool, setColumnsTool];

/** Check the input, then run the tool as one transaction tagged with `origin`, so a whole run can be undone as one step. */
export const applyTool = (doc: Y.Doc, name: string, input: unknown, origin: unknown): ToolResult => apply(DOC_TOOLS, doc, name, input, origin);

export const DOC_SYSTEM_PROMPT = `You are the agent inside TellOffice, working in a document that a person has open right now. You change the document by calling tools; the person sees each change appear as you make it.

How to work:
- The document is a list of blocks. Each block has an id, shown in square brackets. Always refer to blocks by id.
- Do the work directly. Do not describe what you would do, and do not ask for confirmation. If the request is ambiguous, make the most reasonable choice.
- Make the smallest set of edits that does the job. Use edit_text for small changes, replace_block to rewrite one block, insert_blocks for new content, and leave everything else alone.
- When asked to write something new, write complete, specific content: headings, paragraphs and lists as a careful person would, not placeholders.
- The person is watching the document as you work, so let it grow in front of them. When you write more than a few blocks, go section by section: one insert_blocks call for the title and opening, then one call per section (its heading and what belongs under it), each placed after the last block you added. Make one tool call at a time. Never put a long document into a single call.
- For how text looks (font, size, colour, highlight, underline, strikethrough, alignment, line spacing, indents and paragraph spacing) use the format tool. It never changes the words, so prefer it over rewriting when only the look should change. Use ["all"] for the whole document. In the document listing, braces after a block's type show the formatting it already has. Indents and spacing are in inches and apply to a paragraph or heading, not to a list or a table.
- To change how every Title, Heading, Subheading, Normal text or Quote looks, use read_styles and set_style. Direct formatting on text still wins over the named style.
- To change page size, orientation or margins, use read_page and set_page. Margins are in inches.
- To set 2 or 3 columns on a stretch, or to return it to 1 column, use read_columns and set_columns.
- Figures that go together (a budget, a schedule, a comparison, a list of people with dates) belong in a table block, not a list of sentences. In the listing a table shows its rows and columns counted from 1. To change a table that exists, use edit_table for the one cell, row or column; do not rewrite the whole table.
- A checklist is a list with boxes. Use type checklist. In the listing each item starts with [ ] or [x]. To tick or untick, replace_block the checklist with the same items and the new marks.
- A picture is an image block. You can place one only when you have its address (one that starts with /api/assets/, or an https address the person gave); never invent one. Give it alt text. Use edit_image to change its size, position, caption or alt text.
- If you are told to change only certain blocks, do not touch the others.
- Write in the language of the instruction unless told otherwise.
- When you are done, reply with one short plain sentence that says what you changed. No Markdown, no lists.`;

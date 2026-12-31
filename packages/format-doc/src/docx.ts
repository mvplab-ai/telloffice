// Word files in and out. This file and its two libraries are loaded only on the server, by a dynamic
// import in kit.ts, when a .docx is made or read. Nothing the browser imports may import this file.
//
// Out: walk the stored document and write the same things Word has names for.
// In: read the file's own XML (a .docx is a zip of XML parts) and build doc blocks. Anything the
// editor has no block for comes in as plain paragraphs, so a file never fails for being unusual.
import * as Y from 'yjs';
import { strFromU8, unzipSync } from 'fflate';
import { AlignmentType, BorderStyle, Document, ExternalHyperlink, HeadingLevel, ImageRun, LevelFormat, LineRuleType, Packer, PageBreak, PageOrientation, Paragraph, SectionType, ShadingType, Table, TableCell, TableRow, TextRun, WidthType, type IParagraphOptions, type IRunOptions, type ParagraphChild } from 'docx';
import type { FileContext } from '@telloffice/kernel/kit';
import { fontCss, fontName } from '@telloffice/kernel/look';
import type { DeltaOp } from './inline.ts';
import { blockId, el, kids, plain, texts } from './nodes.ts';
import { ensureIds, fragment, isChecklist, itemChecked, topLevel } from './model.ts';
import { readStyles, type StyleDef } from './styles.ts';
import { pageIsDefault, pageTwips, readPage } from './page.ts';
import { paraBoxFromTwips, paraBoxTwips, readParaBox, PARA_BOX, type ParaBox } from './format.ts';
import { grid } from './table.ts';
import { colRuns, unifyCols } from './columns.ts';

/** The text width of a letter page with 1 inch margins, in CSS pixels (96 to the inch). Pictures and columns are measured against it. */
const PAGE_PX = 624;
const TWIPS_PER_PX = 15, EMU_PER_PX = 9525;
const HEADER_FILL = 'F5F4EE', LINE = 'D8D5C8';
const ALIGN: Record<string, (typeof AlignmentType)[keyof typeof AlignmentType]> = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.BOTH };
const hex = (c: unknown) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c.slice(1).toUpperCase() : undefined);

// ---------------------------------------------------------------- out

type Block = Paragraph | Table;
interface Env { ctx: FileContext; lists: number; bold?: boolean }
type Extra = Partial<IParagraphOptions>;
/** Two sets of paragraph settings as one, keeping the spacing each asks for. */
const mix = (a: Extra, b: Extra): Extra => ({ ...a, ...b, ...(a.spacing || b.spacing ? { spacing: { ...a.spacing, ...b.spacing } } : {}) });

function halfPoints(size: unknown): number | undefined {
  const m = /^([\d.]+)(pt|px)?$/.exec(String(size ?? ''));
  if (!m) return undefined;
  return Math.max(2, Math.round(Number(m[1]) * (m[2] === 'px' ? 1.5 : 2)));
}
function textRuns(text: string, a: Record<string, unknown>, env: Env): ParagraphChild[] {
  const st = (a.textStyle ?? {}) as Record<string, unknown>, link = a.link as { href?: string } | undefined, fill = hex(st.backgroundColor);
  const opts: IRunOptions = {
    ...(a.bold ? { bold: true } : st.fontWeight === 'off' ? { bold: false } : env.bold ? { bold: true } : {}),
    ...(a.italic ? { italics: true } : st.fontStyle === 'off' ? { italics: false } : {}), ...(a.strike ? { strike: true } : {}), ...(a.underline ? { underline: {} } : {}),
    ...(a.subscript ? { subScript: true } : {}), ...(a.superscript ? { superScript: true } : {}),
    ...(typeof st.fontFamily === 'string' && fontName(st.fontFamily) ? { font: fontName(st.fontFamily)! } : {}),
    ...(halfPoints(st.fontSize) ? { size: halfPoints(st.fontSize)! } : {}), ...(hex(st.color) ? { color: hex(st.color)! } : {}),
    ...(fill ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill } } : {}),
    ...(a.code ? { style: 'InlineCode' } : link?.href ? { style: 'Hyperlink' } : {}),
  };
  const made = text.split('\n').map((t, i) => new TextRun({ ...opts, text: t, ...(i ? { break: 1 } : {}) }));
  return link?.href ? [new ExternalHyperlink({ link: link.href, children: made })] : made;
}
/** The runs of one paragraph: its text with formatting, and its line breaks. */
function runs(node: Y.XmlElement, env: Env): ParagraphChild[] {
  const out: ParagraphChild[] = [];
  for (const c of node.toArray()) {
    if (c instanceof Y.XmlText) { for (const op of c.toDelta() as DeltaOp[]) if (typeof op.insert === 'string' && op.insert) out.push(...textRuns(op.insert, op.attributes ?? {}, env)); }
    else if (c instanceof Y.XmlElement && c.nodeName === 'hardBreak') out.push(new TextRun({ text: '', break: 1 }));
    else if (c instanceof Y.XmlElement) out.push(...runs(c, env));
  }
  return out;
}
function setting(node: Y.XmlElement): Extra {
  const a = String(node.getAttribute('textAlign') ?? ''), lh = Number(node.getAttribute('lineHeight')), box = paraBoxTwips(readParaBox(node));
  return { ...(ALIGN[a] && a !== 'left' ? { alignment: ALIGN[a] } : {}), ...(lh > 0 || box.spacing ? { spacing: { ...(lh > 0 ? { line: Math.round(lh * 240), lineRule: LineRuleType.AUTO } : {}), ...box.spacing } } : {}), ...(box.indent ? { indent: box.indent } : {}) };
}
const HEADING = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3] as const;

async function blocks(node: Y.XmlElement, env: Env, extra: Extra = {}, level = 0): Promise<Block[]> {
  switch (node.nodeName) {
    case 'paragraph': return [new Paragraph({ ...mix(setting(node), extra), children: runs(node, env) })];
    case 'heading': return [new Paragraph({ ...mix(setting(node), extra), heading: HEADING[Math.min(3, Math.max(1, Number(node.getAttribute('level') ?? 1))) - 1]!, children: runs(node, env) })];
    case 'bulletList':
    case 'orderedList': {
      const out: Block[] = [], check = isChecklist(node), reference = node.nodeName === 'orderedList' ? 'numbers' : 'bullets', instance = ++env.lists; // each list counts from 1 on its own
      for (const li of kids(node)) {
        let first = true;
        for (const c of kids(li)) {
          if (c.nodeName === 'bulletList' || c.nodeName === 'orderedList') out.push(...await blocks(c, env, {}, level + 1));
          else if (c.nodeName === 'paragraph' && first) out.push(new Paragraph({ ...setting(c), ...(check ? { indent: { left: 720 * (Math.min(level, 8) + 1) } } : { numbering: { reference, level: Math.min(level, 8), instance } }), children: check ? [new TextRun({ text: itemChecked(li) ? '[x] ' : '[ ] ' }), ...runs(c, env)] : runs(c, env) }));
          else out.push(...await blocks(c, env, { indent: { left: 720 * (Math.min(level, 8) + 1) } }, level));
          first = false;
        }
      }
      return out;
    }
    case 'blockquote': { const out: Block[] = []; for (const c of kids(node)) out.push(...await blocks(c, env, { style: 'Quote' }, level)); return out; }
    case 'codeBlock': return texts(node).map(plain).join('').split('\n').map(line => new Paragraph({ ...extra, style: 'Code', children: [new TextRun({ text: line })] }));
    case 'horizontalRule': return [node.getAttribute('break') === 'page' ? new Paragraph({ children: [new PageBreak()] }) : new Paragraph({ thematicBreak: true })];
    case 'table': return [await table(node, env)];
    case 'image': return picture(node, env, extra);
    default: { const out: Block[] = []; for (const c of kids(node)) out.push(...await blocks(c, env, extra, level)); return out.length ? out : [new Paragraph({ ...extra, children: runs(node, env) })]; }
  }
}

async function table(node: Y.XmlElement, env: Env): Promise<Table> {
  const g = grid(node), rows: TableRow[] = [];
  for (let r = 0; r < g.rows; r++) {
    const mine = g.cells.filter(c => c.row === r), header = mine.length > 0 && mine.every(c => c.el.nodeName === 'tableHeader'), cells: TableCell[] = [];
    for (const cell of mine) {
      const th = cell.el.nodeName === 'tableHeader', fill = hex(cell.el.getAttribute('backgroundColor')) ?? (th ? HEADER_FILL : undefined), inner: Block[] = [];
      for (const c of kids(cell.el)) inner.push(...await blocks(c, { ...env, bold: th }, { spacing: { after: 0 } }));
      cells.push(new TableCell({
        children: inner.length ? inner : [new Paragraph({})],
        ...(cell.colspan > 1 ? { columnSpan: cell.colspan } : {}), ...(cell.rowspan > 1 ? { rowSpan: cell.rowspan } : {}),
        ...(fill ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill } } : {}),
        margins: { top: 80, bottom: 80, left: 110, right: 110 },
      }));
    }
    rows.push(new TableRow({ children: cells, ...(r === 0 && header ? { tableHeader: true } : {}), cantSplit: true }));
  }
  // Column widths, when every column of the first row was given one by hand.
  const first = g.cells.filter(c => c.row === 0).flatMap(c => { const w = c.el.getAttribute('colwidth') as unknown; return Array.from({ length: c.colspan }, (_, i) => (Array.isArray(w) ? Number(w[i]) || 0 : 0)); });
  const sized = first.length === g.cols && first.every(w => w > 0), scale = sized ? Math.min(1, PAGE_PX / first.reduce((a, b) => a + b, 0)) : 1;
  const side = { style: BorderStyle.SINGLE, size: 4, color: LINE };
  return new Table({
    rows, width: { size: 100, type: WidthType.PERCENTAGE },
    ...(sized ? { columnWidths: first.map(w => Math.round(w * scale * TWIPS_PER_PX)), width: { size: Math.round(first.reduce((a, b) => a + b, 0) * scale * TWIPS_PER_PX), type: WidthType.DXA } } : {}),
    borders: { top: side, bottom: side, left: side, right: side, insideHorizontal: side, insideVertical: side },
  });
}

/** Width and height in pixels, read from the start of a PNG, JPEG, GIF or BMP file. */
export function imageSize(b: Uint8Array): { type: 'png' | 'jpg' | 'gif' | 'bmp'; width: number; height: number } | null {
  const be = (i: number) => (b[i]! << 8) | b[i + 1]!, le = (i: number) => b[i]! | (b[i + 1]! << 8);
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { type: 'png', width: be(16) * 65536 + be(18), height: be(20) * 65536 + be(22) };
  if (b.length > 10 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return { type: 'gif', width: le(6), height: le(8) };
  if (b.length > 26 && b[0] === 0x42 && b[1] === 0x4d) return { type: 'bmp', width: le(18) + le(20) * 65536, height: Math.abs((le(22) + le(24) * 65536) | 0) };
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) { i++; continue; }
      const marker = b[i + 1]!;
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { type: 'jpg', width: be(i + 7), height: be(i + 5) };
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
      i += 2 + be(i + 2);
    }
  }
  return null;
}
const DATA_URL = /^data:(image\/[\w+.-]+);base64,(.*)$/;
async function load(src: string, ctx: FileContext): Promise<{ bytes: Uint8Array; mime: string } | null> {
  const m = DATA_URL.exec(src);
  try { return m ? { bytes: Uint8Array.from(atob(m[2]!), c => c.charCodeAt(0)), mime: m[1]! } : await ctx.asset(src); } catch { return null; }
}
async function picture(node: Y.XmlElement, env: Env, extra: Extra): Promise<Paragraph[]> {
  const get = (k: string) => { const v = node.getAttribute(k) as unknown; return typeof v === 'string' ? v : ''; };
  const src = get('src'), alt = get('alt'), caption = get('caption'), width = get('width'), alignment = ALIGN[get('align') || 'center'] ?? AlignmentType.CENTER;
  const got = await load(src, env.ctx), size = got ? imageSize(got.bytes) : null;
  const out: Paragraph[] = [];
  if (got && size && size.width > 0 && size.height > 0) {
    const m = /^([\d.]+)(%|px)$/.exec(width);
    const w = Math.max(8, Math.min(PAGE_PX, m ? (m[2] === '%' ? PAGE_PX * Number(m[1]) / 100 : Number(m[1])) : size.width));
    out.push(new Paragraph({ ...extra, alignment, keepNext: !!caption, children: [new ImageRun({ type: size.type, data: got.bytes, transformation: { width: Math.round(w), height: Math.max(1, Math.round(w * size.height / size.width)) }, altText: { name: alt.slice(0, 60) || 'Picture', description: alt, title: alt.slice(0, 60) } })] }));
  } else {
    // Word cannot show this picture (a kind it does not take, or a file that could not be read), so its place is kept in words.
    const label = new TextRun({ text: `[Picture${alt ? `: ${alt}` : ''}]`, italics: true });
    out.push(new Paragraph({ ...extra, alignment, children: /^https?:\/\//.test(src) ? [new ExternalHyperlink({ link: src, children: [label] })] : [label] }));
  }
  if (caption) out.push(new Paragraph({ ...extra, alignment, style: 'Caption', children: [new TextRun({ text: caption })] }));
  return out;
}

const levels = (format: (l: number) => (typeof LevelFormat)[keyof typeof LevelFormat], text: (l: number) => string) => Array.from({ length: 9 }, (_, l) => ({ level: l, format: format(l), text: text(l), alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720 * (l + 1), hanging: 360 } } } }));

function wordPage(doc: Y.Doc) {
  const setup = readPage(doc);
  if (pageIsDefault(setup)) return { size: { width: 12240, height: 15840 }, margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } };
  const box = pageTwips(setup);
  return { size: { width: box.width, height: box.height, orientation: setup.orientation === 'landscape' ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT }, margin: { top: box.top, right: box.right, bottom: box.bottom, left: box.left } };
}

/** The document as a Word file. A doc with no setting keeps a letter page with 1 inch margins. */
export async function toDocx(doc: Y.Doc, ctx: FileContext): Promise<Uint8Array> {
  const env: Env = { ctx, lists: 0 }, sheet = readStyles(doc);
  const runs = colRuns(doc), sections = [];
  for (const run of runs) {
    const children: Block[] = [];
    for (const id of run.ids) { const node = topLevel(doc).find(n => n.getAttribute('id') === id); if (node) children.push(...await blocks(node, env)); }
    sections.push({ properties: { page: wordPage(doc), ...(runs.length > 1 || run.count > 1 ? { type: SectionType.CONTINUOUS, column: { count: run.count, space: 720, separate: run.line } } : {}) }, children: children.length ? children : [new Paragraph({})] });
  }
  if (!sections.length) sections.push({ properties: { page: wordPage(doc) }, children: [new Paragraph({})] });
  const heading = (size: number, bold: boolean, before: number, line: number) => ({ run: { size, bold, color: '141413', font: 'Georgia' }, paragraph: { spacing: { before, after: 180, line, lineRule: LineRuleType.AUTO } } });
  const overlay = (base: { size: number; bold: boolean; color: string; font: string }, def?: StyleDef) => ({
    size: def?.size ? Math.round(def.size * 2) : base.size,
    bold: def?.bold ?? base.bold,
    ...(def?.italic !== undefined ? { italics: def.italic } : sheet.normal?.italic !== undefined ? { italics: false } : {}),
    color: def?.color ? def.color.slice(1).toUpperCase() : base.color,
    font: def?.font ? (fontName(def.font) ?? base.font) : base.font,
  });
  // Styles based on Normal keep their own look. List paragraphs still follow Normal, as in the editor.
  const hold = (own: { font?: string; size?: number; bold?: boolean; italics?: boolean; color?: string }) => !sheet.normal ? own : {
    ...(sheet.normal.font && own.font === undefined ? { font: 'Georgia' } : {}),
    ...(sheet.normal.size && own.size === undefined ? { size: 24 } : {}),
    ...(sheet.normal.bold !== undefined && own.bold === undefined ? { bold: false } : {}),
    ...(sheet.normal.italic !== undefined && own.italics === undefined ? { italics: false } : {}),
    ...(sheet.normal.color && own.color === undefined ? { color: '3D3D3A' } : {}),
    ...own,
  };
  const held = (id: string, name: string, own: { font?: string; size?: number; bold?: boolean; italics?: boolean; color?: string }, paragraph?: IParagraphOptions) =>
    sheet.normal ? [{ id, name, basedOn: 'Normal', run: hold(own), ...(paragraph ? { paragraph } : {}) }] : [];
  const h1 = heading(52, false, 0, 276), h2 = heading(34, true, 400, 312), h3 = heading(27, true, 280, 324);
  const quoteRun = { color: '6B6A63', ...(sheet.quote?.font ? { font: fontName(sheet.quote.font) ?? 'Georgia' } : sheet.normal ? { font: 'Georgia' } : {}), ...(sheet.quote?.size ? { size: Math.round(sheet.quote.size * 2) } : sheet.normal ? { size: 24 } : {}), ...(sheet.quote?.bold !== undefined ? { bold: sheet.quote.bold } : sheet.normal?.bold !== undefined ? { bold: false } : {}), ...(sheet.quote?.italic !== undefined ? { italics: sheet.quote.italic } : sheet.normal?.italic !== undefined ? { italics: false } : {}), ...(sheet.quote?.color ? { color: sheet.quote.color.slice(1).toUpperCase() } : {}) };
  const file = new Document({
    creator: 'TellOffice',
    styles: {
      default: {
        document: { run: { font: 'Georgia', size: 24, color: '3D3D3A' }, paragraph: { spacing: { after: 180, line: 360, lineRule: LineRuleType.AUTO } } },
        heading1: { ...h1, run: overlay(h1.run, sheet.title) }, heading2: { ...h2, run: overlay(h2.run, sheet.heading) }, heading3: { ...h3, run: overlay(h3.run, sheet.subheading) },
      },
      paragraphStyles: [
        ...(sheet.normal ? [{ id: 'Normal', name: 'Normal', run: overlay({ size: 24, bold: false, color: '3D3D3A', font: 'Georgia' }, sheet.normal) }] : []),
        { id: 'Quote', name: 'Quote', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: quoteRun, paragraph: { indent: { left: 280 }, border: { left: { style: BorderStyle.SINGLE, size: 12, space: 10, color: LINE } } } },
        { id: 'Code', name: 'Code', basedOn: 'Normal', quickFormat: true, run: { font: 'Courier New', size: 21, color: '141413', ...(sheet.normal?.bold !== undefined ? { bold: false } : {}), ...(sheet.normal?.italic !== undefined ? { italics: false } : {}) }, paragraph: { spacing: { after: 0, line: 300, lineRule: LineRuleType.AUTO }, shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'FAF9F5' } } },
        ...held('Title', 'Title', { size: 56 }),
        ...held('Heading4', 'heading 4', { italics: true, color: '2E74B5' }),
        ...held('Heading5', 'heading 5', { color: '2E74B5' }),
        ...held('Heading6', 'heading 6', { color: '1F4D78' }),
        ...held('Strong', 'Strong', { bold: true }),
        ...held('Caption', 'caption', { italics: true, color: '44546A', size: 18 }, { spacing: { after: 200 } }),
        ...held('Bibliography', 'Bibliography', {}),
        ...Array.from({ length: 9 }, (_, i) => held(`TOC${i + 1}`, `toc ${i + 1}`, {}, { spacing: { after: 100 }, ...(i ? { indent: { left: 240 * i } } : {}) })).flat(),
        ...held('FootnoteText', 'footnote text', { size: 20 }, { spacing: { after: 0, line: 240 } }),
        ...held('EndnoteText', 'endnote text', { size: 20 }, { spacing: { after: 0, line: 240 } }),
      ],
      characterStyles: [{ id: 'InlineCode', name: 'Inline Code', basedOn: 'DefaultParagraphFont', run: { font: 'Courier New', size: 21, shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F0EEE6' } } }],
    },
    numbering: { config: [
      { reference: 'bullets', levels: levels(() => LevelFormat.BULLET, l => ['•', '◦', '▪'][l % 3]!) },
      { reference: 'numbers', levels: levels(l => [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN][l % 3]!, l => `%${l + 1}.`) },
    ] },
    sections,
  });
  return new Uint8Array(await Packer.toBuffer(file));
}

// ---------------------------------------------------------------- in

interface X { name: string; attrs: Record<string, string>; kids: X[]; text: string }
const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e: string) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITY[e] ?? all));
/** A small reader for the XML inside Office files: elements, attributes and text. It expands only the five built-in entities and character numbers. */
export function parseXml(src: string): X {
  const root: X = { name: '#root', attrs: {}, kids: [], text: '' }, stack = [root];
  const token = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<![^>]*>|<\/([^\s>]+)\s*>|<([^\s>/]+)((?:\s+[^\s=>/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  const attr = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  for (let m: RegExpExecArray | null; (m = token.exec(src));) {
    const top = stack[stack.length - 1]!;
    if (m[1] !== undefined) top.text += m[1];
    else if (m[2]) { if (stack.length > 1) stack.pop(); }
    else if (m[3]) {
      const node: X = { name: m[3], attrs: {}, kids: [], text: '' };
      for (let a: RegExpExecArray | null; (a = attr.exec(m[4] ?? ''));) node.attrs[a[1]!] = unescape(a[2] ?? a[3] ?? '');
      top.kids.push(node);
      if (!m[5]) stack.push(node);
    } else if (m[6]) top.text += unescape(m[6]);
  }
  return root;
}
const kid = (x: X | undefined, name: string) => x?.kids.find(k => k.name === name);
const all = (x: X | undefined, name: string) => x?.kids.filter(k => k.name === name) ?? [];
const val = (x: X | undefined, name: string) => kid(x, name)?.attrs['w:val'];
function deep(x: X | undefined, name: string): X | undefined {
  if (!x) return undefined;
  for (const k of x.kids) { if (k.name === name) return k; const hit = deep(k, name); if (hit) return hit; }
  return undefined;
}
/** True for <w:b/> and <w:b w:val="1"/>, false when absent or switched off. */
const on = (x: X | undefined, name: string) => { const k = kid(x, name); return !!k && !/^(0|false|off|none)$/i.test(k.attrs['w:val'] ?? '1'); };

const NOT_WORD = 'This file is not a Word document (.docx), or it is damaged. Open it in Word, save it again as .docx and try once more.';
const OLD_WORD = 'This is an old Word file (.doc). Open it in Word, save it as a Word Document (.docx) and try again.';
const LIMIT = 40 * 1024 * 1024;
function open(bytes: Uint8Array): Record<string, Uint8Array> {
  if (bytes.length > 8 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) throw new Error(OLD_WORD);
  let files: Record<string, Uint8Array>;
  try { files = unzipSync(bytes, { filter: f => /^(word\/|\[Content_Types\])/.test(f.name) && f.originalSize <= LIMIT }); } catch { throw new Error(NOT_WORD); }
  if (!files['word/document.xml']) throw new Error(NOT_WORD);
  return files;
}

type Marks = Record<string, unknown>;
interface Seg { text: string; marks: Marks }
interface Pic { path: string; alt: string; px: number }
interface Para { segs: Seg[]; pics: Pic[]; kind: 'p' | 'h' | 'quote' | 'code' | 'caption'; level: number; align?: string; line?: string; box?: ParaBox; list?: { num: string; level: number; ordered: boolean }; rule: boolean }
interface StyleInfo { name: string; basedOn?: string; num?: string; ilvl?: number; outline?: number }
interface Pack { files: Record<string, Uint8Array>; rels: Record<string, string>; styles: Record<string, StyleInfo>; nums: Record<string, Record<number, boolean>>; ctx: FileContext; saved: Map<string, string | null> }

const HIGHLIGHT: Record<string, string> = { yellow: '#FEF08A', green: '#BBF7D0', cyan: '#99F6E4', magenta: '#FBCFE8', blue: '#BFDBFE', red: '#FECACA', darkBlue: '#BFDBFE', darkCyan: '#99F6E4', darkGreen: '#BBF7D0', darkMagenta: '#E9D5FF', darkRed: '#FECACA', darkYellow: '#FED7AA', darkGray: '#E5E7EB', lightGray: '#E5E7EB' };
const colourOf = (v: string | undefined) => (v && /^[0-9a-f]{6}$/i.test(v) ? `#${v.toUpperCase()}` : undefined);

/** The formatting written on one run, as the editor stores it. Formatting that comes from styles is left to the editor's own look. */
function marksOf(rPr: X | undefined, pack: Pack): Marks {
  const m: Marks = {};
  if (!rPr) return m;
  if (kid(rPr, 'w:b')) { if (on(rPr, 'w:b')) m.bold = {}; }
  if (kid(rPr, 'w:i')) { if (on(rPr, 'w:i')) m.italic = {}; }
  if (on(rPr, 'w:strike') || on(rPr, 'w:dstrike')) m.strike = {};
  if (on(rPr, 'w:u')) m.underline = {};
  const vert = val(rPr, 'w:vertAlign');
  if (vert === 'superscript') m.superscript = {}; else if (vert === 'subscript') m.subscript = {};
  const style = val(rPr, 'w:rStyle');
  if (style && /code|verbatim|preformatted/i.test(`${style} ${pack.styles[style]?.name ?? ''}`)) { m.code = {}; return m; }
  const st: Record<string, string> = {};
  const fonts = kid(rPr, 'w:rFonts'), font = fonts?.attrs['w:ascii'] ?? fonts?.attrs['w:hAnsi'] ?? fonts?.attrs['w:cs'];
  if (font) st.fontFamily = fontCss(font);
  const size = Number(val(rPr, 'w:sz'));
  if (size > 0) st.fontSize = `${size / 2}pt`;
  const color = colourOf(val(rPr, 'w:color'));
  if (color && color !== '#000000') st.color = color; // plain black is the page's own ink
  const mark = val(rPr, 'w:highlight'), fill = colourOf(kid(rPr, 'w:shd')?.attrs['w:fill']);
  if (mark && HIGHLIGHT[mark]) st.backgroundColor = HIGHLIGHT[mark]!; else if (fill && fill !== '#FFFFFF') st.backgroundColor = fill;
  if (kid(rPr, 'w:b') && !on(rPr, 'w:b')) st.fontWeight = 'off';
  if (kid(rPr, 'w:i') && !on(rPr, 'w:i')) st.fontStyle = 'off';
  if (Object.keys(st).length) m.textStyle = st;
  return m;
}

function picOf(drawing: X, pack: Pack): Pic | null {
  const id = deep(drawing, 'a:blip')?.attrs['r:embed'], target = id ? pack.rels[id] : undefined;
  if (!target) return null;
  const props = deep(drawing, 'wp:docPr'), cx = Number(deep(drawing, 'wp:extent')?.attrs.cx);
  return { path: target.startsWith('/') ? target.slice(1) : `word/${target}`.replace(/[^/]+\/\.\.\//g, ''), alt: props?.attrs.descr || props?.attrs.title || '', px: cx > 0 ? cx / EMU_PER_PX : 0 };
}
/** Collect the text and pictures of a paragraph, going into links, tracked insertions and other wrappers. */
function inline(x: X, pack: Pack, out: { segs: Seg[]; pics: Pic[] }, link?: string): void {
  for (const k of x.kids) {
    if (k.name === 'w:r') {
      const marks = marksOf(kid(k, 'w:rPr'), pack);
      if (link) marks.link = { href: link };
      for (const t of k.kids) {
        if (t.name === 'w:t') out.segs.push({ text: t.text, marks });
        else if (t.name === 'w:tab') out.segs.push({ text: '\t', marks });
        else if (t.name === 'w:br' || t.name === 'w:cr') { if (t.attrs['w:type'] === 'page') out.segs.push({ text: '', marks: { pageBreak: true } }); else if (!t.attrs['w:type'] || t.attrs['w:type'] === 'textWrapping') out.segs.push({ text: '\n', marks }); }
        else if (t.name === 'w:noBreakHyphen') out.segs.push({ text: '‑', marks });
        else if (t.name === 'w:drawing') { const p = picOf(t, pack); if (p) out.pics.push(p); }
      }
    } else if (k.name === 'w:hyperlink') {
      const id = k.attrs['r:id'], href = id ? pack.rels[id] : undefined; // a link to a place inside the file has nowhere to go here, so only its words are kept
      inline(k, pack, out, href && /^(https?:|mailto:|tel:)/i.test(href) ? href : link);
    } else if (k.name === 'w:del' || k.name === 'w:moveFrom' || k.name === 'w:pPr') continue; // text that was deleted with changes tracked is not part of the document
    else if (k.kids.length) inline(k, pack, out, link);
  }
}

function styleKind(id: string | undefined, pack: Pack): { kind: Para['kind']; level: number; num?: string; ilvl?: number } {
  let kind: Para['kind'] = 'p', level = 0, num: string | undefined, ilvl: number | undefined;
  for (let s = id, hops = 0; s && hops < 10 && pack.styles[s]; s = pack.styles[s]!.basedOn, hops++) {
    const info = pack.styles[s]!, name = info.name.toLowerCase(), m = /^heading\s*(\d)$/.exec(name) ?? /^heading\s*(\d)$/i.exec(s);
    if (num === undefined && info.num) { num = info.num; ilvl = info.ilvl; }
    if (kind !== 'p') continue;
    if (m) { kind = 'h'; level = Math.min(3, Number(m[1])); }
    else if (name === 'title') { kind = 'h'; level = 1; }
    else if (info.outline !== undefined && info.outline < 9) { kind = 'h'; level = Math.min(3, info.outline + 1); }
    else if (/quote/.test(name)) kind = 'quote';
    else if (/^(code|source code|html preformatted|macro text|plain text|preformatted text)$/.test(name) || s === 'Code') kind = 'code';
    else if (name === 'caption') kind = 'caption';
  }
  return { kind, level, num, ilvl };
}
function paraOf(p: X, pack: Pack): Para {
  const pPr = kid(p, 'w:pPr'), got = { segs: [] as Seg[], pics: [] as Pic[] };
  inline(p, pack, got);
  const st = styleKind(val(pPr, 'w:pStyle'), pack), out: Para = { ...got, kind: st.kind, level: st.level, rule: false };
  const outline = Number(val(pPr, 'w:outlineLvl') ?? NaN);
  if (out.kind === 'p' && outline >= 0 && outline < 9) { out.kind = 'h'; out.level = Math.min(3, outline + 1); }
  const jc = val(pPr, 'w:jc');
  if (jc === 'center') out.align = 'center'; else if (jc === 'right' || jc === 'end') out.align = 'right'; else if (jc === 'both' || jc === 'distribute') out.align = 'justify';
  const sp = kid(pPr, 'w:spacing'), line = Number(sp?.attrs['w:line']);
  if (line > 0 && (!sp!.attrs['w:lineRule'] || sp!.attrs['w:lineRule'] === 'auto')) out.line = String(Math.round(line / 240 * 100) / 100);
  const ind = kid(pPr, 'w:ind'), tw = (v: string | undefined) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);
  out.box = paraBoxFromTwips(tw(ind?.attrs['w:left'] ?? ind?.attrs['w:start']), tw(ind?.attrs['w:right'] ?? ind?.attrs['w:end']), tw(ind?.attrs['w:firstLine']), tw(ind?.attrs['w:hanging']), tw(sp?.attrs['w:before']), tw(sp?.attrs['w:after']));
  const numPr = kid(pPr, 'w:numPr'), num = numPr ? val(numPr, 'w:numId') : st.num, ilvl = Number((numPr ? val(numPr, 'w:ilvl') : undefined) ?? st.ilvl ?? 0);
  if (num && num !== '0' && pack.nums[num] && out.kind !== 'h') out.list = { num, level: ilvl, ordered: pack.nums[num]![ilvl] ?? pack.nums[num]![0] ?? false };
  const border = kid(pPr, 'w:pBdr'), edge = kid(border, 'w:bottom') ?? kid(border, 'w:top');
  out.rule = !!edge && !/^(nil|none)$/.test(edge.attrs['w:val'] ?? '') && !got.segs.some(s => s.text.trim()) && !got.pics.length;
  return out;
}

const same = (a: Marks, b: Marks) => JSON.stringify(a) === JSON.stringify(b);
function textOf(segs: Seg[], strip: string[] = []): Y.XmlText {
  const t = new Y.XmlText(), tidy: Seg[] = [];
  for (const s of segs) {
    if (!s.text) continue;
    const marks = Object.fromEntries(Object.entries(s.marks).filter(([k]) => !strip.includes(k)));
    const last = tidy[tidy.length - 1];
    if (last && same(last.marks, marks)) last.text += s.text; else tidy.push({ text: s.text, marks });
  }
  let at = 0;
  for (const s of tidy) { t.insert(at, s.text, s.marks); at += s.text.length; }
  return t;
}
const words = (p: Para) => p.segs.map(s => s.text).join('');
function paraEl(p: Para, name = 'paragraph', attrs: Record<string, unknown> = {}, strip: string[] = []): Y.XmlElement {
  const has = p.segs.some(s => s.text);
  const box = Object.fromEntries(PARA_BOX.flatMap(([attr, key]) => (p.box?.[key] !== undefined ? [[attr, String(p.box[key])]] : [])));
  return el(name, { id: blockId(), ...attrs, textAlign: p.align, lineHeight: p.line, ...box }, has ? [textOf(p.segs, strip)] : []);
}

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
/** Store one of the file's pictures with the document and give back its address, or null when it is a kind the editor cannot show. */
async function keep(pic: Pic, pack: Pack): Promise<string | null> {
  if (pack.saved.has(pic.path)) return pack.saved.get(pic.path)!;
  const bytes = pack.files[pic.path], mime = MIME[pic.path.split('.').pop()!.toLowerCase()];
  let url: string | null = null;
  if (bytes && mime && bytes.length <= 10 * 1024 * 1024) { try { url = await pack.ctx.saveAsset(bytes, mime); } catch { url = null; } }
  pack.saved.set(pic.path, url);
  return url;
}
async function picEls(p: Para, pack: Pack): Promise<Y.XmlElement[]> {
  const out: Y.XmlElement[] = [];
  for (const pic of p.pics) {
    const url = await keep(pic, pack);
    if (url) out.push(el('image', { id: blockId(), src: url, alt: pic.alt || null, width: pic.px > 0 ? `${Math.min(100, Math.max(5, Math.round(pic.px / PAGE_PX * 100)))}%` : null, align: p.align === 'right' ? 'right' : p.align === 'center' ? 'center' : 'left' }, []));
    else out.push(el('paragraph', { id: blockId(), textAlign: p.align }, [textOf([{ text: `[Picture${pic.alt ? `: ${pic.alt}` : ''}]`, marks: { italic: {} } }])]));
  }
  return out;
}

/** Paragraphs and tables in reading order, going into content controls and other wrappers. */
function flow(x: X, out: X[] = []): X[] {
  for (const k of x.kids) { if (k.name === 'w:p' || k.name === 'w:tbl') out.push(k); else if (k.name === 'w:sdt' || k.name === 'w:sdtContent' || k.name === 'w:ins' || k.name === 'w:customXml' || k.name === 'w:smartTag') flow(k, out); }
  return out;
}

async function tableEl(tbl: X, pack: Pack): Promise<Y.XmlElement> {
  const widths = all(kid(tbl, 'w:tblGrid'), 'w:gridCol').map(c => Number(c.attrs['w:w']) / TWIPS_PER_PX);
  const total = widths.reduce((a, b) => a + b, 0), uneven = widths.length > 1 && widths.every(w => w > 0) && Math.max(...widths) - Math.min(...widths) > 0.05 * (total / widths.length);
  const scale = total > PAGE_PX ? PAGE_PX / total : 1;
  interface Rec { rowspan: number; node?: Y.XmlElement; attrs: Record<string, unknown>; name: string; inner: Y.XmlElement[] }
  const open: (Rec | undefined)[] = [], rows: Rec[][] = [];
  for (const tr of tbl.kids.flatMap(k => (k.name === 'w:tr' ? [k] : k.name === 'w:sdt' ? all(kid(k, 'w:sdtContent'), 'w:tr') : []))) {
    const header = on(kid(tr, 'w:trPr'), 'w:tblHeader'), row: Rec[] = [];
    let c = Number(val(kid(tr, 'w:trPr'), 'w:gridBefore') ?? 0) || 0;
    for (const tc of tr.kids.flatMap(k => (k.name === 'w:tc' ? [k] : k.name === 'w:sdt' ? all(kid(k, 'w:sdtContent'), 'w:tc') : []))) {
      const tcPr = kid(tc, 'w:tcPr'), colspan = Math.max(1, Number(val(tcPr, 'w:gridSpan') ?? 1) || 1), merge = kid(tcPr, 'w:vMerge');
      const carried = merge && merge.attrs['w:val'] !== 'restart' ? open[c] : undefined;
      if (carried) { carried.rowspan++; c += colspan; continue; }
      const inner: Y.XmlElement[] = [];
      for (const b of flow(tc)) {
        if (b.name === 'w:tbl') { for (const p of nested(b)) inner.push(paraEl(paraOf(p, pack), 'paragraph', {}, header ? ['bold'] : [])); continue; } // a table inside a cell comes in as that cell's lines
        const p = paraOf(b, pack);
        inner.push(...await picEls(p, pack));
        if (words(p) || !p.pics.length) inner.push(paraEl({ ...p, box: undefined }, 'paragraph', {}, header ? ['bold'] : []));
      }
      const fill = colourOf(kid(tcPr, 'w:shd')?.attrs['w:fill']);
      const rec: Rec = { rowspan: 1, name: header ? 'tableHeader' : 'tableCell', inner, attrs: {
        colspan, backgroundColor: fill && fill !== '#FFFFFF' && !(header && fill === `#${HEADER_FILL}`) ? fill : undefined,
        colwidth: uneven && c + colspan <= widths.length ? widths.slice(c, c + colspan).map(w => Math.round(w * scale)) : undefined,
      } };
      for (let i = 0; i < colspan; i++) open[c + i] = merge ? rec : undefined;
      row.push(rec); c += colspan;
    }
    rows.push(row);
  }
  const body = rows.filter(r => r.length).map(r => el('tableRow', {}, r.map(rec => el(rec.name, { ...rec.attrs, rowspan: rec.rowspan }, rec.inner.length ? rec.inner : [el('paragraph', { id: blockId() }, [])]))));
  return el('table', { id: blockId() }, body.length ? body : [el('tableRow', {}, [el('tableCell', { colspan: 1, rowspan: 1 }, [el('paragraph', { id: blockId() }, [])])])]);
}
function nested(tbl: X, out: X[] = []): X[] {
  for (const k of tbl.kids) { if (k.name === 'w:p') out.push(k); else nested(k, out); }
  return out;
}

interface LItem { para: Y.XmlElement; ordered: boolean; kids: LItem[] }
const listEl = (items: LItem[], ordered: boolean): Y.XmlElement => el(ordered ? 'orderedList' : 'bulletList', { id: blockId() }, items.map(i => el('listItem', {}, [i.para, ...(i.kids.length ? [listEl(i.kids, i.kids[0]!.ordered)] : [])])));

/** Read a Word file into the document. Throws an Error with a plain sentence when the file is not a readable .docx. */
export async function fromDocx(bytes: Uint8Array, doc: Y.Doc, ctx: FileContext): Promise<void> {
  const files = open(bytes);
  const part = (name: string) => (files[name] ? parseXml(strFromU8(files[name]!)) : undefined);
  const body = deep(part('word/document.xml'), 'w:body');
  if (!body) throw new Error(NOT_WORD);
  const pack: Pack = { files, rels: {}, styles: {}, nums: {}, ctx, saved: new Map() };
  for (const r of all(kid(part('word/_rels/document.xml.rels'), 'Relationships'), 'Relationship')) if (r.attrs.Id && r.attrs.Target) pack.rels[r.attrs.Id] = r.attrs.Target;
  for (const s of all(kid(part('word/styles.xml'), 'w:styles'), 'w:style')) {
    const pPr = kid(s, 'w:pPr'), numPr = kid(pPr, 'w:numPr'), outline = val(pPr, 'w:outlineLvl');
    if (s.attrs['w:styleId']) pack.styles[s.attrs['w:styleId']] = { name: val(s, 'w:name') ?? s.attrs['w:styleId'], basedOn: val(s, 'w:basedOn'), num: val(numPr, 'w:numId'), ilvl: numPr ? Number(val(numPr, 'w:ilvl') ?? 0) : undefined, outline: outline === undefined ? undefined : Number(outline) };
  }
  const numbering = kid(part('word/numbering.xml'), 'w:numbering'), abstract: Record<string, Record<number, boolean>> = {};
  for (const a of all(numbering, 'w:abstractNum')) abstract[a.attrs['w:abstractNumId'] ?? ''] = Object.fromEntries(all(a, 'w:lvl').map(l => [Number(l.attrs['w:ilvl'] ?? 0), !/^(bullet|none)$/.test(val(l, 'w:numFmt') ?? 'decimal')]));
  for (const n of all(numbering, 'w:num')) { const levels = abstract[val(n, 'w:abstractNumId') ?? '']; if (n.attrs['w:numId'] && levels) pack.nums[n.attrs['w:numId']] = levels; }

  const out: Y.XmlElement[] = [];
  const isPara = (v: X | Para | undefined): v is Para => !!v && 'segs' in v;
  const take = async (items: (X | Para)[]) => {
  for (let i = 0; i < items.length;) {
    const it = items[i]!;
    if (!isPara(it)) { out.push(await tableEl(it, pack)); i++; continue; }
    if (it.pics.length) {
      const pics = await picEls(it, pack), next = items[i + 1];
      if (isPara(next) && next.kind === 'caption' && !next.pics.length && pics[pics.length - 1]?.nodeName === 'image') { pics[pics.length - 1]!.setAttribute('caption', words(next).trim()); i++; }
      out.push(...pics);
      if (words(it).trim()) out.push(paraEl(it));
      i++; continue;
    }
    if (it.segs.some(s => s.marks.pageBreak)) {
      let segs: Seg[] = [];
      const flush = () => { const chunk = { ...it, segs }; if (words(chunk).trim()) out.push(chunk.kind === 'h' ? paraEl(chunk, 'heading', { level: chunk.level }) : paraEl(chunk)); segs = []; };
      for (const s of it.segs) { if (s.marks.pageBreak) { flush(); out.push(el('horizontalRule', { id: blockId(), break: 'page' }, [])); } else segs.push(s); }
      flush(); i++; continue;
    }
    if (it.rule) { out.push(el('horizontalRule', { id: blockId() }, [])); i++; continue; }
    if (it.list) {
      // A run of list paragraphs is one list block; a deeper level becomes a list inside the item before it.
      const first = it.list, root: { kids: LItem[] } = { kids: [] }, path: { kids: LItem[] }[] = [root];
      for (let p = items[i]; isPara(p) && p.list && !p.pics.length && (p.list.level > 0 || (p.list.num === first.num && p.list.ordered === first.ordered)); p = items[++i]) {
        if (!words(p).trim()) continue;
        const level = Math.min(path.length - 1, Math.max(0, p.list.level)), item: LItem = { para: paraEl({ ...p, box: undefined }), ordered: p.list.ordered, kids: [] };
        path.length = level + 1; path[level]!.kids.push(item); path.push(item);
      }
      if (root.kids.length) out.push(listEl(root.kids, first.ordered));
      continue;
    }
    if (it.kind === 'code') {
      const lines: string[] = [];
      for (let p = items[i]; isPara(p) && p.kind === 'code' && !p.list && !p.pics.length; p = items[++i]) lines.push(words(p));
      const t = new Y.XmlText(); t.insert(0, lines.join('\n'));
      out.push(el('codeBlock', { id: blockId() }, lines.join('\n') ? [t] : [])); continue;
    }
    if (it.kind === 'quote') {
      const inner: Y.XmlElement[] = [];
      for (let p = items[i]; isPara(p) && p.kind === 'quote' && !p.list && !p.pics.length; p = items[++i]) if (words(p).trim()) inner.push(paraEl(p));
      if (inner.length) out.push(el('blockquote', { id: blockId() }, inner)); continue;
    }
    // Empty paragraphs are how Word files make space between blocks. The editor spaces blocks itself, so they are left out.
    if (words(it).trim()) out.push(it.kind === 'h' ? paraEl(it, 'heading', { level: it.level }) : paraEl(it));
    i++;
  }
  };
  let chunk: X[] = [];
  const flush = async (sect?: X) => {
    const start = out.length, cols = kid(sect, 'w:cols'), n = Number(cols?.attrs['w:num'] ?? 1), count = n === 2 || n === 3 ? n : 1, line = /^(1|true|on)$/i.test(cols?.attrs['w:sep'] ?? '');
    await take(flow({ name: '#s', attrs: {}, kids: chunk, text: '' }).map(x => (x.name === 'w:tbl' ? x : paraOf(x, pack))));
    if (count > 1) for (let i = start; i < out.length; i++) { out[i]!.setAttribute('cols', String(count)); if (line) out[i]!.setAttribute('colLine', 'on'); }
    chunk = [];
  };
  for (const k of body.kids) { if (k.name === 'w:sectPr') { await flush(k); continue; } chunk.push(k); const sect = k.name === 'w:p' ? kid(kid(k, 'w:pPr'), 'w:sectPr') : undefined; if (sect) await flush(sect); }
  if (chunk.length) await flush(undefined);
  doc.transact(() => { if (out.length) fragment(doc).insert(fragment(doc).length, out); ensureIds(doc); unifyCols(topLevel(doc)); });
}

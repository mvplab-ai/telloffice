// Character and paragraph formatting for docs: fonts, sizes, colours, highlight, underline, strikethrough,
// alignment, line spacing, indents and paragraph spacing. The editor's controls and the agent's tool both end up here or store the same shape.
import * as Y from 'yjs';
import type { DeltaOp } from './inline.ts';
import { paperInches, readPage } from './page.ts';

import { fontCss, fontName, type Alignment } from '@telloffice/kernel/look';
export { ALIGNMENTS, FONTS, FONT_SIZES, colour, fontCss, fontName, type Alignment, type FontChoice } from '@telloffice/kernel/look';

/** What to change. A field left out is not touched; `false` or `null` takes that formatting away. */
export interface TextFormat { bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; superscript?: boolean; subscript?: boolean; font?: string | null; size?: number | null; color?: string | null; highlight?: string | null; clear?: boolean }
export interface BlockFormat { align?: Alignment; lineSpacing?: number | null; left?: number | null; right?: number | null; first?: number | null; hang?: number | null; before?: number | null; after?: number | null }
export interface ParaBox { left?: number; right?: number; first?: number; hang?: number; before?: number; after?: number }
export const PARA_BOX = [['indentLeft', 'left'], ['indentRight', 'right'], ['indentFirst', 'first'], ['indentHang', 'hang'], ['spaceBefore', 'before'], ['spaceAfter', 'after']] as const;
const inch2 = (n: number) => Math.round(n * 100) / 100;
const asInch = (v: unknown) => { const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN; return Number.isFinite(n) ? inch2(n) : undefined; };
export function contentWidth(doc: Y.Doc): number { const s = readPage(doc), p = paperInches(s); return inch2(p.w - s.left - s.right); }
/** Keep only known inch values. Spacing may be 0. First-line and hanging cannot both stay. Page width is enforced on write. */
export function cleanParaBox(raw: ParaBox, width = 12): ParaBox {
  const out: ParaBox = {};
  const take = (k: keyof ParaBox, min: number, max: number) => { const n = asInch(raw[k]); if (n !== undefined && n >= min && n <= max) out[k] = n; };
  take('left', 0.01, width); take('right', 0.01, width); take('first', 0.01, width); take('hang', 0.01, width); take('before', 0, 2); take('after', 0, 2);
  if (out.first && out.hang) delete out.hang;
  if (out.hang && out.left !== undefined && out.hang > out.left) delete out.hang;
  return out;
}
export function readParaBox(node: Y.XmlElement, width = 12): ParaBox {
  const raw: ParaBox = {};
  for (const [attr, key] of PARA_BOX) { const n = asInch(node.getAttribute(attr)); if (n !== undefined) raw[key] = n; }
  return cleanParaBox(raw, width);
}
export function paraBoxProblem(box: ParaBox, width: number): string | null {
  for (const k of ['left', 'right', 'first', 'hang', 'before', 'after'] as const) if (box[k] !== undefined && box[k] !== null && !(typeof box[k] === 'number' && Number.isFinite(box[k]!))) return 'Each indent and spacing value must be a number of inches.';
  if ((box.before ?? 0) < 0 || (box.after ?? 0) < 0) return 'Spacing before and after cannot be negative.';
  if ((box.before ?? 0) > 2 || (box.after ?? 0) > 2) return 'Spacing before and after must be from 0 to 2 inches.';
  for (const k of ['left', 'right', 'first', 'hang'] as const) if ((box[k] ?? 0) < 0) return 'Indents cannot be negative.';
  if (box.first && box.hang) return 'First-line indent and hanging indent cannot both be set.';
  if ((box.hang ?? 0) > (box.left ?? 0)) return 'A hanging indent cannot be larger than the left indent.';
  if ((box.left ?? 0) + (box.right ?? 0) + (box.first ?? 0) > width - 0.5) return `Those indents leave less than 0.5 inch of text on a ${width} inch line.`;
  return null;
}
export function putParaBox(node: Y.XmlElement, f: BlockFormat): void {
  const next = { ...readParaBox(node) };
  const set = (key: keyof ParaBox, v: number | null | undefined, zeroClears: boolean) => { if (v === undefined) return; if (v === null || (zeroClears && !v)) delete next[key]; else next[key] = inch2(v); };
  set('left', f.left, true); set('right', f.right, true); set('first', f.first, true); set('hang', f.hang, true); set('before', f.before, false); set('after', f.after, false);
  if (f.first) delete next.hang; if (f.hang) delete next.first;
  for (const [attr, key] of PARA_BOX) { if (next[key] === undefined) node.removeAttribute(attr); else node.setAttribute(attr, String(next[key])); }
}
export function paraBoxStyle(box: ParaBox): string {
  return [box.left ? `margin-left:${box.left}in` : '', box.right ? `margin-right:${box.right}in` : '', box.hang ? `text-indent:-${box.hang}in` : box.first ? `text-indent:${box.first}in` : '', box.before !== undefined ? `margin-top:${box.before}in` : '', box.after !== undefined ? `margin-bottom:${box.after}in` : ''].filter(Boolean).join(';');
}
export function paraBoxTwips(box: ParaBox): { indent?: { left?: number; right?: number; firstLine?: number; hanging?: number }; spacing?: { before?: number; after?: number } } {
  const tw = (n: number) => Math.round(n * 1440);
  const indent = { ...(box.left ? { left: tw(box.left) } : {}), ...(box.right ? { right: tw(box.right) } : {}), ...(box.first ? { firstLine: tw(box.first) } : {}), ...(box.hang ? { hanging: tw(box.hang) } : {}) };
  const spacing = { ...(box.before !== undefined ? { before: tw(box.before) } : {}), ...(box.after !== undefined ? { after: tw(box.after) } : {}) };
  return { ...(Object.keys(indent).length ? { indent } : {}), ...(Object.keys(spacing).length ? { spacing } : {}) };
}
export function paraBoxFromTwips(left?: number, right?: number, first?: number, hang?: number, before?: number, after?: number): ParaBox {
  const n = (v?: number) => (v !== undefined && Number.isFinite(v) ? inch2(v / 1440) : undefined);
  const box: ParaBox = { left: n(left), right: n(right), first: n(first), hang: n(hang), before: before !== undefined && Number.isFinite(before) ? inch2(Math.max(0, before) / 1440) : undefined, after: after !== undefined && Number.isFinite(after) ? inch2(Math.max(0, after) / 1440) : undefined };
  if (box.hang && !box.left) box.left = box.hang;
  return cleanParaBox(box);
}
export type RulerMark = 'left' | 'first' | 'right';
/** Snap a drag to 1/8 inch, or to 0.01 inch when fine is true. Values at or below 0 become 0. */
export function snapInch(n: number, fine = false): number {
  if (!Number.isFinite(n) || n <= 0) return 0;
  return inch2(fine ? n : Math.round(n * 8) / 8);
}
/** Marker positions in inches from the left of the content box. */
export function rulerMarks(box: ParaBox, width: number): { left: number; first: number; right: number } {
  const left = box.left ?? 0;
  return { left, first: box.hang ? left - box.hang : left + (box.first ?? 0), right: width - (box.right ?? 0) };
}
function fitDrag(box: ParaBox, width: number, mark: RulerMark): ParaBox {
  const next: ParaBox = { ...box };
  const cap = (k: 'left' | 'right' | 'first' | 'hang') => { if (next[k] === undefined) return; const v = Math.min(width, Math.max(0, inch2(next[k]!))); if (v) next[k] = v; else delete next[k]; };
  cap('left'); cap('right'); cap('first'); cap('hang');
  if (next.first && next.hang) delete next.hang;
  if (next.hang && (next.left ?? 0) < next.hang) next.left = next.hang;
  const room = () => (next.left ?? 0) + (next.right ?? 0) + (next.first ?? 0), max = width - 0.5;
  if (room() > max) {
    const over = inch2(room() - max);
    if (mark === 'left') { const v = inch2((next.left ?? 0) - over); if (v > 0) next.left = v; else delete next.left; if (next.hang && (next.left ?? 0) < next.hang) { if (next.left) next.hang = next.left; else delete next.hang; } }
    else if (mark === 'right') { const v = inch2((next.right ?? 0) - over); if (v > 0) next.right = v; else delete next.right; }
    else if (next.hang) { const v = inch2(next.hang - over); if (v > 0) next.hang = v; else delete next.hang; }
    else { const v = inch2((next.first ?? 0) - over); if (v > 0) next.first = v; else delete next.first; }
  }
  return next;
}
/** Next indent box after dragging one ruler marker to `at` inches from the content left. Spacing stays. */
export function dragRuler(mark: RulerMark, at: number, box: ParaBox, width: number, fine = false): ParaBox {
  const next: ParaBox = { ...(box.left ? { left: box.left } : {}), ...(box.right ? { right: box.right } : {}), ...(box.first ? { first: box.first } : {}), ...(box.hang ? { hang: box.hang } : {}), ...(box.before !== undefined ? { before: box.before } : {}), ...(box.after !== undefined ? { after: box.after } : {}) };
  if (mark === 'left') {
    const x = snapInch(Math.min(width, Math.max(0, at)), fine);
    if (x) next.left = x; else delete next.left;
    if (next.hang && (next.left ?? 0) < next.hang) next.left = next.hang;
  } else if (mark === 'right') {
    const r = snapInch(Math.min(width, Math.max(0, width - at)), fine);
    if (r) next.right = r; else delete next.right;
  } else {
    const left = next.left ?? 0, x = snapInch(Math.min(width, Math.max(0, at)), fine);
    if (x >= left) { const f = snapInch(x - left, fine); if (f) next.first = f; else delete next.first; delete next.hang; }
    else { const h = snapInch(left - x, fine); if (h) { next.hang = h; next.left = Math.max(left, h); } else delete next.hang; delete next.first; }
  }
  return fitDrag(next, width, mark);
}
const boxNote = (b: ParaBox) => [b.left ? `left indent ${b.left} in` : '', b.right ? `right indent ${b.right} in` : '', b.first ? `first-line indent ${b.first} in` : '', b.hang ? `hanging indent ${b.hang} in` : '', b.before !== undefined ? `space before ${b.before} in` : '', b.after !== undefined ? `space after ${b.after} in` : ''].filter(Boolean).join(', ');

const TOGGLES = ['bold', 'italic', 'underline', 'strike', 'superscript', 'subscript'] as const;
const CLEARED = ['bold', 'italic', 'underline', 'strike', 'code', 'subscript', 'superscript', 'textStyle'];
type Style = Record<string, unknown>;
const tidy = (s: Style): Style => Object.fromEntries(Object.entries(s).filter(([, v]) => v !== null && v !== undefined && v !== ''));

function nextAttrs(old: Record<string, unknown>, f: TextFormat): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (f.clear) for (const k of CLEARED) if (old[k] !== undefined && old[k] !== null) out[k] = null;
  for (const k of TOGGLES) if (f[k] !== undefined) out[k] = f[k] ? {} : null;
  if (f.superscript) out.subscript = null; else if (f.subscript) out.superscript = null; // never both
  if (f.clear || f.font !== undefined || f.size !== undefined || f.color !== undefined || f.highlight !== undefined) {
    const style = f.clear ? {} : tidy({ ...(old.textStyle as Style | undefined) });
    if (f.font !== undefined) style.fontFamily = f.font ? fontCss(f.font) : null;
    if (f.size !== undefined) style.fontSize = f.size ? `${f.size}pt` : null;
    if (f.color !== undefined) style.color = f.color;
    if (f.highlight !== undefined) style.backgroundColor = f.highlight;
    const kept = tidy(style);
    out.textStyle = Object.keys(kept).length ? kept : null;
  }
  return out;
}

/** Apply character formatting to part of one run of text, keeping whatever else each piece already had. */
export function formatRange(t: Y.XmlText, from: number, length: number, f: TextFormat): void {
  const jobs: [number, number, Record<string, unknown>][] = [];
  let at = 0;
  for (const op of t.toDelta() as DeltaOp[]) {
    const n = typeof op.insert === 'string' ? op.insert.length : 1;
    const a = Math.max(at, from), b = Math.min(at + n, from + length);
    if (b > a) jobs.push([a, b - a, nextAttrs(op.attributes ?? {}, f)]);
    at += n;
  }
  for (const [i, n, attrs] of jobs) if (Object.keys(attrs).length) t.format(i, n, attrs);
}

/** The formatting of the character at `index`, so text put in its place can keep it. */
export function attrsAt(t: Y.XmlText, index: number): Record<string, unknown> {
  let at = 0;
  for (const op of t.toDelta() as DeltaOp[]) {
    const n = typeof op.insert === 'string' ? op.insert.length : 1;
    if (index < at + n) return { ...(op.attributes ?? {}) };
    at += n;
  }
  return {};
}

function walk(node: Y.XmlElement, out: { paras: Y.XmlElement[]; texts: Y.XmlText[] } = { paras: [], texts: [] }) {
  if (node.nodeName === 'paragraph' || node.nodeName === 'heading') out.paras.push(node);
  for (const c of node.toArray()) { if (c instanceof Y.XmlText) out.texts.push(c); else if (c instanceof Y.XmlElement) walk(c, out); }
  return out;
}

/** Alignment and line spacing for every paragraph inside a block. Indents and paragraph spacing apply only to a top-level paragraph or heading. */
export function formatBlock(node: Y.XmlElement, f: BlockFormat): void {
  if (node.nodeName === 'image') { if (f.align !== undefined) node.setAttribute('align', f.align === 'justify' ? 'center' : f.align); return; } // a picture sits left, centre or right
  for (const p of walk(node).paras) {
    if (f.align !== undefined) { if (f.align === 'left') p.removeAttribute('textAlign'); else p.setAttribute('textAlign', f.align); }
    if (f.lineSpacing !== undefined) { if (f.lineSpacing) p.setAttribute('lineHeight', String(f.lineSpacing)); else p.removeAttribute('lineHeight'); }
  }
  if ((node.nodeName === 'paragraph' || node.nodeName === 'heading') && (f.left !== undefined || f.right !== undefined || f.first !== undefined || f.hang !== undefined || f.before !== undefined || f.after !== undefined)) putParaBox(node, f);
}

export interface Look { align?: string; lineSpacing?: string; font?: string; size?: string; color?: string; highlight?: string; mixed?: boolean; left?: number; right?: number; first?: number; hang?: number; before?: number; after?: number }
/** The formatting a whole block shares. A value appears only when every part of the block has it. */
export function lookOf(node: Y.XmlElement): Look {
  const { paras, texts } = walk(node);
  const same = <T,>(vals: T[]): T | undefined => (vals.length && vals.every(v => v !== undefined && v !== null && v === vals[0]) ? vals[0] : undefined);
  const look: Look = {};
  const align = same(paras.map(p => p.getAttribute('textAlign') as string | undefined)); if (align) look.align = align;
  const spacing = same(paras.map(p => p.getAttribute('lineHeight') as string | undefined)); if (spacing) look.lineSpacing = String(spacing);
  if (node.nodeName === 'paragraph' || node.nodeName === 'heading') Object.assign(look, readParaBox(node));
  const styles = texts.flatMap(t => (t.toDelta() as DeltaOp[]).filter(op => typeof op.insert === 'string' && op.insert.length).map(op => (op.attributes?.textStyle ?? {}) as Style));
  const pick = (k: string) => same(styles.map(s => s[k] as string | undefined));
  const font = pick('fontFamily'), size = pick('fontSize'), color = pick('color'), highlight = pick('backgroundColor');
  if (font) look.font = font; if (size) look.size = size; if (color) look.color = color; if (highlight) look.highlight = highlight;
  if (styles.some(s => Object.keys(tidy(s)).length) && !(font || size || color || highlight)) look.mixed = true;
  return look;
}
/** Give a rewritten block the look its old version had throughout, so a rewrite does not reset fonts, colours or alignment. */
export function applyLook(node: Y.XmlElement, look: Look): void {
  const { paras, texts } = walk(node);
  for (const p of paras) { if (look.align) p.setAttribute('textAlign', look.align); if (look.lineSpacing) p.setAttribute('lineHeight', look.lineSpacing); }
  if (node.nodeName === 'paragraph' || node.nodeName === 'heading') putParaBox(node, { left: look.left ?? null, right: look.right ?? null, first: look.first ?? null, hang: look.hang ?? null, before: look.before ?? null, after: look.after ?? null });
  const style = tidy({ fontFamily: look.font, fontSize: look.size, color: look.color, backgroundColor: look.highlight });
  if (!Object.keys(style).length) return;
  for (const t of texts) {
    let at = 0;
    const jobs: [number, number, Style][] = [];
    for (const op of t.toDelta() as DeltaOp[]) { const n = typeof op.insert === 'string' ? op.insert.length : 1; jobs.push([at, n, { ...style, ...tidy((op.attributes?.textStyle ?? {}) as Style) }]); at += n; }
    for (const [i, n, s] of jobs) t.format(i, n, { textStyle: s });
  }
}
/** True when a block has words, so an empty line does not hide the font of the text around it. */
function hasWords(node: Y.XmlElement): boolean {
  return walk(node).texts.some(t => t.length > 0);
}

/** The font of the text around `at`. Empty blocks are skipped. A neighbour with words and no font means the default font. */
export function fontAround(blocks: Y.XmlElement[], at: number): string | undefined {
  const scan = (start: number, step: number): { hit: boolean; font?: string } => {
    for (let i = start; i >= 0 && i < blocks.length; i += step) {
      const node = blocks[i]!;
      if (i === at && node.nodeName === 'table') continue;
      const font = lookOf(node).font;
      if (font) return { hit: true, font };
      if (hasWords(node)) return { hit: true };
    }
    return { hit: false };
  };
  const before = scan(at - 1, -1);
  return before.hit ? before.font : scan(at + 1, 1).font;
}

/** Remember the doc font on a new table and put that font on any words the cells already hold. */
export function takeDocFont(table: Y.XmlElement, font: string | undefined): void {
  if (!font) return;
  table.setAttribute('font', font);
  applyLook(table, { font });
}

/** A short note for the model, such as "centered, Georgia, 14pt, #1D4ED8". Empty when the block has no special formatting. */
export function lookNote(node: Y.XmlElement): string {
  const l = lookOf(node);
  const bits = [l.align === 'center' ? 'centered' : l.align === 'right' ? 'right-aligned' : l.align === 'justify' ? 'justified' : '', fontName(l.font) ?? '', l.size ?? '', l.color ?? '', l.highlight ? `highlight ${l.highlight}` : '', l.lineSpacing ? `line spacing ${l.lineSpacing}` : '', boxNote(l), l.mixed ? 'mixed formatting' : ''];
  return bits.filter(Boolean).join(', ');
}

// Character and paragraph formatting for docs: fonts, sizes, colours, highlight, underline, strikethrough,
// alignment and line spacing. The editor's controls and the agent's tool both end up here or store the same shape.
import * as Y from 'yjs';
import type { DeltaOp } from './inline.ts';

import { fontCss, fontName, type Alignment } from '@telloffice/kernel/look';
export { ALIGNMENTS, FONTS, FONT_SIZES, colour, fontCss, fontName, type Alignment, type FontChoice } from '@telloffice/kernel/look';

/** What to change. A field left out is not touched; `false` or `null` takes that formatting away. */
export interface TextFormat { bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean; superscript?: boolean; subscript?: boolean; font?: string | null; size?: number | null; color?: string | null; highlight?: string | null; clear?: boolean }
export interface BlockFormat { align?: Alignment; lineSpacing?: number | null }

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

/** Alignment and line spacing for every paragraph inside a block. */
export function formatBlock(node: Y.XmlElement, f: BlockFormat): void {
  if (node.nodeName === 'image') { if (f.align !== undefined) node.setAttribute('align', f.align === 'justify' ? 'center' : f.align); return; } // a picture sits left, centre or right
  for (const p of walk(node).paras) {
    if (f.align !== undefined) { if (f.align === 'left') p.removeAttribute('textAlign'); else p.setAttribute('textAlign', f.align); }
    if (f.lineSpacing !== undefined) { if (f.lineSpacing) p.setAttribute('lineHeight', String(f.lineSpacing)); else p.removeAttribute('lineHeight'); }
  }
}

export interface Look { align?: string; lineSpacing?: string; font?: string; size?: string; color?: string; highlight?: string; mixed?: boolean }
/** The formatting a whole block shares. A value appears only when every part of the block has it. */
export function lookOf(node: Y.XmlElement): Look {
  const { paras, texts } = walk(node);
  const same = <T,>(vals: T[]): T | undefined => (vals.length && vals.every(v => v !== undefined && v !== null && v === vals[0]) ? vals[0] : undefined);
  const look: Look = {};
  const align = same(paras.map(p => p.getAttribute('textAlign') as string | undefined)); if (align) look.align = align;
  const spacing = same(paras.map(p => p.getAttribute('lineHeight') as string | undefined)); if (spacing) look.lineSpacing = String(spacing);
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
  const bits = [l.align === 'center' ? 'centered' : l.align === 'right' ? 'right-aligned' : l.align === 'justify' ? 'justified' : '', fontName(l.font) ?? '', l.size ?? '', l.color ?? '', l.highlight ? `highlight ${l.highlight}` : '', l.lineSpacing ? `line spacing ${l.lineSpacing}` : '', l.mixed ? 'mixed formatting' : ''];
  return bits.filter(Boolean).join(', ');
}

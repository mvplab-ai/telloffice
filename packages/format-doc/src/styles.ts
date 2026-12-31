// Named styles for one doc: Title, Heading, Subheading, Normal text and Quote.
// Definitions live in an optional Y.Map. Blocks keep their stored type and level.
import * as Y from 'yjs';
import { z } from 'zod';
import { colour, FONTS } from '@telloffice/kernel/look';
import { fail, type FormatTool, type ToolResult } from '@telloffice/kernel/kit';
import { topLevel } from './model.ts';

export const STYLES_ROOT = 'styles';
export const STYLE_NAMES = ['title', 'heading', 'subheading', 'normal', 'quote'] as const;
export type StyleName = (typeof STYLE_NAMES)[number];
export interface StyleDef { font?: string; size?: number; color?: string; bold?: boolean; italic?: boolean }
export type StyleSheet = Partial<Record<StyleName, StyleDef>>;
export const STYLE_TITLE: Record<StyleName, string> = { title: 'Title', heading: 'Heading', subheading: 'Subheading', normal: 'Normal text', quote: 'Quote' };
const NEWSREADER = FONTS.find(f => f.name === 'Newsreader')!.css;
/** Built-in look of each named style, used when the doc has no definition. */
export const STYLE_DEFAULT: Record<StyleName, Required<StyleDef>> = {
  title: { font: NEWSREADER, size: 26, color: '#141413', bold: true, italic: false },
  heading: { font: NEWSREADER, size: 17, color: '#141413', bold: true, italic: false },
  subheading: { font: NEWSREADER, size: 13.5, color: '#141413', bold: true, italic: false },
  normal: { font: NEWSREADER, size: 12, color: '#3D3D3A', bold: false, italic: false },
  quote: { font: NEWSREADER, size: 12, color: '#6B6A63', bold: false, italic: false },
};

const ALIAS: Record<string, StyleName> = {
  title: 'title', 'heading 1': 'title', heading1: 'title', h1: 'title',
  heading: 'heading', 'heading 2': 'heading', heading2: 'heading', h2: 'heading',
  subheading: 'subheading', 'heading 3': 'subheading', heading3: 'subheading', h3: 'subheading',
  normal: 'normal', 'normal text': 'normal', paragraph: 'normal',
  quote: 'quote',
};
const SELECTOR: Record<StyleName, string> = {
  title: '.ProseMirror h1', heading: '.ProseMirror h2', subheading: '.ProseMirror h3',
  normal: '.ProseMirror>p,.ProseMirror li p,.ProseMirror td p,.ProseMirror th p',
  quote: '.ProseMirror blockquote,.ProseMirror blockquote p',
};
const HTML_SELECTOR: Record<StyleName, string> = {
  title: 'h1', heading: 'h2', subheading: 'h3',
  normal: 'body>p,li>p,td p,th p',
  quote: 'blockquote,blockquote p',
};

export function styleName(input: string): StyleName | null {
  return ALIAS[input.trim().toLowerCase().replace(/[_-]+/g, ' ')] ?? null;
}
/** CSS for a style font. A known name or an already stored stack stays the toolbar stack. Reading twice keeps the same value. */
function styleFont(name: string): string {
  const trimmed = name.trim();
  const hit = FONTS.find(f => f.css === trimmed || f.name.toLowerCase() === trimmed.toLowerCase());
  if (hit) return hit.css;
  if (/^"[^"\\;{}<>]+", serif$/.test(trimmed)) return trimmed;
  return `"${trimmed.replace(/["\\;{}<>]/g, '')}", serif`;
}

const stylesMap = (doc: Y.Doc): Y.Map<unknown> | null => (doc.share.has(STYLES_ROOT) ? doc.getMap(STYLES_ROOT) : null);

/** Keep only fields that are safe to apply. Unknown keys and bad values are dropped. */
export function cleanDef(raw: unknown): StyleDef {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const src = raw as Record<string, unknown>, out: StyleDef = {};
  if (typeof src.font === 'string') { const font = src.font.trim(); if (font && font.length <= 100) out.font = styleFont(font); }
  if (typeof src.size === 'number' && src.size >= 1 && src.size <= 200) out.size = src.size;
  if (typeof src.color === 'string') { const c = colour(src.color); if (c) out.color = c; }
  if (typeof src.bold === 'boolean') out.bold = src.bold;
  if (typeof src.italic === 'boolean') out.italic = src.italic;
  return out;
}

export function readStyles(doc: Y.Doc): StyleSheet {
  const map = stylesMap(doc), out: StyleSheet = {};
  if (!map) return out;
  for (const name of STYLE_NAMES) {
    const def = cleanDef(map.get(name));
    if (Object.keys(def).length) out[name] = def;
  }
  return out;
}

/** Write one style in the same stored shape `set_style` uses. Null or an empty definition restores the built-in look. */
export function putStyle(doc: Y.Doc, name: StyleName, def: StyleDef | null, origin?: unknown): void {
  const write = () => {
    const next = def ? cleanDef(def) : {};
    const map = doc.getMap(STYLES_ROOT);
    if (Object.keys(next).length) map.set(name, next); else map.delete(name);
  };
  if (origin !== undefined) doc.transact(write, origin); else write();
}

/** Keep a looked-up value only when it differs from the built-in default or the style already stored that field. */
export function styleFromLook(look: StyleDef, prev: StyleDef, base: StyleDef): StyleDef {
  const next: StyleDef = {};
  if (look.font && (look.font !== base.font || prev.font)) next.font = look.font;
  if (look.size && (look.size !== base.size || prev.size)) next.size = look.size;
  if (look.color && (look.color !== base.color || prev.color)) next.color = look.color;
  if (look.bold !== undefined && (look.bold !== base.bold || prev.bold !== undefined)) next.bold = look.bold;
  if (look.italic !== undefined && (look.italic !== base.italic || prev.italic !== undefined)) next.italic = look.italic;
  return next;
}

const rule = (sel: string, d: StyleDef): string => {
  const bits = [
    d.font ? `font-family:${d.font}` : '',
    d.size ? `font-size:${d.size}pt` : '',
    d.color ? `color:${d.color}` : '',
    d.bold === undefined ? '' : `font-weight:${d.bold ? 700 : 400}`,
    d.italic === undefined ? '' : `font-style:${d.italic ? 'italic' : 'normal'}`,
  ].filter(Boolean);
  if (!bits.length) return '';
  const extra = d.color ? `${sel.split(',').flatMap(s => [`${s} strong`, `${s} em`]).join(',')}{color:inherit}` : '';
  return `${sel}{${bits.join(';')}}${extra}`;
};

/** CSS for the current definitions. Empty when the doc has none, so the default look stays. */
export function stylesCss(sheet: StyleSheet): string {
  return STYLE_NAMES.map(name => (sheet[name] ? rule(SELECTOR[name], sheet[name]!) : '')).join('');
}

const cleanedSheet = (sheet: StyleSheet): StyleSheet => {
  const out: StyleSheet = {};
  for (const name of STYLE_NAMES) {
    const def = cleanDef(sheet[name]);
    if (Object.keys(def).length) out[name] = def;
  }
  return out;
};

/** CSS for a downloaded web page. Selectors stay off headings, quotes and code unless that style is the one named. */
export function htmlStylesCss(sheet: StyleSheet): string {
  const clean = cleanedSheet(sheet);
  return STYLE_NAMES.map(name => (clean[name] ? rule(HTML_SELECTOR[name], clean[name]!) : '')).join('');
}

const idsFor = (doc: Y.Doc, name: StyleName): string[] => topLevel(doc).flatMap(n => {
  const id = String(n.getAttribute('id') ?? '');
  if (!id) return [];
  if (name === 'title') return n.nodeName === 'heading' && Number(n.getAttribute('level') ?? 1) === 1 ? [id] : [];
  if (name === 'heading') return n.nodeName === 'heading' && Number(n.getAttribute('level')) === 2 ? [id] : [];
  if (name === 'subheading') return n.nodeName === 'heading' && Number(n.getAttribute('level')) === 3 ? [id] : [];
  if (name === 'quote') return n.nodeName === 'blockquote' ? [id] : [];
  return n.nodeName === 'paragraph' ? [id] : [];
});

const show = (sheet: StyleSheet): string => {
  const lines = STYLE_NAMES.map(name => {
    const d = sheet[name];
    if (!d) return `${name}: default`;
    const bits = [d.font ? (FONTS.find(f => f.css === d.font)?.name ?? /^"([^"]+)", serif$/.exec(d.font)?.[1] ?? d.font) : '', d.size ? `${d.size}pt` : '', d.color ?? '', d.bold === undefined ? '' : d.bold ? 'bold' : 'not bold', d.italic === undefined ? '' : d.italic ? 'italic' : 'not italic'].filter(Boolean);
    return `${name}: ${bits.join(', ')}`;
  });
  return lines.join('\n');
};

export const readStylesTool: FormatTool<Record<string, never>> & { readOnly: true } = {
  name: 'read_styles', label: 'Reading the styles', readOnly: true,
  description: 'Return the named styles of this doc: Title, Heading, Subheading, Normal text and Quote. A style that still uses the built-in look is listed as default.',
  schema: z.object({}),
  run: doc => ({ ok: true, message: show(readStyles(doc)), changed: [] }),
};

interface SetStyleInput { style: string; font?: string | null; size?: number | null; color?: string | null; bold?: boolean | null; italic?: boolean | null }
export const setStyleTool: FormatTool<SetStyleInput> = {
  name: 'set_style', label: 'Changing a style',
  description: 'Change one named style of this doc. Every block that uses the style follows, including blocks added later. Direct formatting on text still wins. Styles: Title (heading level 1), Heading (level 2), Subheading (level 3), Normal text, Quote. Give only the fields to change. Use null to put a field back to the built-in look.',
  schema: z.object({
    style: z.string().describe('Title, Heading, Subheading, Normal text or Quote. Heading 1, Heading 2 and Heading 3 also work'),
    font: z.string().nullable().optional().describe('Font name, or null for the built-in font'),
    size: z.number().nullable().optional().describe('Font size in points, from 1 to 200, or null for the built-in size'),
    color: z.string().nullable().optional().describe('Text colour as #RRGGBB or a plain name, or null for the built-in colour'),
    bold: z.boolean().nullable().optional(),
    italic: z.boolean().nullable().optional(),
  }),
  run(doc, input): ToolResult {
    const name = styleName(input.style);
    if (!name) return fail(`"${input.style}" is not a named style. Use Title, Heading, Subheading, Normal text or Quote.`);
    if (input.font === undefined && input.size === undefined && input.color === undefined && input.bold === undefined && input.italic === undefined) {
      return fail('Nothing to change: give at least one of font, size, color, bold or italic.');
    }
    if (input.size !== undefined && input.size !== null && !(input.size >= 1 && input.size <= 200)) return fail(`"${input.size}" is not a font size I can use. Give a number from 1 to 200.`);
    if (input.color !== undefined && input.color !== null) {
      const c = colour(input.color);
      if (c === undefined) return fail(`"${input.color}" is not a colour I can use. Give #RRGGBB or a plain name such as red, blue, green, grey.`);
    }
    const map = doc.getMap(STYLES_ROOT);
    const next = { ...cleanDef(map.get(name)) };
    if (input.font !== undefined) {
      if (input.font?.trim()) {
        if (input.font.trim().length > 80) return fail('That font name is too long. Use a name of 80 characters or fewer.');
        next.font = styleFont(input.font);
      } else delete next.font;
    }
    if (input.size !== undefined) { if (input.size) next.size = input.size; else delete next.size; }
    if (input.color !== undefined) { const c = input.color === null ? null : colour(input.color); if (c) next.color = c; else delete next.color; }
    if (input.bold !== undefined) { if (input.bold === null) delete next.bold; else next.bold = input.bold; }
    if (input.italic !== undefined) { if (input.italic === null) delete next.italic; else next.italic = input.italic; }
    putStyle(doc, name, next);
    return { ok: true, message: `Changed the ${name} style. It is now: ${show(readStyles(doc)).split('\n').find(l => l.startsWith(`${name}:`))}`, changed: idsFor(doc, name) };
  },
};

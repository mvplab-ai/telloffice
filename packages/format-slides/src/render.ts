// A slide as a renderer draws it: each part with its final colours, font and size. The browser, the miniature on the
// Home screen and the PowerPoint file all draw from this, so they agree.
import { fontCss } from '@telloffice/kernel/look';
import { TOKENS, type Part, type Slide, type Token } from './types.ts';
import { fitText, parseText, type Para } from './text.ts';
import type { Theme } from './themes.ts';

export interface Drawn {
  id: string; kind: Part['kind']; x: number; y: number; w: number; h: number; role: string | null;
  paras: Para[]; size: number; over: boolean; color: string; fontName: string; font: string; weight: number; italic: boolean;
  align: 'left' | 'center' | 'right'; valign: 'top' | 'middle' | 'bottom';
  fill: string | null; line: string | null; lineWidth: number; shape: Part['shape'] | null;
  url: string | null; alt: string; fit: 'cover' | 'contain'; rows: string[][]; header: boolean;
}
export interface DrawnSlide { id: string; background: string; ink: string; parts: Drawn[] }

const HEADINGS = new Set(['title', 'number', 'quote']);
const isHex = (c: string) => /^#[0-9a-f]{6}$/i.test(c);
/** A colour as #RRGGBB, from a name of the theme or a hex value. */
export function tone(theme: Theme, value: string | null | undefined, onDark = false): string | null {
  if (!value) return null;
  if (isHex(value)) return value.toUpperCase();
  if (!(TOKENS as readonly string[]).includes(value)) return null;
  const t = value as Token;
  if (onDark && (t === 'ink' || t === 'muted' || t === 'accent')) return theme.onAccent;
  return t === 'background' ? theme.background : t === 'on-accent' ? theme.onAccent : theme[t];
}
/** The background of a slide, and the colour that its text has when a part sets none. */
export function ground(theme: Theme, slide: Slide): { background: string; accent: boolean } {
  const accent = slide.background === 'accent';
  return { background: tone(theme, slide.background) ?? theme.background, accent };
}

export function drawSlide(theme: Theme, slide: Slide): DrawnSlide {
  const g = ground(theme, slide);
  const parts = slide.parts.map((p): Drawn => {
    const heading = p.font === 'heading' || (!p.font && HEADINGS.has(p.role ?? '')), named = p.font && p.font !== 'heading' && p.font !== 'body' ? p.font : heading ? theme.heading : theme.body;
    const title = p.role === 'title', weight = p.bold ? (heading ? Math.max(700, theme.headingWeight) : 700) : heading ? theme.headingWeight : 400;
    // The text of a table gets smaller when the rows are low, so that each row holds its line.
    const max = p.kind === 'table' ? Math.max(9, Math.min(p.size ?? 17, (p.h / Math.max(1, p.rows?.length ?? 1)) * 0.42)) : p.size ?? 20;
    const fit = p.kind === 'text' || (p.kind === 'shape' && p.text) ? fitText(p.text, p.w, p.h, max, { shrink: p.shrink !== false, heavy: weight >= 600 }) : { size: max, lines: 0, over: false };
    const fallback = p.role === 'subtitle' || p.role === 'caption' || p.role === 'attribution' || p.role === 'label' ? 'muted' : 'ink';
    return {
      id: p.id, kind: p.kind, x: p.x, y: p.y, w: p.w, h: p.h, role: p.role ?? null,
      paras: p.kind === 'text' || p.kind === 'shape' ? parseText(p.text) : [], size: fit.size, over: fit.over,
      color: tone(theme, p.color ?? fallback, g.accent) ?? theme.ink, fontName: named, font: fontCss(named), weight, italic: !!p.italic,
      // Words inside a shape sit in its middle, as a label does.
      align: p.align ?? (p.kind === 'shape' ? 'center' : 'left'), valign: p.valign ?? (title || p.kind === 'shape' ? 'middle' : 'top'),
      fill: tone(theme, p.fill ?? (p.kind === 'shape' && p.shape !== 'line' && p.shape !== 'arrow' ? 'surface' : null)), line: tone(theme, p.line ?? (p.shape === 'line' || p.shape === 'arrow' ? 'ink' : null)), lineWidth: p.lineWidth ?? (p.line || p.shape === 'line' || p.shape === 'arrow' ? 2 : 0),
      shape: p.kind === 'shape' ? p.shape ?? 'rectangle' : null, url: p.url ?? null, alt: p.alt ?? '', fit: p.kind === 'chart' ? 'contain' : p.fit ?? 'cover', rows: p.rows ?? [], header: p.header !== false,
    };
  });
  return { id: slide.id, background: g.background, ink: g.accent ? theme.onAccent : theme.ink, parts };
}

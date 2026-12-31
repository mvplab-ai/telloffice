// The deck as text for the model, a short text for the file card, and the data for the miniature.
import type * as Y from 'yjs';
import { H, W, type Part, type Slide } from './types.ts';
import { getSlides, slideIds, themeId } from './deck.ts';
import { themeOf } from './themes.ts';
import { plainText } from './text.ts';

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const oneLine = (s: string | undefined) => (s ?? '').replace(/\s*\n\s*/g, ' / ').trim();
const box = (p: Part) => `at ${Math.round(p.x)},${Math.round(p.y)} size ${Math.round(p.w)}x${Math.round(p.h)}`;

/** One part as a line: its job or its kind, its id, and what it holds. */
export function partLine(p: Part, full = false): string {
  const name = p.role ?? `${p.kind === 'shape' ? p.shape ?? 'shape' : p.kind} (free)`;
  const holds = p.kind === 'text' ? (full ? `\n${(p.text ?? '').split('\n').map(l => `      ${l}`).join('\n')}` : ` ${cut(oneLine(p.text), 200)}`)
    : p.kind === 'image' ? (p.url ? ` a picture${p.alt ? ` (${p.alt})` : ''}` : ` no picture yet${p.alt ? ` (wanted: ${p.alt})` : ''}`)
    : p.kind === 'table' ? ` ${(p.rows ?? []).length} rows: ${cut((p.rows ?? []).map(r => r.join(' | ')).join(' / '), full ? 4000 : 200)}${p.from ? ` (from tab ${p.from.tab} sheet ${p.from.sheet || 'first'} ${p.from.range})` : ''}`
    : p.kind === 'chart' ? ` ${p.chart ?? 'column'}${p.from ? ` from tab ${p.from.tab} sheet ${p.from.sheet || 'first'} ${p.from.range}` : ''}${p.alt ? `. ${cut(p.alt, full ? 4000 : 200)}` : ''}`
    : p.text ? ` ${cut(oneLine(p.text), 80)}` : '';
  return `${name} [${p.id}]${p.role && !full ? '' : ` ${box(p)}`}:${holds}`;
}
export function slideText(s: Slide, n: number, full = false): string {
  const lines = [`${n}. [${s.id}] layout: ${s.layout}`, `   transition: ${s.transition ?? 'fade'}`, ...s.parts.filter(p => p.role !== 'deco').map(p => `   ${partLine(p, full)}`)];
  if (s.steps?.length) lines.push(`   steps: ${s.steps.join(', ')}`);
  if (s.notes.trim()) lines.push(`   notes: ${full ? s.notes.trim() : cut(oneLine(s.notes), 120)}`);
  return lines.join('\n');
}

const BUDGET = 14_000;
export function outline(doc: Y.Doc): string {
  const slides = getSlides(doc), theme = themeOf(themeId(doc));
  if (!slides.length) return `The deck is empty. Theme: ${theme.id}. The page is ${W} wide and ${H} high. Add slides with add_slide.`;
  const head = `Deck: ${slides.length} slide${slides.length === 1 ? '' : 's'}, theme ${theme.id}. The page is ${W} wide and ${H} high.`;
  const out: string[] = [];
  let used = 0;
  for (const [i, s] of slides.entries()) {
    const full = slideText(s, i + 1), short = `${i + 1}. [${s.id}] layout: ${s.layout}${s.parts.find(p => p.role === 'title')?.text ? ` — ${cut(oneLine(s.parts.find(p => p.role === 'title')!.text), 70)}` : ''}`;
    const line = used + full.length > BUDGET ? short : full;
    out.push(line); used += line.length;
  }
  return `${head}\n${out.join('\n')}${used > BUDGET ? '\n(The later slides show only their titles. Use read_slides for the rest.)' : ''}`;
}

export function preview(doc: Y.Doc): string {
  const out: string[] = [];
  for (const s of getSlides(doc)) { for (const p of s.parts) if (p.kind === 'text' && p.role !== 'deco' && p.text) out.push(plainText(p.text).replace(/\n/g, ' ')); if (out.join(' ').length > 700) break; }
  return out.join(' · ');
}
/** The first slide, for the miniature on the Home screen. Long text is cut: nobody reads it at that size. */
export function thumb(doc: Y.Doc): { theme: string; count: number; slide: Slide | null } {
  const first = getSlides(doc)[0] ?? null;
  return { theme: themeId(doc), count: slideIds(doc).length, slide: first && { ...first, notes: '', parts: first.parts.map(p => (p.text && p.text.length > 400 ? { ...p, text: p.text.slice(0, 400) } : p)) } };
}

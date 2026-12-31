// A deck from a doc: one mapping for the agent tool and for a person.
import * as Y from 'yjs';
import { addSlide, ensureDeck, getSlide, themeId } from './deck.ts';
import { drawSlide } from './render.ts';
import { themeOf } from './themes.ts';
import type { Content } from './layouts.ts';

export interface DocBlock { type: string; level?: number; text: string; items?: string[]; rows?: string[][]; header?: boolean; url?: string; alt?: string; caption?: string }
export interface MadeSlide { layout: string; content: Content }
export const EMPTY_DOC = 'This doc is empty. There is nothing to put on slides.';
const textOf = (b: DocBlock) => (b.text ?? '').trim();
const heading = (b: DocBlock, n: number) => b.type === 'heading' && (b.level ?? 1) === n;
const useful = (b: DocBlock) => !!(textOf(b) || b.items?.some(i => i.trim()) || b.rows?.some(r => r.some(c => c.trim())) || b.url);
const bullets = (items: string[]) => items.filter(i => i.trim()).map(raw => { const lead = /^ */.exec(raw)![0]; return `${lead}- ${raw.slice(lead.length).replace(/^(?:[-*•]|\d+[.)])\s+/, '')}`; });

function fits(layout: string, content: Content): boolean {
  const doc = new Y.Doc(); ensureDeck(doc);
  const over = drawSlide(themeOf(themeId(doc)), getSlide(doc, addSlide(doc, layout, content).id)!).parts.some(p => p.over && p.role !== 'deco');
  doc.destroy(); return !over;
}
function pieces(title: string, line: string): string[] {
  if (fits('content', { title, body: line })) return [line];
  const mark = /^(\s*-\s+)/.exec(line)?.[1] ?? '', rest = line.slice(mark.length), sentences = rest.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (sentences.length > 1) return sentences.flatMap(s => pieces(title, mark + s));
  const words = rest.split(/\s+/).filter(Boolean);
  if (words.length > 1) {
    const out: string[] = []; let cur = mark;
    for (const w of words) { const next = cur === mark ? mark + w : `${cur} ${w}`; if (cur !== mark && !fits('content', { title, body: next })) { out.push(...pieces(title, cur)); cur = mark + w; } else cur = next; }
    return cur === mark ? out : [...out, ...pieces(title, cur)];
  }
  const out: string[] = [];
  for (let i = 0; i < rest.length; ) { let lo = 1, hi = rest.length - i, best = 1; while (lo <= hi) { const mid = (lo + hi) >> 1; if (fits('content', { title, body: mark + rest.slice(i, i + mid) })) { best = mid; lo = mid + 1; } else hi = mid - 1; } out.push(mark + rest.slice(i, i + best)); i += best; }
  return out;
}
function splitBody(title: string, lines: string[]): MadeSlide[] {
  const out: MadeSlide[] = []; let chunk: string[] = [];
  const push = () => { if (chunk.length) out.push({ layout: 'content', content: { title, body: chunk.join('\n') } }); chunk = []; };
  for (const line of lines.flatMap(l => pieces(title, l))) { if (chunk.length && !fits('content', { title, body: [...chunk, line].join('\n') })) push(); chunk.push(line); }
  push(); return out.length ? out : [{ layout: 'content', content: { title } }];
}
function tableSlides(title: string, rows: string[][], header: boolean): MadeSlide[] {
  const cut = rows.map(r => r.slice(0, 8)); if (!cut.length) return [];
  const cols = Math.max(1, ...cut.map(r => r.length)), room = Math.max(3, Math.floor((848 / cols - 20) / 12) - 1), cell = (c: string) => { let n = 0, out = ''; for (const ch of c.trim()) { n += ch.charCodeAt(0) > 255 ? 2 : 1; if (n > room) return `${out.trimEnd()}…`; out += ch; } return c.trim(); };
  const fit = cut.map(r => r.map(cell)), head = header ? fit[0] : undefined, body = header ? fit.slice(1) : fit, size = header ? 11 : 12;
  const chunks = body.length ? Array.from({ length: Math.ceil(body.length / size) }, (_, i) => body.slice(i * size, i * size + size)) : [[]];
  return chunks.map(part => ({ layout: 'table', content: { title, rows: head ? [head, ...part] : part, header } }));
}

export function slidesFromDoc(blocks: DocBlock[], fallbackTitle: string): { slides: MadeSlide[] } | { error: string } {
  if (!blocks.some(useful)) return { error: EMPTY_DOC };
  const hasH1 = blocks.some(b => heading(b, 1) && textOf(b)), section = hasH1 ? 1 : 2;
  const firstTitle = blocks.find(b => heading(b, 1) && textOf(b));
  const title = firstTitle ? textOf(firstTitle) : fallbackTitle.trim() || 'Untitled';
  const slides: MadeSlide[] = [{ layout: 'title', content: { title } }];
  let skipTitle = !!firstTitle, last = title, cur: { title: string; lines: string[] } | null = null;
  const flush = () => { if (cur?.lines.length) slides.push(...splitBody(cur.title, cur.lines)); cur = null; };
  const hold = (name: string) => { cur ??= { title: name, lines: [] }; };
  for (const b of blocks) {
    if (heading(b, section) && textOf(b)) { if (skipTitle && b === firstTitle) { skipTitle = false; continue; } flush(); last = textOf(b); cur = { title: last, lines: [] }; continue; }
    if (b.type === 'heading' && textOf(b)) { hold(cur?.title ?? last); cur!.lines.push(`- ${textOf(b)}`); continue; }
    if ((b.type === 'paragraph' || b.type === 'quote' || b.type === 'code') && textOf(b)) { hold(cur?.title ?? last); cur!.lines.push(`- ${textOf(b)}`); continue; }
    if ((b.type === 'bullet_list' || b.type === 'numbered_list' || b.type === 'checklist') && b.items?.length) { hold(cur?.title ?? last); cur!.lines.push(...bullets(b.items)); continue; }
    if (b.type === 'image' && (b.url || b.alt)) { const name = cur?.title ?? last; flush(); slides.push({ layout: 'picture', content: { title: name, ...(b.url ? { picture: b.url } : {}), picture_alt: b.alt ?? '', ...(b.caption ? { caption: b.caption } : {}) } }); continue; }
    if (b.type === 'table' && b.rows?.length) { const name = cur?.title ?? last; flush(); slides.push(...tableSlides(name, b.rows, b.header !== false)); continue; }
    if (useful(b)) { hold(cur?.title ?? last); cur!.lines.push(...(b.items?.length ? bullets(b.items) : [`- ${textOf(b)}`])); }
  }
  flush();
  return { slides };
}

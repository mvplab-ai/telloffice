// The deck as it is stored and shared live: slides in order, each with its parts.
// Everything that changes a deck goes through here, so the agent's tools and a person's hands do exactly the same thing.
import * as Y from 'yjs';
import { H, W, chartOf, type Look, type Part, type Slide, type Transition } from './types.ts';
import { LAYOUTS, isContent, layoutOf, type Content, type Placed } from './layouts.ts';
import { DEFAULT_THEME, THEMES } from './themes.ts';

export const ROOT = 'deck';
export const MAX_SLIDES = 300, MAX_PARTS = 80;
type YSlide = Y.Map<any>;
const LOOK: (keyof Look)[] = ['size', 'shrink', 'color', 'fill', 'line', 'lineWidth', 'bold', 'italic', 'font', 'align', 'valign'];

export const deckOf = (doc: Y.Doc): Y.Map<any> => doc.getMap(ROOT);
const orderOf = (doc: Y.Doc) => deckOf(doc).get('order') as Y.Array<string> | undefined;
const slidesOf = (doc: Y.Doc) => deckOf(doc).get('slides') as Y.Map<YSlide> | undefined;
const newId = (prefix: string) => `${prefix}_${Math.random().toString(36).slice(2, 8).padEnd(6, '0')}`;
/** A value as the shared document can hold it: no undefined fields. */
const clean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/** Make sure the deck has its parts. Call inside a transaction. */
export function ensureDeck(doc: Y.Doc): void {
  const d = deckOf(doc);
  if (!(d.get('order') instanceof Y.Array)) d.set('order', new Y.Array<string>());
  if (!(d.get('slides') instanceof Y.Map)) d.set('slides', new Y.Map());
  if (typeof d.get('theme') !== 'string') d.set('theme', DEFAULT_THEME);
}
export const themeId = (doc: Y.Doc): string => { const t = deckOf(doc).get('theme'); return THEMES.some(x => x.id === t) ? t : DEFAULT_THEME; };
export function setTheme(doc: Y.Doc, id: string): void { ensureDeck(doc); deckOf(doc).set('theme', id); }
export function slideIds(doc: Y.Doc): string[] { const s = slidesOf(doc); return s ? (orderOf(doc)?.toArray() ?? []).filter(id => s.has(id)) : []; }
const slideMap = (doc: Y.Doc, id: string): YSlide => { const s = slidesOf(doc)?.get(id); if (!s) throw new Error(`There is no slide with the id ${id}.`); return s; };

/** A slide by its id or by its number in the deck (1 is the first). */
export function findSlide(doc: Y.Doc, ref: string | number | undefined | null): string | null {
  const ids = slideIds(doc);
  if (typeof ref === 'number' || (typeof ref === 'string' && /^\d+$/.test(ref.trim()))) return ids[Number(ref) - 1] ?? null;
  return typeof ref === 'string' && ids.includes(ref.trim()) ? ref.trim() : null;
}
export function getSlide(doc: Y.Doc, id: string): Slide | null {
  const s = slidesOf(doc)?.get(id);
  if (!s) return null;
  const parts = s.get('parts') as Y.Map<Part>, z = (s.get('z') as Y.Array<string>).toArray();
  const list = z.map(k => parts.get(k)).filter((p): p is Part => !!p).map(p => shownPart(p, doc));
  return { id, layout: String(s.get('layout') ?? 'blank'), notes: String(s.get('notes') ?? ''), background: (s.get('background') as string | null) ?? null, parts: list, transition: transitionOf(s.get('transition')), steps: stepsOf(s.get('steps'), new Set(list.map(p => p.id))) };
}
/** A table link: tab id, sheet id or name, and a closed A1 range. Unknown values are dropped. */
export function fromOf(v: unknown): Part['from'] | undefined {
  if (!v || typeof v !== 'object') return;
  const o = v as Record<string, unknown>;
  if (typeof o.tab !== 'string' || typeof o.range !== 'string') return;
  const tab = o.tab.trim(), sheet = typeof o.sheet === 'string' ? o.sheet.trim() : '', range = o.range.trim().toUpperCase();
  if (!/^t_[a-z0-9]+$/.test(tab) || sheet.length > 60 || !/^[A-Z]{1,3}[1-9]\d{0,6}(:[A-Z]{1,3}[1-9]\d{0,6})?$/.test(range)) return;
  return { tab, sheet, range };
}
export const LINK_ROWS = 12, LINK_COLS = 8;
export type RangeRead = (from: NonNullable<Part['from']>, slides: Y.Doc) => string[][];
export type ChartDraw = (from: NonNullable<Part['from']>, type: NonNullable<Part['chart']>, slides: Y.Doc, w: number, h: number) => { svg: string; summary: string };
export type TabCheck = (tab: string, slides?: Y.Doc) => boolean;
let readRange: RangeRead | null = null, drawChart: ChartDraw | null = null, tabOk: TabCheck | null = null;
/** The browser and the server give the reader that turns a link into the cells as the sheet shows them. */
export function bindRangeReader(fn: RangeRead | null): void { readRange = fn; }
/** The browser and the server give the drawer that turns a linked chart into the same picture a sheet draws. */
export function bindChartReader(fn: ChartDraw | null): void { drawChart = fn; }
/** True when `tab` is a sheet tab of the same file as this deck. With no check bound, every tab id is allowed. */
export function bindTabCheck(fn: TabCheck | null): void { tabOk = fn; }
export function tabAllowed(tab: string, slides: Y.Doc): boolean { return tabOk ? tabOk(tab, slides) : true; }
export function readLinked(from: NonNullable<Part['from']>, slides: Y.Doc): string[][] { return readRange?.(from, slides) ?? [['The sheet is not available.']]; }
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** A chart box that holds only a notice, used when the sheet cannot be drawn. */
export function chartNotice(text: string, w = 480, h = 300): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(w)}" height="${Math.round(h)}" viewBox="0 0 ${Math.round(w)} ${Math.round(h)}" role="img" aria-label="${esc(text)}"><rect width="100%" height="100%" fill="#FFFFFF"/><text x="50%" y="50%" text-anchor="middle" font-size="12" fill="#6B6A63">${esc(text)}</text></svg>`;
}
export function readChartLink(from: NonNullable<Part['from']>, type: NonNullable<Part['chart']>, slides: Y.Doc, w: number, h: number): { svg: string; summary: string } {
  return drawChart?.(from, type, slides, w, h) ?? { svg: chartNotice('The sheet is not available.', w, h), summary: 'The sheet is not available.' };
}
function shownPart(p: Part, slides: Y.Doc): Part {
  const from = fromOf(p.from);
  if (p.kind === 'chart') {
    const type = chartOf(p.chart) ?? (p.chart === undefined ? 'column' : undefined);
    if (!type) return { ...p, url: chartNotice('This chart type is not known.', p.w, p.h), alt: 'This chart type is not known.' };
    if (!from) {
      if (p.url) return { ...p, chart: type };
      const miss = p.from ? 'This chart has no valid sheet link.' : 'This chart has no sheet link.';
      return { ...p, chart: type, url: chartNotice(miss, p.w, p.h), alt: miss };
    }
    if (!tabAllowed(from.tab, slides)) return { ...p, from, chart: type, url: chartNotice('This sheet tab is missing.', p.w, p.h), alt: 'This sheet tab is missing.' };
    const drawn = readChartLink(from, type, slides, p.w, p.h);
    return { ...p, from, chart: type, url: drawn.svg, alt: drawn.summary };
  }
  if (!from) { if (!p.from) return p; const { from: _drop, ...rest } = p; return rest; }
  return { ...p, from, rows: tabAllowed(from.tab, slides) ? readLinked(from, slides) : [['This sheet tab is missing.']] };
}
/** A stored transition. Missing keeps the fade that present mode already used. Anything else unknown is none. */
export function transitionOf(v: unknown): Transition { return v === 'none' || v === 'fade' || v === 'slide' ? v : v == null ? 'fade' : 'none'; }
/** Step ids that still name a part of this slide, in stored order, with repeats dropped. */
export function stepsOf(v: unknown, ids: Set<string>): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [], seen = new Set<string>();
  for (const x of v) if (typeof x === 'string' && ids.has(x) && !seen.has(x)) { seen.add(x); out.push(x); }
  return out;
}
/** Parts that show after `revealed` steps. Decoration and parts that are not steps always show. */
export function shownParts(slide: Slide, revealed: number): Part[] {
  const hide = new Set((slide.steps ?? []).slice(Math.max(0, revealed)));
  return slide.parts.filter(p => p.role === 'deco' || !hide.has(p.id));
}
export const getSlides = (doc: Y.Doc): Slide[] => slideIds(doc).map(id => getSlide(doc, id)!);
/** A part by its id, and the slide that holds it. */
export function findPart(doc: Y.Doc, partId: string): { slide: string; part: Part } | null {
  for (const id of slideIds(doc)) { const p = (slideMap(doc, id).get('parts') as Y.Map<Part>).get(partId); if (p) return { slide: id, part: p }; }
  return null;
}

// ----- what a slide says, by the job of each part
const TEXT_ROLES = ['title', 'subtitle', 'body', 'left', 'right', 'left_heading', 'right_heading', 'caption', 'number', 'label', 'quote', 'attribution'] as const;
export function contentOf(slide: Slide): Content {
  const c: Content = {}, by = new Map(slide.parts.filter(p => isContent(p.role)).map(p => [p.role!, p]));
  for (const role of TEXT_ROLES) { const p = by.get(role); if (p?.text) c[role] = p.text; }
  const pic = by.get('picture');
  if (pic) { if (pic.url) c.picture = pic.url; if (pic.alt) c.picture_alt = pic.alt; }
  const table = by.get('table');
  if (table?.rows) { c.rows = table.rows; c.header = table.header !== false; }
  const items: NonNullable<Content['items']> = [];
  for (let i = 1; i <= 5; i++) { const h = by.get(`item${i}_heading`)?.text, t = by.get(`item${i}_text`)?.text; if (h || t) items.push({ ...(h ? { heading: h } : {}), ...(t ? { text: t } : {}) }); }
  if (items.length) c.items = items;
  return c;
}
/** Content with a change laid over it. An empty value takes a piece away. */
function merged(old: Content, patch: Content): Content {
  const c: Record<string, unknown> = { ...old };
  for (const [k, v] of Object.entries(patch)) { if (v === undefined) continue; if (v === '' || v === null || (Array.isArray(v) && !v.length)) delete c[k]; else c[k] = v; }
  return c as Content;
}
/** When a slide gets a layout with different places, the words go to the nearest place that the new layout has. */
function carry(c: Content, uses: readonly string[]): Content {
  const has = (k: string) => uses.includes(k), out = { ...c };
  if (out.body && !has('body')) { if (has('left') && !out.left) out.left = out.body; else if (has('quote') && !out.quote) out.quote = out.body; else if (has('subtitle') && !out.subtitle) out.subtitle = out.body; }
  if (has('body') && !out.body) { const from = [out.left, out.right].filter(Boolean).join('\n') || (!has('subtitle') ? out.subtitle : '') || (!has('quote') ? out.quote : ''); if (from) out.body = from; }
  return out;
}

const same = (a: Record<string, unknown> | undefined, b: Record<string, unknown>, keys: readonly string[]) => !!a && keys.every(k => a[k] === b[k]);
const GEOMETRY = ['x', 'y', 'w', 'h'] as const, HOLDS = ['text', 'url', 'alt', 'rows', 'header'] as const;

export interface Applied { added: string[]; changed: string[]; removed: string[]; parts: Part[] }
/** Give a slide new content, a new layout, or both. Parts keep their ids. A part that a person moved or styled by hand keeps that, as long as the layout stays. */
export function applyContent(doc: Y.Doc, id: string, patch: Content, layoutId?: string): Applied {
  const s = slideMap(doc, id), old = getSlide(doc, id)!, parts = s.get('parts') as Y.Map<Part>, z = s.get('z') as Y.Array<string>;
  const layout = layoutOf(layoutId ?? old.layout) ?? LAYOUTS[0]!, moved = layout.id !== old.layout;
  const before = contentOf(old), content = moved ? carry(merged(before, patch), layout.uses) : merged(before, patch);
  const asPlaced = new Map((layoutOf(old.layout)?.place(before) ?? []).filter(p => isContent(p.role)).map(p => [p.role, p]));
  const existing = new Map(old.parts.filter(p => isContent(p.role)).map(p => [p.role!, p]));
  const out: Applied = { added: [], changed: [], removed: [], parts: [] }, order: string[] = [];

  for (const p of old.parts) if (p.role === 'deco') parts.delete(p.id);
  for (const placed of layout.place(content)) {
    const had = placed.role === 'deco' ? undefined : existing.get(placed.role);
    let next: Part;
    if (!had) next = { ...placed, id: newId('el') };
    else if (moved) next = { ...placed, id: had.id };
    else {
      // The same layout: follow the new place and look, except where a person changed them by hand.
      const was = asPlaced.get(placed.role) as Record<string, unknown> | undefined, mine = had as unknown as Record<string, unknown>, here = placed as unknown as Record<string, unknown>;
      const hand: Record<string, unknown> = same(was, mine, GEOMETRY) ? {} : Object.fromEntries(GEOMETRY.map(k => [k, mine[k]]));
      for (const k of LOOK) if (was && mine[k] !== was[k]) hand[k] = mine[k];
      next = { ...placed, ...hand, id: had.id } as Part;
    }
    next = clean(next);
    if (placed.role !== 'deco') {
      existing.delete(placed.role);
      if (!had) out.added.push(next.id); else if (JSON.stringify(had) !== JSON.stringify(next)) out.changed.push(next.id);
      out.parts.push(next);
    }
    parts.set(next.id, next);
    order.push(next.id);
  }
  // A part whose words have no place now: with a new layout it stays on the page as a free part, so nothing is lost. Otherwise the content was taken away, and the part goes.
  for (const left of existing.values()) {
    if (moved && HOLDS.some(k => left[k] !== undefined && left[k] !== '')) { const { role: _role, ...free } = left; parts.set(left.id, clean(free as Part)); order.push(left.id); out.changed.push(left.id); }
    else { parts.delete(left.id); out.removed.push(left.id); }
  }
  const free = old.parts.filter(p => !p.role).map(p => p.id);
  z.delete(0, z.length); z.insert(0, [...order, ...free]);
  if (moved) { s.set('layout', layout.id); s.set('background', layout.background ?? null); }
  return out;
}

export function addSlide(doc: Y.Doc, layoutId: string, content: Content = {}, o: { index?: number; notes?: string } = {}): { id: string; parts: Part[] } {
  ensureDeck(doc);
  const layout = layoutOf(layoutId) ?? LAYOUTS[0]!, id = newId('sl'), s = new Y.Map<any>(), order = orderOf(doc)!;
  s.set('layout', 'blank'); s.set('notes', o.notes ?? ''); s.set('background', null); s.set('parts', new Y.Map()); s.set('z', new Y.Array<string>());
  slidesOf(doc)!.set(id, s);
  order.insert(Math.max(0, Math.min(o.index ?? order.length, order.length)), [id]);
  const made = applyContent(doc, id, content, layout.id);
  if (layout.id === 'blank') s.set('layout', 'blank');
  return { id, parts: made.parts };
}
export function deleteSlide(doc: Y.Doc, id: string): void { const order = orderOf(doc)!, at = order.toArray().indexOf(id); if (at >= 0) order.delete(at, 1); slidesOf(doc)!.delete(id); }
/** Put a slide at a place in the deck: 0 is the first. */
export function moveSlide(doc: Y.Doc, id: string, index: number): void {
  const order = orderOf(doc)!, at = order.toArray().indexOf(id);
  if (at < 0) return;
  const to = Math.max(0, Math.min(index, order.length - 1));
  if (to === at) return;
  order.delete(at, 1); order.insert(to, [id]);
}
export function duplicateSlide(doc: Y.Doc, id: string): string {
  const from = getSlide(doc, id)!, copy = newId('sl'), s = new Y.Map<any>(), parts = new Y.Map<Part>(), z = new Y.Array<string>(), order = orderOf(doc)!;
  const ids = new Map<string, string>();
  for (const p of from.parts) { const next = { ...p, id: newId('el') }; ids.set(p.id, next.id); parts.set(next.id, next); z.push([next.id]); }
  s.set('layout', from.layout); s.set('notes', from.notes); s.set('background', from.background); s.set('parts', parts); s.set('z', z);
  const src = slideMap(doc, id);
  if (src.has('transition')) s.set('transition', src.get('transition'));
  if (Array.isArray(src.get('steps'))) s.set('steps', (src.get('steps') as unknown[]).map(x => typeof x === 'string' ? ids.get(x) : undefined).filter((x): x is string => !!x));
  slidesOf(doc)!.set(copy, s);
  order.insert(order.toArray().indexOf(id) + 1, [copy]);
  return copy;
}
export const setNotes = (doc: Y.Doc, id: string, notes: string): void => { slideMap(doc, id).set('notes', notes); };
export const setBackground = (doc: Y.Doc, id: string, background: string | null): void => { slideMap(doc, id).set('background', background); };
export const setTransition = (doc: Y.Doc, id: string, transition: Transition): void => { slideMap(doc, id).set('transition', transition); };
export const setSteps = (doc: Y.Doc, id: string, steps: string[]): void => { slideMap(doc, id).set('steps', steps); };

// ----- parts that are put on a slide freely
/** Keep a part on the page and at a size that a person can still take hold of. */
export function bound<T extends { x: number; y: number; w: number; h: number }>(p: T): T {
  const round = (n: number) => Math.round(n * 10) / 10, w = Math.max(4, Math.min(p.w, W * 2)), h = Math.max(2, Math.min(p.h, H * 2));
  return { ...p, w: round(w), h: round(h), x: round(Math.max(-w + 8, Math.min(p.x, W - 8))), y: round(Math.max(-h + 8, Math.min(p.y, H - 8))) };
}
export function addPart(doc: Y.Doc, slide: string, part: Omit<Part, 'id'>): Part {
  const s = slideMap(doc, slide), next = clean(bound({ ...part, id: newId('el') })) as Part;
  (s.get('parts') as Y.Map<Part>).set(next.id, next); (s.get('z') as Y.Array<string>).push([next.id]);
  return next;
}
/** Change some fields of a part. A field set to null is taken off. */
export function updatePart(doc: Y.Doc, partId: string, patch: Partial<Record<keyof Part, unknown>>): Part | null {
  const at = findPart(doc, partId);
  if (!at) return null;
  const next: Record<string, unknown> = { ...at.part };
  for (const [k, v] of Object.entries(patch)) { if (v === undefined || k === 'id' || k === 'kind') continue; if (v === null) delete next[k]; else next[k] = v; }
  const part = clean(bound(next as unknown as Part));
  (slideMap(doc, at.slide).get('parts') as Y.Map<Part>).set(partId, part);
  return part;
}
export function removePart(doc: Y.Doc, partId: string): boolean {
  const at = findPart(doc, partId);
  if (!at) return false;
  const s = slideMap(doc, at.slide), z = s.get('z') as Y.Array<string>, i = z.toArray().indexOf(partId);
  (s.get('parts') as Y.Map<Part>).delete(partId);
  if (i >= 0) z.delete(i, 1);
  return true;
}
/** Move a part in front of the others or behind them. */
export function orderPart(doc: Y.Doc, partId: string, to: 'front' | 'back' | 'forward' | 'backward'): void {
  const at = findPart(doc, partId);
  if (!at) return;
  const z = slideMap(doc, at.slide).get('z') as Y.Array<string>, i = z.toArray().indexOf(partId), last = z.length - 1;
  const j = to === 'front' ? last : to === 'back' ? 0 : Math.max(0, Math.min(last, i + (to === 'forward' ? 1 : -1)));
  if (i < 0 || i === j) return;
  z.delete(i, 1); z.insert(j, [partId]);
}
export type { Placed };

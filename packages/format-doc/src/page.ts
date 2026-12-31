// Page setup for one doc: size, orientation and four margins. An optional Y.Map holds it.
// A doc with no map keeps Letter, portrait and 1 inch margins.
import * as Y from 'yjs';
import { z } from 'zod';
import { fail, type FormatTool, type ToolResult } from '@telloffice/kernel/kit';

export const PAGE_ROOT = 'page';
export type PageSize = 'letter' | 'a4';
export type PageOrient = 'portrait' | 'landscape';
export interface PageSetup { size: PageSize; orientation: PageOrient; top: number; right: number; bottom: number; left: number }
export const PAGE_DEFAULT: PageSetup = { size: 'letter', orientation: 'portrait', top: 1, right: 1, bottom: 1, left: 1 };
export const MARGIN_MIN = 0.25, MARGIN_MAX = 2;
const PAPER = { letter: { w: 8.5, h: 11 }, a4: { w: 210 / 25.4, h: 297 / 25.4 } };
const SIDES = ['top', 'right', 'bottom', 'left'] as const;
const inch = (n: number) => Math.round(n * 100) / 100;
const pageMap = (doc: Y.Doc) => (doc.share.has(PAGE_ROOT) ? doc.getMap(PAGE_ROOT) : null);
const isDefault = (s: PageSetup) => s.size === 'letter' && s.orientation === 'portrait' && s.top === 1 && s.right === 1 && s.bottom === 1 && s.left === 1;
export const pageSizeName = (input: string): PageSize | null => ({ letter: 'letter', 'us letter': 'letter', a4: 'a4' }[input.trim().toLowerCase().replace(/[_-]+/g, ' ')] as PageSize | undefined) ?? null;
export const pageOrientName = (input: string): PageOrient | null => ({ portrait: 'portrait', landscape: 'landscape' }[input.trim().toLowerCase()] as PageOrient | undefined) ?? null;
export function paperInches(setup: PageSetup): { w: number; h: number } {
  const p = PAPER[setup.size];
  return setup.orientation === 'landscape' ? { w: p.h, h: p.w } : p;
}
const fits = (s: PageSetup) => { const p = paperInches(s); return s.left + s.right <= p.w - 1 && s.top + s.bottom <= p.h - 1; };
const marginOf = (raw: unknown, fallback: number) => (typeof raw === 'number' && Number.isFinite(raw) && raw >= MARGIN_MIN && raw <= MARGIN_MAX ? inch(raw) : fallback);
function marginError(n: number, side: string): string | null {
  if (!Number.isFinite(n)) return `The ${side} margin must be a number of inches.`;
  if (n < MARGIN_MIN || n > MARGIN_MAX) return `The ${side} margin must be from ${MARGIN_MIN} to ${MARGIN_MAX} inches.`;
  return null;
}

export function readPage(doc: Y.Doc): PageSetup {
  const map = pageMap(doc);
  if (!map) return { ...PAGE_DEFAULT };
  const next: PageSetup = {
    size: (typeof map.get('size') === 'string' ? pageSizeName(String(map.get('size'))) : null) ?? 'letter',
    orientation: (typeof map.get('orientation') === 'string' ? pageOrientName(String(map.get('orientation'))) : null) ?? 'portrait',
    top: marginOf(map.get('top'), 1), right: marginOf(map.get('right'), 1), bottom: marginOf(map.get('bottom'), 1), left: marginOf(map.get('left'), 1),
  };
  return fits(next) ? next : { ...PAGE_DEFAULT };
}

export function pageProblem(setup: PageSetup): string | null {
  if (setup.size !== 'letter' && setup.size !== 'a4') return 'Use Letter or A4, and portrait or landscape.';
  if (setup.orientation !== 'portrait' && setup.orientation !== 'landscape') return 'Use Letter or A4, and portrait or landscape.';
  for (const side of SIDES) { const err = marginError(setup[side], side); if (err) return err; }
  return fits(setup) ? null : 'Those margins leave less than 1 inch of page. Use smaller margins or a larger page.';
}

export function putPage(doc: Y.Doc, setup: PageSetup, origin?: unknown): void {
  const write = () => {
    const map = doc.getMap(PAGE_ROOT);
    if (isDefault(setup)) { for (const k of [...map.keys()]) map.delete(k); return; }
    map.set('size', setup.size); map.set('orientation', setup.orientation);
    for (const side of SIDES) map.set(side, setup[side]);
  };
  if (origin !== undefined) doc.transact(write, origin); else write();
}

/** Chromium prints A4 as 594.96pt by 841.92pt. Screen uses the same lengths so wrap matches print. */
export function pageCss(setup: PageSetup): string {
  if (isDefault(setup)) return '';
  const box = setup.size === 'a4' ? ['594.96pt', '841.92pt'] : ['8.5in', '11in'];
  const [w, h] = setup.orientation === 'landscape' ? [box[1], box[0]] : box;
  return `article.doc{width:${w};min-height:${h};padding:${setup.top}in ${setup.right}in ${setup.bottom}in ${setup.left}in}@media print{article.doc{width:auto!important;min-height:0!important;padding:0!important}@page{size:${w} ${h};margin:${setup.top}in ${setup.right}in ${setup.bottom}in ${setup.left}in}}`;
}

const show = (s: PageSetup) => `${s.size === 'a4' ? 'A4' : 'Letter'}, ${s.orientation}, margins ${s.top} in top, ${s.right} in right, ${s.bottom} in bottom, ${s.left} in left`;

export const readPageTool: FormatTool<Record<string, never>> & { readOnly: true } = {
  name: 'read_page', label: 'Reading the page setup', readOnly: true,
  description: 'Return the page setup of this doc: size (Letter or A4), orientation (portrait or landscape) and the four margins in inches. A doc with no setting is Letter, portrait, with 1 inch margins.',
  schema: z.object({}),
  run: doc => ({ ok: true, message: show(readPage(doc)), changed: [] }),
};

interface SetPageInput { size?: string; orientation?: string; margin?: number; top?: number; right?: number; bottom?: number; left?: number }
export const setPageTool: FormatTool<SetPageInput> = {
  name: 'set_page', label: 'Changing the page setup',
  description: 'Change the page setup of this doc. Size is Letter or A4. Orientation is portrait or landscape. Margins are in inches, from 0.25 to 2. Give margin to set all four sides, or give top, right, bottom or left. The page on screen and the printed page use this setup.',
  schema: z.object({
    size: z.string().optional().describe('Letter or A4'),
    orientation: z.string().optional().describe('portrait or landscape'),
    margin: z.number().optional().describe('All four margins in inches, from 0.25 to 2'),
    top: z.number().optional().describe('Top margin in inches, from 0.25 to 2'),
    right: z.number().optional().describe('Right margin in inches, from 0.25 to 2'),
    bottom: z.number().optional().describe('Bottom margin in inches, from 0.25 to 2'),
    left: z.number().optional().describe('Left margin in inches, from 0.25 to 2'),
  }),
  run(doc, input): ToolResult {
    if (SIDES.every(s => input[s] === undefined) && input.size === undefined && input.orientation === undefined && input.margin === undefined) {
      return fail('Nothing to change: give at least one of size, orientation, margin, top, right, bottom or left.');
    }
    const next = { ...readPage(doc) };
    if (input.size !== undefined) { const size = pageSizeName(input.size); if (!size) return fail(`"${input.size}" is not a page size I can use. Use Letter or A4.`); next.size = size; }
    if (input.orientation !== undefined) { const orientation = pageOrientName(input.orientation); if (!orientation) return fail(`"${input.orientation}" is not an orientation I can use. Use portrait or landscape.`); next.orientation = orientation; }
    if (input.margin !== undefined) { const err = marginError(input.margin, 'page'); if (err) return fail(err); next.top = next.right = next.bottom = next.left = inch(input.margin); }
    for (const side of SIDES) {
      if (input[side] === undefined) continue;
      const err = marginError(input[side]!, side); if (err) return fail(err);
      next[side] = inch(input[side]!);
    }
    const problem = pageProblem(next); if (problem) return fail(problem);
    putPage(doc, next);
    return { ok: true, message: `Changed the page setup. It is now: ${show(readPage(doc))}`, changed: [] };
  },
};

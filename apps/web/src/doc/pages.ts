// Screen pages for a doc. Pagination is a view of the laid-out editor: gap widgets, never a Yjs write.
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import type * as Y from 'yjs';
import { readPage, type PageSetup } from '@telloffice/format-doc';

export const PAGE_GAP = 28;
const TOL = 2, FIT = 0.5;
const pageKey = new PluginKey<DecorationSet>('pageBoxes');
export interface PageStorage { count: number; here: number }
export interface Frag { pos: number; top: number; bot: number; br?: boolean; block?: number; row?: boolean; tall?: boolean }
export interface Gap { pos: number; h: number }
export interface PaperBox { h: number; top: number; bottom: number }

export function paperPx(setup: PageSetup): PaperBox & { w: number; right: number; left: number } {
  const a4 = setup.size === 'a4', land = setup.orientation === 'landscape';
  const w = a4 ? (land ? 841.92 : 594.96) * 96 / 72 : (land ? 11 : 8.5) * 96;
  const h = a4 ? (land ? 594.96 : 841.92) * 96 / 72 : (land ? 8.5 : 11) * 96;
  return { w, h, top: setup.top * 96, right: setup.right * 96, bottom: setup.bottom * 96, left: setup.left * 96 };
}

export function planPages(frags: Frag[], box: PaperBox, gap = PAGE_GAP): { gaps: Gap[]; pages: number } {
  const content = box.h - box.top - box.bottom;
  let pages = 1, pageTop = box.top, limit = box.h - box.bottom, fresh = true;
  const gaps: Gap[] = [];
  const open = (pos: number, flow: number) => {
    gaps.push({ pos, h: Math.max(0, limit - flow) + box.bottom + gap + box.top });
    pages++;
    pageTop = flow;
    limit = flow + content;
    fresh = true;
  };
  const atStart = (top: number) => fresh || top <= pageTop + TOL;
  for (let i = 0; i < frags.length; i++) {
    const f = frags[i]!;
    if (f.br) { if (i < frags.length - 1) open(f.pos, f.bot); continue; }
    if (f.tall && f.row) {
      let end = i;
      while (end + 1 < frags.length && frags[end + 1]!.block === f.block) end++;
      if (frags[end]!.bot > limit + FIT && !atStart(f.top)) open(f.pos, f.top);
    }
    if (f.bot <= limit + FIT) { fresh = false; continue; }
    let start = i;
    while (start > 0 && frags[start - 1]!.block === f.block && !frags[start - 1]!.br) start--;
    let end = i + 1;
    while (end < frags.length && frags[end]!.block === f.block && !frags[end]!.br) end++;
    const kept = i - start, rest = end - i, startedHere = frags[start]!.top >= pageTop - TOL;
    let at = f;
    if (!f.row && !f.tall && startedHere && kept > 0 && kept < 2) at = frags[start]!;
    else if (!f.row && !f.tall && rest < 2 && kept >= 2) at = frags[Math.max(start, end - 2)]!;
    if (at !== f && atStart(at.top)) at = f;
    if (!atStart(at.top)) open(at.pos, at.top);
    fresh = false;
    if (f.bot > limit + FIT && at !== f) i--;
  }
  return { gaps, pages };
}

function flowY(article: HTMLElement, top: number): number {
  const zoom = article.getBoundingClientRect().width / Math.max(article.offsetWidth, 1);
  let y = (top - article.getBoundingClientRect().top) / zoom;
  for (const gap of article.querySelectorAll('.pgap')) {
    const el = gap as HTMLElement;
    if (el.getBoundingClientRect().top < top) y -= el.offsetHeight;
  }
  return y;
}

function lineBox(el: Element, rect: DOMRect, article: HTMLElement): { top: number; bot: number } {
  const lh = parseFloat(getComputedStyle(el).lineHeight) || rect.height;
  const lead = Math.max(0, (lh - rect.height) / 2);
  const top = flowY(article, rect.top) - lead;
  return { top, bot: top + lh };
}

function linePos(view: EditorView, rect: DOMRect, fallback: number): number {
  return view.posAtCoords({ left: rect.left + 2, top: (rect.top + rect.bottom) / 2 })?.pos || fallback;
}

function linesOf(dom: HTMLElement): DOMRect[] {
  const range = document.createRange(); range.selectNodeContents(dom);
  const lines: DOMRect[] = [];
  for (const r of range.getClientRects()) if ((r.width > 0 || r.height > 0) && (!lines.length || Math.abs(lines.at(-1)!.top - r.top) > 1)) lines.push(r);
  return lines;
}

function collect(view: EditorView, article: HTMLElement, content: number): Frag[] {
  const out: Frag[] = [];
  let block = 0;
  view.state.doc.forEach((node: PMNode, offset: number) => {
    const id = block++;
    const dom = view.nodeDOM(offset);
    if (!(dom instanceof HTMLElement)) return;
    if (node.type.name === 'horizontalRule' && node.attrs.break === 'page') {
      const r = dom.getBoundingClientRect();
      out.push({ pos: offset + node.nodeSize, top: flowY(article, r.top), bot: flowY(article, r.bottom), br: true, block: id });
      return;
    }
    if (node.type.name === 'table') {
      let rowPos = offset + 1;
      node.forEach(row => {
        const rowDom = view.nodeDOM(rowPos);
        if (rowDom instanceof HTMLElement) {
          const r = rowDom.getBoundingClientRect();
          const top = flowY(article, r.top), bot = flowY(article, r.bottom);
          if (bot - top <= content + FIT) out.push({ pos: rowPos, top, bot, block: id, row: true });
          else linesOf(rowDom).forEach((line, n) => {
            const p = [...rowDom.querySelectorAll('p')].find(el => line.top >= el.getBoundingClientRect().top - 1 && line.top < el.getBoundingClientRect().bottom + 1);
            out.push({ pos: n ? (p ? view.posAtDOM(p, 0) : rowPos + 1) : rowPos, ...lineBox(rowDom, line, article), block: rowPos, row: !n, tall: true });
          });
        }
        rowPos += row.nodeSize;
      });
      return;
    }
    if (node.type.name === 'image' || node.type.name === 'horizontalRule') {
      const r = dom.getBoundingClientRect();
      out.push({ pos: offset, top: flowY(article, r.top), bot: flowY(article, r.bottom), block: id, row: true });
      return;
    }
    const lines = linesOf(dom);
    if (!lines.length) {
      const r = dom.getBoundingClientRect();
      out.push({ pos: offset + 1, top: flowY(article, r.top), bot: flowY(article, r.bottom), block: id });
      return;
    }
    for (const r of lines) out.push({ pos: linePos(view, r, offset + 1), ...lineBox(dom, r, article), block: id });
  });
  return out;
}

function decorations(doc: PMNode, gaps: Gap[], box: ReturnType<typeof paperPx>): DecorationSet {
  if (!gaps.length) return DecorationSet.empty;
  return DecorationSet.create(doc, gaps.map(g => Decoration.widget(g.pos, () => {
    const paint = `linear-gradient(to bottom,#fff 0,#fff calc(100% - ${box.top + PAGE_GAP}px),var(--canvas,#F3F1EA) calc(100% - ${box.top + PAGE_GAP}px),var(--canvas,#F3F1EA) calc(100% - ${box.top}px),#fff calc(100% - ${box.top}px))`;
    const inTable = doc.resolve(g.pos).parent.type.name === 'table';
    const el = document.createElement(inTable ? 'tr' : 'div');
    el.className = 'pgap'; el.style.height = `${g.h}px`; el.contentEditable = 'false'; el.setAttribute('aria-hidden', 'true');
    if (inTable) { const td = document.createElement('td'); td.colSpan = doc.resolve(g.pos).parent.firstChild?.childCount ?? 1; td.style.cssText = `height:${g.h}px;background:${paint}`; el.append(td); }
    else { el.style.marginLeft = `-${box.left}px`; el.style.marginRight = `-${box.right}px`; el.style.background = paint; }
    return el;
  }, { side: -1, key: `pgap-${g.pos}-${Math.round(g.h)}` })));
}

function hereOf(view: EditorView, pages: number): number {
  const article = view.dom.closest('article.doc');
  if (!(article instanceof HTMLElement)) return 1;
  const y = view.coordsAtPos(view.state.selection.head).top;
  return Math.min(pages, 1 + [...article.querySelectorAll('.pgap')].filter(gap => (gap as HTMLElement).getBoundingClientRect().bottom <= y + 1).length);
}

function layout(view: EditorView, ydoc: Y.Doc, storage: PageStorage) {
  if (view.isDestroyed) return;
  const article = view.dom.closest('article.doc');
  if (!(article instanceof HTMLElement)) return;
  const box = paperPx(readPage(ydoc));
  const frags = collect(view, article, box.h - box.top - box.bottom);
  const plan = planPages(frags, box);
  storage.count = plan.pages;
  storage.here = hereOf(view, plan.pages);
  article.dataset.pages = String(plan.pages); article.style.setProperty('--page-cw', `${box.w - box.left - box.right}px`); article.style.setProperty('--page-ch', `${box.h - box.top - box.bottom}px`);
  article.style.minHeight = `${plan.pages * box.h + (plan.pages - 1) * PAGE_GAP}px`;
  const now = [...article.querySelectorAll('.pgap')].map(el => (el as HTMLElement).style.height).join();
  const want = plan.gaps.map(g => `${g.h}px`).join();
  if (now === want && article.querySelectorAll('.pgap').length === plan.gaps.length) return;
  view.dispatch(view.state.tr.setMeta(pageKey, decorations(view.state.doc, plan.gaps, box)).setMeta('addToHistory', false));
}

export function PageBoxes(doc: Y.Doc) {
  return Extension.create<Record<string, never>, PageStorage>({
    name: 'pageBoxes',
    addStorage() { return { count: 1, here: 1 }; },
    addProseMirrorPlugins() {
      const storage = this.storage;
      return [new Plugin<DecorationSet>({
        key: pageKey,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, old) { return (tr.getMeta(pageKey) as DecorationSet | undefined) ?? old.map(tr.mapping, tr.doc); },
        },
        props: { decorations: state => pageKey.getState(state) },
        view(view) {
          let frame = 0, timer = 0;
          const run = () => { frame = 0; timer = 0; layout(view, doc, storage); };
          const schedule = () => { if (!timer) timer = window.setTimeout(() => { frame = requestAnimationFrame(run); }, 80); };
          schedule(); doc.on('update', schedule);
          return { update(view, prev) { if (view.state.doc !== prev.doc) schedule(); else storage.here = hereOf(view, storage.count); }, destroy() { clearTimeout(timer); cancelAnimationFrame(frame); doc.off('update', schedule); } };
        },
      })];
    },
  });
}

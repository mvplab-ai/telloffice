// The slides editor: the list of slides on the left, one slide in the middle, its speaker notes below.
// Every change goes through the same functions of the format package that the agent's tools use.
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as Y from 'yjs';
import { HocuspocusProvider } from '@hocuspocus/provider';
import { SOFT_COLOURS, fontCss, fontName } from '@telloffice/kernel/look';
import { CHARTS, CHART_LABELS, H, LAYOUTS, LINK_COLS, LINK_ROWS, PAD, SHAPES, THEMES, TRANSITIONS, W, addPart, addSlide, applyContent, bindChartReader, bindRangeReader, bindTabCheck, chartNotice, chartOf, deckOf, deleteSlide, drawSlide, duplicateSlide, fromOf, getSlide, getSlides, moveSlide, orderPart, plainText, readLinked, removePart, setNotes, setSteps, setTheme, setTransition, slideIds, themeId, themeOf, updatePart, type Content, type Drawn, type Part, type Shape, type Slide, type SlideChart, type Transition } from '@telloffice/format-slides/model';
import { calcFor, chartSummary, drawChart, findSheet, parseRange, readChart, sceneSvg, sheetIds as bookSheets, sheetName, shown } from '@telloffice/format-sheet/model';
import type { FileSummary, Tab } from '@telloffice/kernel';
import type { ViewProps } from '../views.tsx';
import { api } from '../lib.ts';
import { useYjs } from '../live.ts';
import { I } from '../icons.tsx';
import { B, ColourPick, FontPick, Menu, Pop, SizePick, key, type MenuItem } from '../ui.tsx';
import { pickImage, uploadImage } from '../doc/parts.tsx';
import { Mini, PartBody, SlideFrame, textStyle, themeVars, useFit } from './Slide.tsx';
import { TextEdit, type TextEditHandle } from './TextEdit.tsx';
import { Present } from './Present.tsx';
import { downloadDeck } from './export.ts';
import './icons.ts';
import './slides.css';

const RAIL = 148, TILE = 142;
const fileName = () => document.title.replace(/ · TellOffice$/, '').replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Untitled';
const hold = (e: React.MouseEvent) => e.preventDefault();
/** The first words of a slide that a person adds by hand. They are there to be typed over. */
const STARTER: Content = { title: 'Title', subtitle: 'Subtitle', body: 'Text', left: 'Text', right: 'Text', left_heading: 'Heading', right_heading: 'Heading', caption: 'Caption', number: '00', label: 'Label', quote: 'Quote', attribution: 'Name', items: [{ heading: 'Heading', text: 'Text' }, { heading: 'Heading', text: 'Text' }, { heading: 'Heading', text: 'Text' }], rows: [['Column', 'Column', 'Column'], ['', '', ''], ['', '', '']] };
const STARTERS = new Set(['Title', 'Subtitle', 'Text', 'Heading', 'Caption', '00', 'Label', 'Quote', 'Name']);
const SAMPLE: Content = { title: 'Title of the slide', subtitle: 'A line below the title', body: '- A first point\n- A second point\n- A third point', left: '- A first point\n- A second point', right: '- A third point\n- A fourth point', left_heading: 'One side', right_heading: 'Other side', caption: 'A caption', number: '42%', label: 'What it counts', quote: 'A sentence that somebody said.', attribution: 'Name, role', items: [{ heading: 'First', text: 'A few words' }, { heading: 'Second', text: 'A few words' }, { heading: 'Third', text: 'A few words' }], rows: [['Item', 'Owner', 'Date'], ['First', 'Name', 'May'], ['Second', 'Name', 'June']] };
const sample = (layoutId: string): Slide => { const l = LAYOUTS.find(x => x.id === layoutId)!; return { id: l.id, layout: l.id, notes: '', background: l.background ?? null, parts: l.place(SAMPLE).map((p, i) => ({ ...p, id: `x${i}` })) }; };
const TILES = LAYOUTS.map(l => ({ layout: l, slide: sample(l.id) }));
const SHAPE_NAMES: Record<Shape, string> = { rectangle: 'Rectangle', rounded: 'Rounded rectangle', ellipse: 'Ellipse', line: 'Line', arrow: 'Arrow' };
const HANDLES = [['nw', 0, 0], ['n', 0.5, 0], ['ne', 1, 0], ['e', 1, 0.5], ['se', 1, 1], ['s', 0.5, 1], ['sw', 0, 1], ['w', 0, 0.5]] as const;
type Box = { x: number; y: number; w: number; h: number };
const SNAP_X = [0, 56, W / 2, W - 56, W], SNAP_Y = [0, 44, H / 2, H - 44, H];
/** A part that was copied, to paste on any slide of any deck in this browser tab. */
let copied: Part | null = null;
const nameOf = (p: Part) => (p.role ? p.role.replace(/_/g, ' ').replace(/^item(\d) /, 'item $1 ') : p.kind === 'shape' ? SHAPE_NAMES[p.shape ?? 'rectangle'].toLowerCase() : p.kind === 'image' ? 'picture' : p.kind === 'table' ? 'table' : p.kind === 'chart' ? 'chart' : 'text box');
function readSheetTable(book: Y.Doc | null | undefined, from: NonNullable<Part['from']>): string[][] {
  if (!book) return [['This sheet tab is missing.']];
  const id = findSheet(book, from.sheet || null);
  if (!id) return [['This sheet is missing.']];
  const rect = parseRange(from.range);
  if (!rect || !Number.isFinite(rect.r1) || !Number.isFinite(rect.c1)) return [['This range is not valid.']];
  const calc = calcFor(book), rows: string[][] = [], r1 = Math.min(rect.r1, rect.r0 + LINK_ROWS - 1), c1 = Math.min(rect.c1, rect.c0 + LINK_COLS - 1);
  for (let r = rect.r0; r <= r1; r++) { const row: string[] = []; for (let c = rect.c0; c <= c1; c++) row.push(shown(book, id, c, r, calc)); rows.push(row); }
  if (rows.every(r => r.every(c => c === ''))) return [['This range is empty.']];
  if (rect.r1 > r1 || rect.c1 > c1) rows.push([`A table shows ${LINK_ROWS} rows and ${LINK_COLS} columns at most.`]);
  return rows;
}
function readSheetChart(book: Y.Doc | null | undefined, from: NonNullable<Part['from']>, type: SlideChart, w: number, h: number): { svg: string; summary: string } {
  const box = { w: Math.max(120, Math.round(w)), h: Math.max(90, Math.round(h)) };
  const miss = (text: string) => ({ svg: chartNotice(text, box.w, box.h), summary: text });
  if (!book) return miss('This sheet tab is missing.');
  const id = findSheet(book, from.sheet || null);
  if (!id) return miss('This sheet is missing.');
  if (!parseRange(from.range)) return miss('This range is not valid.');
  const d = { type, range: from.range, x: 0, y: 0, w: box.w, h: box.h };
  const read = readChart(book, id, d, calcFor(book)), scene = drawChart(d, read, box);
  let svg = sceneSvg(scene);
  if (read.notes.length) svg = svg.replace('</svg>', `<text x="8" y="${box.h - 6}" font-size="10" fill="#6B6A63">${read.notes.join('; ').replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text></svg>`);
  const values = read.problem ? '' : ` ${read.series.map(s => `${s.name}: ${s.values.map((v, i) => `${read.categories[i]}=${v ?? ''}`).join(', ')}`).join('; ')}`;
  return { svg, summary: `${chartSummary(d, read)}${values}` };
}
function LinkForm({ tabs, docs, initial, chart, onInsert, onClose }: { tabs: Tab[]; docs: Record<string, Y.Doc>; initial?: Part['from']; chart?: SlideChart | true; onInsert(from: NonNullable<Part['from']>, type?: SlideChart): void; onClose(): void }) {
  const sheets = tabs.filter(t => t.format === 'sheet');
  const [tab, setTab] = useState(initial?.tab ?? sheets[0]?.id ?? '');
  const book = docs[tab], ids = book ? bookSheets(book) : [];
  const [sheet, setSheet] = useState(initial?.sheet || ids[0] || '');
  const [range, setRange] = useState(initial?.range ?? 'A1:B2');
  const [type, setType] = useState<SlideChart>(chart === true || !chart ? 'column' : chart);
  const pick = fromOf({ tab, sheet: sheet || ids[0] || '', range });
  const label = chart ? 'Chart from a sheet' : 'Table from a sheet';
  return (
    <div className="menu" role="dialog" aria-label={label} style={{ position: 'fixed', left: '50%', top: 120, transform: 'translateX(-50%)', width: 280, zIndex: 20, padding: 12 }}>
      {!sheets.length ? <p>Add a sheet tab to this file first.</p> : <>
        <label className="fld">Sheet tab<select className="inp" aria-label="Sheet tab" value={tab} onChange={e => { setTab(e.target.value); setSheet(''); }}>{sheets.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
        <label className="fld">Sheet<select className="inp" aria-label="Sheet in the tab" value={sheet || ids[0] || ''} onChange={e => setSheet(e.target.value)}>{ids.map(id => <option key={id} value={id}>{book ? sheetName(book, id) : id}</option>)}</select></label>
        <label className="fld">Range<input className="inp" aria-label="Sheet range" value={range} onChange={e => setRange(e.target.value)} /></label>
        {chart && <label className="fld">Chart type<select className="inp" aria-label="Chart type" value={type} onChange={e => setType(e.target.value as SlideChart)}>{CHARTS.map(t => <option key={t} value={t}>{CHART_LABELS[t]}</option>)}</select></label>}
        <button type="button" className="btn sm pri" disabled={!pick} onClick={() => { if (pick) { onInsert(pick, chart ? type : undefined); onClose(); } }}>{chart ? 'Insert the chart' : 'Insert the table'}</button>
      </>}
      <button type="button" className="btn sm" onClick={onClose}>Cancel</button>
    </div>
  );
}

export function SlidesView({ tabId, doc, tinted, dock, menus, onScope, onEmpty, onWhere, notes, onNote, onComment }: ViewProps) {
  const deck = deckOf(doc);
  useYjs(deck);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const ids = slideIds(doc), theme = themeId(doc), T = themeOf(theme);
  const [want, setWant] = useState<string | null>(null);
  const [sheetDocs, setSheetDocs] = useState<Record<string, Y.Doc>>({});
  const [fileTabs, setFileTabs] = useState<Tab[]>([]);
  const [linkPick, setLinkPick] = useState<false | 'table' | 'chart'>(false);
  const sameFile = (tab: string) => fileTabs.some(t => t.id === tab && t.format === 'sheet');
  bindTabCheck(tab => sameFile(tab));
  bindRangeReader(from => sameFile(from.tab) ? readSheetTable(sheetDocs[from.tab], from) : [['This sheet tab is missing.']]);
  bindChartReader((from, type, _slides, w, h) => sameFile(from.tab) ? readSheetChart(sheetDocs[from.tab], from, type, w, h) : { svg: chartNotice('This sheet tab is missing.', w, h), summary: 'This sheet tab is missing.' });
  const cur = want && ids.includes(want) ? want : ids[0] ?? null, at = cur ? ids.indexOf(cur) : -1;
  const slide = cur ? getSlide(doc, cur) : null;
  const [selId, setSel] = useState<string | null>(null);
  const part = slide?.parts.find(p => p.id === selId && p.role !== 'deco') ?? null;
  const [editing, setEditing] = useState<string | null>(null);
  const [cell, setCell] = useState<{ id: string; r: number; c: number; text: string } | null>(null);
  const [draft, setDraft] = useState<{ id: string; box: Box; gx: number | null; gy: number | null } | null>(null);
  const [show, setShow] = useState<number | null>(null);
  const [notesOpen, setNotesOpen] = useState(true);
  const [printing, setPrinting] = useState(false);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [undo, setUndo] = useState<Y.UndoManager | null>(null);
  const [dockH, setDockH] = useState(0);
  const main = useRef<HTMLElement>(null), stage = useRef<HTMLDivElement>(null), rail = useRef<HTMLDivElement>(null), editor = useRef<TextEditHandle>(null), sayTimer = useRef(0);
  const [fitRef, scale] = useFit<HTMLDivElement>(28);
  const hand = (fn: () => void) => doc.transact(fn, 'hand');
  const say = (text: string) => { setSaid(text); clearTimeout(sayTimer.current); sayTimer.current = window.setTimeout(() => setSaid(null), 6000); };
  const focus = () => stage.current?.focus({ preventScroll: true });
  const sheetKey = fileTabs.filter(t => t.format === 'sheet').map(t => t.id).join(',');
  useYjs(...Object.values(sheetDocs).map(d => d.getMap('book')));

  useEffect(() => {
    const fileId = location.pathname.split('/')[2];
    if (fileId) api<FileSummary>(`/files/${fileId}`).then(f => setFileTabs(f.tabs)).catch(() => setFileTabs([]));
  }, [tabId]);
  useEffect(() => {
    const ids = sheetKey ? sheetKey.split(',') : [];
    const lives = ids.map(id => {
      const next = new Y.Doc();
      const provider = new HocuspocusProvider({ url: `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/sync`, name: id, document: next, onSynced: () => { setSheetDocs(d => ({ ...d, [id]: next })); redraw(); } });
      next.getMap('book').observeDeep(() => redraw());
      return { id, next, provider };
    });
    return () => { for (const l of lives) { l.provider.destroy(); l.next.destroy(); } setSheetDocs({}); };
  }, [sheetKey]);

  // Hand edits get their own undo history. The agent's runs are kept or undone as a whole from the run panel.
  useEffect(() => {
    const u = new Y.UndoManager(deck, { trackedOrigins: new Set(['hand']), captureTimeout: 350 });
    u.on('stack-item-added', redraw); u.on('stack-item-popped', redraw);
    setUndo(u);
    return () => { u.destroy(); setUndo(null); };
  }, [deck]);
  // The instruction box floats over the bottom of the view. Leave room for it.
  const watched = useRef<{ el: HTMLElement | null; ro: ResizeObserver | null }>({ el: null, ro: null });
  useLayoutEffect(() => {
    const el = main.current?.querySelector<HTMLElement>(':scope > .dock') ?? null, w = watched.current;
    if (el !== w.el) { w.ro?.disconnect(); w.ro = el ? new ResizeObserver(() => setDockH(el.offsetHeight)) : null; if (el) w.ro!.observe(el); w.el = el; }
    const h = el ? el.offsetHeight : 0;
    if (h !== dockH) setDockH(h);
  });
  useEffect(() => () => { watched.current.ro?.disconnect(); clearTimeout(sayTimer.current); }, []);

  // What the agent is told about where the person is and what they selected.
  const partText = part?.text ?? '';
  useEffect(() => {
    if (part && cur) onScope({ chip: nameOf(part).replace(/^./, c => c.toUpperCase()), label: `the ${nameOf(part)} on slide ${at + 1}`, blockIds: [part.id], text: partText ? plainText(partText).slice(0, 4000) : null });
    else onScope(null);
  }, [part?.id, partText, at, cur]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onWhere?.(cur ? `on slide ${at + 1} of ${ids.length} [${cur}]` : null); return () => onWhere?.(null); }, [cur, at, ids.length, onWhere]);
  const empty = ids.length === 0;
  // The slide that is open is in view in the list.
  useEffect(() => { rail.current?.querySelector('.sl-thumb.on')?.scrollIntoView({ block: 'nearest' }); }, [cur]);
  useEffect(() => { onEmpty(empty); }, [empty, onEmpty]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (show !== null || empty) return;
      if (e.key === 'F5') { e.preventDefault(); setShow(0); }
      else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); setShow(Math.max(0, at)); }
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, [show, empty, at]);
  useEffect(() => { if (selId && !part) setSel(null); if (editing && !slide?.parts.some(p => p.id === editing)) setEditing(null); }, [selId, part, editing, slide]);

  // ----- slides
  const select = (id: string) => { setWant(id); setSel(null); setEditing(null); setCell(null); };
  const step = (by: number) => { const to = ids[Math.max(0, Math.min(ids.length - 1, at + by))]; if (to) select(to); };
  const newSlide = (layoutId: string) => { let made = ''; hand(() => { made = addSlide(doc, layoutId, STARTER, { index: at + 1 }).id; }); select(made); focus(); };
  const copySlide = () => { if (!cur) return; let made = ''; hand(() => { made = duplicateSlide(doc, cur); }); select(made); };
  const dropSlide = () => { if (!cur) return; const next = ids[at + 1] ?? ids[at - 1] ?? null; hand(() => deleteSlide(doc, cur)); setWant(next); setSel(null); };
  const shiftSlide = (by: number) => { if (cur) hand(() => moveSlide(doc, cur, at + by)); };
  const setLayout = (layoutId: string) => { if (cur) hand(() => { applyContent(doc, cur, {}, layoutId); }); };
  const putTransition = (transition: Transition) => { if (cur) hand(() => setTransition(doc, cur, transition)); };
  const toggleStep = () => { if (!cur || !part) return; const steps = slide?.steps ?? []; hand(() => setSteps(doc, cur, steps.includes(part.id) ? steps.filter(id => id !== part.id) : [...steps, part.id])); };

  // ----- parts
  const change = (patch: Partial<Record<keyof Part, unknown>>, id = part?.id) => { if (id) hand(() => { updatePart(doc, id, patch); }); };
  const remove = () => { if (part) { hand(() => { removePart(doc, part.id); }); setSel(null); focus(); } };
  const add = (p: Omit<Part, 'id'>, thenEdit = false) => { if (!cur) return; let made = ''; hand(() => { made = addPart(doc, cur, p).id; }); setSel(made); if (thenEdit) setEditing(made); else focus(); };
  const addText = () => add({ kind: 'text', x: W / 2 - 180, y: H / 2 - 30, w: 360, h: 60, text: 'Text', size: 20, shrink: false }, true);
  const addShape = (shape: Shape) => add(shape === 'line' || shape === 'arrow' ? { kind: 'shape', shape, x: W / 2 - 100, y: H / 2, w: 200, h: 1, line: 'ink', lineWidth: 2 } : { kind: 'shape', shape, x: W / 2 - 90, y: H / 2 - 60, w: 180, h: 120, fill: 'accent' });
  const addTable = () => add({ kind: 'table', x: 120, y: 170, w: W - 240, h: 150, rows: STARTER.rows!, header: true, size: 17 });
  const linkBox = (from: NonNullable<Part['from']>) => { const rows = readLinked(from, doc), h = Math.min(H - 72, Math.max(80, rows.length * 22)); return { rows, h, y: Math.max(36, H - 28 - h) }; };
  const addLinked = (from: NonNullable<Part['from']>) => add({ kind: 'table', x: 120, w: W - 240, header: true, size: 17, from, ...linkBox(from) });
  const addChart = (from: NonNullable<Part['from']>, type: SlideChart = 'column') => add({ kind: 'chart', x: 120, y: 80, w: W - 240, h: 360, chart: type, from });
  const linked = !!fromOf(part?.from);
  const charted = part?.kind === 'chart' && linked;
  const putPicture = (file: File, into = part?.kind === 'image' ? part.id : null) => {
    uploadImage(file).then(async url => {
      if (into) { change({ url }, into); return; }
      const size = await new Promise<{ w: number; h: number }>(done => { const img = new Image(); img.onload = () => done({ w: img.naturalWidth, h: img.naturalHeight }); img.onerror = () => done({ w: 4, h: 3 }); img.src = url; });
      const k = Math.min(480 / size.w, 320 / size.h, 1), w = Math.max(40, size.w * k), h = Math.max(40, size.h * k);
      add({ kind: 'image', x: (W - w) / 2, y: (H - h) / 2, w, h, url, alt: '', fit: 'cover' });
    }, e => say(e instanceof Error ? e.message : 'The picture could not be added.'));
  };
  const copy = () => { if (part) { copied = part; say(`Copied the ${nameOf(part)}.`); } };
  const paste = () => { if (copied && cur) { const { id: _id, role: _role, ...rest } = copied; add({ ...rest, x: copied.x + 16, y: copied.y + 16 }); } };
  const beginEdit = (p: Part) => {
    if (p.kind === 'image') { pickImage(f => putPicture(f, p.id)); return; }
    if (p.kind === 'table' || p.kind === 'chart' || (p.kind === 'shape' && (p.shape === 'line' || p.shape === 'arrow'))) return;
    setSel(p.id); setEditing(p.id);
  };

  // ----- moving and sizing with the pointer
  const latest = useRef(draft);
  latest.current = draft;
  const drag = (e: React.PointerEvent, d: Drawn, mode: 'move' | (typeof HANDLES)[number][0]) => {
    if (editing || e.button !== 0) return;
    e.stopPropagation(); e.preventDefault();
    setSel(d.id); setCell(null); focus();
    const sx = e.clientX, sy = e.clientY, o: Box = { x: d.x, y: d.y, w: d.w, h: d.h };
    let moved = false;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - sx) / scale, dy = (ev.clientY - sy) / scale;
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 3) return;
      moved = true;
      let box: Box = { ...o }, gx: number | null = null, gy: number | null = null;
      if (mode === 'move') {
        box.x = o.x + dx; box.y = o.y + dy;
        // The part catches on the middle and the margins of the page, so things line up without counting.
        for (const t of SNAP_X) for (const [edge, off] of [[box.x, 0], [box.x + box.w / 2, box.w / 2], [box.x + box.w, box.w]] as const) if (gx === null && Math.abs(edge - t) < 5) { box.x = t - off; gx = t; }
        for (const t of SNAP_Y) for (const [edge, off] of [[box.y, 0], [box.y + box.h / 2, box.h / 2], [box.y + box.h, box.h]] as const) if (gy === null && Math.abs(edge - t) < 5) { box.y = t - off; gy = t; }
      } else {
        if (mode.includes('w')) { const w = Math.max(8, o.w - dx); box.x = o.x + o.w - w; box.w = w; }
        if (mode.includes('e')) box.w = Math.max(8, o.w + dx);
        if (mode.includes('n')) { const h = Math.max(2, o.h - dy); box.y = o.y + o.h - h; box.h = h; }
        if (mode.includes('s')) box.h = Math.max(2, o.h + dy);
      }
      setDraft({ id: d.id, box, gx, gy });
    };
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      const end = latest.current;
      if (moved && end) hand(() => { updatePart(doc, end.id, end.box); });
      setDraft(null);
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  };

  const stageKey = (e: React.KeyboardEvent) => {
    if (editing || cell) return;
    const mod = e.metaKey || e.ctrlKey, k = e.key;
    if (mod && k.toLowerCase() === 'z') { if (e.shiftKey) undo?.redo(); else undo?.undo(); }
    else if (mod && k.toLowerCase() === 'y') undo?.redo();
    else if (mod && k.toLowerCase() === 'c' && part) copy();
    else if (mod && k.toLowerCase() === 'x' && part) { copy(); remove(); }
    else if (mod && k.toLowerCase() === 'v' && copied) paste();
    else if (mod && k.toLowerCase() === 'd') { if (part) { const { id: _id, role: _role, ...rest } = part; add({ ...rest, x: part.x + 16, y: part.y + 16 }); } else copySlide(); }
    else if (part && k.startsWith('Arrow')) { const n = e.shiftKey ? 10 : 1; change({ x: part.x + (k === 'ArrowLeft' ? -n : k === 'ArrowRight' ? n : 0), y: part.y + (k === 'ArrowUp' ? -n : k === 'ArrowDown' ? n : 0) }); }
    else if (part && (k === 'Delete' || k === 'Backspace')) remove();
    else if (part && (k === 'Enter' || k === 'F2')) beginEdit(part);
    else if (k === 'Escape') setSel(null);
    else if (!part && (k === 'ArrowDown' || k === 'ArrowRight' || k === 'PageDown')) step(1);
    else if (!part && (k === 'ArrowUp' || k === 'ArrowLeft' || k === 'PageUp')) step(-1);
    else if (k === 'Tab' && slide) { const list = slide.parts.filter(p => p.role !== 'deco'), i = list.findIndex(p => p.id === part?.id), next = list[(i + (e.shiftKey ? -1 : 1) + list.length) % list.length]; if (!next) return; setSel(next.id); }
    else return;
    e.preventDefault();
  };
  const railKey = (e: React.KeyboardEvent) => {
    const k = e.key, mod = e.metaKey || e.ctrlKey;
    if (e.altKey && (k === 'ArrowUp' || k === 'ArrowDown')) shiftSlide(k === 'ArrowUp' ? -1 : 1);
    else if (k === 'ArrowDown' || k === 'ArrowUp') { step(k === 'ArrowDown' ? 1 : -1); requestAnimationFrame(() => rail.current?.querySelector<HTMLElement>('.sl-thumb.on')?.focus()); }
    else if (k === 'Delete' || k === 'Backspace') dropSlide();
    else if (mod && k.toLowerCase() === 'd') copySlide();
    else if (mod && k.toLowerCase() === 'z') { if (e.shiftKey) undo?.redo(); else undo?.undo(); }
    else if (k === 'Enter') focus();
    else return;
    e.preventDefault();
  };

  // ----- files
  const downloadAs = async (ext: string, fail: string) => {
    try {
      const res = await fetch(`/api/tabs/${tabId}/export/${ext}`);
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `${fail} (the server answered ${res.status}).`);
      const url = URL.createObjectURL(await res.blob()), a = document.createElement('a');
      a.href = url; a.download = `${fileName()}.${ext}`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { say(e instanceof Error ? e.message : fail); }
  };
  const downloadHere = async (kind: 'pdf' | 'zip', fail: string) => {
    try { await downloadDeck(getSlides(doc), theme, fileName(), kind); }
    catch (e) { say(e instanceof Error ? e.message : fail); }
  };
  // Printing gives each slide a page of its own. "Save as PDF" in the print dialog makes the PDF.
  useEffect(() => {
    if (!printing) return;
    document.body.classList.add('sl-printing');
    const done = () => { document.body.classList.remove('sl-printing'); setPrinting(false); };
    addEventListener('afterprint', done, { once: true });
    const t = setTimeout(() => window.print(), 80);
    return () => { clearTimeout(t); removeEventListener('afterprint', done); document.body.classList.remove('sl-printing'); };
  }, [printing]);

  // ----- what is drawn
  const shownSlide = useMemo(() => (slide && draft ? { ...slide, parts: slide.parts.map(p => (p.id === draft.id ? { ...p, ...draft.box } : p)) } : slide), [slide, draft]);
  const drawn = shownSlide ? drawSlide(T, shownSlide) : null;
  const dPart = drawn?.parts.find(d => d.id === part?.id) ?? null;
  const all = show !== null || printing ? getSlides(doc) : [];
  const noted = (s: Slide) => notes?.find(n => (n.open || n.active) && n.blockIds.some(b => b === s.id || s.parts.some(p => p.id === b)));
  const k = scale > 0 ? 1 / scale : 1;
  const textual = !!part && (part.kind === 'text' || (part.kind === 'shape' && part.shape !== 'line' && part.shape !== 'arrow') || part.kind === 'table');
  const inEdit = !!editing && editing === part?.id;
  const setRows = (fn: (rows: string[][]) => string[][]) => { if (part?.kind === 'table' && !linked) change({ rows: fn((part.rows ?? []).map(r => [...r])) }); };
  const cols = part?.kind === 'table' ? Math.max(1, ...(part.rows ?? []).map(r => r.length)) : 0;

  const slideMenu: MenuItem[] = [
    { label: 'New slide', icon: 'plus', run: () => newSlide('content') },
    { label: 'Duplicate slide', icon: 'sl-copy', hint: key('D'), disabled: !cur, run: copySlide },
    { label: 'Delete slide', icon: 'trash', disabled: !cur, run: dropSlide },
    { sep: true },
    { label: 'Move slide up', icon: 'up', disabled: at <= 0, run: () => shiftSlide(-1) },
    { label: 'Move slide down', icon: 'down', disabled: at < 0 || at >= ids.length - 1, run: () => shiftSlide(1) },
    { sep: true },
    ...TRANSITIONS.map(t => ({ label: `Transition: ${t}`, on: (slide?.transition ?? 'fade') === t, disabled: !cur, run: () => putTransition(t) })),
    { label: part && (slide?.steps ?? []).includes(part.id) ? 'Show this part with the slide' : 'Show this part as a step', disabled: !part, run: toggleStep },
  ];
  const insertMenu: MenuItem[] = [
    { label: 'Text box', icon: 'sl-text', disabled: !cur, run: addText },
    ...SHAPES.map(s => ({ label: SHAPE_NAMES[s], icon: 'sl-shape', disabled: !cur, run: () => addShape(s) })),
    { label: 'Picture', icon: 'sl-picture', disabled: !cur, run: () => pickImage(f => putPicture(f)) },
    { label: 'Table', icon: 'sl-table', disabled: !cur, run: addTable },
    { label: 'Table from a sheet', icon: 'sl-table', disabled: !cur, run: () => setLinkPick('table') },
    { label: 'Chart from a sheet', icon: 'sl-table', disabled: !cur, run: () => setLinkPick('chart') },
    { sep: true },
    { label: 'Comment', icon: 'comment', disabled: !cur || !onComment, run: () => onComment?.(part ? undefined : { chip: `Slide ${at + 1}`, label: `slide ${at + 1}`, blockIds: [cur!] }) },
  ];
  const editMenu: MenuItem[] = [
    { label: 'Undo', icon: 'undo', hint: key('Z'), disabled: !undo?.undoStack.length, run: () => undo?.undo() },
    { label: 'Redo', icon: 'redo', hint: key('Z', true), disabled: !undo?.redoStack.length, run: () => undo?.redo() },
    { sep: true },
    { label: 'Copy', hint: key('C'), disabled: !part, run: copy },
    { label: 'Paste', hint: key('V'), disabled: !copied || !cur, run: paste },
    { label: 'Delete', icon: 'trash', disabled: !part, run: remove },
    { sep: true },
    { label: 'Bring to front', icon: 'sl-front', disabled: !part, run: () => part && hand(() => orderPart(doc, part.id, 'front')) },
    { label: 'Send to back', icon: 'sl-back', disabled: !part, run: () => part && hand(() => orderPart(doc, part.id, 'back')) },
  ];
  const fileMenu: MenuItem[] = [
    { label: 'Download as PowerPoint (.pptx)', icon: 'sl-dl', disabled: empty, run: () => { void downloadAs('pptx', 'The PowerPoint file could not be made.'); } },
    { label: 'Download as PDF (.pdf)', icon: 'sl-dl', disabled: empty, run: () => { void downloadHere('pdf', 'The PDF file could not be made.'); } },
    { label: 'Download pictures (.zip)', icon: 'sl-dl', disabled: empty, run: () => { void downloadHere('zip', 'The pictures could not be made.'); } },
    { label: 'Print, or save as PDF', icon: 'print', hint: key('P'), disabled: empty, run: () => setPrinting(true) },
  ];
  const viewMenu: MenuItem[] = [
    { label: 'Present from the first slide', icon: 'play', hint: 'F5', disabled: empty, run: () => setShow(0) },
    { label: 'Present from this slide', icon: 'play', hint: key('Enter'), disabled: empty, run: () => setShow(Math.max(0, at)) },
    { sep: true },
    { label: 'Speaker notes', on: notesOpen, run: () => setNotesOpen(o => !o) },
  ];
  const tiles = (pick: (id: string) => void, on?: string) => (close: () => void) => (
    <div className="sl-tiles">{TILES.map(t => <button key={t.layout.id} type="button" className={`sl-tile${t.layout.id === on ? ' on' : ''}`} title={t.layout.description} aria-label={`${t.layout.name}: ${t.layout.description}`} onClick={() => { close(); pick(t.layout.id); }}><span className="pic" aria-hidden="true"><Mini slide={t.slide} theme={theme} width={TILE} /></span>{t.layout.name}</button>)}</div>);

  return (
    <div className="work" style={themeVars(theme)}>
      {menus && createPortal(<><Menu label="File" items={fileMenu} width={268} /><Menu label="Edit" items={editMenu} /><Menu label="View" items={viewMenu} width={252} /><Menu label="Insert" items={insertMenu} /><Menu label="Slide" items={slideMenu} width={280} /></>, menus)}
      <div className="toolrow">
        <div className="tools" role="toolbar" aria-label="Slide tools">
          <B n="undo" label={`Undo (${key('Z')})`} disabled={!undo?.undoStack.length} run={() => undo?.undo()} />
          <B n="redo" label={`Redo (${key('Z', true)})`} disabled={!undo?.redoStack.length} run={() => undo?.redo()} />
          <span className="sep" />
          <Pop icon="plus" label="New slide" width={506}>{tiles(newSlide)}</Pop>
          <Pop icon="sl-layout" label="Layout of this slide" width={506}>{tiles(setLayout, slide?.layout)}</Pop>
          <Pop icon="sl-theme" label="Theme of the deck" width={506}>{close => (
            <div className="sl-tiles">{THEMES.map(t => <button key={t.id} type="button" className={`sl-tile${t.id === theme ? ' on' : ''}`} title={t.description} aria-label={`${t.name}: ${t.description}`} onClick={() => { close(); hand(() => setTheme(doc, t.id)); }}><span className="pic" aria-hidden="true" style={themeVars(t.id)}><Mini slide={TILES[0]!.slide} theme={t.id} width={TILE} /></span>{t.name}</button>)}</div>)}</Pop>
          <span className="sep" />
          <B n="sl-text" label="Text box" disabled={!cur} run={addText} />
          <Pop icon="sl-shape" label="Shape" width={196}>{close => <div className="col">{SHAPES.map(s => <button key={s} type="button" className="mi" onMouseDown={hold} onClick={() => { close(); addShape(s); }}>{SHAPE_NAMES[s]}</button>)}</div>}</Pop>
          <B n="sl-picture" label="Picture" disabled={!cur} run={() => pickImage(f => putPicture(f))} />
          <B n="sl-table" label="Table" disabled={!cur} run={addTable} />
          <span className="sep" />
          <FontPick value={part?.font && part.font !== 'heading' && part.font !== 'body' ? fontCss(part.font) : ''} onPick={css => { change({ font: css ? fontName(css) : null }); focus(); }} />
          <SizePick id="sl-size" auto="Auto" value={part?.size && part.shrink === false ? String(part.size) : ''} onPick={n => { change(n ? { size: n, shrink: false } : { shrink: true }); focus(); }} />
          <B n="bold" label={`Bold (${key('B')})`} disabled={!textual} on={inEdit ? editor.current?.is('bold') : !!part?.bold} run={() => (inEdit ? editor.current?.toggle('bold') : change({ bold: part?.bold ? null : true }))} />
          <B n="italic" label={`Italic (${key('I')})`} disabled={!textual} on={inEdit ? editor.current?.is('italic') : !!part?.italic} run={() => (inEdit ? editor.current?.toggle('italic') : change({ italic: part?.italic ? null : true }))} />
          <B n="ul" label="Bulleted list" disabled={!inEdit} on={inEdit && editor.current?.is('bullet')} run={() => editor.current?.list('bullet')} />
          <B n="ol" label="Numbered list" disabled={!inEdit} on={inEdit && editor.current?.is('number')} run={() => editor.current?.list('number')} />
          <ColourPick icon="color" label="Text colour" value={part?.color?.startsWith('#') ? part.color : null} onPick={c => change({ color: c })} />
          <ColourPick icon="marker" label="Fill colour" value={part?.fill?.startsWith('#') ? part.fill : null} colours={SOFT_COLOURS} none="No fill" onPick={c => change({ fill: c ?? (part?.kind === 'shape' ? 'none' : null) })} />
          <span className="sep" />
          <B n="alignl" label="Align left" disabled={!textual} on={dPart?.align === 'left' && textual} run={() => change({ align: 'left' })} />
          <B n="alignc" label="Align centre" disabled={!textual} on={dPart?.align === 'center' && textual} run={() => change({ align: 'center' })} />
          <B n="alignr" label="Align right" disabled={!textual} on={dPart?.align === 'right' && textual} run={() => change({ align: 'right' })} />
          <B n="sl-top" label="Text at the top of its box" disabled={!textual} on={dPart?.valign === 'top' && textual} run={() => change({ valign: 'top' })} />
          <B n="sl-middle" label="Text in the middle of its box" disabled={!textual} on={dPart?.valign === 'middle' && textual} run={() => change({ valign: 'middle' })} />
          <B n="sl-bottom" label="Text at the bottom of its box" disabled={!textual} on={dPart?.valign === 'bottom' && textual} run={() => change({ valign: 'bottom' })} />
          {part?.kind === 'table' && <>
            <span className="sep" />
            <B text="+R" label="Add a row" disabled={linked} run={() => setRows(r => [...r, Array.from({ length: cols }, () => '')])} />
            <B text="−R" label="Remove the last row" disabled={linked || (part.rows?.length ?? 0) <= 1} run={() => setRows(r => r.slice(0, -1))} />
            <B text="+C" label="Add a column" disabled={linked || cols >= 8} run={() => setRows(r => r.map(x => [...x, ...Array.from({ length: cols + 1 - x.length }, () => '')]))} />
            <B text="−C" label="Remove the last column" disabled={linked || cols <= 1} run={() => setRows(r => r.map(x => x.slice(0, cols - 1)))} />
            {linked && <B text="Link" label="Change the sheet link" run={() => setLinkPick('table')} />}
            {linked && <B text="Unlink" label="Keep this table without the sheet" run={() => { if (part) change({ from: null, rows: part.rows ?? [] }); }} />}
          </>}
          {part?.kind === 'chart' && <>
            <span className="sep" />
            {charted && <B text="Link" label="Change the sheet link" run={() => setLinkPick('chart')} />}
            {charted && <B text="Unlink" label="Keep this chart without the sheet" run={() => { if (part) change({ from: null, url: part.url ?? null, alt: part.alt ?? '' }); }} />}
          </>}
          <span className="sep" />
          <B n="sl-front" label="Bring to front" disabled={!part} run={() => part && hand(() => orderPart(doc, part.id, 'front'))} />
          <B n="sl-back" label="Send to back" disabled={!part} run={() => part && hand(() => orderPart(doc, part.id, 'back'))} />
          <B n="trash" label="Delete the selected part" disabled={!part} run={remove} />
          <span className="sep" />
          <B n="sl-dl" label="Download as PowerPoint (.pptx)" disabled={empty} run={() => { void downloadAs('pptx', 'The PowerPoint file could not be made.'); }} />
        </div>
        <button type="button" className="btn sm pri" style={{ marginLeft: 8, alignSelf: 'center' }} disabled={empty} onClick={() => setShow(Math.max(0, at))}><I n="play" s={13} />Present</button>
      </div>
      <main className="main sl-wrap" ref={main} style={{ paddingBottom: dockH, alignItems: 'stretch', '--canvas': '#EEECE6' } as React.CSSProperties}>
        <div className="sl-work">
          <div className="sl-rail" ref={rail} role="listbox" aria-label="Slides" aria-orientation="vertical" onKeyDown={railKey}>
            {ids.map((id, i) => { const s = getSlide(doc, id)!, note = noted(s), marked = tinted.includes(id) || s.parts.some(p => tinted.includes(p.id)); return (
              <button key={id} type="button" role="option" aria-selected={id === cur} aria-label={`Slide ${i + 1}${s.parts.find(p => p.role === 'title')?.text ? `: ${plainText(s.parts.find(p => p.role === 'title')!.text)}` : ''}`} className={`sl-thumb${id === cur ? ' on' : ''}${dropAt === i ? ' drop' : ''}`} tabIndex={id === cur ? 0 : -1}
                onClick={() => select(id)} draggable onDragStart={e => { e.dataTransfer.setData('text/plain', id); e.dataTransfer.effectAllowed = 'move'; }} onDragOver={e => { e.preventDefault(); setDropAt(i); }} onDragLeave={() => setDropAt(d => (d === i ? null : d))}
                onDrop={e => { e.preventDefault(); setDropAt(null); const from = e.dataTransfer.getData('text/plain'), was = ids.indexOf(from); if (was >= 0 && was !== i) hand(() => moveSlide(doc, from, was < i ? i - 1 : i)); }}>
                <span className="n">{i + 1}</span><span className="pic"><Mini slide={s} theme={theme} width={RAIL} /></span>
                {marked && <span className="mark" title="The agent changed this slide" />}
                {note && <span className="note" role="button" tabIndex={-1} title="This slide has a comment" onClick={e => { e.stopPropagation(); onNote?.(note.id); }}><I n="comment" s={10} /></span>}
              </button>); })}
            {!empty && <Pop cls="btn sm" label="New slide" face={<><I n="plus" s={13} />New slide</>} width={506}>{tiles(newSlide)}</Pop>}
          </div>
          <div className="sl-main">
            <div className="sl-stage" ref={el => { stage.current = el; fitRef(el); }} tabIndex={0} role="application" aria-label={cur ? `Slide ${at + 1} of ${ids.length}. Press Tab to go to its parts.` : 'An empty deck'} onKeyDown={stageKey}
              onPointerDown={e => { if (e.target === e.currentTarget) { setSel(null); setCell(null); } }}
              onDragOver={e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }} onDrop={e => { const f = [...e.dataTransfer.files].find(x => x.type.startsWith('image/')); if (f) { e.preventDefault(); putPicture(f, null); } }}
              onPaste={e => { const f = [...e.clipboardData.files].find(x => x.type.startsWith('image/')); if (f) { e.preventDefault(); putPicture(f, null); } }}>
              {empty && <div className="sl-empty"><h2>This deck has no slides yet</h2><p>Tell the agent what the deck is about, in the box below. Or add the first slide yourself.</p><button type="button" className="btn" onClick={() => newSlide('title')}><I n="plus" s={14} />Add a title slide</button></div>}
              {drawn && scale > 0 && (
                <SlideFrame slide={drawn} scale={scale} className={cur && tinted.includes(cur) ? 'tint' : undefined} onPointerDown={e => { if ((e.target as HTMLElement).classList.contains('sl-page')) { setSel(null); setCell(null); focus(); } }}
                  parts={d => d.role === 'deco'
                    ? <div key={d.id} className="sl-part" style={{ left: d.x, top: d.y, width: d.w, height: d.h, pointerEvents: 'none' }}><PartBody d={d} line="var(--sl-line)" /></div>
                    : <div key={d.id} className={`sl-part can${tinted.includes(d.id) ? ' tint' : ''}`} style={{ left: d.x, top: d.y, width: d.w, height: d.h, visibility: editing === d.id ? 'hidden' : undefined }} onPointerDown={e => drag(e, d, 'move')}
                        onDoubleClick={e => { const p = slide!.parts.find(x => x.id === d.id)!; if (p.kind === 'table' && !fromOf(p.from)) { const r = e.currentTarget.getBoundingClientRect(), n = Math.max(1, ...d.rows.map(x => x.length)); const ri = Math.min(d.rows.length - 1, Math.floor((e.clientY - r.top) / r.height * d.rows.length)), ci = Math.min(n - 1, Math.floor((e.clientX - r.left) / r.width * n)); setSel(d.id); setCell({ id: d.id, r: ri, c: ci, text: d.rows[ri]?.[ci] ?? '' }); } else beginEdit(p); }}>
                        <PartBody d={d} line="var(--sl-line)" />
                      </div>}>
                  {dPart && !inEdit && <div className="sl-box" style={{ left: dPart.x, top: dPart.y, width: dPart.w, height: dPart.h, borderWidth: 1.5 * k }}>
                    {HANDLES.map(([name, hx, hy]) => <i key={name} style={{ left: `${hx * 100}%`, top: `${hy * 100}%`, width: 9 * k, height: 9 * k, margin: `${-5 * k}px 0 0 ${-5 * k}px`, borderWidth: 1.5 * k, borderRadius: 2 * k, cursor: `${name}-resize` }} onPointerDown={e => drag(e, dPart, name)} />)}
                  </div>}
                  {draft?.gx != null && <div className="sl-guide" style={{ left: draft.gx - k / 2, top: 0, width: k, height: H }} />}
                  {draft?.gy != null && <div className="sl-guide" style={{ top: draft.gy - k / 2, left: 0, height: k, width: W }} />}
                  {inEdit && dPart && part && <TextEdit key={part.id} handle={editor} text={STARTERS.has(part.text ?? '') ? '' : part.text ?? ''} onState={redraw}
                    style={{ left: dPart.x, top: dPart.y, width: dPart.w, minHeight: dPart.h, ...textStyle(dPart), padding: part.kind === 'text' ? PAD : 4, background: dPart.fill ?? 'transparent', borderRadius: dPart.shape === 'ellipse' ? '50%' : dPart.shape === 'rounded' ? 10 : 0 }}
                    onChange={text => change({ text: text || null }, part.id)} onDone={() => { setEditing(null); if (part.kind === 'text' && !getSlide(doc, cur!)?.parts.find(p => p.id === part.id)?.text) { hand(() => { removePart(doc, part.id); }); setSel(null); } requestAnimationFrame(focus); }} />}
                  {cell && dPart?.kind === 'table' && cell.id === dPart.id && (() => { const n = Math.max(1, ...dPart.rows.map(r => r.length)), cw = dPart.w / n, ch = dPart.h / Math.max(1, dPart.rows.length); const commit = (next?: { r: number; c: number }) => { setRows(rows => { while (rows.length <= cell.r) rows.push([]); const row = rows[cell.r]!; while (row.length <= cell.c) row.push(''); row[cell.c] = cell.text; return rows; }); setCell(next && next.r < dPart.rows.length ? { id: cell.id, ...next, text: dPart.rows[next.r]?.[next.c] ?? '' } : null); }; return (
                    <input className="sl-edit" autoFocus aria-label={`Row ${cell.r + 1}, column ${cell.c + 1}`} value={cell.text} style={{ left: dPart.x + cell.c * cw, top: dPart.y + cell.r * ch, width: cw, height: ch, ...textStyle(dPart), padding: '0 10px', border: 0, background: 'var(--surface)', display: 'block' }}
                      onChange={e => setCell({ ...cell, text: e.target.value })} onPointerDown={e => e.stopPropagation()} onBlur={() => commit()}
                      onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); commit({ r: cell.r + 1, c: cell.c }); } else if (e.key === 'Tab') { e.preventDefault(); const c = cell.c + (e.shiftKey ? -1 : 1); commit(c >= n ? { r: cell.r + 1, c: 0 } : c < 0 ? { r: cell.r - 1, c: n - 1 } : { r: cell.r, c }); } else if (e.key === 'Escape') { setCell(null); focus(); } }} />); })()}
                </SlideFrame>)}
              {cur && <span className="sl-count" aria-hidden="true">Slide {at + 1} of {ids.length}</span>}
              {said && <div className="sl-say" role="status">{said}</div>}
            </div>
            {notesOpen && slide && <div className="sl-notes"><label htmlFor="sl-notes">Speaker notes</label><textarea id="sl-notes" value={slide.notes} placeholder="What you say on this slide. The audience does not see it." onChange={e => { const v = e.target.value; hand(() => setNotes(doc, slide.id, v)); }} onKeyDown={e => e.stopPropagation()} /></div>}
          </div>
        </div>
        {dock}
      </main>
      {linkPick && createPortal(<LinkForm tabs={fileTabs} docs={sheetDocs} initial={linked ? part?.from : undefined} chart={linkPick === 'chart' ? (chartOf(part?.chart) ?? true) : undefined} onInsert={(from, type) => { if (linkPick === 'chart') { if (charted && part) change({ from, chart: type ?? part.chart ?? 'column' }); else addChart(from, type); } else if (linked && part) change({ from, ...linkBox(from) }); else addLinked(from); }} onClose={() => setLinkPick(false)} />, document.body)}
      {show !== null && all.length > 0 && createPortal(<Present slides={all} theme={theme} start={show} onClose={to => { setShow(null); if (to >= 0 && ids[to]) select(ids[to]!); requestAnimationFrame(focus); }} />, document.body)}
      {printing && createPortal(<div className="sl-print" style={themeVars(theme)}>{all.map(s => <SlideFrame key={s.id} slide={drawSlide(T, s)} scale={1} />)}</div>, document.body)}
    </div>
  );
}

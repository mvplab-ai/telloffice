// The Sheet editor: a spreadsheet laid out the way spreadsheets are. A menu bar and toolbar on top, the formula
// bar under them, the grid in the middle, and sheet tabs with a quick sum along the bottom. The agent does most of
// the work in TellOffice, so everything here is for checking and touching up: every hand edit goes through the same
// workbook operations the agent's tools use.
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import * as Y from 'yjs';
import {
  DATE_PATTERNS, FREEZE_MAX_COLS, FREEZE_MAX_ROWS, MAX_COLS, MAX_ROWS, addSheet, bookOf, borderRange, bounded, calcFor, cellKey, clearRange, colName, copyBlock, copySheet, deleteSheet, display, eachCell, editText, ensureBook,
  extent, filterArea, filterOf, findSheet, fitHeight, freezeOf, generalNumber, getCell, growToMerges, hiddenRows, looksLikeHeader, mergeAt, mergeCells, mergesOf, moveSheet, parseId, parseRange, pasteBlock, putCell, rangeName, rectOf,
  regionAround, renameSheet, roundTo, setFilter, setFreeze, setSize, sheetIds, sheetName, shiftLines, sortRange, styleRange, touches, unmergeCells, writeInput,
  type Block, type BorderMode, type CellStyle, type NumFmt, type Pos, type Rect, type SheetThumbData, type StylePatch,
} from '@telloffice/format-sheet/model';
import { I } from '../icons.tsx';
import { download } from '../lib.ts';
import { B, ColourPick, FontPick, Menu, Pop, SOFT_COLOURS, SizePick, ask, key, type MenuItem } from '../ui.tsx';
import type { ViewProps } from '../views.tsx';
import { useCharts } from './Charts.tsx';
import { Grid, type Edit, type GridHandle, type GridNote, type GridOn } from './Grid.tsx';
import { FilterPanel, RulesPanel } from './Panels.tsx';
import { fontOf, fromTsv, measure, metrics, toCsv, toTsv } from './parts.ts';
import './icons.ts';
import './sheet.css';

interface Sel { a: Pos; f: Pos }
const ORIGIN: Sel = { a: { c: 0, r: 0 }, f: { c: 0, r: 0 } };
const sep: MenuItem = { sep: true };
const hold = (e: React.MouseEvent) => e.preventDefault(); // keeps the keyboard in the grid while a control is pressed
const FILLS: [string, string][] = [...SOFT_COLOURS, ['Sand', '#F0EEE6'], ['Mint', '#DDEEE4'], ['Navy', '#1E3A8A'], ['Green', '#2D6A4F'], ['Teal', '#0F766E'], ['Purple', '#6D28D9'], ['Rust', '#B4532E'], ['Charcoal', '#3D3D3A']];
const FORMATS: [NumFmt['kind'], string][] = [['general', 'Automatic'], ['number', 'Number'], ['currency', 'Currency'], ['percent', 'Percent'], ['date', 'Date'], ['text', 'Plain text']];
const BORDERS: [BorderMode, string][] = [['all', 'All borders'], ['outer', 'Outside border'], ['top', 'Top border'], ['bottom', 'Bottom border'], ['left', 'Left border'], ['right', 'Right border'], ['none', 'No borders']];
const fileName = () => document.title.replace(/ · TellOffice$/, '').replace(/[\\/:*?"<>|]/g, ' ').trim() || 'Untitled';
/** What was last copied here. Kept beside the system clipboard so that a paste inside TellOffice brings formulas and formatting along. */
let CLIP: { text: string; block: Block; doc: Y.Doc; sheet: string; rect: Rect; cut: boolean } | null = null;

export function SheetView(props: ViewProps) {
  const { doc, dock } = props;
  const [ver, bump] = useReducer((n: number) => n + 1, 0);
  useEffect(() => { const book = bookOf(doc); book.observeDeep(bump); return () => book.unobserveDeep(bump); }, [doc]);
  const ids = sheetIds(doc);
  const [want, setWant] = useState<string | null>(null);
  const id = want && ids.includes(want) ? want : ids[0];
  if (!id) return (
    <div className="work"><main className="main"><div className="scroll"><div className="empty" style={{ marginTop: 60 }}>
      <p style={{ marginBottom: 12 }}>This workbook has no sheets yet.</p>
      <button type="button" className="btn" onClick={() => doc.transact(() => ensureBook(doc), 'hand')}>Add a sheet</button>
    </div></div>{dock}</main></div>
  );
  return <Book {...props} ver={ver} ids={ids} id={id} setActive={setWant} />;
}

function Book({ tabId, doc, tinted, dock, menus, onScope, onEmpty, onWhere, notes, onNote, onComment, ver, ids, id, setActive }: ViewProps & { ver: number; ids: string[]; id: string; setActive(id: string): void }) {
  // One calculator per state of the workbook: it works out only the cells that are looked at, and remembers them.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const calc = useMemo(() => calcFor(doc), [doc, ver]);
  // The rows the filter hides have no height, so they are never drawn and can never be pointed at.
  const hidden = useMemo(() => hiddenRows(doc, id, calc), [doc, id, calc]);
  const [preview, setPreview] = useState<{ axis: 'col' | 'row'; from: number; to: number; px: number } | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const m = useMemo(() => metrics(doc, id, hidden, preview), [doc, id, ver, hidden, preview]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const merges = useMemo(() => mergesOf(doc, id), [doc, id, ver]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const filter = useMemo(() => filterOf(doc, id), [doc, id, ver]);
  const fz = freezeOf(doc, id);
  const [sels, setSels] = useState<Record<string, Sel>>({});
  const [edit, setEditState] = useState<Edit | null>(null);
  const [undo, setUndo] = useState<Y.UndoManager | null>(null);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [ctx, setCtx] = useState<{ x: number; y: number; zone: 'cell' | 'col' | 'row' } | null>(null);
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [renaming, setRenamingState] = useState<{ id: string; text: string } | null>(null);
  // Kept beside the state for the same reason as the edit below: Escape must not be followed by a blur that saves anyway.
  const naming = useRef<{ id: string; text: string } | null>(null);
  const setRenaming = (r: { id: string; text: string } | null) => { naming.current = r; setRenamingState(r); };
  const [copied, setCopied] = useState<{ sheet: string; rect: Rect; ver: number } | null>(null);
  const [dockH, setDockH] = useState(150);
  // The dropdown of a filtered table's header cell, the rules panel beside the grid, and a line of plain words when something cannot be done.
  const [fp, setFp] = useState<{ c: number; left: number; bottom: number } | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef(0);
  const tell = (text: string) => { setNotice(text); clearTimeout(noticeTimer.current); noticeTimer.current = window.setTimeout(() => setNotice(null), 7000); };
  useEffect(() => () => clearTimeout(noticeTimer.current), []);
  const grid = useRef<GridHandle>(null), cellInput = useRef<HTMLInputElement>(null), barInput = useRef<HTMLInputElement>(null), main = useRef<HTMLElement>(null);
  // The edit as it is this instant. Key and blur handlers can fire twice before React has drawn again, and must not commit twice.
  const ed = useRef<Edit | null>(null);
  const pick = useRef<{ start: number; end: number; from: Pos } | null>(null), caret = useRef<number | null>(null);
  const setEd = (e: Edit | null) => { ed.current = e; setEditState(e); };

  const clampPos = (p: Pos): Pos => ({ c: Math.max(0, Math.min(m.nCols - 1, p.c)), r: Math.max(0, Math.min(m.nRows - 1, p.r)) });
  // A merged cell is one cell: typing goes to its top-left corner, and a selection that touches it takes all of it.
  const sel = sels[id] ?? ORIGIN, A0 = clampPos(sel.a), F = clampPos(sel.f), own = merges.length ? mergeAt(merges, A0.c, A0.r) : undefined;
  const A: Pos = own ? { c: own.c0, r: own.r0 } : A0, rect = merges.length ? growToMerges(merges, rectOf(A0, F)) : rectOf(A0, F);
  const setSel = (a: Pos, f: Pos = a, sheet = id) => setSels(s => ({ ...s, [sheet]: { a, f } }));
  const wholeCols = rect.r0 === 0 && rect.r1 >= m.nRows - 1, wholeRows = rect.c0 === 0 && rect.c1 >= m.nCols - 1;
  const multi = (rect.c0 !== rect.c1 || rect.r0 !== rect.r1) && !(own && own.c0 === rect.c0 && own.c1 === rect.c1 && own.r0 === rect.r0 && own.r1 === rect.r1);
  const nRows = rect.r1 - rect.r0 + 1, nCols = rect.c1 - rect.c0 + 1;
  const name = sheetName(doc, id);
  const cur = getCell(doc, id, A.c, A.r), st: CellStyle = cur?.s ?? {};
  const hand = (fn: () => void) => doc.transact(fn, 'hand');
  const focus = () => grid.current?.focus();

  // Hand edits get their own undo history. The agent's runs are kept or undone as a whole from the run panel.
  useEffect(() => {
    const u = new Y.UndoManager(bookOf(doc), { trackedOrigins: new Set(['hand']), captureTimeout: 350 });
    u.on('stack-item-added', redraw); u.on('stack-item-popped', redraw);
    setUndo(u);
    return () => { u.destroy(); setUndo(null); };
  }, [doc]);

  // The instruction box floats over the bottom of the view. Leave room for it, so the sheet tabs sit just above it.
  const watched = useRef<{ el: HTMLElement | null; ro: ResizeObserver | null }>({ el: null, ro: null });
  useLayoutEffect(() => {
    const el = main.current?.querySelector<HTMLElement>(':scope > .dock') ?? null, w = watched.current;
    if (el !== w.el) {
      w.ro?.disconnect();
      w.ro = el ? new ResizeObserver(() => setDockH(el.offsetHeight)) : null;
      if (el) w.ro!.observe(el);
      w.el = el;
    }
    const h = el ? el.offsetHeight : 0;
    if (h !== dockH) setDockH(h);
  });
  useEffect(() => () => watched.current.ro?.disconnect(), []);

  // ---------- what the agent is told and shown

  const usedAll = (): Rect => { const e = extent(doc, id); return { c0: 0, r0: 0, c1: Math.max(e.cols, 1) - 1, r1: Math.max(e.rows, 1) - 1 }; };
  const named: Rect = wholeCols && wholeRows ? usedAll() : wholeCols ? { ...rect, r1: Infinity } : wholeRows ? { ...rect, c1: Infinity } : rect;
  const rangeText = rangeName(named);
  const scopeKey = multi ? `${id}!${rangeText}` : '';
  useEffect(() => {
    onScope(scopeKey ? { chip: rangeText, label: `cells ${rangeText} on "${name}"`, blockIds: [scopeKey], text: null } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, name, onScope]);
  const here = `${colName(A.c)}${A.r + 1}`;
  useEffect(() => { onWhere?.(`on the sheet "${name}", with cell ${here} selected`); return () => onWhere?.(null); }, [name, here, onWhere]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const empty = useMemo(() => ids.every(s => extent(doc, s).rows === 0), [doc, ver]);
  useEffect(() => { onEmpty(empty); }, [empty, onEmpty]);

  const marks = useMemo(() => tinted.map(parseId), [tinted]);
  const tints = useMemo(() => marks.filter(t => t.sheet === id && t.rect).map(t => t.rect!), [marks, id]);
  const tintKey = tinted.join(' ');
  // Follow the agent: when it changes cells that are not on screen, go to the sheet and the place it is working on.
  useEffect(() => {
    const live = marks.filter(t => ids.includes(t.sheet)), here = live.filter(t => t.sheet === id), last = (here.length ? here : live).at(-1);
    if (!last) return;
    if (last.sheet !== id) setActive(last.sheet); else if (last.rect) grid.current?.revealRect(last.rect);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tintKey]);

  // ---------- comments

  // A comment is anchored to the same ids a selection reports. Open ones are marked; a resolved one only while it is the one picked.
  const noteMarks = useMemo<GridNote[]>(() => (notes ?? []).filter(n => n.open || n.active).flatMap(n => n.blockIds.map(parseId).filter(t => t.sheet === id && t.rect).map(t => ({ id: n.id, rect: t.rect!, active: n.active }))), [notes, id]);
  const picked = notes?.find(n => n.active), pickedKey = picked ? `${picked.id} ${picked.blockIds.join(' ')}` : '';
  const toShow = useRef<Rect | null>(null);
  // Go to the comment that was picked in the list: to its sheet first, then to its cells once that sheet is drawn.
  useEffect(() => {
    const spots = (picked?.blockIds ?? []).map(parseId).filter(t => ids.includes(t.sheet)), spot = spots.find(t => t.sheet === id) ?? spots[0];
    if (!spot) return;
    if (spot.sheet !== id) { toShow.current = spot.rect; setActive(spot.sheet); } else if (spot.rect) grid.current?.revealRect(spot.rect);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickedKey]);
  useEffect(() => { const r = toShow.current; toShow.current = null; if (r) grid.current?.revealRect(r); }, [id]);
  /** Ask for a comment on the selection. One cell reports no selection to the agent, so it is named here. */
  const comment = () => onComment?.(multi ? undefined : { chip: rangeText, label: `cell ${rangeText} on "${name}"`, blockIds: [`${id}!${rangeText}`], text: null });

  // ---------- moving about

  const go = (p: Pos, extend = false) => { const to = clampPos(p); if (extend) setSel(A, to); else setSel(to); grid.current?.reveal(to); };
  const has = (c: number, r: number) => { const d = getCell(doc, id, c, r); return !!d && (d.v !== undefined || !!d.f); };
  /** Where Ctrl or ⌘ with an arrow lands: the end of the filled run, or the next filled cell, or the edge of the sheet. */
  function jump(from: Pos, dc: number, dr: number): Pos {
    const inside = (c: number, r: number) => c >= 0 && r >= 0 && c < m.nCols && r < m.nRows;
    let c = from.c + dc, r = from.r + dr;
    if (!inside(c, r)) return from;
    if (has(from.c, from.r) && has(c, r)) { while (inside(c + dc, r + dr) && has(c + dc, r + dr)) { c += dc; r += dr; } return { c, r }; }
    const e = extent(doc, id);
    while (inside(c, r) && !has(c, r)) {
      if ((dc > 0 && c >= e.cols) || (dr > 0 && r >= e.rows)) return { c: dc > 0 ? m.nCols - 1 : c, r: dr > 0 ? m.nRows - 1 : r };
      c += dc; r += dr;
    }
    return clampPos({ c, r });
  }
  /** A row the filter hides cannot be stood on: carry on the same way to the next row that shows. */
  const shown = (r: number, dir: number): number => {
    if (!hidden.has(r)) return r;
    for (const d of dir < 0 ? [-1, 1] : [1, -1]) { let k = r; while (k >= 0 && k < m.nRows && hidden.has(k)) k += d; if (k >= 0 && k < m.nRows) return k; }
    return r;
  };
  /** A step from a cell. A merged cell is left by its far edge, so an arrow never lands back inside the cell it started from. */
  const stepFrom = (from: Pos, dc: number, dr: number): Pos => {
    const g = merges.length ? mergeAt(merges, from.c, from.r) : undefined;
    const to = clampPos({ c: (dc > 0 ? (g ? g.c1 : from.c) : dc < 0 ? (g ? g.c0 : from.c) : from.c) + dc, r: (dr > 0 ? (g ? g.r1 : from.r) : dr < 0 ? (g ? g.r0 : from.r) : from.r) + dr });
    return { c: to.c, r: shown(to.r, dr) };
  };
  const move = (dc: number, dr: number, extend = false, far = false) => {
    const from = extend ? F : A, to = far ? jump(from, Math.sign(dc), Math.sign(dr)) : stepFrom(from, dc, dr);
    go({ c: to.c, r: shown(to.r, dr) }, extend);
  };
  const selectAll = () => setSel({ c: 0, r: 0 }, { c: m.nCols - 1, r: m.nRows - 1 });
  function jumpTo(text: string) {
    const bang = text.lastIndexOf('!'), sheet = bang > 0 ? findSheet(doc, text.slice(0, bang)) : id, r = parseRange(bang > 0 ? text.slice(bang + 1) : text);
    if (!sheet || !r) return;
    const a = { c: r.c0, r: r.r0 }, f = { c: Math.min(r.c1, MAX_COLS - 1), r: Math.min(r.r1, MAX_ROWS - 1) };
    setSel(a, f, sheet);
    if (sheet !== id) setActive(sheet); else grid.current?.reveal(clampPos(a));
  }

  // ---------- typing in a cell

  function begin(first: string | null, source: 'cell' | 'bar' = 'cell') {
    const d = getCell(doc, id, A.c, A.r), raw = d?.f ?? editText(d?.v, d?.s?.format);
    pick.current = null;
    setEd({ sheet: id, at: A, text: first ?? raw, from: raw, quick: first !== null, source });
    grid.current?.reveal(A);
  }
  /** Store what was typed. `step` then moves on, as Enter and Tab do; without it the selection stays where the person put it. */
  function commit(step?: [number, number]) {
    const e = ed.current;
    if (!e) return;
    const typing = document.activeElement === cellInput.current || document.activeElement === barInput.current;
    setEd(null);
    pick.current = null;
    if (e.text !== e.from && sheetIds(doc).includes(e.sheet)) {
      // A bare number typed into a percent cell means that many percent, not that many hundred percent.
      const percent = getCell(doc, e.sheet, e.at.c, e.at.r)?.s?.format?.kind === 'percent' && /^\s*-?\d+(\.\d+)?\s*$/.test(e.text);
      hand(() => writeInput(doc, e.sheet, e.at.c, e.at.r, percent ? `${e.text.trim()}%` : e.text));
    }
    if (step) { const to = e.sheet === id ? stepFrom(e.at, step[0], step[1]) : clampPos({ c: e.at.c + step[0], r: e.at.r + step[1] }); setSel(to, to, e.sheet); grid.current?.reveal(to); }
    if (step || typing) focus();
  }
  const cancel = () => { setEd(null); pick.current = null; focus(); };
  const editChange = (text: string) => { const e = ed.current; if (!e) return; pick.current = null; setEd({ ...e, text }); };
  function editKey(e: KeyboardEvent<HTMLInputElement>) {
    const now = ed.current;
    e.stopPropagation();
    if (!now || e.nativeEvent.isComposing) return;
    const arrow = ({ ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] } as Record<string, [number, number]>)[e.key];
    if (e.key === 'Enter') { e.preventDefault(); commit([0, e.shiftKey ? -1 : 1]); }
    else if (e.key === 'Tab') { e.preventDefault(); commit([e.shiftKey ? -1 : 1, 0]); }
    else if (e.key === 'Escape') { e.preventDefault(); cancel(); }
    // After typing straight over a cell, the arrows finish it and move on. After F2 or a double-click they move the caret.
    else if (arrow && now.quick && now.source === 'cell' && !now.text.startsWith('=')) { e.preventDefault(); commit(arrow); }
  }
  function editBlur(e: FocusEvent<HTMLInputElement>) {
    const to = e.relatedTarget, now = ed.current;
    // Going from the cell to the formula bar or back carries on with the same edit.
    if (now && to && (to === cellInput.current || to === barInput.current)) { setEd({ ...now, source: to === barInput.current ? 'bar' : 'cell', quick: false }); return; }
    commit();
  }
  /** While a formula is being typed, a click on a cell writes that cell's address into it; a drag writes the range. */
  function pickRef(p: Pos, drag: boolean): boolean {
    const e = ed.current;
    if (!e || !e.text.startsWith('=') || e.sheet !== id) return false;
    if (drag) {
      const k = pick.current;
      if (!k) return false;
      const ref = rangeName(merges.length ? growToMerges(merges, rectOf(k.from, p)) : rectOf(k.from, p));
      setEd({ ...e, text: e.text.slice(0, k.start) + ref + e.text.slice(k.end), quick: false });
      k.end = k.start + ref.length; caret.current = k.end;
      return true;
    }
    const input = e.source === 'bar' ? barInput.current : cellInput.current;
    let start = input?.selectionStart ?? e.text.length;
    const end = input?.selectionEnd ?? start;
    if (pick.current && pick.current.end === start && start === end) start = pick.current.start; // a second click swaps the address just placed
    const before = e.text.slice(0, start).trimEnd().slice(-1);
    if (!before || !'=+-*/^&(,<>:;'.includes(before)) return false; // nowhere for an address to go: the click ends the edit instead
    const g = merges.length ? mergeAt(merges, p.c, p.r) : undefined, ref = g ? cellKey(g.c0, g.r0) : cellKey(p.c, p.r); // a merged cell is named by its top-left corner
    pick.current = { start, end: start + ref.length, from: p };
    caret.current = start + ref.length;
    setEd({ ...e, text: e.text.slice(0, start) + ref + e.text.slice(end), quick: false });
    return true;
  }
  useLayoutEffect(() => {
    if (caret.current === null || !edit) return;
    const input = edit.source === 'bar' ? barInput.current : cellInput.current;
    input?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [edit]);

  // ---------- changing cells

  /** The cells a formatting command applies to. A whole column stops at the filled rows, or at row 100 on an emptier sheet. */
  const target = (): Rect => bounded(doc, id, { ...rect, r1: wholeCols ? Infinity : rect.r1, c1: wholeRows ? Infinity : rect.c1 }, 100, 26);
  /** The selection cut down to the part of the sheet that holds anything. */
  const used = (): Rect => { const e = extent(doc, id, true); return { c0: rect.c0, r0: rect.r0, c1: Math.max(rect.c0, Math.min(rect.c1, e.cols - 1)), r1: Math.max(rect.r0, Math.min(rect.r1, e.rows - 1)) }; };
  /** A block cut into the stretches of rows that show. With a filter on, a change to the selection leaves the hidden rows alone. */
  const runs = (r: Rect): Rect[] => {
    if (!hidden.size) return [r];
    const out: Rect[] = [], last = Math.min(r.r1, m.nRows - 1);
    let from = -1;
    for (let k = r.r0; k <= last; k++) { if (!hidden.has(k)) { if (from < 0) from = k; } else if (from >= 0) { out.push({ ...r, r0: from, r1: k - 1 }); from = -1; } }
    if (from >= 0) out.push({ ...r, r0: from, r1: r.r1 });
    return out;
  };
  const style = (patch: StylePatch) => hand(() => {
    const to = target();
    for (const part of runs(to)) styleRange(doc, id, part, patch);
    // Bigger or wrapped text needs taller rows, and nobody wants to drag each one.
    if (patch.wrap || (typeof patch.size === 'number' && patch.size > 11)) { const c = calcFor(doc); for (let r = to.r0; r <= to.r1; r++) { const h = fitHeight(doc, id, r, c); if (h > m.h(r)) setSize(doc, id, 'row', r, h); } }
  });
  const toggle = (k: 'bold' | 'italic' | 'underline' | 'strike' | 'wrap') => style({ [k]: !st[k] });
  const clear = (what: 'contents' | 'formats' | 'all') => hand(() => { for (const part of runs(rect)) clearRange(doc, id, part, what); });
  const border = (mode: BorderMode) => hand(() => { for (const part of runs(target())) borderRange(doc, id, part, mode); });

  // Merged cells, frozen rows and columns, and the filter: each is one stored fact about the sheet, set here exactly as the agent's tools set it.
  const table = filter ? filterArea(doc, id, filter) : null;
  const mergeable = multi && !wholeCols && !wholeRows, mergedHere = merges.some(g => touches(g, rect));
  function merge() {
    if (table && touches(table, rect)) { tell('Cells inside a filtered table cannot be merged. Remove the filter first.'); return; }
    hand(() => { mergeCells(doc, id, rect); });
    setSel({ c: rect.c0, r: rect.r0 }, { c: rect.c1, r: rect.r1 });
  }
  const unmerge = () => hand(() => { unmergeCells(doc, id, rect); });
  const freezeTo = (rows: number, cols: number) => hand(() => { setFreeze(doc, id, rows, cols); });
  function toggleFilter() {
    setFp(null);
    if (filter) { hand(() => setFilter(doc, id, null)); return; }
    const range = multi ? used() : regionAround(doc, id, A);
    if (range.r1 <= range.r0) { tell('A filter needs a header row with rows under it. Select the table, or a cell inside it, first.'); return; }
    const stuck = merges.find(g => touches(g, range));
    if (stuck) { tell(`Split the merged cell ${rangeName(stuck)} before filtering this table.`); return; }
    hand(() => setFilter(doc, id, { range, cols: [] }));
  }
  const clearFilter = () => { if (filter) hand(() => setFilter(doc, id, { range: filter.range, cols: [] })); };
  function setFormat(kind: NumFmt['kind'], symbol = '$') {
    style({ format: kind === 'general' ? null : kind === 'number' ? { kind, decimals: 2, thousands: true } : kind === 'currency' ? { kind, decimals: 2, symbol } : kind === 'percent' ? { kind, decimals: 0 } : kind === 'date' ? { kind, pattern: 'd mmm yyyy' } : { kind } });
  }
  function decimals(by: number) {
    const f = st.format, v = calc.value(id, A.c, A.r), cap = (n: number) => Math.max(0, Math.min(10, n));
    if (f && (f.kind === 'number' || f.kind === 'currency' || f.kind === 'percent')) style({ format: { ...f, decimals: cap((f.decimals ?? (f.kind === 'percent' ? 0 : 2)) + by) } });
    else if (!f || f.kind === 'general') style({ format: { kind: 'number', thousands: false, decimals: cap((typeof v === 'number' ? generalNumber(v).split('.')[1]?.replace(/e.*$/i, '').length ?? 0 : 0) + by) } });
  }
  /** Insert (n > 0) or delete (n < 0) whole rows or columns at the selection. */
  const lines = (axis: 'row' | 'col', n: number, after = false) => hand(() => {
    const first = axis === 'row' ? rect.r0 : rect.c0, last = axis === 'row' ? rect.r1 : rect.c1;
    shiftLines(doc, id, axis, n > 0 && after ? last + 1 : first, n);
  });
  function resize(axis: 'col' | 'row', index: number, px: number | 'fit') {
    // Dragging the edge of one of several selected columns sizes them all, as people expect.
    const span = axis === 'col' ? (wholeCols && index >= rect.c0 && index <= rect.c1 ? [rect.c0, rect.c1] : [index, index]) : (wholeRows && index >= rect.r0 && index <= rect.r1 ? [rect.r0, rect.r1] : [index, index]);
    hand(() => { for (let i = span[0]!; i <= span[1]!; i++) setSize(doc, id, axis, i, px === 'fit' ? (axis === 'col' ? fitCol(i) : fitHeight(doc, id, i, calc)) : px); });
  }
  function resizePreview(axis: 'col' | 'row', index: number, px: number | null) {
    if (px === null) { setPreview(null); return; }
    const span = axis === 'col' ? (wholeCols && index >= rect.c0 && index <= rect.c1 ? [rect.c0, rect.c1] : [index, index]) : (wholeRows && index >= rect.r0 && index <= rect.r1 ? [rect.r0, rect.r1] : [index, index]);
    setPreview({ axis, from: span[0]!, to: span[1]!, px });
  }
  /** The width that shows everything in a column, measured with the real fonts. */
  function fitCol(c: number): number {
    let w = 0;
    eachCell(doc, id, { c0: c, c1: c, r0: 0, r1: MAX_ROWS }, (d, _, r) => {
      const text = display(calc.value(id, c, r), d.s?.format);
      if (text) w = Math.max(w, d.s?.wrap ? Math.min(measure(text, fontOf(d.s)), 260) : measure(text, fontOf(d.s)));
    });
    return w ? Math.ceil(w) + 18 : 100;
  }
  const fitSelected = () => hand(() => { const to = target(); for (let c = to.c0; c <= to.c1; c++) setSize(doc, id, 'col', c, fitCol(c)); });
  /** Sort by the active cell's column, or by `by`, a column of the filtered table. Inside the filtered table it is that table that is sorted, under its header. */
  function sort(desc: boolean, by?: number) {
    const inTable = table && (by !== undefined || (A.c >= table.c0 && A.c <= table.c1 && A.r >= table.r0 && A.r <= table.r1));
    const range = inTable ? table : !multi || wholeCols ? regionAround(doc, id, wholeCols ? { c: A.c, r: Math.max(0, Math.min(extent(doc, id).rows - 1, A.r)) } : A) : used();
    const body = inTable || looksLikeHeader(doc, id, range, calc) ? { ...range, r0: range.r0 + 1 } : range;
    if (body.r1 <= body.r0) return;
    // Rows cannot change places through a cell that spans several of them, so sorting waits until it is split.
    const stuck = merges.find(g => touches(g, body));
    if (stuck) { tell(`Split the merged cell ${rangeName(stuck)} before sorting these rows.`); return; }
    hand(() => sortRange(doc, id, body, [{ c: Math.max(body.c0, Math.min(body.c1, by ?? A.c)), desc }], calc));
  }
  /** Copy `src` over `area`, which lies along one side of it. Numbers that step evenly carry the step on: 1, 2 becomes 3, 4, 5. */
  function fillFrom(src: Rect, area: Rect, along: 'row' | 'col', forward: boolean) {
    pasteBlock(doc, id, area, copyBlock(doc, id, src));
    const len = along === 'row' ? src.r1 - src.r0 + 1 : src.c1 - src.c0 + 1;
    if (len < 2 || !forward) return;
    for (let i = along === 'row' ? src.c0 : src.r0; i <= (along === 'row' ? src.c1 : src.r1); i++) {
      const at = (k: number): Pos => (along === 'row' ? { c: i, r: src.r0 + k } : { c: src.c0 + k, r: i });
      const vals: number[] = [];
      for (let k = 0; k < len; k++) { const d = getCell(doc, id, at(k).c, at(k).r); if (!d || d.f || typeof d.v !== 'number') break; vals.push(d.v); }
      if (vals.length < len) continue;
      const step = vals[1]! - vals[0]!;
      if (!vals.every((v, k) => k === 0 || Math.abs(v - vals[k - 1]! - step) < 1e-9)) continue;
      const count = along === 'row' ? area.r1 - area.r0 + 1 : area.c1 - area.c0 + 1;
      for (let k = 0; k < count; k++) { const p = at(len + k), d = getCell(doc, id, p.c, p.r); putCell(doc, id, p.c, p.r, { ...d, f: undefined, v: roundTo(vals[len - 1]! + step * (k + 1), 10) }); }
    }
  }
  function fillTo(to: Rect) {
    hand(() => {
      if (to.r1 > rect.r1) fillFrom(rect, { ...rect, r0: rect.r1 + 1, r1: to.r1 }, 'row', true);
      else if (to.r0 < rect.r0) fillFrom(rect, { ...rect, r0: to.r0, r1: rect.r0 - 1 }, 'row', false);
      else if (to.c1 > rect.c1) fillFrom(rect, { ...rect, c0: rect.c1 + 1, c1: to.c1 }, 'col', true);
      else if (to.c0 < rect.c0) fillFrom(rect, { ...rect, c0: to.c0, c1: rect.c0 - 1 }, 'col', false);
    });
    setSel({ c: to.c0, r: to.r0 }, { c: to.c1, r: to.r1 });
  }
  /** Ctrl+D and Ctrl+R: copy the first row or column of the selection over the rest, or the cell before a single line into it. */
  function fill(along: 'row' | 'col') {
    const u = wholeCols || wholeRows ? used() : rect, row = along === 'row';
    hand(() => {
      if (row ? u.r1 > u.r0 : u.c1 > u.c0) pasteBlock(doc, id, row ? { ...u, r0: u.r0 + 1 } : { ...u, c0: u.c0 + 1 }, copyBlock(doc, id, row ? { ...u, r1: u.r0 } : { ...u, c1: u.c0 }));
      else if (row ? u.r0 > 0 : u.c0 > 0) pasteBlock(doc, id, u, copyBlock(doc, id, row ? { ...u, r0: u.r0 - 1, r1: u.r0 - 1 } : { ...u, c0: u.c0 - 1, c1: u.c0 - 1 }));
    });
  }

  // ---------- clipboard and files

  function copyText(cut: boolean): string {
    const r = used(), block = copyBlock(doc, id, r);
    const lines = block.cells.map((row, i) => row.map((d, j) => (d ? display(calc.value(id, r.c0 + j, r.r0 + i), d.s?.format) : '')));
    // Rows a filter hides are left out of a copy, as in any spreadsheet. What is pasted then is the rows that were on screen, as values.
    const partly = !cut && lines.some((_, i) => hidden.has(r.r0 + i));
    const text = toTsv(partly ? lines.filter((_, i) => !hidden.has(r.r0 + i)) : lines);
    CLIP = partly ? null : { text, block, doc, sheet: id, rect: r, cut };
    setCopied({ sheet: id, rect: r, ver });
    return text;
  }
  function paste(raw: string) {
    const text = raw.replace(/\r\n?/g, '\n'), clip = CLIP && CLIP.doc === doc && CLIP.text === text ? CLIP : null;
    const rows = clip ? [] : fromTsv(text);
    const h = clip ? clip.block.cells.length : rows.length, w = clip ? clip.block.cells[0]?.length ?? 0 : Math.max(0, ...rows.map(r => r.length));
    if (!h || !w) return;
    // A bigger selection is filled with repeats of what was copied, when it fits a whole number of times.
    // One merged cell is one place to paste into, not a block to fill with repeats.
    const solo = !!own && !multi;
    const th = !solo && !wholeCols && nRows > h && nRows % h === 0 ? nRows : h, tw = !solo && !wholeRows && nCols > w && nCols % w === 0 ? nCols : w;
    const to: Rect = { c0: rect.c0, r0: rect.r0, c1: Math.min(rect.c0 + tw, MAX_COLS) - 1, r1: Math.min(rect.r0 + th, MAX_ROWS) - 1 };
    hand(() => {
      if (!clip) {
        // A single value goes into a merged cell as it is. Anything bigger splits the merged cells it lands on, as a paste does in any spreadsheet.
        if (!(solo && h === 1 && w === 1)) unmergeCells(doc, id, to);
        for (let r = to.r0; r <= to.r1; r++) for (let c = to.c0; c <= to.c1; c++) writeInput(doc, id, c, r, rows[(r - to.r0) % h]![(c - to.c0) % w] ?? '');
        return;
      }
      // Cut cells move as they are, still pointing at the same cells, and take their merged cells with them. Copied formulas shift to suit their new place.
      const b = clip.block, dc = to.c0 - b.from.c, dr = to.r0 - b.from.r;
      if (clip.cut && sheetIds(doc).includes(clip.sheet)) unmergeCells(doc, clip.sheet, clip.rect);
      pasteBlock(doc, id, to, clip.cut ? { cells: b.cells, from: { c: to.c0, r: to.r0 }, merges: b.merges?.map(g => ({ c0: g.c0 + dc, c1: g.c1 + dc, r0: g.r0 + dr, r1: g.r1 + dr })) } : b);
      if (clip.cut && sheetIds(doc).includes(clip.sheet)) {
        const s = clip.rect;
        for (let r = s.r0; r <= s.r1; r++) for (let c = s.c0; c <= s.c1; c++) if (clip.sheet !== id || c < to.c0 || c > to.c1 || r < to.r0 || r > to.r1) putCell(doc, clip.sheet, c, r, null);
        CLIP = null;
      }
    });
    setCopied(null);
    setSel({ c: to.c0, r: to.r0 }, { c: to.c1, r: to.r1 });
  }
  const acts = useRef({ copyText, paste });
  acts.current = { copyText, paste };
  useEffect(() => {
    // Copy and paste act on the cells only while the grid has the keyboard, never while typing in a box.
    const mine = () => !!grid.current?.focused();
    const onCopy = (e: ClipboardEvent) => { if (!mine() || !e.clipboardData) return; e.preventDefault(); e.clipboardData.setData('text/plain', acts.current.copyText(e.type === 'cut')); };
    const onPaste = (e: ClipboardEvent) => { if (!mine() || !e.clipboardData) return; e.preventDefault(); acts.current.paste(e.clipboardData.getData('text/plain')); };
    document.addEventListener('copy', onCopy); document.addEventListener('cut', onCopy); document.addEventListener('paste', onPaste);
    return () => { document.removeEventListener('copy', onCopy); document.removeEventListener('cut', onCopy); document.removeEventListener('paste', onPaste); };
  }, []);
  // From a menu there is no key press for the browser to act on, so the text is handed to the clipboard directly.
  const menuCopy = (cut: boolean) => { focus(); const text = copyText(cut); if (navigator.clipboard) void navigator.clipboard.writeText(text).catch(() => { /* not allowed here: Ctrl+C still works */ }); else document.execCommand(cut ? 'cut' : 'copy'); };
  const menuPaste = () => { focus(); void navigator.clipboard?.readText().then(t => acts.current.paste(t)).catch(() => { /* the browser said no: Ctrl+V still works */ }); };
  function downloadCsv() {
    const e = extent(doc, id), rows: string[][] = [];
    for (let r = 0; r < e.rows; r++) { const row: string[] = []; for (let c = 0; c < e.cols; c++) row.push(display(calc.value(id, c, r), getCell(doc, id, c, r)?.s?.format)); rows.push(row); }
    // The mark at the start tells Excel the file is UTF-8, so £ and é arrive intact.
    download(`${fileName()}${ids.length > 1 ? ` - ${name}` : ''}.csv`, `﻿${toCsv(rows)}`, 'text/csv;charset=utf-8');
  }

  // ---------- keys

  function keyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (ed.current) return;
    const mod = e.metaKey || e.ctrlKey, k = e.key, done = () => e.preventDefault();
    const arrow = ({ ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] } as Record<string, [number, number]>)[k];
    if (arrow) { done(); move(arrow[0], arrow[1], e.shiftKey, mod); return; }
    if (mod && !e.altKey) {
      switch (k.toLowerCase()) {
        case 'z': done(); if (e.shiftKey) undo?.redo(); else undo?.undo(); return;
        case 'y': done(); undo?.redo(); return;
        case 'b': done(); toggle('bold'); return;
        case 'i': done(); toggle('italic'); return;
        case 'u': done(); toggle('underline'); return;
        case 'a': done(); selectAll(); return;
        case 'd': done(); fill('row'); return;
        case 'r': if (!e.shiftKey) { done(); fill('col'); } return;
        case 'home': done(); go({ c: 0, r: 0 }, e.shiftKey); return;
        case 'end': { done(); const x = extent(doc, id); go({ c: Math.max(0, x.cols - 1), r: Math.max(0, x.rows - 1) }, e.shiftKey); return; }
        default: return; // copy, paste and the browser's own shortcuts
      }
    }
    if (mod || e.altKey) return;
    switch (k) {
      case 'Enter': done(); if (e.shiftKey) move(0, -1); else begin(null); return;
      case 'F2': done(); begin(null); return;
      case 'Tab': done(); move(e.shiftKey ? -1 : 1, 0); return;
      case 'Delete': case 'Backspace': done(); clear('contents'); return;
      case 'Home': done(); go({ c: 0, r: (e.shiftKey ? F : A).r }, e.shiftKey); return;
      case 'PageDown': done(); move(0, grid.current?.pageRows() ?? 20, e.shiftKey); return;
      case 'PageUp': done(); move(0, -(grid.current?.pageRows() ?? 20), e.shiftKey); return;
      case 'Escape': setCopied(null); setCtx(null); setFp(null); setNotice(null); return;
    }
    if (k.length === 1) { done(); begin(k); } // any letter, digit or sign starts typing over the cell
  }

  const on: GridOn = {
    select: p => { setSel(p); setCtx(null); },
    extend: p => setSel(A, p),
    selectLines: (axis, from, to) => (axis === 'col' ? setSel({ c: from, r: 0 }, { c: to, r: m.nRows - 1 }) : setSel({ c: 0, r: from }, { c: m.nCols - 1, r: to })),
    selectAll, keyDown,
    open: p => { const g = merges.length ? mergeAt(merges, p.c, p.r) : undefined; if ((g ? g.c0 : p.c) === A.c && (g ? g.r0 : p.r) === A.r && !ed.current) begin(null); },
    filter: (c, at) => { if (ed.current) commit(); setCtx(null); setFp(now => (now?.c === c ? null : { c, ...at })); },
    note: note => onNote?.(note),
    pick: pickRef, resize, resizePreview, fill: fillTo,
    menu: (x, y, p, zone) => {
      // A right-click outside the selection moves the selection there first, so the menu acts on what was clicked.
      const inside = p.c >= rect.c0 && p.c <= rect.c1 && p.r >= rect.r0 && p.r <= rect.r1;
      if (!inside) { if (zone === 'col') setSel({ c: p.c, r: 0 }, { c: p.c, r: m.nRows - 1 }); else if (zone === 'row') setSel({ c: 0, r: p.r }, { c: m.nCols - 1, r: p.r }); else setSel(p); }
      focus();
      setCtx({ x, y, zone });
    },
    editChange, editKey, editBlur,
  };

  // ---------- menus

  const rowsWord = nRows === 1 ? 'row' : `${nRows} rows`, colsWord = nCols === 1 ? 'column' : `${nCols} columns`;
  const rowItems: MenuItem[] = [
    { label: `Insert ${rowsWord} above`, disabled: wholeCols, run: () => lines('row', nRows) },
    { label: `Insert ${rowsWord} below`, disabled: wholeCols, run: () => lines('row', nRows, true) },
  ];
  const colItems: MenuItem[] = [
    { label: `Insert ${colsWord} left`, disabled: wholeRows, run: () => lines('col', nCols) },
    { label: `Insert ${colsWord} right`, disabled: wholeRows, run: () => lines('col', nCols, true) },
  ];
  const deleteItems: MenuItem[] = [
    { label: `Delete ${rowsWord}`, disabled: wholeCols, run: () => lines('row', -nRows) },
    { label: `Delete ${colsWord}`, disabled: wholeRows, run: () => lines('col', -nCols) },
  ];
  const clipItems: MenuItem[] = [
    { label: 'Cut', hint: key('X'), run: () => menuCopy(true) },
    { label: 'Copy', hint: key('C'), run: () => menuCopy(false) },
    { label: 'Paste', hint: key('V'), run: menuPaste },
  ];
  const sortItems: MenuItem[] = [
    { label: `Sort A to Z by column ${colName(A.c)}`, icon: 'sh-az', run: () => sort(false) },
    { label: `Sort Z to A by column ${colName(A.c)}`, icon: 'sh-za', run: () => sort(true) },
  ];
  // The Excel file is made on the server, from the workbook as everyone has it: every sheet, with formulas and formatting.
  const downloadXlsx = async () => {
    try {
      const res = await fetch(`/api/tabs/${tabId}/export/xlsx`);
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `The Excel file could not be made (the server answered ${res.status}).`);
      const url = URL.createObjectURL(await res.blob()), a = document.createElement('a');
      a.href = url; a.download = `${fileName()}.xlsx`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { tell(e instanceof Error ? e.message : 'The Excel file could not be made.'); }
  };
  const fileMenu: MenuItem[] = [
    { label: 'Download as Excel (.xlsx)', icon: 'sh-dl', run: () => { void downloadXlsx(); } },
    { label: ids.length > 1 ? 'Download this sheet as CSV' : 'Download as CSV', icon: 'sh-dl', run: downloadCsv },
  ];
  const editMenu: MenuItem[] = [
    { label: 'Undo', hint: key('Z'), icon: 'undo', disabled: !undo?.undoStack.length, run: () => undo?.undo() },
    { label: 'Redo', hint: key('Z', true), icon: 'redo', disabled: !undo?.redoStack.length, run: () => undo?.redo() },
    sep, ...clipItems, sep,
    { label: 'Fill down', hint: key('D'), run: () => fill('row') },
    { label: 'Fill right', hint: key('R'), run: () => fill('col') },
    sep,
    { label: 'Clear contents', hint: 'Del', run: () => clear('contents') },
    { label: 'Clear formatting', run: () => clear('formats') },
    { label: 'Clear everything', run: () => clear('all') },
    sep, ...deleteItems, sep,
    { label: 'Select all', hint: key('A'), run: selectAll },
  ];
  const charts = useCharts({ doc, id, calc, m, tinted, range: multi ? rangeText : null, active: A, hand, focus, reveal: cells => grid.current?.revealRect(cells) });
  const insertMenu: MenuItem[] = [...rowItems, ...colItems, sep, charts.menuItem, { label: 'New sheet', icon: 'plus', run: () => newSheet() }];
  const formatMenu: MenuItem[] = [
    { label: 'Bold', hint: key('B'), on: !!st.bold, run: () => toggle('bold') },
    { label: 'Italic', hint: key('I'), on: !!st.italic, run: () => toggle('italic') },
    { label: 'Underline', hint: key('U'), on: !!st.underline, run: () => toggle('underline') },
    { label: 'Strikethrough', on: !!st.strike, run: () => toggle('strike') },
    sep,
    ...FORMATS.map(([kind, label]): MenuItem => ({ label, on: (st.format?.kind ?? 'general') === kind, run: () => setFormat(kind) })),
    sep,
    ...['€', '£', '₹', '¥'].map((s): MenuItem => ({ label: `Currency in ${s}`, on: st.format?.kind === 'currency' && st.format.symbol === s, run: () => setFormat('currency', s) })),
    sep,
    ...DATE_PATTERNS.slice(0, 5).map((p): MenuItem => ({ label: `Date as ${p}`, on: st.format?.kind === 'date' && st.format.pattern === p, run: () => style({ format: { kind: 'date', pattern: p } }) })),
    sep,
    { label: 'Align to top', icon: 'sh-top', on: st.valign === 'top', run: () => style({ valign: 'top' }) },
    { label: 'Align to middle', icon: 'sh-mid', on: !st.valign, run: () => style({ valign: null }) },
    { label: 'Align to bottom', icon: 'sh-bot', on: st.valign === 'bottom', run: () => style({ valign: 'bottom' }) },
    { label: 'Wrap text', on: !!st.wrap, run: () => toggle('wrap') },
    sep,
    { label: 'Merge cells', icon: 'sh-merge', disabled: !mergeable, run: merge },
    { label: 'Unmerge cells', disabled: !mergedHere, run: unmerge },
    sep,
    { label: 'Conditional formatting', icon: 'sh-rules', on: rulesOpen, run: () => setRulesOpen(o => !o) },
    sep,
    { label: 'Clear formatting', icon: 'clear', run: () => clear('formats') },
  ];
  const filterItem: MenuItem = { label: filter ? 'Remove filter' : 'Create a filter', icon: 'sh-filter', run: toggleFilter };
  const dataMenu: MenuItem[] = [...sortItems, sep, filterItem, { label: 'Clear filter, show all rows', disabled: !filter?.cols.length, run: clearFilter }, sep, { label: 'Fit column width to content', icon: 'sh-fit', run: fitSelected }];
  // Freezing counts whole rows and columns from the top-left corner. "Up to" includes the row or column the active cell is in.
  const upRow = (own ? own.r1 : A.r) + 1, upCol = (own ? own.c1 : A.c) + 1;
  const viewMenu: MenuItem[] = [
    { label: 'Freeze 1 row', icon: 'sh-freeze', on: fz.rows === 1, run: () => freezeTo(1, fz.cols) },
    { label: 'Freeze 1 column', on: fz.cols === 1, run: () => freezeTo(fz.rows, 1) },
    sep,
    { label: `Freeze up to row ${upRow}`, disabled: upRow > FREEZE_MAX_ROWS, run: () => freezeTo(upRow, fz.cols) },
    { label: `Freeze up to column ${colName(upCol - 1)}`, disabled: upCol > FREEZE_MAX_COLS, run: () => freezeTo(fz.rows, upCol) },
    { label: `Freeze rows and columns up to ${cellKey(upCol - 1, upRow - 1)}`, disabled: upRow > FREEZE_MAX_ROWS || upCol > FREEZE_MAX_COLS, run: () => freezeTo(upRow, upCol) },
    sep,
    { label: 'Unfreeze', disabled: !fz.rows && !fz.cols, run: () => freezeTo(0, 0) },
  ];
  const ctxItems: MenuItem[] = ctx ? [...clipItems, sep, ...(ctx.zone === 'col' ? [] : rowItems), ...(ctx.zone === 'row' ? [] : colItems), ...(ctx.zone === 'col' ? deleteItems.slice(1) : ctx.zone === 'row' ? deleteItems.slice(0, 1) : deleteItems), sep,
    { label: 'Clear contents', run: () => clear('contents') }, ...(ctx.zone === 'row' ? [] : [sep, ...sortItems, { label: 'Fit column width to content', icon: 'sh-fit', run: fitSelected }]),
    ...(ctx.zone === 'cell' ? [sep, mergedHere ? { label: 'Unmerge cells', icon: 'sh-merge', run: unmerge } : { label: 'Merge cells', icon: 'sh-merge', disabled: !mergeable, run: merge }, filterItem] : []),
    ...(onComment ? [sep, { label: multi ? 'Comment on these cells' : 'Comment on this cell', icon: 'comment', run: comment }] : [])] : [];

  // ---------- sheets

  const newSheet = () => { let made = ''; hand(() => { made = addSheet(doc); }); if (made) setActive(made); };
  const switchTo = (s: string) => { if (ed.current) commit(); setActive(s); };
  const finishRename = (keep: boolean) => { const r = naming.current; if (!r) return; setRenaming(null); if (keep && r.text.trim() && r.text.trim() !== sheetName(doc, r.id)) hand(() => { renameSheet(doc, r.id, r.text); }); focus(); };
  const at = ids.indexOf(id);
  const first = useRef(true);
  // A new sheet tab should take the keyboard straight away. Not on first load, where the instruction box may want it.
  useEffect(() => { if (first.current) { first.current = false; return; } grid.current?.focus(); }, [id]);

  // ---------- the quick sum

  const stats = useMemo(() => {
    if (!multi) return null;
    let n = 0, nums = 0, sum = 0;
    // Rows the filter hides are left out, so the figures are for what can be seen.
    eachCell(doc, id, rect, (_, c, r) => { if (hidden.has(r)) return; const v = calc.value(id, c, r); if (v === null || v === '') return; n++; if (typeof v === 'number') { nums++; sum += v; } });
    return n ? { n, nums, sum } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calc, id, hidden, multi, rect.c0, rect.c1, rect.r0, rect.r1]);
  const tableRows = table ? table.r1 - table.r0 : 0;
  const likeCell = st.format && st.format.kind !== 'date' && st.format.kind !== 'text' ? st.format : undefined;
  const figure = (x: number) => (likeCell ? display(x, likeCell) : roundTo(x, 4).toLocaleString('en-US', { maximumFractionDigits: 4 }));

  const raw = cur?.f ?? editText(cur?.v, cur?.s?.format);
  const kind = st.format?.kind ?? 'general';
  const copiedHere = copied && copied.sheet === id && copied.ver === ver ? copied.rect : null;

  return (
    <div className="work">
      {menus && createPortal(<><Menu label="File" items={fileMenu} /><Menu label="Edit" items={editMenu} /><Menu label="View" items={viewMenu} width={272} /><Menu label="Insert" items={insertMenu} /><Menu label="Format" items={formatMenu} width={248} /><Menu label="Data" items={dataMenu} width={264} /></>, menus)}
      <div className="toolrow">
        <div className="tools" role="toolbar" aria-label="Formatting">
          <B n="undo" label={`Undo (${key('Z')})`} disabled={!undo?.undoStack.length} run={() => undo?.undo()} />
          <B n="redo" label={`Redo (${key('Z', true)})`} disabled={!undo?.redoStack.length} run={() => undo?.redo()} />
          <span className="sep" />
          <FontPick value={st.font ?? ''} onPick={css => { style({ font: css }); focus(); }} />
          <SizePick id="sh-size" auto="10" value={st.size ? String(st.size) : ''} onPick={n => { style({ size: n === 10 ? null : n }); focus(); }} />
          <span className="sep" />
          <B n="bold" label={`Bold (${key('B')})`} on={!!st.bold} run={() => toggle('bold')} />
          <B n="italic" label={`Italic (${key('I')})`} on={!!st.italic} run={() => toggle('italic')} />
          <B n="underline" label={`Underline (${key('U')})`} on={!!st.underline} run={() => toggle('underline')} />
          <B n="strike" label="Strikethrough" on={!!st.strike} run={() => toggle('strike')} />
          <ColourPick icon="color" label="Text colour" value={st.color ?? null} onPick={c => style({ color: c })} />
          <ColourPick icon="sh-fill" label="Fill colour" value={st.fill ?? null} colours={FILLS} none="No fill" onPick={c => style({ fill: c })} />
          <Pop icon="sh-border" label="Borders" width={188}>{close => <div className="col">{BORDERS.map(([mode, label]) => <button key={mode} type="button" className="mi" onMouseDown={hold} onClick={() => { border(mode); close(); }}>{label}</button>)}</div>}</Pop>
          <span className="sep" />
          <B n="alignl" label="Align left" on={st.align === 'left'} run={() => style({ align: st.align === 'left' ? null : 'left' })} />
          <B n="alignc" label="Align centre" on={st.align === 'center'} run={() => style({ align: st.align === 'center' ? null : 'center' })} />
          <B n="alignr" label="Align right" on={st.align === 'right'} run={() => style({ align: st.align === 'right' ? null : 'right' })} />
          <B n="sh-wrap" label="Wrap text" on={!!st.wrap} run={() => toggle('wrap')} />
          <B n="sh-merge" label={mergedHere ? 'Unmerge cells' : 'Merge cells'} on={mergedHere} disabled={!mergedHere && !mergeable} run={() => (mergedHere ? unmerge() : merge())} />
          <span className="sep" />
          <B text="$" label="Format as currency" on={kind === 'currency'} run={() => setFormat(kind === 'currency' ? 'general' : 'currency')} />
          <B text="%" label="Format as percent" on={kind === 'percent'} run={() => setFormat(kind === 'percent' ? 'general' : 'percent')} />
          <B text=".0" label="Fewer decimal places" run={() => decimals(-1)} />
          <B text=".00" label="More decimal places" run={() => decimals(1)} />
          <label className="vh" htmlFor="sh-format">Number format</label>
          <select id="sh-format" style={{ width: 104 }} value={kind} title="Number format" onChange={e => { setFormat(e.target.value as NumFmt['kind']); focus(); }}>
            {FORMATS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
          <span className="sep" />
          <B n="sh-az" label="Sort A to Z" run={() => sort(false)} />
          <B n="sh-za" label="Sort Z to A" run={() => sort(true)} />
          <B n="sh-filter" label={filter ? 'Remove filter' : 'Create a filter'} on={!!filter} run={toggleFilter} />
          <B n="sh-rules" label="Conditional formatting" on={rulesOpen} run={() => setRulesOpen(o => !o)} />
          <B n="sh-fit" label="Fit column width to content" run={fitSelected} />
          {charts.button}
          <B n="sh-dl" label="Download as CSV" run={downloadCsv} />
        </div>
      </div>
      <div className="sh-bar">
        <input className="sh-name" aria-label="Cell or range. Type one and press Enter to go there" spellCheck={false} autoComplete="off" value={nameDraft ?? (multi ? rangeText : cellKey(A.c, A.r))}
          onFocus={e => { setNameDraft(e.target.value); e.target.select(); }} onChange={e => setNameDraft(e.target.value)} onBlur={() => setNameDraft(null)}
          onKeyDown={e => { if (e.key === 'Enter') { jumpTo(e.currentTarget.value); setNameDraft(null); focus(); } else if (e.key === 'Escape') { setNameDraft(null); focus(); } }} />
        <span className="sh-fx" aria-hidden="true">fx</span>
        <input ref={barInput} className="sh-formula" aria-label={`Content of cell ${cellKey(A.c, A.r)}`} spellCheck={false} autoComplete="off" autoCapitalize="off" placeholder="Type a value, or = to start a formula"
          value={edit ? edit.text : raw} onFocus={() => { if (!ed.current) begin(null, 'bar'); }} onChange={e => editChange(e.target.value)} onKeyDown={editKey} onBlur={editBlur} />
      </div>
      <main className="main sh-main" ref={main} style={{ paddingBottom: dockH }}>
        <div className="sh-work">
          <Grid key={id} ref={grid} doc={doc} id={id} calc={calc} m={m} rect={rect} active={A} merges={merges} notes={noteMarks} tints={tints} copied={copiedHere} edit={edit} editInput={cellInput} on={on} layer={charts.layer} />
          {rulesOpen && <RulesPanel key={id} doc={doc} id={id} name={name} selection={rangeText} hand={hand} close={() => { setRulesOpen(false); focus(); }} />}
        </div>
        <div className="sh-foot">
          <button type="button" className="ib" aria-label="Add a sheet" title="Add a sheet" onClick={newSheet}><I n="plus" s={15} /></button>
          <div className="sh-tabs" role="tablist" aria-label="Sheets">
            {ids.map(s => renaming?.id === s
              ? <input key={s} className="sh-tabin" autoFocus aria-label="Sheet name" maxLength={60} value={renaming.text} onFocus={e => e.target.select()} onChange={e => setRenaming({ id: s, text: e.target.value })}
                  onBlur={() => finishRename(true)} onKeyDown={e => { if (e.key === 'Enter') finishRename(true); else if (e.key === 'Escape') finishRename(false); }} />
              : <button key={s} type="button" role="tab" aria-selected={s === id} className={`sh-tab${s === id ? ' on' : ''}`} title={s === id ? 'Double-click to rename' : undefined}
                  onMouseDown={hold} onClick={() => switchTo(s)} onDoubleClick={() => setRenaming({ id: s, text: sheetName(doc, s) })}>
                  <span>{sheetName(doc, s)}</span>{marks.some(t => t.sheet === s) && <i className="sh-dot" title="Changed by the agent" />}
                </button>)}
          </div>
          <Pop icon="more" label={`Options for the sheet ${name}`} width={196}>{close => (
            <div className="col">
              <button type="button" className="mi" onClick={() => { close(); setRenaming({ id, text: name }); }}>Rename</button>
              <button type="button" className="mi" onClick={() => { close(); let made = ''; hand(() => { made = copySheet(doc, id); }); if (made) setActive(made); }}>Duplicate</button>
              <button type="button" className="mi" disabled={at <= 0} onClick={() => { close(); hand(() => moveSheet(doc, id, at - 1)); }}>Move left</button>
              <button type="button" className="mi" disabled={at >= ids.length - 1} onClick={() => { close(); hand(() => moveSheet(doc, id, at + 1)); }}>Move right</button>
              <button type="button" className="mi" disabled={ids.length < 2} onClick={async () => { close(); if (await ask({ title: `Delete the sheet ${name}?`, body: 'Its cells, charts and filters are deleted with it. Formulas in other sheets that read it will show #REF!.', ok: 'Delete sheet', danger: true })) hand(() => deleteSheet(doc, id)); }}>Delete</button>
            </div>)}
          </Pop>
          {notice ? <div className="sh-stat sh-notice" role="status">{notice}</div> : (stats || hidden.size > 0) && <div className="sh-stat" role="status">
            {hidden.size > 0 && <span>Filter<b>{tableRows - hidden.size} of {tableRows} rows</b></span>}
            {stats && stats.nums > 0 && <span>Sum<b>{figure(stats.sum)}</b></span>}
            {stats && stats.nums > 1 && <span>Average<b>{figure(stats.sum / stats.nums)}</b></span>}
            {stats && <span>Count<b>{stats.n.toLocaleString('en-US')}</b></span>}
          </div>}
        </div>
        {ctx && <Floating at={ctx} items={ctxItems} close={() => setCtx(null)} />}
        {fp && filter && <FilterPanel key={fp.c} doc={doc} id={id} calc={calc} c={fp.c} at={fp} hand={hand} sort={desc => sort(desc, fp.c)} close={() => { setFp(null); focus(); }} />}
        {dock}
      </main>
    </div>
  );
}

/** The right-click menu: the shared menu look, opened where the mouse is. */
function Floating({ at, items, close }: { at: { x: number; y: number }; items: MenuItem[]; close(): void }) {
  const box = useRef<HTMLDivElement>(null), shut = useRef(close);
  shut.current = close;
  useEffect(() => {
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) shut.current(); };
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') shut.current(); };
    const gone = () => shut.current();
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc); addEventListener('resize', gone); addEventListener('blur', gone);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); removeEventListener('resize', gone); removeEventListener('blur', gone); };
  }, []);
  const width = 248, tall = items.reduce((h, it) => h + (it.sep ? 11 : 31), 22);
  return (
    <div ref={box} className="menu" role="menu" style={{ width, left: Math.max(8, Math.min(at.x, innerWidth - width - 8)), top: Math.max(8, Math.min(at.y, innerHeight - tall - 8)), maxHeight: innerHeight - 16 }}>
      <div className="col">{items.map((it, i) => it.sep ? <hr key={i} /> : (
        <button key={it.label} type="button" role="menuitem" className="mi row" disabled={it.disabled} onMouseDown={hold} onClick={() => { close(); it.run?.(); }}>
          <span className="ck">{it.icon ? <I n={it.icon} s={14} /> : null}</span><span className="grow">{it.label}</span>{it.hint && <kbd>{it.hint}</kbd>}
        </button>))}
      </div>
    </div>
  );
}

/** One row of the miniature as [cell, column, columns it runs across]. A merged cell is one entry; the row is padded to `n` columns. */
function across(row: SheetThumbData['rows'][number], n: number): [SheetThumbData['rows'][number][number] | undefined, number, number][] {
  const out: [SheetThumbData['rows'][number][number] | undefined, number, number][] = [];
  let c = 0;
  for (const d of row) { if (c >= n) break; const span = d && d.w ? Math.max(1, Math.min(d.w, n - c)) : 1; out.push([d, c, span]); c += span; }
  for (; c < n; c++) out.push([undefined, c, 1]);
  return out;
}

/** The miniature on a file card: the top-left corner of the first sheet, drawn to fill the card at any size. */
export function SheetThumb({ data }: { data: SheetThumbData | null }) {
  const rows = data?.rows.length ? data.rows : Array.from({ length: 8 }, () => [0, 0, 0, 0, 0] as 0[]);
  const widths = data?.w.length ? data.w : rows[0]!.map(() => 100);
  return (
    <div className="sh-thumb" aria-hidden="true" style={{ gridTemplateColumns: `5cqw ${widths.map(w => `minmax(0,${w}fr)`).join(' ')}`, gridTemplateRows: `repeat(${rows.length + 1},minmax(0,1fr))` }}>
      <i />{widths.map((_, c) => <i key={c}>{colName(c)}</i>)}
      {rows.map((row, r) => [
        <i key={`n${r}`}>{r + 1}</i>,
        ...across(row, widths.length).map(([d, c, span]) => (d
          ? <span key={`${c},${r}`} style={{ gridColumn: span > 1 ? `span ${span}` : undefined, background: d.bg, color: d.c, fontWeight: d.b ? 600 : undefined, justifyContent: d.a === 'r' ? 'flex-end' : d.a === 'c' ? 'center' : undefined }}>{d.t}</span>
          : <span key={`${c},${r}`} />)),
      ])}
    </div>
  );
}

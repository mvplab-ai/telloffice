// The grid itself: a scrolling window onto the sheet, with the selection, the agent's changes and the cell being
// typed in drawn over the cells. It turns mouse actions into plain events for the editor: select, extend, resize, fill.
import { useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode, type Ref, type RefObject } from 'react';
import type * as Y from 'yjs';
import { MAX_H, MAX_W, MIN_H, MIN_W, cellKey, getCell, mergeAt, type Calc, type Pos, type Rect } from '@telloffice/format-sheet/model';
import { Cells } from './Cells.tsx';
import { HEAD_H, HEAD_W, fontOf, held, measure, panes, strips, type Metrics, type Pane } from './parts.ts';

/** The cell being typed in. `from` is the text it started with; `quick` means it was started by typing over the cell. */
export interface Edit { sheet: string; at: Pos; text: string; from: string; quick: boolean; source: 'cell' | 'bar' }
export interface GridHandle { focus(): void; focused(): boolean; reveal(p: Pos): void; revealRect(r: Rect): void; pageRows(): number }
/** A comment on a block of cells of this sheet. */
export interface GridNote { id: string; rect: Rect; active: boolean }
export interface GridOn {
  select(p: Pos): void;
  extend(p: Pos): void;
  selectLines(axis: 'col' | 'row', from: number, to: number): void;
  selectAll(): void;
  keyDown(e: KeyboardEvent<HTMLDivElement>): void;
  /** Double-click on a cell. */
  open(p: Pos): void;
  /** A click while a formula is being typed. True when it was used to put a reference into the formula. */
  pick(p: Pos, drag: boolean): boolean;
  resize(axis: 'col' | 'row', index: number, px: number | 'fit'): void;
  /** Live size while a header edge is dragged. Null when the drag ends. */
  resizePreview?(axis: 'col' | 'row', index: number, px: number | null): void;
  /** The fill handle was dragged so that the selection now covers `to`. */
  fill(to: Rect): void;
  menu(x: number, y: number, p: Pos, zone: 'cell' | 'col' | 'row'): void;
  /** The dropdown button in a header cell of the filtered table was pressed. `at` is where the button is in the window. */
  filter(c: number, at: { left: number; bottom: number }): void;
  /** The mark of a comment was clicked. */
  note(id: string): void;
  editChange(text: string): void;
  editKey(e: KeyboardEvent<HTMLInputElement>): void;
  editBlur(e: FocusEvent<HTMLInputElement>): void;
}
interface Props {
  ref: Ref<GridHandle>;
  doc: Y.Doc; id: string; calc: Calc; m: Metrics;
  /** The selected block and, inside it, the cell that typing goes to. */
  rect: Rect; active: Pos;
  /** The merged cells of the sheet. */
  merges: Rect[];
  /** Comments to mark on this sheet. */
  notes: GridNote[];
  /** Blocks the agent changed in a run that is still open. */
  tints: Rect[];
  /** The block last copied or cut, shown with a dashed outline. */
  copied: Rect | null;
  edit: Edit | null; editInput: RefObject<HTMLInputElement | null>;
  on: GridOn;
  /** Things that sit on the sheet and scroll with it, such as charts. Given the window onto the sheet, in the sheet's own pixels. */
  /** Drawn over the cells, once for each part of the body. `x0`…`y1` is the stretch of the sheet that part owns. */
  layer?: (view: { sx: number; sy: number; w: number; h: number; x0: number; x1: number; y0: number; y1: number }) => ReactNode;
}
const same = (a: Rect, b: Rect) => a.c0 === b.c0 && a.c1 === b.c1 && a.r0 === b.r0 && a.r1 === b.r1;

export function Grid({ ref, doc, id, calc, m, rect, active, merges, notes, tints, copied, edit, editInput, on, layer }: Props) {
  // One element both scrolls and takes the keyboard, so a click on a cell always puts the focus where the keys are read.
  const scroller = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ sx: 0, sy: 0, w: 900, h: 520 });
  const [guide, setGuide] = useState<{ axis: 'col' | 'row'; at: number } | null>(null);
  const [fillTo, setFillTo] = useState<Rect | null>(null);
  // Mouse drags outlive the render they started in, so they read the newest values from here.
  const live = useRef({ m, on, rect });
  live.current = { m, on, rect };

  useLayoutEffect(() => {
    const el = scroller.current!;
    const read = () => setView(v => (v.sx === el.scrollLeft && v.sy === el.scrollTop && v.w === el.clientWidth && v.h === el.clientHeight ? v : { sx: el.scrollLeft, sy: el.scrollTop, w: el.clientWidth, h: el.clientHeight }));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    el.addEventListener('scroll', read, { passive: true });
    return () => { ro.disconnect(); el.removeEventListener('scroll', read); };
  }, []);

  useImperativeHandle(ref, () => ({
    focus: () => scroller.current?.focus({ preventScroll: true }),
    focused: () => document.activeElement === scroller.current,
    reveal(p) {
      const el = scroller.current, M = live.current.m;
      if (!el) return;
      const bw = el.clientWidth - HEAD_W, bh = el.clientHeight - HEAD_H, fx = held(M, 'col', bw), fy = held(M, 'row', bh);
      // Frozen columns and rows are always in view. The rest shows from the frozen edge to the edge of the window.
      if (p.c >= fx.n) { if (M.x(p.c) - fx.edge < el.scrollLeft) el.scrollLeft = M.x(p.c) - fx.edge; else if (M.x(p.c + 1) > el.scrollLeft + bw) el.scrollLeft = M.x(p.c + 1) - bw; }
      if (p.r >= fy.n) { if (M.y(p.r) - fy.edge < el.scrollTop) el.scrollTop = M.y(p.r) - fy.edge; else if (M.y(p.r + 1) > el.scrollTop + bh) el.scrollTop = M.y(p.r + 1) - bh; }
    },
    revealRect(r) {
      const el = scroller.current, M = live.current.m;
      if (!el) return;
      const bw = el.clientWidth - HEAD_W, bh = el.clientHeight - HEAD_H, fx = held(M, 'col', bw), fy = held(M, 'row', bh);
      const x0 = M.x(r.c0), x1 = M.x(Math.min(r.c1, M.nCols - 1) + 1), y0 = M.y(r.r0), y1 = M.y(Math.min(r.r1, M.nRows - 1) + 1);
      // Only move when none of it can be seen, so the sheet does not jump about while the agent works on what is in view.
      if (r.c0 >= fx.n && (x1 <= el.scrollLeft + fx.edge || x0 >= el.scrollLeft + bw)) el.scrollLeft = Math.max(0, x0 - fx.edge - 40);
      if (r.r0 >= fy.n && (y1 <= el.scrollTop + fy.edge || y0 >= el.scrollTop + bh)) el.scrollTop = Math.max(0, y0 - fy.edge - 48);
    },
    pageRows: () => Math.max(1, Math.floor(((scroller.current?.clientHeight ?? 500) - HEAD_H) / 24) - 1),
  }), []);

  // Typing over a cell or pressing F2 puts the caret at the end of the cell's own box.
  const editing = edit?.source === 'cell';
  useLayoutEffect(() => {
    const el = editInput.current;
    if (!editing || !el || document.activeElement === el) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, [editing, editInput]);

  /** The cell under a point of the window. Beyond the edge it gives the nearest cell and nudges the sheet along. */
  function posAt(e: { clientX: number; clientY: number }, nudge: 'both' | 'x' | 'y' | null = null): Pos {
    const el = scroller.current!, b = el.getBoundingClientRect(), M = live.current.m;
    const px = e.clientX - b.left - HEAD_W, py = e.clientY - b.top - HEAD_H, fx = held(M, 'col', el.clientWidth - HEAD_W).edge, fy = held(M, 'row', el.clientHeight - HEAD_H).edge;
    // Near the far edge the sheet moves on; near the frozen edge (or the headers, when nothing is frozen) it moves back.
    if (nudge && nudge !== 'y') { if (e.clientX > b.left + el.clientWidth - 12) el.scrollLeft += 28; else if (px < fx + 4 && (!fx || px > fx - 20)) el.scrollLeft -= 28; }
    if (nudge && nudge !== 'x') { if (e.clientY > b.top + el.clientHeight - 12) el.scrollTop += 24; else if (py < fy + 4 && (!fy || py > fy - 16)) el.scrollTop -= 24; }
    // A point over the frozen part is at that place of the sheet whatever the scroll. A row the filter hides has no height, so it is never the answer.
    return { c: M.col(px < fx ? px : px + el.scrollLeft), r: M.row(py < fy ? py : py + el.scrollTop) };
  }
  /** Follow the mouse until the button is let go. */
  function track(move: (e: MouseEvent) => void, done?: () => void) {
    const up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); done?.(); };
    addEventListener('mousemove', move);
    addEventListener('mouseup', up);
  }
  /** Follow the mouse cell by cell, telling `to` only when it enters a new cell. */
  function trackCells(from: Pos, to: (p: Pos) => void, done?: () => void, nudge: 'both' | 'x' | 'y' = 'both') {
    let last = from;
    track(e => { const p = posAt(e, nudge); if (p.c !== last.c || p.r !== last.r) { last = p; to(p); } }, done);
  }

  function down(e: ReactMouseEvent) {
    const t = e.target as HTMLElement, O = live.current.on, M = live.current.m;
    if (e.button !== 0 || t.closest('.sh-edit')) return;
    const el = scroller.current!, b = el.getBoundingClientRect(), px = e.clientX - b.left, py = e.clientY - b.top;
    const knob = t.closest<HTMLElement>('[data-fc]'), mark = t.closest<HTMLElement>('[data-note]');
    if (knob) { e.preventDefault(); const k = knob.getBoundingClientRect(); O.filter(Number(knob.dataset.fc), { left: k.left, bottom: k.bottom }); return; }
    if (mark) { e.preventDefault(); O.note(mark.dataset.note!); return; }
    if (t.dataset.rc !== undefined || t.dataset.rr !== undefined) {
      e.preventDefault();
      const col = t.dataset.rc !== undefined, i = Number(col ? t.dataset.rc : t.dataset.rr), size = col ? M.w(i) : M.h(i), start = col ? e.clientX : e.clientY;
      const stuck = i < held(M, col ? 'col' : 'row', col ? el.clientWidth - HEAD_W : el.clientHeight - HEAD_H).n;
      const edge = (col ? M.x(i) - (stuck ? 0 : el.scrollLeft) + HEAD_W : M.y(i) - (stuck ? 0 : el.scrollTop) + HEAD_H);
      let next = size;
      track(ev => {
        next = Math.round(Math.max(col ? MIN_W : MIN_H, Math.min(col ? MAX_W : MAX_H, size + (col ? ev.clientX : ev.clientY) - start)));
        setGuide({ axis: col ? 'col' : 'row', at: edge + next });
        live.current.on.resizePreview?.(col ? 'col' : 'row', i, next);
      }, () => { setGuide(null); live.current.on.resizePreview?.(col ? 'col' : 'row', i, null); if (next !== size) live.current.on.resize(col ? 'col' : 'row', i, next); });
      return;
    }
    if (t.dataset.fill !== undefined) {
      e.preventDefault();
      const src = live.current.rect;
      let to = src;
      trackCells({ c: src.c1, r: src.r1 }, p => {
        const dv = p.r > src.r1 ? p.r - src.r1 : p.r < src.r0 ? src.r0 - p.r : 0, dh = p.c > src.c1 ? p.c - src.c1 : p.c < src.c0 ? src.c0 - p.c : 0;
        to = dv >= dh ? { ...src, r0: Math.min(src.r0, p.r), r1: Math.max(src.r1, p.r) } : { ...src, c0: Math.min(src.c0, p.c), c1: Math.max(src.c1, p.c) };
        setFillTo(to);
      }, () => { setFillTo(null); if (!same(to, src)) live.current.on.fill(to); });
      return;
    }
    const p = posAt(e);
    if (px < HEAD_W && py < HEAD_H) { O.selectAll(); return; }
    if (py < HEAD_H) {
      const from = e.shiftKey ? live.current.rect.c0 : p.c;
      O.selectLines('col', from, p.c);
      trackCells(p, q => live.current.on.selectLines('col', from, q.c), undefined, 'x');
      return;
    }
    if (px < HEAD_W) {
      const from = e.shiftKey ? live.current.rect.r0 : p.r;
      O.selectLines('row', from, p.r);
      trackCells(p, q => live.current.on.selectLines('row', from, q.r), undefined, 'y');
      return;
    }
    if (O.pick(p, false)) {
      e.preventDefault(); // keeps the caret in the formula
      trackCells(p, q => { live.current.on.pick(q, true); });
      return;
    }
    if (e.shiftKey) O.extend(p); else O.select(p);
    trackCells(p, q => live.current.on.extend(q));
  }
  function twice(e: ReactMouseEvent) {
    const t = e.target as HTMLElement;
    if (t.closest('.sh-edit,[data-fc],[data-note]')) return;
    if (t.dataset.rc !== undefined) { on.resize('col', Number(t.dataset.rc), 'fit'); return; }
    if (t.dataset.rr !== undefined) { on.resize('row', Number(t.dataset.rr), 'fit'); return; }
    const b = scroller.current!.getBoundingClientRect();
    if (e.clientX - b.left >= HEAD_W && e.clientY - b.top >= HEAD_H) on.open(posAt(e));
  }
  function context(e: ReactMouseEvent) {
    if ((e.target as HTMLElement).closest('.sh-edit')) return;
    e.preventDefault();
    const b = scroller.current!.getBoundingClientRect(), px = e.clientX - b.left, py = e.clientY - b.top;
    on.menu(e.clientX, e.clientY, posAt(e), py < HEAD_H && px >= HEAD_W ? 'col' : px < HEAD_W && py >= HEAD_H ? 'row' : 'cell');
  }

  const bw = Math.max(0, view.w - HEAD_W), bh = Math.max(0, view.h - HEAD_H);
  // With frozen rows or columns the body is drawn in up to four parts. Each clips what is drawn over its own cells.
  const parts = panes(m, view.sx, view.sy, bw, bh);
  const lastC = (r: Rect) => Math.min(r.c1, m.nCols - 1), lastR = (r: Rect) => Math.min(r.r1, m.nRows - 1);
  const holds = (p: Pane, c: number, r: number) => c >= p.c0 && c <= p.c1 && r >= p.r0 && r <= p.r1;
  /** Where a block of cells sits in one part, cut to what can be seen. Null when none of it can. Where the block
   *  carries on into the next part its edge is pushed out of sight, so its outline runs on unbroken. */
  const boxIn = (p: Pane, r: Rect): CSSProperties | null => {
    const c0 = Math.max(r.c0, p.c0), c1 = Math.min(lastC(r), p.c1), r0 = Math.max(r.r0, p.r0), r1 = Math.min(lastR(r), p.r1);
    if (c0 > c1 || r0 > r1) return null;
    const x0 = c0 > r.c0 ? -4 : Math.max(m.x(c0) - p.ox - 1, -4), y0 = r0 > r.r0 ? -4 : Math.max(m.y(r0) - p.oy - 1, -4);
    const x1 = c1 < lastC(r) ? p.w + 4 : Math.min(m.x(c1 + 1) - p.ox, p.w + 4), y1 = r1 < lastR(r) ? p.h + 4 : Math.min(m.y(r1 + 1) - p.oy, p.h + 4);
    return x1 <= x0 || y1 <= y0 ? null : { left: x0, top: y0, width: x1 - x0, height: y1 - y0 };
  };
  // A merged cell is one cell: the box round the active cell takes all of it.
  const own = merges.length ? mergeAt(merges, active.c, active.r) : undefined;
  const act: Rect = own ?? { c0: active.c, c1: active.c, r0: active.r, r1: active.r };
  const one = same(rect, act);
  // The small square at the corner of the selection, for dragging a fill. Hidden when that corner is off screen.
  const endAt = parts.find(p => holds(p, lastC(rect), lastR(rect)));
  const corner = endAt ? { x: m.x(lastC(rect) + 1) - endAt.ox, y: m.y(lastR(rect) + 1) - endAt.oy } : null;
  const handle = !edit && endAt && corner && corner.x > 0 && corner.y > 0 && corner.x <= endAt.w && corner.y <= endAt.h;
  // What the agent changed is outlined, never filled, so the colours it chose show as they are. A range inside a bigger one is not drawn twice.
  const outlined = tints.filter((t, i) => !tints.some((o, j) => j !== i && o.c0 <= t.c0 && o.r0 <= t.r0 && o.c1 >= t.c1 && o.r1 >= t.r1 && (j < i || o.c0 < t.c0 || o.r0 < t.r0 || o.c1 > t.c1 || o.r1 > t.r1)));
  /** The mark of a comment sits in the top right corner of the first cell of its block. */
  const noteMark = (p: Pane, n: GridNote) => {
    const g = merges.length ? mergeAt(merges, n.rect.c0, n.rect.r0) : undefined, c = g ? g.c1 : n.rect.c0, r = g ? g.r0 : n.rect.r0;
    if (!holds(p, c, r) || !m.h(r)) return null;
    return <i key={`n${n.id}`} className={`sh-note${n.active ? ' on' : ''}`} data-note={n.id} title="Comment. Click to open it" style={{ left: m.x(c + 1) - p.ox - 11, top: m.y(r) - p.oy }} />;
  };
  /** The part of the selection that falls in each stretch of the column letters or of the row numbers. */
  const lit = (axis: 'col' | 'row') => strips(m, axis, axis === 'col' ? view.sx : view.sy, axis === 'col' ? bw : bh).map(st => {
    const col = axis === 'col', i0 = Math.max(col ? rect.c0 : rect.r0, st.i0), i1 = Math.min(col ? lastC(rect) : lastR(rect), st.i1), at = col ? m.x : m.y;
    const from = Math.max(at(i0) - st.o - 1, -4), to = Math.min(at(i1 + 1) - st.o, st.size + 4);
    return (
      <div key={st.i0} className={col ? 'sh-cs' : 'sh-rs'} style={col ? { left: st.at, width: st.size } : { top: st.at, height: st.size }}>
        {i0 <= i1 && to > from && <i className="sh-hl" style={col ? { left: from, width: to - from } : { top: from, height: to - from }} />}
      </div>);
  });
  const fx = held(m, 'col', bw), fy = held(m, 'row', bh);

  let editor = null;
  const editAt = edit && edit.sheet === id ? parts.find(p => holds(p, edit.at.c, edit.at.r)) ?? parts.at(-1) : undefined;
  if (edit && editAt) {
    const g = merges.length ? mergeAt(merges, edit.at.c, edit.at.r) : undefined, er: Rect = g ?? { c0: edit.at.c, c1: edit.at.c, r0: edit.at.r, r1: edit.at.r };
    const s = getCell(doc, id, er.c0, er.r0)?.s, left = editAt.left + m.x(er.c0) - editAt.ox - 1, top = editAt.top + m.y(er.r0) - editAt.oy - 1, min = m.x(er.c1 + 1) - m.x(er.c0) + 1;
    const style: CSSProperties = {
      left, top, height: Math.max(m.y(er.r1 + 1) - m.y(er.r0) + 1, 25), width: Math.max(min, Math.min(measure(edit.text, fontOf(s)) + 28, Math.max(min, bw - left - 6))),
      fontFamily: s?.font, fontSize: s?.size ? `${s.size}pt` : undefined, fontWeight: s?.bold ? 600 : undefined, fontStyle: s?.italic ? 'italic' : undefined,
    };
    editor = edit.source === 'cell'
      ? <input ref={editInput} className="sh-edit" style={style} value={edit.text} spellCheck={false} autoComplete="off" autoCapitalize="off" aria-label={`Cell ${cellKey(edit.at.c, edit.at.r)}`}
          onChange={e => on.editChange(e.target.value)} onKeyDown={on.editKey} onBlur={on.editBlur} />
      : <div className="sh-edit sh-mirror" style={style}>{edit.text}</div>;
  }

  return (
    <div className="sh-grid" ref={scroller} tabIndex={0} role="grid" aria-label="Sheet cells" aria-rowcount={m.nRows} aria-colcount={m.nCols} onKeyDown={on.keyDown}>
        <div className="sh-space" style={{ width: m.W + HEAD_W, height: m.H + HEAD_H }}>
          <div className="sh-stage" style={{ width: view.w, height: view.h }} onMouseDown={down} onDoubleClick={twice} onContextMenu={context}>
            <Cells doc={doc} id={id} calc={calc} m={m} sx={view.sx} sy={view.sy} w={bw} h={bh} />
            <div className="sh-body sh-over" style={{ left: HEAD_W, top: HEAD_H }}>
              {parts.map(p => {
                const selBox = one ? null : boxIn(p, rect), actBox = boxIn(p, act), copyBox = copied && boxIn(p, copied), fillBox = fillTo && boxIn(p, fillTo);
                return (
                  <div key={p.k} className="sh-pane" style={{ left: p.left, top: p.top, width: p.w, height: p.h }}>
                    {outlined.map((t, i) => { const b = boxIn(p, t); return b && <i key={i} className="sh-tint" style={b} />; })}
                    {notes.map(n => { const b = n.active ? boxIn(p, n.rect) : null; return b && <i key={`o${n.id}`} className="sh-noted" style={b} />; })}
                    {selBox && <i className="sh-range" style={selBox} />}
                    {actBox && <i className="sh-active" style={actBox} />}
                    {copyBox && <i className="sh-copied" style={copyBox} />}
                    {fillBox && <i className="sh-fillto" style={fillBox} />}
                    {notes.map(n => noteMark(p, n))}
                  </div>);
              })}
              {handle && <i className="sh-handle" data-fill="" style={{ left: endAt.left + corner.x - 5, top: endAt.top + corner.y - 5 }} />}
              {editor}
            </div>
            {/* Each part clips what lies over its own cells, so nothing that scrolls ever covers the frozen rows and columns. */}
            {layer && <div className="sh-body sh-over sh-ch-layer" style={{ left: HEAD_W, top: HEAD_H }}>
              {parts.map(p => (
                <div key={p.k} className="sh-pane" style={{ left: p.left, top: p.top, width: p.w, height: p.h }}>
                  {layer({ sx: p.ox, sy: p.oy, w: p.w, h: p.h, x0: m.x(p.c0), x1: p.c1 >= m.nCols - 1 ? Infinity : m.x(p.c1 + 1), y0: m.y(p.r0), y1: p.r1 >= m.nRows - 1 ? Infinity : m.y(p.r1 + 1) })}
                </div>))}
            </div>}
            <div className="sh-cols sh-over" style={{ left: HEAD_W, height: HEAD_H }}>{lit('col')}</div>
            <div className="sh-rows sh-over" style={{ top: HEAD_H, width: HEAD_W }}>{lit('row')}</div>
            <div className="sh-corner" style={{ width: HEAD_W, height: HEAD_H }} title="Select all" />
            {/* The edge of the frozen rows and columns: a line right across the sheet, headers included. */}
            {fx.n > 0 && <i className="sh-fz col" style={{ left: HEAD_W + fx.edge - 1 }} />}
            {fy.n > 0 && <i className="sh-fz row" style={{ top: HEAD_H + fy.edge - 1 }} />}
            {guide && <i className={`sh-guide ${guide.axis}`} style={guide.axis === 'col' ? { left: guide.at } : { top: guide.at }} />}
          </div>
        </div>
    </div>
  );
}

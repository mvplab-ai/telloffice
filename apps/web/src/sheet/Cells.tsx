// Draws the part of a sheet that is on screen: gridlines, column letters, row numbers and the cells that hold
// or show something. It knows nothing about the selection, so moving the selection never redraws the cells.
// Frozen rows and columns make it draw in up to four parts, each clipped; merged cells are drawn once across their
// block; rows a filter hides have no height and are skipped; conditional formatting is laid over each cell's own look.
import { memo, type CSSProperties, type ReactNode } from 'react';
import type * as Y from 'yjs';
import { FErr, cellKey, cellsOf, colName, display, filterArea, filterOf, mergeAt, mergesOf, ruleLooks, type Calc, type CellData, type CellStyle, type Rect } from '@telloffice/format-sheet/model';
import { I } from '../icons.tsx';
import { FILTER_BTN, HEAD_H, HEAD_W, fontOf, headerTextMax, measure, panes, strips, type Metrics, type Pane } from './parts.ts';

const filled = (d: CellData | undefined) => !!d && (d.v !== undefined || !!d.f);
const RULE = '#3D3D3A';
const SIDES: Record<string, string> = { t: `inset 0 1px 0 ${RULE}`, b: `inset 0 -1px 0 ${RULE}`, l: `inset 1px 0 0 ${RULE}`, r: `inset -1px 0 0 ${RULE}` };
/** How many columns to the left of the screen to look for text that runs into view. */
const LOOK_BACK = 8;

export const Cells = memo(function Cells({ doc, id, calc, m, sx, sy, w, h }: { doc: Y.Doc; id: string; calc: Calc; m: Metrics; sx: number; sy: number; w: number; h: number }) {
  const cells = cellsOf(doc, id), merges = mergesOf(doc, id), looks = ruleLooks(doc, id, calc);
  const filter = filterOf(doc, id), area = filter?.cols.length ? filterArea(doc, id, filter) : null, limited = new Set(filter?.cols.map(k => k.c));

  const side = (c: number, r: number, k: string) => !!cells.get(cellKey(c, r))?.s?.border?.includes(k);

  function paint(p: Pane): ReactNode {
    const c0 = Math.max(p.c0, m.col(p.ox)), c1 = Math.min(p.c1, m.col(p.ox + p.w)), r0 = Math.max(p.r0, m.row(p.oy)), r1 = Math.min(p.r1, m.row(p.oy + p.h));
    const lines: ReactNode[] = [], boxes: ReactNode[] = [], rules: ReactNode[] = [], knobs: ReactNode[] = [], drawn = new Set<Rect>();
    /** Draw the cell stored at (c, r) in a box of the given place and size: its own, or its whole block when it is merged. */
    const put = (c: number, r: number, x: number, y: number, cw: number, rh: number, merged: boolean, onScreen: boolean, edges?: string) => {
      const d = cells.get(cellKey(c, r)), look = looks?.(c, r);
      if (!d && !look && !merged) return;
      const s: CellStyle | undefined = look ? { ...d?.s, ...look } : d?.s;
      const v = d ? calc.value(id, c, r) : null, text = display(v, s?.format);
      const border = merged ? edges : s?.border;
      if (!text && !s?.fill && !border && !merged) return;
      const knob = !!filter && r === filter.range.r0 && c >= filter.range.c0 && c <= filter.range.c1;
      const num = typeof v === 'number', odd = v instanceof FErr || typeof v === 'boolean';
      const align = s?.align ?? (num ? 'right' : odd ? 'center' : 'left'), room = knob ? headerTextMax(cw, true) : cw;
      let shown = text, spill = 0;
      if (text && !s?.wrap) {
        const font = fontOf(s), need = measure(text, font) + 12;
        if (need > room) {
          // A number that does not fit must never be shown cut off, because half a number reads as a different number.
          if (num) shown = '#'.repeat(Math.max(1, Math.floor((room - 12) / Math.max(4, measure('#', font)))));
          else if (!merged && !knob && typeof v === 'string' && align === 'left') {
            // Text runs on over the empty cells to its right, as in any spreadsheet. It stops at a merged cell.
            let end = c, width = cw;
            while (width < need && end + 1 < m.nCols && !filled(cells.get(cellKey(end + 1, r))) && !(merges.length && mergeAt(merges, end + 1, r))) { end++; width += m.w(end); }
            if (end > c) spill = Math.min(width, need);
          }
        }
      }
      if (!onScreen && !spill) return;
      const box: CSSProperties = { left: x - 1, top: y - 1, width: cw + 1, height: rh + 1 };
      const st: CSSProperties = { ...box, justifyContent: align === 'right' ? 'flex-end' : align === 'center' ? 'center' : 'flex-start', alignItems: s?.valign === 'top' ? 'flex-start' : s?.valign === 'bottom' ? 'flex-end' : 'center' };
      const ts: CSSProperties = {};
      if (knob) {
        st.paddingRight = FILTER_BTN + 3;
        ts.maxWidth = headerTextMax(cw, true);
        ts.minWidth = 0;
        ts.textAlign = align;
        ts.overflow = 'hidden';
        if (!s?.wrap) ts.textOverflow = 'ellipsis';
      }
      // A merged cell hides the gridlines that would run through it, and keeps the ones round it.
      if (merged && !s?.fill) boxes.push(<i key={`m${c},${r}`} className="sh-mg" style={{ left: x, top: y, width: cw - 1, height: rh - 1 }} />);
      if (s) {
        if (s.fill) st.background = s.fill;
        if (s.color) st.color = s.color;
        if (s.bold) st.fontWeight = 600;
        if (s.italic) st.fontStyle = 'italic';
        if (s.font) st.fontFamily = s.font;
        if (s.size) st.fontSize = `${s.size}pt`;
        if (s.underline || s.strike) ts.textDecoration = `${s.underline ? 'underline ' : ''}${s.strike ? 'line-through' : ''}`.trim();
        if (s.wrap) ts.textAlign = align;
      }
      // Borders are drawn after every fill, or the fill of the next cell would paint over a shared edge.
      if (border) rules.push(<i key={`b${c},${r}`} className="sh-b" style={{ ...box, boxShadow: [...border].map(k => SIDES[k]).filter(Boolean).join(',') }} />);
      if (spill) ts.width = spill - 12;
      if (!text && !s?.fill) return;
      boxes.push(<div key={`${c},${r}`} className={`sh-c${spill ? ' spill' : ''}${s?.wrap ? ' wrap' : ''}${v instanceof FErr && !s?.color ? ' err' : ''}`} style={st}>{shown && <span style={ts}>{shown}</span>}</div>);
    };
    for (let c = c0; c <= c1; c++) lines.push(<i key={`v${c}`} className="sh-v" style={{ left: m.x(c) - p.ox + m.w(c) - 1 }} />);
    for (let r = r0; r <= r1; r++) {
      const rh = m.h(r), y = m.y(r) - p.oy;
      if (!rh) continue; // hidden by the filter
      lines.push(<i key={`h${r}`} className="sh-h" style={{ top: y + rh - 1 }} />);
      for (let c = Math.max(p.c0, c0 - LOOK_BACK); c <= c1; c++) {
        const g = merges.length ? mergeAt(merges, c, r) : undefined;
        if (g) {
          if (c >= c0 && !drawn.has(g)) {
            drawn.add(g);
            // A border round a merged cell is stored on the cells along its edges. It is drawn round the one box they make.
            const edges = `${side(g.c0, g.r0, 't') ? 't' : ''}${side(g.c0, g.r1, 'b') ? 'b' : ''}${side(g.c0, g.r0, 'l') ? 'l' : ''}${side(g.c1, g.r0, 'r') ? 'r' : ''}`;
            put(g.c0, g.r0, m.x(g.c0) - p.ox, m.y(g.r0) - p.oy, m.x(g.c1 + 1) - m.x(g.c0), m.y(g.r1 + 1) - m.y(g.r0), true, true, edges);
          }
          continue;
        }
        put(c, r, m.x(c) - p.ox, y, m.w(c), rh, false, c >= c0);
      }
      if (filter && r === filter.range.r0) for (let c = Math.max(c0, filter.range.c0); c <= Math.min(c1, filter.range.c1); c++) {
        knobs.push(<i key={`f${c}`} className={`sh-fb${limited.has(c) ? ' on' : ''}`} data-fc={c} title={`Filter and sort by column ${colName(c)}`} style={{ left: m.x(c) - p.ox + m.w(c) - FILTER_BTN - 2, top: y + Math.max(0, Math.round((rh - FILTER_BTN) / 2)) }}><I n={limited.has(c) ? 'sh-filter' : 'down'} s={11} /></i>);
      }
    }
    return <>{lines}{boxes}{rules}{knobs}</>;
  }

  const colStrips = strips(m, 'col', sx, w).map(st => {
    const items: ReactNode[] = [];
    for (let c = Math.max(st.i0, m.col(st.o)); c <= Math.min(st.i1, m.col(st.o + st.size)); c++) items.push(<div key={c} className="sh-ch" style={{ left: m.x(c) - st.o, width: m.w(c) }}>{colName(c)}<i className="sh-rz" data-rc={c} /></div>);
    return <div key={st.i0} className="sh-cs" style={{ left: st.at, width: st.size }}>{items}</div>;
  });
  const rowStrips = strips(m, 'row', sy, h).map(st => {
    const items: ReactNode[] = [];
    for (let r = Math.max(st.i0, m.row(st.o)); r <= Math.min(st.i1, m.row(st.o + st.size)); r++) {
      const rh = m.h(r);
      if (!rh) continue;
      // Where rows are hidden the numbers jump, and a line marks the place. The rows of a filtered table are numbered in colour.
      const gap = r > 0 && m.h(r - 1) === 0, inTable = !!area && r > area.r0 && r <= area.r1;
      items.push(<div key={r} className={`sh-rh${gap ? ' gap' : ''}${inTable ? ' flt' : ''}`} style={{ top: m.y(r) - st.o, height: rh }}>{r + 1}<i className="sh-rz" data-rr={r} /></div>);
    }
    return <div key={st.i0} className="sh-rs" style={{ top: st.at, height: st.size }}>{items}</div>;
  });
  return (
    <>
      <div className="sh-body" style={{ left: HEAD_W, top: HEAD_H }}>{panes(m, sx, sy, w, h).map(p => <div key={p.k} className="sh-pane" style={{ left: p.left, top: p.top, width: p.w, height: p.h }}>{paint(p)}</div>)}</div>
      <div className="sh-cols" style={{ left: HEAD_W, height: HEAD_H }}>{colStrips}</div>
      <div className="sh-rows" style={{ top: HEAD_H, width: HEAD_W }}>{rowStrips}</div>
    </>
  );
});

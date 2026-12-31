// Charts on the grid. Each one is a box that sits on the sheet and scrolls with it: click to select, drag to move,
// drag a corner to size, Delete to remove, double-click or Edit to change what it shows. The drawing itself comes
// from the sheet package, so a chart here looks exactly like the one the agent made and the one saved as a picture.
// Every change goes through the same chart operations the agent's tools use, as one hand edit that can be undone.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type * as Y from 'yjs';
import {
  CHART_PALETTES, CHART_SIZE, CHART_TYPES, CHART_TYPE_LABELS, LEGEND_PLACES, addChart, areasName, changeChart, chartPartId, chartPlace, chartStore, chartSummary, drawChart, getChart, listCharts, parseAreas,
  rangeName, readChart, regionAround, removeChart,
  type Calc, type ChartData, type ChartPatch, type ChartRead, type ChartType, type LegendPlace, type Mark, type Measure, type Pos, type Rect, type Scene,
} from '@telloffice/format-sheet/model';
import { I, addIcons } from '../icons.tsx';
import { B, type MenuItem } from '../ui.tsx';
import { BASE_FONT, measure, type Metrics } from './parts.ts';
import './charts.css';

addIcons({
  'sh-chart': '<path d="M4 4v16h16M8.5 16v-4M12.5 16V8.5M16.5 16v-6"/>',
  'sh-ch-column': '<path d="M4 20h16M7.5 17v-6M12 17V6M16.5 17V9"/>',
  'sh-ch-stacked_column': '<path d="M4 20h16M6.5 17V9h4v8M6.5 13h4M13.5 17V5h4v12M13.5 10h4"/>',
  'sh-ch-bar': '<path d="M5 4v16M8 7.5h10M8 12h6M8 16.5h8"/>',
  'sh-ch-line': '<path d="M4 20h16M5 15.5l4-5 4 3 6-7.5"/>',
  'sh-ch-area': '<path d="M4 20h16M5 17v-3.5l4-5 4 3 6-6.5V17z"/>',
  'sh-ch-pie': '<path d="M11 5a8 8 0 1 0 8 8h-8z"/><path d="M14.5 3.6a8 8 0 0 1 5.9 5.9h-5.9z"/>',
  'sh-ch-doughnut': '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.4"/><path d="M12 4v4.6M18.9 16l-4-2.3"/>',
  'sh-ch-scatter': '<path d="M4 4v16h16"/><circle cx="9" cy="14.5" r="1.1"/><circle cx="12.5" cy="10" r="1.1"/><circle cx="16" cy="12.5" r="1.1"/><circle cx="18" cy="6.5" r="1.1"/>',
});

/** The window onto the sheet that the grid is showing: how far it is scrolled, and how much of the cells can be seen. */
/** One part of the grid's body: its scroll, its size, and the stretch of the sheet it owns (all of it when nothing is frozen). */
export interface GridView { sx: number; sy: number; w: number; h: number; x0?: number; x1?: number; y0?: number; y1?: number }
interface Box { x: number; y: number; w: number; h: number }
type Corner = 'nw' | 'ne' | 'sw' | 'se';
const POP_W = 296;
const tw: Measure = (text, size, weight) => measure(text, `${weight} ${size}px ${BASE_FONT}`);
const boxEl = (chart: string | null) => (chart ? document.querySelector<HTMLElement>(`.sh-ch-box[data-chart="${chart}"]`) : null);
const stop = (e: { stopPropagation(): void }) => e.stopPropagation();

function Shape({ m }: { m: Mark }) {
  switch (m.t) {
    case 'rect': return <rect x={m.x} y={m.y} width={m.w} height={m.h} fill={m.fill} rx={m.rx}>{m.tip && <title>{m.tip}</title>}</rect>;
    case 'line': return <line x1={m.x1} y1={m.y1} x2={m.x2} y2={m.y2} stroke={m.stroke} strokeWidth={m.sw ?? 1} />;
    case 'path': return <path d={m.d} fill={m.fill ?? 'none'} fillRule={m.even ? 'evenodd' : undefined} stroke={m.stroke} strokeWidth={m.stroke ? m.sw ?? 1 : undefined} strokeLinejoin="round" strokeLinecap="round" opacity={m.opacity}>{m.tip && <title>{m.tip}</title>}</path>;
    case 'dot': return <circle cx={m.x} cy={m.y} r={m.r} fill={m.fill} stroke={m.stroke} strokeWidth={m.stroke ? 1 : undefined} opacity={m.opacity}>{m.tip && <title>{m.tip}</title>}</circle>;
    case 'text': return <text x={m.x} y={m.y} fontSize={m.size} fill={m.fill} fontWeight={m.weight} textAnchor={m.anchor} transform={m.turn ? `rotate(${m.turn} ${m.x} ${m.y})` : undefined}>{m.s}</text>;
  }
}
function Drawing({ scene }: { scene: Scene }) {
  return <svg className="sh-ch-svg" width={scene.w} height={scene.h} viewBox={`0 0 ${scene.w} ${scene.h}`} role="img" aria-label={scene.label}>{scene.marks.map((m, i) => <Shape key={i} m={m} />)}</svg>;
}

/** Where a box ends up when one of its corners is dragged, kept within the sizes a chart may have. */
function sized(from: Box, corner: Corner, dx: number, dy: number): Box {
  const west = corner.endsWith('w'), north = corner.startsWith('n');
  const w = Math.max(CHART_SIZE.minW, Math.min(CHART_SIZE.maxW, west ? Math.min(from.w - dx, from.x + from.w) : from.w + dx));
  const h = Math.max(CHART_SIZE.minH, Math.min(CHART_SIZE.maxH, north ? Math.min(from.h - dy, from.y + from.h) : from.h + dy));
  return { x: west ? from.x + from.w - w : from.x, y: north ? from.y + from.h - h : from.y, w, h };
}

interface BoxProps {
  doc: Y.Doc; sheet: string; chart: string; d: ChartData; calc: Calc; fonts: number;
  /** Where it is drawn: its stored box, or the one being dragged out. `left` and `top` are within the window. */
  box: Box; left: number; top: number; max: { x: number; y: number };
  on: boolean; tint: boolean;
  select(): void; edit(): void; leave(): void; remove(): void;
  drag(to: Box | null): void; put(to: Partial<Box>): void;
}
function ChartBox({ doc, sheet, chart, d, calc, fonts, box, left, top, max, on, tint, select, edit, leave, remove, drag, put }: BoxProps) {
  const el = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const scene = useMemo(() => drawChart(d, readChart(doc, sheet, d, calc), { w: box.w, h: box.h, measure: tw }), [doc, sheet, d, calc, box.w, box.h, fonts]);

  function down(e: ReactMouseEvent) {
    e.stopPropagation(); // a click on a chart is not a click on the cell behind it
    const t = e.target as HTMLElement;
    if (e.button !== 0 || t.closest('.sh-ch-edit')) return;
    e.preventDefault();
    select();
    el.current?.focus({ preventScroll: true });
    const corner = t.dataset.corner as Corner | undefined, sx = e.clientX, sy = e.clientY, from: Box = { x: box.x, y: box.y, w: box.w, h: box.h };
    let to = from, moved = false;
    const move = (ev: MouseEvent) => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 3) return; // a click with a shaky hand is still a click
      moved = true;
      to = corner ? sized(from, corner, dx, dy) : { ...from, x: Math.max(0, Math.min(max.x, from.x + dx)), y: Math.max(0, Math.min(max.y, from.y + dy)) };
      drag(to);
    };
    const up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); if (moved) put(to); drag(null); };
    addEventListener('mousemove', move);
    addEventListener('mouseup', up);
  }
  function keys(e: KeyboardEvent<HTMLDivElement>) {
    // Undo and redo belong to the whole sheet. Every other key stays here, so it cannot type into the cell behind the chart.
    if ((e.metaKey || e.ctrlKey) && ['z', 'y'].includes(e.key.toLowerCase())) return;
    e.stopPropagation();
    if (e.target !== e.currentTarget || e.metaKey || e.ctrlKey || e.altKey) return;
    const arrow = ({ ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] } as Record<string, [number, number]>)[e.key], step = e.shiftKey ? 10 : 1;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); }
    else if (e.key === 'Enter') { e.preventDefault(); edit(); }
    else if (e.key === 'Escape') { e.preventDefault(); leave(); }
    else if (arrow) { e.preventDefault(); put({ x: Math.max(0, Math.min(max.x, box.x + arrow[0] * step)), y: Math.max(0, Math.min(max.y, box.y + arrow[1] * step)) }); }
  }
  return (
    <div ref={el} className={`sh-ch-box${on ? ' on' : ''}${tint ? ' tint' : ''}`} data-chart={chart} style={{ left, top, width: box.w, height: box.h }} tabIndex={-1} role="group"
      aria-label={`${scene.label}. Enter to edit, Delete to remove, arrow keys to move.`} onMouseDown={down} onDoubleClick={e => { e.stopPropagation(); select(); edit(); }} onContextMenu={stop} onKeyDown={keys}>
      <Drawing scene={scene} />
      <button type="button" className="sh-ch-edit" onClick={() => { select(); edit(); }}>Edit</button>
      {on && (['nw', 'ne', 'sw', 'se'] as const).map(c => <i key={c} className={`sh-ch-grip ${c}`} data-corner={c} />)}
    </div>
  );
}

/** A text box that keeps what is being typed to itself, so a value tidied on its way into the sheet does not fight the typing. */
function Field({ label, value, placeholder, live, check, onCommit }: { label: string; value: string; placeholder?: string; live?: boolean; check?(text: string): string | null; onCommit(text: string): void }) {
  const [text, setText] = useState(value), [bad, setBad] = useState<string | null>(null), busy = useRef(false);
  useEffect(() => { if (!busy.current) { setText(value); setBad(null); } }, [value]);
  const commit = (t: string) => { const why = check?.(t) ?? null; setBad(why); if (!why && t.trim() !== value) onCommit(t); return !why; };
  return (
    <label className="sh-ch-field">{label}
      <input value={text} placeholder={placeholder} spellCheck={false} autoComplete="off" aria-invalid={!!bad}
        onFocus={() => { busy.current = true; }} onBlur={() => { busy.current = false; if (commit(text)) setText(text.trim()); }}
        onChange={e => { setText(e.target.value); if (live) commit(e.target.value); else setBad(null); }}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commit(text); } }} />
      {bad && <span className="sh-ch-note bad">{bad}</span>}
    </label>
  );
}

function Editor({ d, read, at, change, remove, close }: { d: ChartData; read: ChartRead; at: { left: number; top: number; maxHeight: number }; change(p: ChartPatch): void; remove(): void; close(): void }) {
  const round = d.type === 'pie' || d.type === 'doughnut', rows = read.seriesIn === 'rows';
  const palette = d.colours?.length ? null : d.palette ?? CHART_PALETTES[0]!.id;
  return (
    <div className="menu sh-ch-pop" role="dialog" aria-label="Edit chart" style={{ ...at, width: POP_W }} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }}>
      <div className="sh-ch-types" role="group" aria-label="Chart type">
        {CHART_TYPES.map(t => (
          <button key={t} type="button" className={`sh-ch-type${d.type === t ? ' on' : ''}`} aria-pressed={d.type === t} onClick={() => change({ type: t as ChartType })}>
            <I n={`sh-ch-${t}`} s={18} /><span>{CHART_TYPE_LABELS[t]}</span>
          </button>))}
      </div>
      <Field label="Cells to draw" value={d.range ?? ''} placeholder="A1:D13" check={t => (parseAreas(t) ? null : 'Write a range such as A1:D13. Join blocks that are apart with a comma.')} onCommit={t => change({ range: areasName(parseAreas(t)!) })} />
      <span className={`sh-ch-note${read.problem ? ' bad' : ''}`}>{read.problem ?? chartSummary(d, read).replace(/^It draws /, 'Drawing ').replace(/: series in .*$/, '.')}</span>
      <Field label="Title" value={d.title ?? ''} placeholder="What the chart shows" live onCommit={t => change({ title: t })} />
      <div className="sh-ch-ticks">
        <label className="sh-ch-tick"><input type="checkbox" checked={read.headers} onChange={e => change({ headers: e.target.checked })} />First {rows ? 'column' : 'row'} holds the series names</label>
        <label className="sh-ch-tick"><input type="checkbox" checked={read.labels} onChange={e => change({ labels: e.target.checked })} />First {rows ? 'row' : 'column'} holds the {d.type === 'scatter' ? 'position along the bottom' : 'labels'}</label>
        <label className="sh-ch-tick"><input type="checkbox" checked={!!d.dataLabels} onChange={e => change({ dataLabels: e.target.checked || null })} />Write the amounts on the chart</label>
      </div>
      <div className="sh-ch-pair">
        <label className="sh-ch-field">Series run along
          <select value={d.seriesIn ?? 'auto'} onChange={e => change({ seriesIn: e.target.value === 'auto' ? null : (e.target.value as 'columns' | 'rows') })}>
            <option value="auto">Automatic</option><option value="columns">Columns</option><option value="rows">Rows</option>
          </select>
        </label>
        <label className="sh-ch-field">Legend
          <select value={d.legend ?? 'auto'} onChange={e => change({ legend: e.target.value === 'auto' ? null : (e.target.value as LegendPlace) })}>
            <option value="auto">Automatic</option>{LEGEND_PLACES.map(p => <option key={p} value={p}>{p === 'none' ? 'None' : p[0]!.toUpperCase() + p.slice(1)}</option>)}
          </select>
        </label>
      </div>
      {!round && <div className="sh-ch-pair">
        <Field label="Bottom axis title" value={d.xTitle ?? ''} live onCommit={t => change({ xTitle: t })} />
        <Field label="Side axis title" value={d.yTitle ?? ''} live onCommit={t => change({ yTitle: t })} />
      </div>}
      <div className="sh-ch-field" role="group" aria-label="Colours">Colours
        <div className="sh-ch-pals">
          {CHART_PALETTES.map(p => (
            <button key={p.id} type="button" className={`sh-ch-pal${palette === p.id ? ' on' : ''}`} title={p.name} aria-label={p.name} aria-pressed={palette === p.id} onClick={() => change({ palette: p.id === CHART_PALETTES[0]!.id ? null : p.id, colours: null })}>
              {p.colours.slice(0, 5).map(c => <i key={c} style={{ background: c }} />)}
            </button>))}
        </div>
      </div>
      <div className="sh-ch-foot">
        <button type="button" className="sh-ch-del" onClick={remove}>Delete chart</button>
        <button type="button" className="btn sm pri" onClick={close}>Done</button>
      </div>
    </div>
  );
}

interface Options {
  doc: Y.Doc; id: string; calc: Calc; m: Metrics;
  /** Ids of parts the agent changed in a run that is still open. A chart among them is outlined. */
  tinted: string[];
  /** The selected cells when more than one is selected; otherwise the table around `active` is charted. */
  range: string | null; active: Pos;
  hand(fn: () => void): void;
  focus(): void;
  reveal(cells: Rect): void;
}
export interface ChartsApi {
  /** The charts of the sheet, placed for the grid's window. The grid draws this over its cells. */
  layer(view: GridView): ReactNode;
  insert(): void;
  menuItem: MenuItem;
  /** The toolbar button. The chart editor hangs off it, outside the grid, so typing in it never reaches the cells. */
  button: ReactNode;
}

export function useCharts({ doc, id, calc, m, tinted, range, active, hand, focus, reveal }: Options): ChartsApi {
  const [sel, setSel] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<(Box & { chart: string }) | null>(null);
  const [at, setAt] = useState({ left: 8, top: 8, maxHeight: 480 });
  // Text is measured with the real font, so the charts are laid out again once it has arrived.
  const [fonts, setFonts] = useState(0);
  useEffect(() => { let live = true; void document.fonts?.ready.then(() => { if (live) setFonts(1); }); return () => { live = false; }; }, []);
  useEffect(() => { setSel(null); setEditing(null); setDraft(null); }, [id]);

  const charts = listCharts(doc, id);
  const chosen = sel ? charts.find(([c]) => c === sel) : undefined, open = editing ? charts.find(([c]) => c === editing) : undefined;
  // A chart taken away by undo, by the agent or by someone else is no longer selected.
  useEffect(() => { if (sel && !chosen) setSel(null); if (editing && !open) setEditing(null); }, [sel, chosen, editing, open]);
  // The keyboard goes to the selected chart, so Delete removes the chart and not the cells behind it.
  useEffect(() => { if (sel && !document.activeElement?.closest('.sh-ch-pop')) boxEl(sel)?.focus({ preventScroll: true }); }, [sel]);
  useEffect(() => {
    if (!sel && !editing) return;
    const away = (e: MouseEvent) => { if (!(e.target as Element).closest?.('.sh-ch-box, .sh-ch-pop')) { setSel(null); setEditing(null); } };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [sel, editing]);

  // Follow the agent: bring a chart it just made or changed into view.
  const touched = charts.filter(([c]) => tinted.includes(chartPartId(id, c)));
  const touchedKey = touched.map(([c]) => c).join(' ');
  useEffect(() => {
    const last = touched.at(-1);
    if (last) { const p = chartPlace(doc, id, last[1], m); reveal({ c0: m.col(p.x), r0: m.row(p.y), c1: m.col(p.x + p.w - 1), r1: m.row(p.y + p.h - 1) }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [touchedKey, id]);

  // The editor opens beside its chart and stays beside it while the sheet scrolls.
  useLayoutEffect(() => {
    if (!editing) return;
    const place = () => {
      const r = boxEl(editing)?.getBoundingClientRect();
      if (!r) return;
      const left = innerWidth - r.right - 12 >= POP_W ? r.right + 10 : r.left - 10 - POP_W >= 8 ? r.left - 10 - POP_W : Math.max(8, innerWidth - POP_W - 12);
      const top = Math.max(8, Math.min(r.top, innerHeight - 440));
      setAt(a => (a.left === left && a.top === top && a.maxHeight === innerHeight - top - 12 ? a : { left, top, maxHeight: innerHeight - top - 12 }));
    };
    place();
    // The grid redraws a moment after it scrolls, so look again once it has.
    const later = () => requestAnimationFrame(place);
    const scroller = boxEl(editing)?.closest('.sh-grid');
    scroller?.addEventListener('scroll', later, { passive: true });
    addEventListener('resize', later);
    later();
    return () => { scroller?.removeEventListener('scroll', later); removeEventListener('resize', later); };
  }, [editing]);

  const change = (chart: string, patch: ChartPatch) => hand(() => { changeChart(doc, id, chart, patch); });
  const remove = (chart: string) => { hand(() => { removeChart(doc, id, chart); }); setSel(null); setEditing(null); focus(); };
  function insert() {
    const cells = range ?? rangeName(regionAround(doc, id, active));
    let made = '';
    hand(() => { made = addChart(doc, id, { type: 'column', range: cells }); });
    const d = made ? getChart(doc, id, made) : undefined;
    if (!d) return;
    setSel(made); setEditing(made);
    { const p = chartPlace(doc, id, d, m); reveal({ c0: m.col(p.x), r0: m.row(p.y), c1: m.col(p.x + p.w - 1), r1: m.row(p.y + p.h - 1) }); }
  }

  const max = { x: Math.max(0, m.W - 80), y: Math.max(0, m.H - 60) };
  const layer = (view: GridView) => charts.map(([chart, d]) => {
    const placed = chartPlace(doc, id, d, m);
    const box: Box = draft?.chart === chart ? draft : placed;
    // With frozen rows or columns a chart is drawn in every part it reaches into, each showing its own piece, the way the cells are:
    // the piece over the frozen cells stays put and the rest scrolls under their edge.
    if (box.x >= (view.x1 ?? Infinity) || box.x + box.w <= (view.x0 ?? 0) || box.y >= (view.y1 ?? Infinity) || box.y + box.h <= (view.y0 ?? 0)) return null;
    // Charts far outside the window are not drawn. The selected one always is, so it keeps the keyboard.
    if (chart !== sel && (box.x + box.w < view.sx - 60 || box.x > view.sx + view.w + 60 || box.y + box.h < view.sy - 60 || box.y > view.sy + view.h + 60)) return null;
    return (
      <ChartBox key={chart} doc={doc} sheet={id} chart={chart} d={d} calc={calc} fonts={fonts} box={box} left={box.x - view.sx} top={box.y - view.sy} max={max}
        on={chart === sel} tint={tinted.includes(chartPartId(id, chart))}
        select={() => { setSel(chart); if (editing && editing !== chart) setEditing(null); }} edit={() => setEditing(chart)}
        leave={() => { if (editing === chart) setEditing(null); else { setSel(null); focus(); } }} remove={() => remove(chart)}
        drag={to => setDraft(to ? { ...to, chart } : null)} put={to => change(chart, { ...to, ...chartStore(doc, id, to.x ?? box.x, to.y ?? box.y, m) })} />
    );
  });

  const button = (
    <>
      <B n="sh-chart" label="Insert a chart of the selected cells" run={insert} />
      {open && createPortal(
        <Editor d={open[1]} read={readChart(doc, id, open[1], calc)} at={at} change={p => change(open[0], p)} remove={() => remove(open[0])}
          close={() => { setEditing(null); boxEl(open[0])?.focus({ preventScroll: true }); }} />, document.body)}
    </>
  );
  return { layer, insert, menuItem: { label: 'Chart', icon: 'sh-chart', run: insert }, button };
}

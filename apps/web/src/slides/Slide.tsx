// One slide, drawn. The editor, the list of slides, present mode and the Home screen all draw a slide with this,
// from the same resolved parts that the PowerPoint file is made from.
import { useLayoutEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { GAP, H, INDENT, LINE, PAD, W, drawSlide, themeOf, type Drawn, type DrawnSlide, type Para, type Slide } from '@telloffice/format-slides/model';
import { I } from '../icons.tsx';

/** The text of a part: paragraphs, bullets and numbers, set as the size calculation assumes. */
export function Paras({ paras, size }: { paras: Para[]; size: number }) {
  return <>{paras.map((p, i) => (
    <p key={i} style={{ margin: 0, marginTop: i ? size * GAP : 0, lineHeight: LINE, paddingLeft: p.list ? `${(p.level + 1) * INDENT}em` : 0, position: 'relative' }}>
      {p.list && <span aria-hidden="true" style={{ position: 'absolute', left: `${(p.level + 1) * INDENT - 0.9}em`, width: '0.9em' }}>{p.list === 'bullet' ? (p.level ? '–' : '•') : `${p.n}.`}</span>}
      {p.runs.map((r, j) => { const s: CSSProperties = { fontWeight: r.bold ? 700 : undefined, fontStyle: r.italic ? 'italic' : undefined, ...(r.code ? { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '0.92em' } : {}), ...(r.href ? { textDecoration: 'underline', textUnderlineOffset: '0.15em' } : {}) }; return <span key={j} style={s}>{r.t}</span>; })}
    </p>))}</>;
}
export const textStyle = (d: Drawn): CSSProperties => ({ color: d.color, fontFamily: d.font, fontSize: d.size, fontWeight: d.weight, fontStyle: d.italic ? 'italic' : 'normal', textAlign: d.align, justifyContent: d.valign === 'middle' ? 'center' : d.valign === 'bottom' ? 'flex-end' : 'flex-start' });

/** What is inside the box of a part. The box itself (its place and size) belongs to the caller. */
export function PartBody({ d, line, hint = true }: { d: Drawn; line: string; hint?: boolean }) {
  if (d.kind === 'chart') {
    return <div className="sl-chart" role="img" aria-label={d.alt || 'Chart'} style={{ width: '100%', height: '100%', overflow: 'hidden' }} dangerouslySetInnerHTML={{ __html: d.url ?? '' }} />;
  }
  if (d.kind === 'image') {
    return d.url
      ? <img src={d.url} alt={d.alt} draggable={false} style={{ width: '100%', height: '100%', objectFit: d.fit, display: 'block' }} />
      : <div className="sl-hole" style={{ borderColor: line, color: d.color }}>{hint && <><I n="sl-picture" s={Math.max(14, Math.min(34, d.h / 5))} /><span style={{ fontSize: Math.max(9, Math.min(15, d.w / 18)) }}>{d.alt ? `Picture: ${d.alt}` : 'Add a picture'}</span></>}</div>;
  }
  if (d.kind === 'table') {
    const cols = Math.max(1, ...d.rows.map(r => r.length));
    return (
      <div className="sl-table" role="table" style={{ ...textStyle(d), gridTemplateColumns: `repeat(${cols}, 1fr)`, gridTemplateRows: `repeat(${d.rows.length || 1}, 1fr)` }}>
        {d.rows.map((r, ri) => (r.length === 1 && cols > 1 ? <div key={`${ri}-0`} role="cell" style={{ gridColumn: `1 / span ${cols}`, borderBottom: `1px solid ${line}` }}>{r[0]}</div> : Array.from({ length: cols }, (_, ci) => <div key={`${ri}-${ci}`} role="cell" style={{ borderBottom: `1px solid ${line}`, background: d.header && ri === 0 ? 'var(--sl-surface)' : undefined, fontWeight: d.header && ri === 0 ? 700 : undefined }}>{r[ci] ?? ''}</div>)))}
      </div>);
  }
  if (d.kind === 'shape' && (d.shape === 'line' || d.shape === 'arrow')) {
    const w = Math.max(1, d.lineWidth || 2), c = d.line ?? d.color, id = `a-${d.id}`;
    return (
      <svg width="100%" height="100%" viewBox={`0 0 ${Math.max(1, d.w)} ${Math.max(1, d.h)}`} preserveAspectRatio="none" style={{ overflow: 'visible', display: 'block' }}>
        {d.shape === 'arrow' && <defs><marker id={id} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill={c} /></marker></defs>}
        <line x1="0" y1="0" x2={Math.max(1, d.w)} y2={Math.max(1, d.h)} stroke={c} strokeWidth={w} strokeLinecap="round" vectorEffect="non-scaling-stroke" markerEnd={d.shape === 'arrow' ? `url(#${id})` : undefined} />
      </svg>);
  }
  const box: CSSProperties = d.kind === 'shape' ? { background: d.fill ?? undefined, border: d.line && d.lineWidth ? `${d.lineWidth}px solid ${d.line}` : undefined, borderRadius: d.shape === 'ellipse' ? '50%' : d.shape === 'rounded' ? 10 : 0 } : { background: d.fill ?? undefined, border: d.line && d.lineWidth ? `${d.lineWidth}px solid ${d.line}` : undefined };
  return <div className="sl-text" style={{ ...textStyle(d), ...box, padding: d.kind === 'text' ? PAD : 4 }}><Paras paras={d.paras} size={d.size} /></div>;
}

/** A slide at a scale. `children` are drawn on the slide, in its own coordinates, above the parts. */
export function SlideFrame({ slide, scale, children, parts, className, onPointerDown }: { slide: DrawnSlide; scale: number; children?: ReactNode; parts?(d: Drawn): ReactNode; className?: string; onPointerDown?(e: React.PointerEvent): void }) {
  const line = 'var(--sl-line)';
  return (
    <div className={`sl-frame${className ? ` ${className}` : ''}`} style={{ width: W * scale, height: H * scale }} onPointerDown={onPointerDown}>
      <div className="sl-page" style={{ width: W, height: H, transform: `scale(${scale})`, background: slide.background }}>
        {slide.parts.map(d => parts ? parts(d) : <div key={d.id} className="sl-part" style={{ left: d.x, top: d.y, width: d.w, height: d.h }}><PartBody d={d} line={line} hint={scale > 0.3} /></div>)}
        {children}
      </div>
    </div>);
}
/** The colours of a theme as CSS variables, for the parts that draw with them. */
export const themeVars = (id: string): CSSProperties => { const t = themeOf(id); return { '--sl-line': t.line, '--sl-surface': t.surface, '--sl-accent': t.accent } as CSSProperties; };

/** The scale at which a slide fills the width of an element. */
export function useFit<T extends HTMLElement>(pad = 0): [(el: T | null) => void, number] {
  // The element can come later than the component (a panel that opens), so it is kept as state and not as a ref.
  const [el, setEl] = useState<T | null>(null), [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    if (!el) return;
    const fit = () => setScale(Math.max(0.02, Math.min((el.clientWidth - pad * 2) / W, (el.clientHeight - pad * 2) / H || Infinity)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el, pad]);
  return [setEl, scale];
}

/** A slide of a deck, drawn small and not for use: in the list of slides, in a menu of layouts, on the Home screen. */
export function Mini({ slide, theme, width }: { slide: Slide; theme: string; width: number }) {
  return <div style={themeVars(theme)}><SlideFrame slide={drawSlide(themeOf(theme), slide)} scale={width / W} /></div>;
}

/** The miniature of a deck on the Home screen: its first slide. */
export function SlidesThumb({ data }: { data: { theme: string; count: number; slide: Slide | null } | null }) {
  const [ref, scale] = useFit<HTMLDivElement>();
  const drawn = data?.slide ? drawSlide(themeOf(data.theme), data.slide) : null;
  return (
    <div ref={ref} style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: drawn?.background ?? '#fff', display: 'flex', alignItems: 'center', ...(data ? themeVars(data.theme) : {}) }}>
      {drawn && scale > 0 && <SlideFrame slide={drawn} scale={scale} />}
      {/* A white slide on a white page needs its edge. */}
      <div style={{ position: 'absolute', inset: 0, borderRadius: 'inherit', boxShadow: 'inset 0 0 0 1px var(--line)', pointerEvents: 'none' }} />
    </div>);
}

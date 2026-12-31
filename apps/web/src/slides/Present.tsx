// Present mode: one slide fills the screen. With the speaker view, the person also sees the next slide, the notes and a clock.
import { useEffect, useRef, useState } from 'react';
import { H, W, drawSlide, shownParts, themeOf, type Slide } from '@telloffice/format-slides/model';
import { SlideFrame, themeVars, useFit } from './Slide.tsx';

const clock = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export function Present({ slides, theme, start, onClose }: { slides: Slide[]; theme: string; start: number; onClose(at: number): void }) {
  const first = slides[Math.min(start, slides.length - 1)];
  const [id, setId] = useState(first?.id ?? '');
  const [shown, setShown] = useState(0);
  const [moved, setMoved] = useState(true);
  const [past, setPast] = useState(false);
  const [aside, setAside] = useState(false);
  const [began] = useState(() => Date.now()), [now, setNow] = useState(() => Date.now());
  const box = useRef<HTMLDivElement>(null), closed = useRef(false), atRef = useRef(0), [stage, scale] = useFit<HTMLDivElement>(), [nextBox, nextScale] = useFit<HTMLDivElement>();
  const T = themeOf(theme);
  const found = slides.findIndex(s => s.id === id), at = found >= 0 ? found : Math.max(0, Math.min(slides.length - 1, start));
  atRef.current = at;
  const cur = slides[at], steps = cur?.steps ?? [];
  const finish = (n: number) => { if (closed.current) return; closed.current = true; onClose(n); };

  useEffect(() => {
    const el = box.current;
    el?.focus();
    el?.requestFullscreen?.().catch(() => { /* the show still works in the window */ });
    const left = () => { if (!document.fullscreenElement) finish(Math.max(0, atRef.current)); };
    document.addEventListener('fullscreenchange', left);
    return () => { document.removeEventListener('fullscreenchange', left); if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!aside) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [aside]);
  useEffect(() => { if (cur && cur.id !== id) setId(cur.id); if (shown > steps.length) setShown(steps.length); }, [cur, id, shown, steps.length]);

  const goSlide = (to: number, reveal: number) => {
    const s = slides[Math.max(0, Math.min(to, slides.length - 1))];
    if (!s) return;
    setPast(false); setMoved(s.id !== cur?.id); setId(s.id); setShown(Math.max(0, Math.min(reveal, (s.steps ?? []).length)));
  };
  const forward = () => {
    if (past) { finish(Math.max(0, at)); return; }
    if (!cur) { finish(0); return; }
    if (shown < steps.length) { setMoved(false); setShown(shown + 1); }
    else if (at < slides.length - 1) goSlide(at + 1, 0);
    else setPast(true);
  };
  const back = () => {
    if (past) { setPast(false); setShown(steps.length); return; }
    if (shown > 0) { setMoved(false); setShown(shown - 1); }
    else if (at > 0) goSlide(at - 1, (slides[at - 1]!.steps ?? []).length);
  };

  const key = (e: React.KeyboardEvent) => {
    const k = e.key;
    if (k === 'Escape') finish(Math.max(0, at));
    else if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || k === ' ' || k === 'Enter') forward();
    else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp' || k === 'Backspace') back();
    else if (k === 'Home') goSlide(0, 0);
    else if (k === 'End') goSlide(slides.length - 1, (slides[slides.length - 1]?.steps ?? []).length);
    else if (k === 's' || k === 'S' || k === 'n' || k === 'N') setAside(a => !a);
    else return;
    e.preventDefault();
  };
  const next = slides[at + 1], kind = moved && !past ? (cur?.transition ?? 'fade') : 'none';
  const faceSlide = cur ? { ...cur, parts: shownParts(cur, shown) } : null;
  const face = past || !cur ? <div className="end">End of the slides. Press a key to go back.</div> : faceSlide && scale > 0 ? <div key={cur.id} className={kind === 'none' ? undefined : kind} data-transition={kind}><SlideFrame slide={drawSlide(T, faceSlide)} scale={scale} /></div> : null;
  return (
    <div ref={box} className={`sl-show${aside ? ' aside' : ''}`} style={themeVars(theme)} tabIndex={-1} role="dialog" aria-label={`Slide ${Math.min(at + 1, slides.length)} of ${slides.length}`} onKeyDown={key} onClick={e => { if (!(e.target as HTMLElement).closest('button')) forward(); }}>
      <div className="now" ref={stage} style={aside ? undefined : { position: 'absolute', inset: 0 }}>{face}</div>
      {aside && <div className="sl-aside" onClick={e => e.stopPropagation()}>
        <div className="row"><span className="clock" aria-label="Time since the start">{clock(now - began)}</span><span>Slide {Math.min(at + 1, slides.length)} of {slides.length}</span></div>
        <h3>Next</h3>
        <div className="next" ref={nextBox} style={{ aspectRatio: `${W} / ${H}`, maxHeight: '28vh' }}>{next && nextScale > 0 ? <SlideFrame slide={drawSlide(T, next)} scale={nextScale} /> : <span className="keys">{at >= slides.length - 1 ? 'This is the last slide.' : ''}</span>}</div>
        <h3>Notes</h3>
        <div className="words">{cur?.notes.trim() || <span className="keys">This slide has no notes.</span>}</div>
        <div className="keys">Right arrow or Space: next slide. Left arrow: back. S: hide this view. Esc: end.</div>
        <button type="button" onClick={() => finish(Math.max(0, at))}>End the show</button>
      </div>}
    </div>);
}

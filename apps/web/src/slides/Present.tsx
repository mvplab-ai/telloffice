// Present mode: one slide fills the screen. With the speaker view, the person also sees the next slide, the notes and a clock.
import { useEffect, useRef, useState } from 'react';
import { H, W, drawSlide, themeOf, type Slide } from '@telloffice/format-slides/model';
import { SlideFrame, themeVars, useFit } from './Slide.tsx';

const clock = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export function Present({ slides, theme, start, onClose }: { slides: Slide[]; theme: string; start: number; onClose(at: number): void }) {
  // One past the last slide is the end, so that the last click does not close the show by surprise.
  const [at, setAt] = useState(Math.min(start, slides.length - 1));
  const [aside, setAside] = useState(false);
  const [began] = useState(() => Date.now()), [now, setNow] = useState(() => Date.now());
  const box = useRef<HTMLDivElement>(null), [stage, scale] = useFit<HTMLDivElement>(), [nextBox, nextScale] = useFit<HTMLDivElement>();
  const T = themeOf(theme), end = at >= slides.length, close = () => onClose(Math.min(at, slides.length - 1));
  const go = (to: number) => setAt(Math.max(0, Math.min(to, slides.length)));

  useEffect(() => {
    const el = box.current;
    el?.focus();
    el?.requestFullscreen?.().catch(() => { /* the show still works in the window */ });
    // Leaving the full screen with the key of the browser ends the show.
    const left = () => { if (!document.fullscreenElement) onClose(-1); };
    document.addEventListener('fullscreenchange', left);
    return () => { document.removeEventListener('fullscreenchange', left); if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!aside) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [aside]);

  const key = (e: React.KeyboardEvent) => {
    const k = e.key;
    if (k === 'Escape') close();
    else if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || k === ' ' || k === 'Enter') { if (end) close(); else go(at + 1); }
    else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp' || k === 'Backspace') go(at - 1);
    else if (k === 'Home') go(0);
    else if (k === 'End') go(slides.length - 1);
    else if (k === 's' || k === 'S' || k === 'n' || k === 'N') setAside(a => !a);
    else return;
    e.preventDefault();
  };
  const cur = slides[at], next = slides[at + 1];
  const face = end ? <div className="end">End of the slides. Press a key to go back.</div> : cur && scale > 0 ? <div key={cur.id} className="fade"><SlideFrame slide={drawSlide(T, cur)} scale={scale} /></div> : null;
  return (
    <div ref={box} className={`sl-show${aside ? ' aside' : ''}`} style={themeVars(theme)} tabIndex={-1} role="dialog" aria-label={`Slide ${Math.min(at + 1, slides.length)} of ${slides.length}`} onKeyDown={key} onClick={e => { if (!(e.target as HTMLElement).closest('button')) { if (end) close(); else go(at + 1); } }}>
      <div className="now" ref={stage} style={aside ? undefined : { position: 'absolute', inset: 0 }}>{face}</div>
      {aside && <div className="sl-aside" onClick={e => e.stopPropagation()}>
        <div className="row"><span className="clock" aria-label="Time since the start">{clock(now - began)}</span><span>Slide {Math.min(at + 1, slides.length)} of {slides.length}</span></div>
        <h3>Next</h3>
        <div className="next" ref={nextBox} style={{ aspectRatio: `${W} / ${H}`, maxHeight: '28vh' }}>{next && nextScale > 0 ? <SlideFrame slide={drawSlide(T, next)} scale={nextScale} /> : <span className="keys">{at >= slides.length - 1 ? 'This is the last slide.' : ''}</span>}</div>
        <h3>Notes</h3>
        <div className="words">{cur?.notes.trim() || <span className="keys">This slide has no notes.</span>}</div>
        <div className="keys">Right arrow or Space: next slide. Left arrow: back. S: hide this view. Esc: end.</div>
        <button type="button" onClick={close}>End the show</button>
      </div>}
    </div>);
}

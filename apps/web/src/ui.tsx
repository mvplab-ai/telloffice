// Toolbar parts shared by every format: icon buttons, pop-up panels, colour swatches and the font picker.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FONTS, FONT_GROUPS, FONT_SIZES, SOFT_COLOURS, TEXT_COLOURS, fontName } from '@telloffice/kernel/look';
import { I } from './icons.tsx';

export { SOFT_COLOURS, TEXT_COLOURS };
const hold = (e: React.MouseEvent) => e.preventDefault(); // keeps the selection in the editor while a control is pressed

/** A small toolbar button. Give an icon name, or `text` for a glyph such as x². */
export function B({ n, text, label, on, run, disabled }: { n?: string; text?: string; label: string; on?: boolean; run(): void; disabled?: boolean }) {
  return <button type="button" className={`ib${on ? ' on' : ''}`} aria-label={label} title={label} aria-pressed={on} disabled={disabled} onMouseDown={hold} onClick={run}>{n ? <I n={n} s={15} /> : <span className="glyph">{text}</span>}</button>;
}

/** A toolbar button that opens a small panel under it. `face` replaces the icon with any content, for a wider button. */
export function Pop({ icon, label, bar, face, cls, width = 208, children }: { icon?: string; label: string; bar?: string | null; face?: React.ReactNode; cls?: string; width?: number; children(close: () => void): React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState({ left: 0, top: 0, maxHeight: 400 });
  const wrap = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!open || !wrap.current) return;
    const r = wrap.current.getBoundingClientRect();
    setAt({ left: Math.max(8, Math.min(r.left, innerWidth - width - 8)), top: r.bottom + 6, maxHeight: Math.max(160, innerHeight - r.bottom - 20) });
  }, [open, width]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const shut = () => setOpen(false);
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc); addEventListener('resize', shut);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); removeEventListener('resize', shut); };
  }, [open]);
  return (
    <span className="pop" ref={wrap}>
      <button type="button" className={`${cls ?? (face ? 'pick' : `ib${bar !== undefined ? ' wbar' : ''}`)}${open ? ' on' : ''}`} aria-label={label} title={label} aria-haspopup="true" aria-expanded={open} onMouseDown={hold} onClick={() => setOpen(o => !o)}>
        {face ?? <I n={icon ?? 'more'} s={15} />}{bar !== undefined && <span className="bar" style={{ background: bar ?? 'var(--line2)' }} />}
      </button>
      {open && <div className="menu" style={{ ...at, width }} role="group" aria-label={label}>{children(() => setOpen(false))}</div>}
    </span>
  );
}

/** One line of a menu. `sep` draws a divider line in its place. */
export interface MenuItem { label?: string; hint?: string; icon?: string; on?: boolean; disabled?: boolean; sep?: boolean; run?(): void }
/** A word in the menu bar that opens a list of commands, as in any desktop app. */
export function Menu({ label, items, width = 236 }: { label: string; items: MenuItem[]; width?: number }) {
  return (
    <Pop label={label} cls="mbtn" face={label} width={width}>{close => (
      <div className="col" role="menu">{items.map((it, i) => it.sep ? <hr key={i} /> : (
        <button key={it.label} type="button" role="menuitem" className="mi row" disabled={it.disabled} onMouseDown={hold} onClick={() => { close(); it.run?.(); }}>
          <span className="ck">{it.on ? <I n="check" s={13} /> : it.icon ? <I n={it.icon} s={14} /> : null}</span><span className="grow">{it.label}</span>{it.hint && <kbd>{it.hint}</kbd>}
        </button>))}
      </div>)}
    </Pop>
  );
}
/** The Mac or Windows spelling of a shortcut: `key('B')` is ⌘B or Ctrl+B. */
export const key = (k: string, shift = false) => (navigator.platform.includes('Mac') ? `${shift ? '⇧' : ''}⌘${k}` : `Ctrl+${shift ? 'Shift+' : ''}${k}`);

export function Swatches({ colours, value, none, onPick }: { colours: [string, string][]; value: string | null; none: string; onPick(c: string | null): void }) {
  return (
    <>
      <button type="button" className="btn sm" style={{ width: '100%' }} onMouseDown={hold} onClick={() => onPick(null)}>{none}</button>
      <div className="swatches">
        {colours.map(([name, hex]) => <button key={hex} type="button" className={`sw${value?.toUpperCase() === hex ? ' on' : ''}`} style={{ background: hex }} aria-label={name} title={name} onMouseDown={hold} onClick={() => onPick(hex)} />)}
      </div>
      <label className="custom">Another colour<input type="color" value={/^#[0-9a-f]{6}$/i.test(value ?? '') ? value! : '#141413'} onChange={e => onPick(e.target.value.toUpperCase())} /></label>
    </>
  );
}
/** A colour button with its swatch panel. `icon` is "color" for text, "marker" for highlight, or any other icon. */
export function ColourPick({ icon, label, value, colours = TEXT_COLOURS, none = 'Automatic', onPick }: { icon: string; label: string; value: string | null; colours?: [string, string][]; none?: string; onPick(c: string | null): void }) {
  return <Pop icon={icon} label={label} bar={value}>{close => <Swatches colours={colours} value={value} none={none} onPick={c => { onPick(c); close(); }} />}</Pop>;
}

function FontList({ value, onPick }: { value: string; onPick(css: string | null): void }) {
  const [q, setQ] = useState('');
  const hits = FONTS.filter(f => f.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <>
      <input className="find" autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Find a font" aria-label="Find a font" onKeyDown={e => { if (e.key === 'Enter' && hits[0]) onPick(hits[0].css); }} />
      <div className="col list">
        {!q && <button type="button" className={`mi${value ? '' : ' on'}`} onMouseDown={hold} onClick={() => onPick(null)}>Default font</button>}
        {FONT_GROUPS.map(g => {
          const mine = hits.filter(f => f.group === g.id);
          return mine.length ? <div key={g.id} className="col"><h4>{g.label}</h4>{mine.map(f => <button key={f.name} type="button" className={`mi${f.css === value ? ' on' : ''}`} style={{ fontFamily: f.css, fontSize: 14 }} onMouseDown={hold} onClick={() => onPick(f.css)}>{f.name}</button>)}</div> : null;
        })}
        {hits.length === 0 && <p className="muted" style={{ padding: '6px 10px' }}>No font with that name.</p>}
      </div>
    </>
  );
}
/** The font picker: every bundled font shown in its own face, with a search box. `value` is the stored CSS value, or "" for the default. */
export function FontPick({ value, onPick, width = 132 }: { value: string; onPick(css: string | null): void; width?: number }) {
  return (
    <Pop label="Font" width={252} face={<><span className="grow" style={{ fontFamily: value || undefined }}>{value ? fontName(value) : 'Default font'}</span><I n="down" s={13} /></>}>
      {close => <FontList value={value} onPick={css => { onPick(css); close(); }} />}
    </Pop>
  );
}
/** Font size in points. `value` is "" for the default. */
export function SizePick({ value, onPick, id = 'tsize', auto = 'Auto' }: { value: string; onPick(points: number | null): void; id?: string; auto?: string }) {
  return (
    <>
      <label className="vh" htmlFor={id}>Font size</label>
      <select id={id} style={{ width: 56 }} value={value} title="Font size, in points" onChange={e => onPick(e.target.value ? Number(e.target.value) : null)}>
        <option value="">{auto}</option>
        {value && !FONT_SIZES.includes(Number(value)) && <option value={value}>{value}</option>}
        {FONT_SIZES.map(n => <option key={n} value={String(n)}>{n}</option>)}
      </select>
    </>
  );
}

/** A question that needs an answer before the work goes on: a confirmation, or one value to type. */
export interface AskOptions { title: string; body?: string; ok: string; danger?: boolean; field?: { label: string; value?: string; placeholder?: string; type?: 'text' | 'url' | 'password' } }
const asks = new EventTarget();
/** With a `field`, resolves to the typed text, or null when cancelled. Without one, resolves to true or false. */
export function ask(o: AskOptions & { field: NonNullable<AskOptions['field']> }): Promise<string | null>;
export function ask(o: AskOptions): Promise<boolean>;
export function ask(o: AskOptions): Promise<string | boolean | null> {
  return new Promise(done => asks.dispatchEvent(new CustomEvent('ask', { detail: { o, done } })));
}

/** Shows the questions from `ask`. Mounted once, at the top of the app. */
export function Asks() {
  const [cur, setCur] = useState<{ o: AskOptions; done(v: string | boolean | null): void } | null>(null);
  const [val, setVal] = useState('');
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const on = (e: Event) => { const d = (e as CustomEvent).detail as NonNullable<typeof cur>; setVal(d.o.field?.value ?? ''); setCur(d); };
    asks.addEventListener('ask', on);
    return () => asks.removeEventListener('ask', on);
  }, []);
  useEffect(() => { if (cur && box.current && !box.current.open) box.current.showModal(); }, [cur]);
  if (!cur) return null;
  const { o } = cur, no = o.field ? null : false;
  const end = (v: string | boolean | null) => { box.current?.close(); setCur(null); cur.done(v); };
  return (
    <dialog ref={box} className="ask" aria-labelledby="ask-t" onCancel={e => { e.preventDefault(); end(no); }}>
      {/* noValidate: an address without https:// is fine, the caller adds it. */}
      <form noValidate onSubmit={e => { e.preventDefault(); end(o.field ? val.trim() : true); }}>
        <h2 id="ask-t">{o.title}</h2>
        {o.body && <p className="muted">{o.body}</p>}
        {o.field && <div className="fld"><label htmlFor="ask-f">{o.field.label}</label><input className="inp" id="ask-f" type={o.field.type === 'password' ? 'password' : 'text'} inputMode={o.field.type === 'url' ? 'url' : undefined} autoFocus autoComplete="off" spellCheck={false} value={val} placeholder={o.field.placeholder} onChange={e => setVal(e.target.value)} /></div>}
        <div className="row ask-b">
          <button type="button" className="btn" onClick={() => end(no)}>Cancel</button>
          <button type="submit" className={`btn ${o.danger ? 'bad' : 'pri'}`} autoFocus={!o.field} disabled={!!o.field && !val.trim()}>{o.ok}</button>
        </div>
      </form>
    </dialog>
  );
}

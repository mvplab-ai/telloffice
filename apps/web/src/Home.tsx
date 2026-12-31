// Home: tell the agent what to make, start a blank file, pick a template, or open a file.
import { useEffect, useRef, useState } from 'react';
import { FORMATS, formatLabel, type FileSummary, type Format, type Run, type TemplateCard } from '@telloffice/kernel';
import { ago, api, go, link } from './lib.ts';
import { I } from './icons.tsx';
import { useShared } from './App.tsx';
import { READY, UI } from './views.tsx';
import { DocThumb } from './DocEditor.tsx';

const ready = FORMATS.filter(f => READY.includes(f.id));

/** The miniature for a tab of any format. */
export function Thumb({ format, data, name, preview, page }: { format: Format; data: unknown; name?: string; preview?: string; page?: unknown }) {
  const T = UI[format]?.Thumb;
  if (format === 'doc') return <DocThumb data={Array.isArray(data) ? data : [{ t: 'heading', level: 1, text: name ?? '' }, { t: 'paragraph', text: (preview ?? '').slice(0, 260) }]} page={page} />;
  if (data && T) return <T data={data} />;
  return <DocThumb data={[{ t: 'heading', level: 1, text: name ?? '' }, { t: 'paragraph', text: (preview ?? '').slice(0, 260) }]} />;
}

export function Home() {
  const { current, providers, meta } = useShared();
  const kinds = [...new Set(Object.values(meta?.files ?? {}).flatMap(f => f.imports.map(i => i.ext)))];
  const picker = useRef<HTMLInputElement>(null);
  /** Opens a file made in another program (Word, Excel, plain text) as a new TellOffice file. */
  async function open(file: File | undefined) {
    if (!file) return;
    setError('');
    try {
      const res = await fetch('/api/import', { method: 'POST', headers: { 'x-file-name': encodeURIComponent(file.name), 'content-type': 'application/octet-stream' }, body: file });
      const body = await res.json().catch(() => ({})) as { id?: string; error?: string; skipped?: number; skippedKinds?: Record<string, number> };
      if (!res.ok || !body.id) throw new Error(body.error ?? 'That file could not be opened.');
      if (body.skipped) { const kinds = Object.entries(body.skippedKinds ?? {}).map(([k, n]) => `${n} ${k}`).join(', '); setSkip({ id: body.id, text: `${body.skipped} item${body.skipped === 1 ? ' was' : 's were'} not imported${kinds ? `: ${kinds}` : ''}.` }); }
      else go(`/f/${body.id}`);
    } catch (e) { setError((e as Error).message); }
    if (picker.current) picker.current.value = '';
  }
  const [skip, setSkip] = useState<{ id: string; text: string } | null>(null);
  const [files, setFiles] = useState<FileSummary[] | null>(null);
  const [templates, setTemplates] = useState<TemplateCard[]>([]);
  const [format, setFormat] = useState<Format>('doc');
  const [show, setShow] = useState<Format | 'all'>('all');
  const [more, setMore] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sure, setSure] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  const load = () => api<FileSummary[]>('/files').then(setFiles).catch(e => setError(e.message));
  useEffect(() => { void load(); api<TemplateCard[]>('/templates').then(setTemplates).catch(() => {}); box.current?.focus(); }, []);

  async function start() {
    const prompt = text.trim();
    if (!prompt || busy) return;
    setBusy(true); setError('');
    try {
      const file = await api<FileSummary>('/files', { json: { prompt, format } });
      await api<Run>(`/tabs/${file.tabs[0]!.id}/runs`, { json: { instruction: prompt } });
      go(`/f/${file.id}`);
    } catch (e) { setError((e as Error).message); setBusy(false); void load(); }
  }
  async function make(json: { format: Format; name?: string } | { template: string }) {
    setError('');
    try { const file = await api<FileSummary>('/files', { json: 'template' in json ? json : { name: `Untitled ${UI[json.format]?.noun ?? 'file'}`, ...json } }); go(`/f/${file.id}`); }
    catch (e) { setError((e as Error).message); }
  }
  async function remove(id: string) { if (sure !== id) { setSure(id); return; } await api(`/files/${id}`, { method: 'DELETE' }); setSure(''); void load(); }

  const shown = templates.filter(t => show === 'all' || t.format === show);
  const visible = more ? shown : shown.slice(0, 8);
  return (
    <main className="hmain"><div>
      <h1 className="title">What should the agent make?</h1>
      <div className="comp big" style={{ marginTop: 20 }}>
        <label className="vh" htmlFor="brief">Describe what you need</label>
        <textarea id="brief" ref={box} value={text} onChange={e => setText(e.target.value)} placeholder="Describe what you need. The agent drafts it, and you steer from there."
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void start(); } }} />
        <div className="bar">
          {FORMATS.map(f => { const on = READY.includes(f.id); return <button key={f.id} className={`chip${f.id === format ? ' on' : ''}`} disabled={!on} aria-pressed={f.id === format} title={on ? `The agent makes a ${UI[f.id]?.noun ?? f.label.toLowerCase()}` : `${f.label} is on the roadmap`} onClick={() => { setFormat(f.id); box.current?.focus(); }}><I n={f.id} s={14} />{f.label}</button>; })}
          <button className="send" aria-label="Start" style={{ marginLeft: 'auto' }} disabled={!text.trim() || busy || !current} onClick={start}>{busy ? <span className="spin" style={{ borderColor: 'transparent', borderTopColor: 'currentColor' }} /> : <I n="up" />}</button>
        </div>
      </div>
      {providers !== null && !current && <p className="notice" style={{ marginTop: 14 }}><I n="alert" s={16} style={{ marginTop: 1 }} /><span>The agent needs a model before it can write. <a {...link('/models')}>Connect a model</a>, using your own key or a model on this machine.</span></p>}
      {error && <p className="notice err" role="alert" style={{ marginTop: 14 }}><I n="alert" s={16} style={{ marginTop: 1 }} />{error}</p>}
      {skip && <p className="notice" role="status" style={{ marginTop: 14 }}><I n="alert" s={16} style={{ marginTop: 1 }} /><span>{skip.text} <button className="btn sm" onClick={() => go(`/f/${skip.id}`)}>Open the deck</button></span></p>}
      <div className="row" style={{ gap: 6, marginTop: 14, flexWrap: 'wrap' }}>
        <span className="muted" style={{ fontSize: 12.5, marginRight: 4 }}>Try</span>
        {(UI[format]?.examples ?? []).map(t => <button key={t} className="ghost try" onClick={() => { setText(t); box.current?.focus(); }}>{t}</button>)}
      </div>

      <h2 className="sec">Start blank</h2>
      <div className="mks">
        {ready.map(f => { const u = UI[f.id]!; return (
          <button key={f.id} className="mk" onClick={() => make({ format: f.id })}>
            <span className="ic" style={{ background: u.tint[0], color: u.tint[1] }}><I n={f.id} s={18} /></span>
            <span><b>{f.label}</b><span className="s">{u.blurb}</span></span>
          </button>); })}
        {kinds.length > 0 && <button className="mk" onClick={() => picker.current?.click()}>
          <span className="ic" style={{ background: 'var(--hover)', color: 'var(--ink2)' }}><I n="upload" s={18} /></span>
          <span><b>Open a file</b><span className="s">From your computer: {kinds.map(k => `.${k}`).join(', ')}</span></span>
          <input ref={picker} type="file" hidden accept={kinds.map(k => `.${k}`).join(',')} onChange={e => void open(e.target.files?.[0])} />
        </button>}
      </div>

      {templates.length > 0 && <>
        <div className="row sec" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <h2>Start from a template</h2>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <button className={`chip${show === 'all' ? ' on' : ''}`} aria-pressed={show === 'all'} onClick={() => { setShow('all'); setMore(false); }}>All</button>
            {ready.filter(f => templates.some(t => t.format === f.id)).map(f => <button key={f.id} className={`chip${show === f.id ? ' on' : ''}`} aria-pressed={show === f.id} onClick={() => { setShow(f.id); setMore(false); }}><I n={f.id} s={14} />{f.plural}</button>)}
          </div>
        </div>
        <div className="grid3">
          {visible.map(t => (
            <button key={t.id} className="file tpl" onClick={() => make({ template: t.id })} aria-label={`Start from the ${t.name} template`}>
              <div className="thumb"><Thumb format={t.format} data={t.thumb} name={t.name} /></div>
              <div>
                <div className="n">{t.name}</div>
                <div className="m"><I n={t.format} s={13} /><span>{formatLabel(t.format)} · {t.category}</span></div>
                <div className="d">{t.description}</div>
              </div>
            </button>
          ))}
        </div>
        {shown.length > 8 && <div className="row" style={{ justifyContent: 'center', marginTop: 22 }}><button className="btn sm" onClick={() => setMore(m => !m)}>{more ? 'Show fewer' : `Show all ${shown.length} templates`}</button></div>}
      </>}

      <h2 className="sec">Your files</h2>
      {files?.length === 0 && <div className="empty">Nothing here yet. Describe what you need above, start blank, or pick a template.</div>}
      <div className="grid3">
        {files?.map(f => { const first = f.tabs[0]?.format ?? 'doc'; return (
          <div className="file" key={f.id}>
            <a {...link(`/f/${f.id}`)} aria-label={`Open ${f.name}`}>
              <div className="thumb"><Thumb format={first} data={f.thumb} name={f.name} preview={f.preview} page={f.page} /></div>
            </a>
            <div>
              <a className="n" {...link(`/f/${f.id}`)} style={{ display: 'block' }}>{f.name}</a>
              <div className="m">{f.tabs.slice(0, 4).map(t => <span key={t.id} className="row" style={{ gap: 5 }}><I n={t.format} s={13} />{f.tabs.length === 1 ? formatLabel(t.format) : null}</span>)}{f.tabs.length > 1 && <span>{f.tabs.length} tabs</span>}</div>
              <div className="m">{f.lastRun?.status === 'running' ? <><span className="spin" /><span>Agent is working</span></> : <span>Changed {ago(f.updatedAt)}</span>}</div>
            </div>
            <button className={`btn sm del${sure === f.id ? ' sure' : ''}`} onClick={() => remove(f.id)} onBlur={() => setSure('')} aria-label={sure === f.id ? `Delete ${f.name} for good` : `Delete ${f.name}`}>
              {sure === f.id ? 'Delete for good?' : <I n="trash" s={14} />}
            </button>
          </div>); })}
      </div>
    </div></main>
  );
}

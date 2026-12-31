// One file: its tabs, the editor for the tab that is open, the instruction box, comments and the activity list.
// Everything specific to a format lives in that format's view; this page is the same for all of them.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CHATGPT_USAGE_URL, FORMATS, formatLabel, type FileSummary, type Format, type Run, type Tab } from '@telloffice/kernel';
import { ago, api, go, link } from './lib.ts';
import { AgentBadge, I } from './icons.tsx';
import { Logo, useShared } from './App.tsx';
import { useLive, type SaveState } from './live.ts';
import { Pop } from './ui.tsx';
import { READY, UI, type ViewNote, type ViewScope } from './views.tsx';
import { Comments, useThreads } from './Comments.tsx';

const SAVE: Record<SaveState, string> = { connecting: 'Opening', saved: 'Saved', saving: 'Saving', offline: 'Offline. Your edits are kept and sent when the server is back' };

/** A change that a program or another agent made, not the agent inside TellOffice. */
const direct = (r: Run) => r.model === 'API' || r.model === 'MCP';
/** The first thing such a change did, and how many more it did. */
const firstLine = (summary: string | null) => { const lines = (summary ?? 'Done').split('\n').filter(Boolean).map(l => l.replace(/\s*\[[a-z]+_\w+\]/g, '').replace(/\s*Its parts:.*$/, '')); return lines.length > 1 ? `${lines[0]} And ${lines.length - 1} more change${lines.length === 2 ? '' : 's'}.` : lines[0] ?? 'Done'; };

export function FilePage({ fileId, tabId: wanted }: { fileId: string; tabId?: string }) {
  const { current } = useShared();
  const [file, setFile] = useState<FileSummary | null>(null);
  const [missing, setMissing] = useState(false);
  const [name, setName] = useState('');
  const [runs, setRuns] = useState<Run[]>([]);
  const [save, setSave] = useState<SaveState>('connecting');
  const [text, setText] = useState('');
  const [scope, setScope] = useState<ViewScope | null>(null);
  const [empty, setEmpty] = useState(false);
  const [where, setWhere] = useState<string | null>(null);
  const [whole, setWhole] = useState(false);
  const [error, setError] = useState('');
  const [side, setSide] = useState<'activity' | 'comments' | null>(() => (innerWidth > 1100 ? 'activity' : null));
  const [thread, setThread] = useState<string | null>(null);
  const [draft, setDraft] = useState<ViewScope | null>(null);
  const [menus, setMenus] = useState<HTMLElement | null>(null);
  const [, tick] = useState(0);
  const box = useRef<HTMLTextAreaElement>(null);
  const tab: Tab | undefined = file?.tabs.find(t => t.id === wanted) ?? file?.tabs[0];
  const tabId = tab?.id;
  const ui = tab ? UI[tab.format] : undefined;

  useEffect(() => { api<FileSummary>(`/files/${fileId}`).then(f => { setFile(f); setName(f.name); document.title = `${f.name} · TellOffice`; }).catch(() => setMissing(true)); }, [fileId]);
  useEffect(() => { setRuns([]); setScope(null); setWhole(false); setError(''); setThread(null); setDraft(null); if (tabId) api<Run[]>(`/tabs/${tabId}/runs`).then(setRuns).catch(() => {}); }, [tabId]);
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 30_000); return () => clearInterval(t); }, []);
  useEffect(() => { const on = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); box.current?.focus(); } }; addEventListener('keydown', on); return () => removeEventListener('keydown', on); }, []);

  const onRun = useCallback((run: Run) => setRuns(rs => (rs.some(r => r.id === run.id) ? rs.map(r => (r.id === run.id ? run : r)) : [run, ...rs])), []);
  const live = useLive(tabId, onRun, setSave);
  const working = runs.find(r => r.status === 'running');
  const tinted = useMemo(() => [...new Set(runs.filter(r => r.status === 'running' || (r.decision === 'pending' && r.canUndo)).flatMap(r => r.changed))], [runs]);
  const scoped = !!scope && !whole;
  const threads = useThreads(live?.doc);
  const openCount = threads.filter(t => !t.resolved).length;
  const notes = useMemo<ViewNote[]>(() => threads.filter(t => t.blockIds.length && (!t.resolved || t.id === thread)).map(t => ({ id: t.id, blockIds: t.blockIds, text: t.text, open: !t.resolved, active: t.id === thread })), [threads, thread]);
  const noun = ui?.noun ?? 'tab';
  // A comment is about the selection, or about the whole tab when nothing is selected.
  const comment = useCallback((given?: ViewScope) => { const s = given?.blockIds ? given : scope; setDraft(s ?? { chip: `Whole ${noun}`, label: `the whole ${noun}`, blockIds: [], text: null }); setThread(null); setSide('comments'); }, [scope, noun]);
  const onNote = useCallback((id: string) => { setThread(id); setDraft(null); setSide('comments'); }, []);
  useEffect(() => { if (!scope) setWhole(false); }, [scope]);

  async function rename() {
    const next = name.trim();
    if (!file || !next || next === file.name) { setName(file?.name ?? ''); return; }
    setFile(await api<FileSummary>(`/files/${file.id}`, { method: 'PATCH', json: { name: next } })); document.title = `${next} · TellOffice`;
  }
  async function send(instruction = text) {
    instruction = instruction.trim();
    if (!instruction || !tabId || working) return;
    setError('');
    try {
      onRun(await api<Run>(`/tabs/${tabId}/runs`, { json: { instruction, scope: scoped && scope ? { label: scope.label, blockIds: scope.blockIds, text: scope.text ?? null } : null, where } }));
      setText(''); setSide(s => s ?? (innerWidth > 1100 ? 'activity' : null));
    } catch (e) { setError((e as Error).message); }
  }
  async function act(run: Run, what: 'keep' | 'undo' | 'restore' | 'stop') {
    setError('');
    try { const r = await api<Run | { ok: true }>(`/runs/${run.id}/${what}`, { method: 'POST' }); if ('id' in r) onRun(r); }
    catch (e) { setError((e as Error).message); if (tabId) api<Run[]>(`/tabs/${tabId}/runs`).then(setRuns).catch(() => {}); }
  }
  async function addTab(format: Format) {
    if (!file) return;
    try { const r = await api<{ file: FileSummary; tab: Tab }>(`/files/${file.id}/tabs`, { json: { format } }); setFile(r.file); go(`/f/${file.id}/${r.tab.id}`); }
    catch (e) { setError((e as Error).message); }
  }
  async function deckFromDoc(from: string, into?: string) {
    if (!file) return;
    setError('');
    try {
      const r = await api<{ file: FileSummary; tab: Tab }>(`/tabs/${from}/deck-from-doc`, { json: into ? { from_tab: from, into_tab: into } : { from_tab: from } });
      setFile(r.file); go(`/f/${file.id}/${r.tab.id}`);
    } catch (e) { setError((e as Error).message); }
  }
  async function renameTab(t: Tab, title: string) { if (title.trim() && title.trim() !== t.title) setFile(await api<FileSummary>(`/tabs/${t.id}`, { method: 'PATCH', json: { title: title.trim() } })); }
  async function deleteTab(t: Tab) { const f = await api<FileSummary>(`/tabs/${t.id}`, { method: 'DELETE' }); setFile(f); go(`/f/${f.id}/${f.tabs[0]!.id}`); }

  if (missing) return <div className="app"><header className="top"><Logo /></header><main className="hmain"><div><h1 className="title">This file does not exist</h1><p className="muted" style={{ marginTop: 10, fontSize: 14 }}>It may have been deleted. <a {...link('/')} style={{ textDecoration: 'underline' }}>Go to your files</a></p></div></main></div>;

  const dock = (
    <div className="dock"><div>
      {error && <p className="notice err" role="alert"><I n="alert" s={16} style={{ marginTop: 1 }} /><span>{error}{error.includes('Models screen') && <> <a {...link('/models')}>Open Models</a></>}</span></p>}
      {ui && !working && !text && <div className="row chips" style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>{(scoped ? ui.suggest.selected : empty ? ui.suggest.empty : ui.suggest.some).map(s => <button key={s} className="chip" onClick={() => { if (empty && !scoped && ui.emptyAsks) { setText(`${s}: `); box.current?.focus(); } else void send(s); }}>{s}</button>)}</div>}
      <div className="comp">
        <label className="vh" htmlFor="ask">Instruction for the agent</label>
        <textarea id="ask" ref={box} rows={1} value={text} onChange={e => setText(e.target.value)} placeholder={scoped ? ui?.askSelected : ui?.ask}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} />
        <div className="bar">
          <button className="chip" disabled={!scope} onClick={() => setWhole(w => !w)} title={scope ? `Switch between the selection and the whole ${noun}` : `Select part of the ${noun} to limit the agent to it`}>{scoped && scope ? `Selection: ${scope.chip}` : `Whole ${noun}`}</button>
          <button className="chip" onClick={() => comment()} title={scope ? 'Comment on the selection: ask the agent about just this part, or leave a note' : `Comment on the whole ${noun}`}><I n="comment" s={14} />Comment</button>
          {current?.kind === 'chatgpt' && <span className="planlnk" style={{ marginLeft: 'auto' }}>Using ChatGPT plan · <a href={CHATGPT_USAGE_URL} target="_blank" rel="noreferrer">Manage usage</a></span>}
          <a className="ghost" style={current?.kind === 'chatgpt' ? undefined : { marginLeft: 'auto' }} {...link('/models')}>{current ? current.model : 'Connect a model'}</a>
          <span className="kbd" aria-hidden="true">{navigator.platform.includes('Mac') ? '⌘K' : 'Ctrl K'}</span>
          {working ? <button className="send" aria-label="Stop the agent" style={{ marginLeft: 4 }} onClick={() => act(working, 'stop')}><I n="stop" s={14} /></button>
            : <button className="send" aria-label="Send" style={{ marginLeft: 4 }} disabled={!text.trim()} onClick={() => send()}><I n="up" /></button>}
        </div>
      </div>
    </div></div>
  );

  return (
    <div className="app">
      <header className="top">
        <Logo />
        <div className="ttl"><div className="crumb"><a {...link('/')}>Files</a><i>/</i>
          <label className="vh" htmlFor="fname">File name</label>
          <input id="fname" value={name} onChange={e => setName(e.target.value)} onBlur={rename} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setName(file?.name ?? ''); e.currentTarget.blur(); } }} />
          <span className="saved" role="status">{SAVE[save]}</span>
        </div><div className="menus" ref={setMenus} /></div>
        <nav className="tabs" aria-label="Tabs in this file" style={{ marginLeft: 12 }}>
          {file?.tabs.map(t => t.id === tabId
            ? <span key={t.id} className="tab on" aria-current="page"><I n={t.format} s={15} />{t.title}
                <Pop icon="down" label={`Rename or delete the ${t.title} tab`} width={236}>{close => <TabMenu tab={t} only={file.tabs.length < 2} onRename={v => { void renameTab(t, v); close(); }} onDelete={() => { close(); void deleteTab(t); }} />}</Pop></span>
            : <a key={t.id} className="tab" {...link(`/f/${fileId}/${t.id}`)}><I n={t.format} s={15} />{t.title}</a>)}
          <Pop icon="plus" label="Add a tab to this file" width={236}>{close => (
            <div className="col"><h4>Add to this file</h4>
              {FORMATS.filter(f => READY.includes(f.id)).map(f => <button key={f.id} type="button" className="mi row" style={{ gap: 9 }} onClick={() => { close(); void addTab(f.id); }}><I n={f.id} s={15} />{f.label}</button>)}
            </div>)}</Pop>
          {(tab?.format === 'doc' || tab?.format === 'slides') && file && <Pop icon="slides" label="Deck from a doc" width={260}>{close => {
            const docs = file.tabs.filter(t => t.format === 'doc'), decks = file.tabs.filter(t => t.format === 'slides');
            return <div className="col"><h4>Deck from a doc</h4>
              {tab.format === 'doc' && <button type="button" className="mi" onClick={() => { close(); void deckFromDoc(tab.id); }}>New deck from this doc</button>}
              {tab.format === 'doc' && decks.map(d => <button key={d.id} type="button" className="mi" onClick={() => { close(); void deckFromDoc(tab.id, d.id); }}>Add this doc to {d.title}</button>)}
              {tab.format === 'slides' && docs.map(d => <button key={`n-${d.id}`} type="button" className="mi" onClick={() => { close(); void deckFromDoc(d.id); }}>New deck from {d.title}</button>)}
              {tab.format === 'slides' && docs.map(d => <button key={d.id} type="button" className="mi" onClick={() => { close(); void deckFromDoc(d.id, tab.id); }}>Add {d.title} to this deck</button>)}
              {!docs.length && <p className="muted" style={{ fontSize: 12.5, padding: '4px 8px' }}>This file has no doc tab.</p>}
            </div>;
          }}</Pop>}
        </nav>
        <div className="row" style={{ marginLeft: 'auto', gap: 8 }}>
          {working && <div className="status" role="status"><span className="spin" />{working.activity ?? 'Thinking'}</div>}
          <button className={`ib cmb${side === 'comments' ? ' on' : ''}`} aria-label={`Comments${openCount ? `, ${openCount} open` : ''}`} aria-pressed={side === 'comments'} title="Comments" onClick={() => setSide(s => (s === 'comments' ? null : 'comments'))}><I n="comment" />{openCount > 0 && <b>{openCount}</b>}</button>
          <button className={`ib${side === 'activity' ? ' on' : ''}`} aria-label="Activity" aria-pressed={side === 'activity'} title="Activity" onClick={() => setSide(s => (s === 'activity' ? null : 'activity'))}><I n="history" /></button>
        </div>
      </header>
      <div className="body">
        {tab && live && ui
          ? <ui.View key={tab.id} tabId={tab.id} doc={live.doc} provider={live.provider} tinted={tinted} dock={dock} menus={menus} onScope={setScope} onEmpty={setEmpty} onWhere={setWhere} notes={notes} onNote={onNote} onComment={comment} />
          : <main className="main"><div className="scroll"><p className="muted" style={{ marginTop: 40, fontSize: 14 }}>{tab && !ui ? `${formatLabel(tab.format)} is not built yet.` : 'Opening'}</p></div></main>}
        {side === 'comments' && live && tabId && <aside className="side" aria-label="Comments">
          <Comments doc={live.doc} tabId={tabId} noun={noun} runs={runs} where={where} hasModel={!!current} threads={threads} active={thread} setActive={setThread} draft={draft} setDraft={setDraft} onRun={onRun} act={act} />
        </aside>}
        {side === 'activity' && <aside className="side" aria-label="Activity">
          <h2>Activity</h2>
          {runs.length === 0 && <p className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>Nothing yet. What the agent does in this {noun} is listed here, newest first.</p>}
          {runs.map(r => (
            <div className="run" key={r.id}>
              {r.status === 'running' ? <span className="mark work"><span className="spin" /></span> : r.status === 'done' && r.decision !== 'undone' ? <span className="mark done"><I n="check" s={11} style={{ strokeWidth: 2.6 }} /></span> : <span className="mark off"><I n={r.status === 'failed' ? 'alert' : r.decision === 'undone' ? 'undo' : 'stop'} s={11} /></span>}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="t">{r.status === 'running' ? (r.activity ?? 'Thinking') : r.status === 'failed' ? 'Could not finish' : direct(r) ? firstLine(r.summary) : (r.summary ?? 'Done')}</div>
                {r.status === 'failed' && r.error && <div className="d err">{r.error}</div>}
                <div className="d">{r.model === 'MCP' ? 'An agent did this through MCP' : r.model === 'API' ? 'A program did this through the API' : 'You asked'}: “{r.instruction}”{r.scopeLabel ? `, on ${r.scopeLabel.startsWith('“') ? r.scopeLabel : r.scopeLabel.toLowerCase()}` : ''}</div>
                <div className="f">
                  {r.status === 'running' ? <><span className="sp" style={{ color: 'var(--acc-ink)', fontWeight: 500 }}>Working now</span><button className="btn sm" onClick={() => act(r, 'stop')}>Stop</button></>
                    : <><span className="sp">{r.decision === 'undone' ? 'Undone' : ago(r.finishedAt ?? r.createdAt)}</span>
                      {r.decision === 'pending' && r.canUndo && <><button className="btn sm acc" onClick={() => act(r, 'keep')}><I n="check" s={13} />Keep</button><button className="btn sm" onClick={() => act(r, 'undo')}><I n="undo" s={13} />Undo</button></>}
                      {r.decision === 'pending' && !r.canUndo && r.changed.length > 0 && !direct(r) && <button className="btn sm" title={`Puts the ${noun} back to how it was before this run. Edits made since are removed too.`} onClick={() => act(r, 'restore')}>Restore the version before</button>}</>}
                </div>
              </div>
            </div>
          ))}
          <p className="note"><span className="row" style={{ gap: 7 }}><AgentBadge size={16} />Each agent run is one step you can undo.</span></p>
        </aside>}
      </div>
    </div>
  );
}

function TabMenu({ tab, only, onRename, onDelete }: { tab: Tab; only: boolean; onRename(title: string): void; onDelete(): void }) {
  const [title, setTitle] = useState(tab.title);
  const [sure, setSure] = useState(false);
  return (
    <>
      <div className="fld"><label htmlFor="tabname">Tab name</label>
        <input id="tabname" className="inp" autoFocus value={title} maxLength={80} onChange={e => setTitle(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') onRename(title); }} /></div>
      <button type="button" className="btn sm pri" disabled={!title.trim()} onClick={() => onRename(title)}>Rename</button>
      <button type="button" className="btn sm" disabled={only} title={only ? 'A file needs at least one tab' : undefined} onClick={() => (sure ? onDelete() : setSure(true))}><I n="trash" s={13} />{sure ? 'Delete this tab for good?' : 'Delete tab'}</button>
    </>
  );
}

// The comments list of a tab. A comment is anchored to a part of the content and is either an instruction for the
// agent, which answers in the thread, or a note for people. The threads live in the tab's own live document.
import { useEffect, useRef, useState } from 'react';
import type * as Y from 'yjs';
import type { Run } from '@telloffice/kernel';
import { addMessage, commentsMap, linkRun, listThreads, removeThread, setResolved, startThread, type CommentThread } from '@telloffice/kernel/comments';
import { ago, api } from './lib.ts';
import { AgentBadge, I } from './icons.tsx';
import { useYjs } from './live.ts';
import type { ViewScope } from './views.tsx';

export const useThreads = (doc: Y.Doc | undefined): CommentThread[] => { useYjs(doc ? commentsMap(doc) : null); return doc ? listThreads(doc) : []; };
const NAME = 'telloffice.name';
export const myName = () => localStorage.getItem(NAME)?.trim() || 'You';

interface Props {
  doc: Y.Doc; tabId: string; noun: string; runs: Run[]; where: string | null; hasModel: boolean;
  threads: CommentThread[]; active: string | null; setActive(id: string | null): void;
  /** The part a new comment is being written about, or null when none is being written. */
  draft: ViewScope | null; setDraft(s: ViewScope | null): void;
  onRun(run: Run): void; act(run: Run, what: 'keep' | 'undo' | 'stop'): void;
}

export function Comments({ doc, tabId, noun, runs, where, hasModel, threads, active, setActive, draft, setDraft, onRun, act }: Props) {
  const [showDone, setShowDone] = useState(false);
  const [name, setName] = useState(myName);
  const [error, setError] = useState('');
  const open = threads.filter(t => !t.resolved), done = threads.filter(t => t.resolved);
  const list = (showDone ? done : open).slice().reverse();
  useEffect(() => { if (active && done.some(t => t.id === active)) setShowDone(true); else if (active && open.some(t => t.id === active)) setShowDone(false); }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Hands a message to the agent: the run is tied to the thread, and the server posts the agent's answer there. */
  async function ask(thread: CommentThread, messageId: string, body: string) {
    setError('');
    try {
      const run = await api<Run>(`/tabs/${tabId}/runs`, { json: { instruction: body, scope: thread.blockIds.length ? { label: thread.label, blockIds: thread.blockIds, text: thread.text } : null, where, thread: thread.id } });
      linkRun(doc, thread.id, messageId, run.id);
      onRun(run);
    } catch (e) { setError((e as Error).message); }
  }
  function begin(body: string, toAgent: boolean) {
    if (!draft) return;
    const t = startThread(doc, { blockIds: draft.blockIds, text: draft.text ?? null, label: draft.label, chip: draft.chip }, { by: 'person', name: myName(), body });
    setDraft(null); setActive(t.id); setShowDone(false);
    if (toAgent) void ask(t, t.messages[0]!.id, body);
  }
  function reply(t: CommentThread, body: string, toAgent: boolean) {
    const m = addMessage(doc, t.id, { by: 'person', name: myName(), body });
    if (m && toAgent) void ask({ ...t, messages: [...t.messages, m] }, m.id, body);
  }
  const busy = runs.some(r => r.status === 'running');

  return (
    <>
      <div className="row" style={{ marginBottom: 14, gap: 6 }}>
        <h2 style={{ margin: 0, marginRight: 'auto' }}>Comments</h2>
        <button className={`chip${!showDone ? ' on' : ''}`} onClick={() => setShowDone(false)}>Open{open.length ? ` ${open.length}` : ''}</button>
        <button className={`chip${showDone ? ' on' : ''}`} onClick={() => setShowDone(true)}>Resolved{done.length ? ` ${done.length}` : ''}</button>
      </div>
      {error && <p className="notice err" role="alert" style={{ marginBottom: 12 }}><I n="alert" s={16} style={{ marginTop: 1 }} /><span>{error}</span></p>}
      {draft && <div className="cm new">
        <Quote chip={draft.chip} text={draft.text} noun={noun} whole={!draft.blockIds.length} />
        <Write autoFocus hasModel={hasModel} busy={busy} placeholder={`Tell the agent what to change here, or leave a note`} onSend={begin} onCancel={() => setDraft(null)} />
      </div>}
      {!draft && list.length === 0 && <p className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>{showDone ? 'Nothing resolved yet.' : `No comments yet. Select part of the ${noun} and choose Comment to ask the agent about just that part, or to leave a note for someone.`}</p>}
      {list.map(t => <Thread key={t.id} t={t} on={t.id === active} noun={noun} runs={runs} hasModel={hasModel} busy={busy}
        pick={() => setActive(t.id === active ? null : t.id)} reply={(b, a) => reply(t, b, a)} act={act}
        resolve={() => { setResolved(doc, t.id, !t.resolved); if (!t.resolved) setActive(null); }} remove={() => { removeThread(doc, t.id); setActive(null); }} />)}
      <p className="note"><label className="row" style={{ gap: 7 }}>Commenting as
        <input className="cmname" value={name === 'You' ? '' : name} placeholder="your name" maxLength={40} aria-label="Your name on comments"
          onChange={e => { setName(e.target.value); localStorage.setItem(NAME, e.target.value); }} /></label></p>
    </>
  );
}

function Quote({ chip, text, noun, whole }: { chip: string; text?: string | null; noun: string; whole: boolean }) {
  return <div className="q">{whole ? `The whole ${noun}` : text ? `“${text.length > 140 ? `${text.slice(0, 140)}…` : text}”` : chip}</div>;
}

function Thread({ t, on, noun, runs, hasModel, busy, pick, reply, resolve, remove, act }: { t: CommentThread; on: boolean; noun: string; runs: Run[]; hasModel: boolean; busy: boolean; pick(): void; reply(body: string, toAgent: boolean): void; resolve(): void; remove(): void; act: Props['act'] }) {
  const [sure, setSure] = useState(false);
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => { if (on) el.current?.scrollIntoView({ block: 'nearest' }); else setSure(false); }, [on]);
  const last = t.messages[t.messages.length - 1];
  const working = last?.by === 'person' && last.runId ? runs.find(r => r.id === last.runId && r.status === 'running') : undefined;
  return (
    <div ref={el} className={`cm${on ? ' on' : ''}${t.resolved ? ' done' : ''}`}>
      <button type="button" className="qb" onClick={pick} aria-expanded={on} title={on ? undefined : `Show where this is in the ${noun}`}><Quote chip={t.chip} text={t.text} noun={noun} whole={!t.blockIds.length} /></button>
      {t.messages.map(m => {
        const run = m.by === 'agent' && m.runId ? runs.find(r => r.id === m.runId) : undefined;
        return (
          <div className="msg" key={m.id}>
            <div className="who">{m.by === 'agent' ? <AgentBadge size={16} /> : <span className="av">{(m.name || 'Y').slice(0, 1).toUpperCase()}</span>}<b>{m.by === 'agent' ? 'Agent' : m.name}</b><span>{ago(m.at)}</span></div>
            <div className={`b${m.failed ? ' err' : ''}`}>{m.body}</div>
            {run && run.decision === 'pending' && run.canUndo && <div className="row" style={{ gap: 6, marginTop: 7 }}><button className="btn sm acc" onClick={() => act(run, 'keep')}><I n="check" s={13} />Keep</button><button className="btn sm" onClick={() => act(run, 'undo')}><I n="undo" s={13} />Undo</button></div>}
            {run && run.decision === 'undone' && <div className="d">Undone</div>}
          </div>);
      })}
      {working && <div className="msg"><div className="who"><span className="spin" /><b>Agent</b><span>{working.activity ?? 'Thinking'}</span><button className="btn sm" style={{ marginLeft: 'auto' }} onClick={() => act(working, 'stop')}>Stop</button></div></div>}
      {on && <>
        {!working && <Write hasModel={hasModel} busy={busy} placeholder="Reply, or tell the agent what to do next" onSend={reply} />}
        <div className="row" style={{ gap: 6, marginTop: 9 }}>
          <button className="btn sm" onClick={resolve}><I n={t.resolved ? 'undo' : 'check'} s={13} />{t.resolved ? 'Reopen' : 'Resolve'}</button>
          <button className="btn sm" style={{ marginLeft: 'auto' }} onClick={() => (sure ? remove() : setSure(true))}><I n="trash" s={13} />{sure ? 'Delete for good?' : 'Delete'}</button>
        </div>
      </>}
    </div>
  );
}

/** The box a comment or reply is written in. Enter asks the agent, since that is what comments here are mostly for. */
function Write({ onSend, onCancel, placeholder, autoFocus, hasModel, busy }: { onSend(body: string, toAgent: boolean): void; onCancel?(): void; placeholder: string; autoFocus?: boolean; hasModel: boolean; busy: boolean }) {
  const [text, setText] = useState('');
  const can = !!text.trim(), agent = can && hasModel && !busy;
  const go = (toAgent: boolean) => { if (!can) return; onSend(text.trim(), toAgent); setText(''); };
  return (
    <div className="wr">
      <textarea rows={2} autoFocus={autoFocus} value={text} placeholder={placeholder} aria-label="Comment" onChange={e => setText(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); go(agent); } if (e.key === 'Escape') onCancel?.(); }} />
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <button className="btn sm acc" disabled={!agent} title={!hasModel ? 'Connect a model first, on the Models screen' : busy ? 'The agent is busy with another instruction' : 'The agent does it and answers here'} onClick={() => go(true)}><AgentBadge size={14} />Ask the agent</button>
        <button className="btn sm" disabled={!can} title="Leaves the comment for people. The agent does nothing." onClick={() => go(false)}>Leave a note</button>
        {onCancel && <button className="btn sm" style={{ marginLeft: 'auto', boxShadow: 'none', background: 'transparent' }} onClick={onCancel}>Cancel</button>}
      </div>
    </div>
  );
}

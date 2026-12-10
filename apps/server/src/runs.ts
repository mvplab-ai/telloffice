// Agent runs. A run is: snapshot, tool calls on the live document, one undo step, one Activity entry.
import { addMessage, getThread, threadForAgent } from '@telloffice/kernel/comments';
import * as Y from 'yjs';
import type { Hocuspocus, DirectConnection, Document } from '@hocuspocus/server';
import type { LanguageModel } from 'ai';
import { z } from 'zod';
import { formatLabel, type Provider, type Run, type RunEvent } from '@telloffice/kernel';
import { applyTool, restoreRoots, rootTypes, type Scope } from '@telloffice/kernel/kit';
import { kitFor } from './formats.ts';
import { errorText, runAgent, runCopilot, type AgentRunOptions } from '@telloffice/agent';
import type { Store } from './store.ts';

interface Session { connection: DirectConnection; doc: Document; undo: Map<string, Y.UndoManager> }
export type { Scope };

export class RunManager {
  private sessions = new Map<string, Promise<Session>>();
  private stops = new Map<string, AbortController>();
  private finished = new Map<string, Promise<void>>();

  constructor(private store: Store, private sync: Hocuspocus, private modelFor: (p: Provider) => LanguageModel) {}

  canUndo = (runId: string, tabId?: string): boolean => {
    for (const [tab, s] of this.live) if ((!tabId || tab === tabId) && s.undo.has(runId)) return true;
    return false;
  };
  private live = new Map<string, Session>();

  private session(tabId: string): Promise<Session> {
    let s = this.sessions.get(tabId);
    if (!s) {
      s = this.sync.openDirectConnection(tabId, { agent: true }).then(connection => {
        const made: Session = { connection, doc: connection.document!, undo: new Map() };
        this.live.set(tabId, made);
        return made;
      });
      this.sessions.set(tabId, s);
    }
    return s;
  }
  /** Close the server's hold on a document once no run on it is working or waiting for Keep or Undo. */
  private async release(tabId: string) {
    const s = this.live.get(tabId);
    if (!s || s.undo.size || [...this.stops.keys()].some(id => this.store.getRun(id, false)?.tabId === tabId)) return;
    this.live.delete(tabId); this.sessions.delete(tabId);
    await s.connection.disconnect();
  }
  private announce(tabId: string, runId: string): Run | null {
    const run = this.store.getRun(runId, this.canUndo(runId));
    if (run) this.live.get(tabId)?.doc.broadcastStateless(JSON.stringify({ type: 'run', run } satisfies RunEvent));
    return run;
  }

  list(tabId: string): Run[] { return this.store.listRuns(tabId, id => this.canUndo(id)); }

  start(tabId: string, instruction: string, scope: Scope | null, provider: Provider, where: string | null = null, thread: string | null = null): Run {
    const run = this.store.createRun(tabId, instruction, scope?.label ?? null, `${provider.label} · ${provider.model}`);
    const stop = new AbortController();
    this.stops.set(run.id, stop);
    this.finished.set(run.id, this.work(run, scope, provider, stop, where, thread).finally(() => { this.stops.delete(run.id); this.finished.delete(run.id); return this.release(tabId); }));
    return run;
  }
  /** Resolves when a run has stopped working. Used by tests. */
  wait(runId: string): Promise<void> { return this.finished.get(runId) ?? Promise.resolve(); }

  private async work(run: Run, scope: Scope | null, provider: Provider, stop: AbortController, where: string | null, threadId: string | null) {
    const { tabId, id } = run;
    let s: Session;
    try { s = await this.session(tabId); }
    catch (e) { this.store.updateRun(id, { status: 'failed', decision: 'kept', error: errorText(e), finishedAt: Date.now() }); return; }
    const tab = this.store.getTab(tabId), kit = tab && kitFor(tab.format);
    if (!tab || !kit) { this.store.updateRun(id, { status: 'failed', decision: 'kept', error: 'This kind of tab cannot be edited by the agent yet.', finishedAt: Date.now() }); return; }
    const doc = s.doc, origin = { run: id }, changed = new Set<string>();
    this.store.saveSnapshot(tabId, id, `Before: ${run.instruction.slice(0, 80)}`, Y.encodeStateAsUpdate(doc));
    doc.transact(() => kit.prepare?.(doc), 'telloffice-system');
    const undo = new Y.UndoManager(rootTypes(doc, kit.roots), { trackedOrigins: new Set([origin]), captureTimeout: 24 * 3600 * 1000 });
    this.announce(tabId, id);
    // An instruction given as a comment is answered in that comment's thread, whatever becomes of the run.
    // The comment travels over the live connection and the request over HTTP, so the request can win the race by a moment.
    for (let i = 0; threadId && !getThread(doc, threadId) && i < 10; i++) await new Promise(r => setTimeout(r, 150));
    const thread = threadId ? getThread(doc, threadId) : undefined;
    const earlier = thread ? threadForAgent(thread) : '';
    const answer = (body: string, failed = false) => { if (thread) addMessage(doc, thread.id, { by: 'agent', name: 'Agent', body, runId: id, ...(failed ? { failed } : {}) }, 'telloffice-system'); };
    const only = scope?.blockIds.length && kit.scopeNote ? `\n${kit.scopeNote(scope)}` : where ? `\nThe person is ${where.replace(/\s+/g, ' ')}. Words like "here" and "this sheet" mean that place.` : '';
    // The other tabs of the same file can be read, so "turn this doc into slides" works from the Slides tab.
    const others = (this.store.getFile(tab.fileId)?.tabs ?? []).filter(t => t.id !== tabId && kitFor(t.format));
    const elsewhere = others.length ? `\nOther tabs in this file, which you can read with read_other_tab but not change: ${others.map(t => `[${t.id}] ${formatLabel(t.format)} "${t.title}"`).join(', ')}.` : '';
    const readOther = { name: 'read_other_tab', label: 'Reading', description: 'Read another tab of this file, for example the doc that a deck should be built from. Returns its content as text. You cannot change other tabs.', schema: z.object({ tab: z.string().describe('The id of the tab, as listed in the prompt') }),
      execute: (input: unknown) => { const t = others.find(o => o.id === (input as { tab: string }).tab); return t ? this.readTab(t.id) : `There is no other tab with that id. The other tabs are: ${others.map(o => o.id).join(', ')}`; } };
    try {
      // Copilot runs its own loop inside GitHub's runtime, offered the same tools. Every other provider goes through ours.
      const agent = (o: Omit<AgentRunOptions, 'model'>) => (provider.kind === 'copilot' ? runCopilot({ ...o, model: provider.model }) : runAgent({ ...o, model: this.modelFor(provider) }));
      const result = await agent({
        instructions: kit.system, abortSignal: stop.signal,
        prompt: `The ${formatLabel(tab.format).toLowerCase()} right now:\n${kit.outline(doc)}\n${elsewhere}${only}${thread ? `\nThis instruction was left as a comment on ${thread.label}${thread.text ? `, on the words "${thread.text.slice(0, 300)}"` : ''}. Your final reply is posted as the answer in that thread, so if it is a question, answer it there and change nothing.${earlier ? `\n${earlier}` : ''}` : ''}\nInstruction: ${run.instruction}`,
        tools: [...kit.tools.map(t => ({ name: t.name, description: t.description, label: t.label, schema: t.schema, execute: (input: unknown) => {
          const r = applyTool(kit.tools, doc, t.name, input, origin);
          for (const c of r.changed) changed.add(c);
          return r.message;
        } })), ...(others.length ? [readOther] : [])],
        onActivity: label => { this.store.updateRun(id, { activity: label, changed: [...changed] }); this.announce(tabId, id); },
      });
      const summary = result.text || (changed.size ? 'Made the changes.' : 'Nothing needed changing.');
      this.store.updateRun(id, { status: 'done', summary });
      answer(summary);
    } catch (e) {
      if (stop.signal.aborted) { this.store.updateRun(id, { status: 'stopped', summary: 'Stopped before it finished.' }); answer('Stopped before it finished.', true); }
      else { this.store.updateRun(id, { status: 'failed', error: errorText(e) }); answer(`I could not do this: ${errorText(e)}`, true); }
    }
    undo.stopCapturing();
    if (undo.undoStack.length) s.undo.set(id, undo); else undo.destroy();
    this.store.updateRun(id, { activity: null, changed: [...changed], finishedAt: Date.now(), ...(undo.undoStack.length ? {} : { decision: 'kept' as const }) });
    this.announce(tabId, id);
  }

  /** Another tab as text: the live copy if someone has it open with the agent, else the last saved one. */
  private readTab(tabId: string): string {
    const tab = this.store.getTab(tabId), kit = tab && kitFor(tab.format);
    if (!tab || !kit) return 'That tab cannot be read.';
    const live = this.sync.documents.get(tabId);
    if (live) return kit.outline(live).slice(0, 60_000);
    const doc = new Y.Doc(), state = this.store.loadDocument(tabId);
    if (state) Y.applyUpdate(doc, state);
    return kit.outline(doc).slice(0, 60_000);
  }

  stop(runId: string) { this.stops.get(runId)?.abort(); }

  async keep(runId: string): Promise<Run | null> {
    const run = this.store.getRun(runId, false);
    if (!run) return null;
    this.live.get(run.tabId)?.undo.get(runId)?.destroy();
    this.live.get(run.tabId)?.undo.delete(runId);
    this.store.updateRun(runId, { decision: 'kept' });
    const out = this.announce(run.tabId, runId) ?? this.store.getRun(runId, false);
    await this.release(run.tabId);
    return out;
  }

  /** Remove exactly what the run changed, leaving everything people typed since. */
  async undo(runId: string): Promise<Run | null> {
    const run = this.store.getRun(runId, false);
    if (!run) return null;
    const manager = this.live.get(run.tabId)?.undo.get(runId);
    if (!manager) throw new Error('This run can no longer be undone on its own. Restore the version from before it instead.');
    while (manager.undoStack.length) manager.undo();
    manager.destroy();
    this.live.get(run.tabId)!.undo.delete(runId);
    this.store.updateRun(runId, { decision: 'undone' });
    const out = this.announce(run.tabId, runId);
    await this.release(run.tabId);
    return out;
  }

  /** Put the tab back to how it was before the run. Unlike undo, this also discards later edits. */
  async restore(runId: string): Promise<Run | null> {
    const run = this.store.getRun(runId, false);
    if (!run) return null;
    const saved = this.store.snapshotOfRun(runId);
    if (!saved) throw new Error('There is no saved version from before this run.');
    const s = await this.session(run.tabId);
    this.store.saveSnapshot(run.tabId, null, 'Before restoring an earlier version', Y.encodeStateAsUpdate(s.doc));
    const old = new Y.Doc(); Y.applyUpdate(old, saved);
    const kit = kitFor(this.store.getTab(run.tabId)!.format)!;
    s.doc.transact(() => restoreRoots(s.doc, old, kit.roots), 'telloffice-restore');
    s.undo.get(runId)?.destroy(); s.undo.delete(runId);
    this.store.updateRun(runId, { decision: 'undone' });
    const out = this.announce(run.tabId, runId);
    await this.release(run.tabId);
    return out;
  }

  async close() {
    for (const c of this.stops.values()) c.abort();
    await Promise.allSettled(this.finished.values());
    for (const s of this.live.values()) { for (const u of s.undo.values()) u.destroy(); s.undo.clear(); await s.connection.disconnect().catch(() => {}); }
    this.live.clear(); this.sessions.clear();
  }
}

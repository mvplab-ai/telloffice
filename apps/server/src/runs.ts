// Agent runs. A run is: snapshot, tool calls on the live document, one undo step, one Activity entry.
import { AsyncLocalStorage } from 'node:async_hooks';
import { addMessage, getThread, threadForAgent } from '@telloffice/kernel/comments';
import * as Y from 'yjs';
import type { Hocuspocus, DirectConnection, Document } from '@hocuspocus/server';
import type { LanguageModel } from 'ai';
import { z } from 'zod';
import { formatLabel, type FileSummary, type Provider, type Run, type RunEvent, type Tab } from '@telloffice/kernel';
import { applyTool, blank, restoreRoots, rootTypes, type Scope, type ToolResult } from '@telloffice/kernel/kit';
import { listBlocks } from '@telloffice/format-doc';
import { MAX_SLIDES, addSlide, ensureDeck, slideIds, slidesFromDoc } from '@telloffice/format-slides';
import { kitFor, saved } from './formats.ts';
import { errorText, runAgent, runCopilot, type AgentRunOptions } from '@telloffice/agent';
import type { Store } from './store.ts';

interface Session { connection: DirectConnection; doc: Document; undo: Map<string, Y.UndoManager> }
export type { Scope };
/** One change asked for through the API: a tool of the tab's format, and its input. */
export interface Step { tool: string; input: unknown }
/** What a set of changes through the API came to. When one step cannot be done, none of them is. */
export type Applied = { ok: true; run: Run; results: ToolResult[] } | { ok: false; at: number; message: string };
/** How many changes made through the API one tab keeps ready to undo. Older ones are kept for good. */
const API_UNDO_KEPT = 20;
/** Who made a change that did not come from the agent inside TellOffice: a program through the API, or another agent through MCP. It is the model name of the run. */
export type Direct = 'API' | 'MCP';
/** The header that the MCP server puts on its own requests to the API, so that the Activity list can say that an agent did the work. */
export const VIA = 'x-telloffice-via';
export const slidesTab = new AsyncLocalStorage<string>();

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
  private watchers = new Map<string, Set<(run: Run) => void>>();
  private direct = new Map<string, string[]>();
  /** Tabs that a change through the API is working on right now, so that their document is not let go under it. */
  private busy = new Map<string, number>();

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
    if (!s || s.undo.size || this.busy.get(tabId) || [...this.stops.keys()].some(id => this.store.getRun(id, false)?.tabId === tabId)) return;
    this.live.delete(tabId); this.sessions.delete(tabId);
    await s.connection.disconnect();
  }
  private announce(tabId: string, runId: string): Run | null {
    const run = this.store.getRun(runId, this.canUndo(runId));
    if (run) this.live.get(tabId)?.doc.broadcastStateless(JSON.stringify({ type: 'run', run } satisfies RunEvent));
    if (run) for (const tell of this.watchers.get(runId) ?? []) tell(run);
    return run;
  }
  get(runId: string): Run | null { return this.store.getRun(runId, this.canUndo(runId)); }
  /** Hear each change of a run, for a program that follows it. Returns the way to stop listening. */
  watch(runId: string, tell: (run: Run) => void): () => void {
    const set = this.watchers.get(runId) ?? new Set();
    this.watchers.set(runId, set.add(tell));
    return () => { set.delete(tell); if (!set.size) this.watchers.delete(runId); };
  }

  /** Changes made straight through the API, with no model: the agent's own tools, on the live document, recorded as one run with one undo step.
   *  The steps are tried on a copy first, so that one that fails leaves the document and every open browser untouched. */
  async apply(tabId: string, title: string, steps: Step[], by: Direct = 'API'): Promise<Applied> {
    this.busy.set(tabId, (this.busy.get(tabId) ?? 0) + 1);
    try { return await this.change(tabId, title, steps, by); }
    finally {
      const n = (this.busy.get(tabId) ?? 1) - 1;
      if (n) this.busy.set(tabId, n); else this.busy.delete(tabId);
      await this.release(tabId);
    }
  }
  private async change(tabId: string, title: string, steps: Step[], by: Direct): Promise<Applied> {
    const tab = this.store.getTab(tabId), kit = tab && kitFor(tab.format);
    if (!tab || !kit) return { ok: false, at: 0, message: 'This kind of tab cannot be changed through the API yet.' };
    const s = await this.session(tabId), doc = s.doc;
    slidesTab.enterWith(tabId);
    const trial = new Y.Doc();
    Y.applyUpdate(trial, Y.encodeStateAsUpdate(doc));
    trial.transact(() => kit.prepare?.(trial), 'telloffice-system');
    for (const [at, step] of steps.entries()) {
      const r = applyTool(kit.tools, trial, step.tool, step.input, 'telloffice-trial');
      if (!r.ok) { trial.destroy(); return { ok: false, at, message: r.message }; }
    }
    trial.destroy();
    doc.transact(() => kit.prepare?.(doc), 'telloffice-system');
    const run = this.store.createRun(tabId, title, null, by), origin = { run: run.id }, changed = new Set<string>(), results: ToolResult[] = [];
    const undo = new Y.UndoManager(rootTypes(doc, kit.roots), { trackedOrigins: new Set([origin]), captureTimeout: 24 * 3600 * 1000 });
    for (const [at, step] of steps.entries()) {
      const r = applyTool(kit.tools, doc, step.tool, step.input, origin);
      if (!r.ok) { // the copy took it and the document did not: put back what the earlier steps did
        while (undo.undoStack.length) undo.undo();
        undo.destroy();
        this.store.updateRun(run.id, { status: 'failed', decision: 'kept', error: r.message, finishedAt: Date.now() });
        return { ok: false, at, message: r.message };
      }
      results.push(r);
      for (const c of r.changed) changed.add(c);
    }
    undo.stopCapturing();
    const can = undo.undoStack.length > 0;
    if (can) s.undo.set(run.id, undo); else undo.destroy();
    this.store.updateRun(run.id, { status: 'done', summary: results.map(r => r.message).join('\n').slice(0, 4000), changed: [...changed], finishedAt: Date.now(), ...(can ? {} : { decision: 'kept' as const }) });
    if (can) {
      // A program takes the answer to mean the change is on disk, so it is saved now and not at the next pause in typing.
      this.store.saveDocument(tabId, saved(kit, doc));
      this.store.touchFileOfTab(tabId);
      const mine = this.direct.get(tabId) ?? [];
      this.direct.set(tabId, mine);
      mine.push(run.id);
      while (mine.length > API_UNDO_KEPT) await this.keep(mine.shift()!);
    }
    return { ok: true, run: this.announce(tabId, run.id)!, results };
  }

  list(tabId: string, all = false): Run[] { return this.store.listRuns(tabId, id => this.canUndo(id), all); }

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
    slidesTab.enterWith(tabId);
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
    const deckNote = tab.format === 'doc' || tab.format === 'slides' ? '\nTo make a deck from a doc of this file, call deck_from_doc. Leave out into_tab to make a new slides tab. Give into_tab to add the slides to that deck. The doc is not changed.' : '';
    const readOther = { name: 'read_other_tab', label: 'Reading', description: 'Read another tab of this file, for example the doc that a deck should be built from. Returns its content as text. You cannot change other tabs.', schema: z.object({ tab: z.string().describe('The id of the tab, as listed in the prompt') }),
      execute: (input: unknown) => { const t = others.find(o => o.id === (input as { tab: string }).tab); return t ? this.readTab(t.id) : `There is no other tab with that id. The other tabs are: ${others.map(o => o.id).join(', ')}`; } };
    const deckTool = (tab.format === 'doc' || tab.format === 'slides') ? [{
      name: 'deck_from_doc', label: 'Building a deck',
      description: 'Build slides from a doc tab of this file. Leave out into_tab to make a new slides tab. Give into_tab to add the slides to that deck. The doc is not changed. Use this when the person asks to make a deck from this doc.',
      schema: z.object({
        from_tab: z.string().max(40).optional().describe('The id of the doc tab. Leave out to use this tab when it is a doc, or the only doc tab of the file.'),
        into_tab: z.string().max(40).optional().describe('The id of a slides tab of this file to add the slides to. Leave out to make a new slides tab.'),
      }),
      execute: async (input: unknown) => (await this.deckFromDoc(tabId, input as { from_tab?: string; into_tab?: string })).message,
    }] : [];
    try {
      // Copilot runs its own loop inside GitHub's runtime, offered the same tools. Every other provider goes through ours.
      const agent = (o: Omit<AgentRunOptions, 'model'>) => (provider.kind === 'copilot' ? runCopilot({ ...o, model: provider.model }) : runAgent({ ...o, model: this.modelFor(provider) }));
      const result = await agent({
        instructions: kit.system, abortSignal: stop.signal,
        prompt: `The ${formatLabel(tab.format).toLowerCase()} right now:\n${kit.outline(doc)}\n${elsewhere}${deckNote}${only}${thread ? `\nThis instruction was left as a comment on ${thread.label}${thread.text ? `, on the words "${thread.text.slice(0, 300)}"` : ''}. Your final reply is posted as the answer in that thread, so if it is a question, answer it there and change nothing.${earlier ? `\n${earlier}` : ''}` : ''}\nInstruction: ${run.instruction}`,
        tools: [...kit.tools.map(t => ({ name: t.name, description: t.description, label: t.label, schema: t.schema, execute: (input: unknown) => {
          const r = applyTool(kit.tools, doc, t.name, input, origin);
          for (const c of r.changed) changed.add(c);
          return r.message;
        } })), ...(others.length ? [readOther] : []), ...deckTool],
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

  /** Build slides from a doc tab of the same file. The doc is only read. */
  async deckFromDoc(routeTabId: string, input: { from_tab?: string; into_tab?: string } = {}): Promise<{ ok: true; file: FileSummary; tab: Tab; message: string } | { ok: false; status: 400 | 404; message: string }> {
    const here = this.store.getTab(routeTabId);
    if (!here) return { ok: false, status: 404, message: 'That tab does not exist.' };
    const file = this.store.getFile(here.fileId);
    if (!file) return { ok: false, status: 404, message: 'That file does not exist.' };
    const docs = file.tabs.filter(t => t.format === 'doc');
    const fromId = input.from_tab?.trim() || (here.format === 'doc' ? here.id : docs.length === 1 ? docs[0]!.id : '');
    if (!fromId) return { ok: false, status: 400, message: docs.length ? 'Give from_tab as the id of a doc tab of this file.' : 'This file has no doc tab.' };
    const from = this.store.getTab(fromId);
    if (!from || from.fileId !== here.fileId || from.format !== 'doc') return { ok: false, status: 400, message: 'A deck can only be made from a doc tab of this file.' };
    const source = await this.session(from.id);
    const mapped = slidesFromDoc(listBlocks(source.doc), from.title);
    if ('error' in mapped) return { ok: false, status: 400, message: mapped.error };
    let target: Tab;
    if (input.into_tab?.trim()) {
      const into = this.store.getTab(input.into_tab.trim());
      if (!into || into.fileId !== here.fileId || into.format !== 'slides') return { ok: false, status: 400, message: 'Slides can only be added to a slides tab of this file.' };
      target = into;
    } else {
      if (file.tabs.length >= 20) return { ok: false, status: 400, message: 'A file can hold at most 20 tabs.' };
      if (mapped.slides.length > MAX_SLIDES) return { ok: false, status: 400, message: `A deck holds ${MAX_SLIDES} slides at most.` };
      const kit = kitFor('slides')!;
      target = this.store.addTab(file.id, 'slides', from.title.slice(0, 80));
      this.store.saveDocument(target.id, saved(kit, blank(kit)));
    }
    const dest = await this.session(target.id);
    slidesTab.enterWith(target.id);
    try {
      dest.doc.transact(() => {
        ensureDeck(dest.doc);
        if (slideIds(dest.doc).length + mapped.slides.length > MAX_SLIDES) throw new Error(`A deck holds ${MAX_SLIDES} slides at most.`);
        for (const s of mapped.slides) addSlide(dest.doc, s.layout, s.content);
      }, 'telloffice-deck-from-doc');
    } catch (e) { return { ok: false, status: 400, message: e instanceof Error ? e.message : String(e) }; }
    this.store.saveDocument(target.id, saved(kitFor('slides')!, dest.doc));
    this.store.touchFileOfTab(target.id);
    await this.release(from.id);
    await this.release(target.id);
    const made = this.store.getFile(file.id)!;
    return { ok: true, file: made, tab: this.store.getTab(target.id)!, message: `Made ${mapped.slides.length} slide${mapped.slides.length === 1 ? '' : 's'} from the doc "${from.title}" on the tab "${target.title}".` };
  }

  /** Another tab as text: the live copy if someone has it open with the agent, else the last saved one. */
  private readTab(tabId: string): string {
    const tab = this.store.getTab(tabId), kit = tab && kitFor(tab.format);
    if (!tab || !kit) return 'That tab cannot be read.';
    return slidesTab.run(tabId, () => {
      const live = this.sync.documents.get(tabId);
      if (live) return kit.outline(live).slice(0, 60_000);
      const doc = new Y.Doc(), state = this.store.loadDocument(tabId);
      if (state) Y.applyUpdate(doc, state);
      return kit.outline(doc).slice(0, 60_000);
    });
  }

  stop(runId: string) { this.stops.get(runId)?.abort(); }
  private forget(tabId: string, runId: string) { const mine = this.direct.get(tabId), at = mine?.indexOf(runId) ?? -1; if (at >= 0) mine!.splice(at, 1); if (mine && !mine.length) this.direct.delete(tabId); }

  async keep(runId: string): Promise<Run | null> {
    const run = this.store.getRun(runId, false);
    if (!run) return null;
    this.live.get(run.tabId)?.undo.get(runId)?.destroy();
    this.live.get(run.tabId)?.undo.delete(runId);
    this.forget(run.tabId, runId);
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
    this.forget(run.tabId, runId);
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
    this.live.clear(); this.sessions.clear(); this.direct.clear(); this.watchers.clear();
  }
}

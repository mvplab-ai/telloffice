// Comments on part of a tab, addressed to the agent or left for people. They live in the tab's own live document,
// under a top-level map that no format owns, so they travel and save with it, yet an agent run's Undo or a restore
// of the content never removes them.
import * as Y from 'yjs';

export const COMMENTS_ROOT = 'comments';
export interface CommentMessage { id: string; by: 'person' | 'agent'; name: string; body: string; at: number; /** The agent run this message started, or is the answer of. */ runId?: string; failed?: boolean }
export interface CommentThread {
  id: string;
  /** What it is about: the ids a selection in this format reports, and the selected words when there were any. Empty ids mean the whole tab. */
  blockIds: string[]; text: string | null;
  /** The anchor in words, long ("cells B2:C9 on Budget") and short ("B2:C9"). */
  label: string; chip: string;
  resolved: boolean; createdAt: number; messages: CommentMessage[];
}

const map = (doc: Y.Doc): Y.Map<CommentThread> => doc.getMap<CommentThread>(COMMENTS_ROOT);
const id = (prefix: string) => `${prefix}_${Math.random().toString(36).slice(2, 10)}`;

export const commentsMap = map;
/** Every thread, oldest first. */
export function listThreads(doc: Y.Doc): CommentThread[] {
  return [...map(doc).values()].filter(t => t && Array.isArray(t.messages)).sort((a, b) => a.createdAt - b.createdAt);
}
export const getThread = (doc: Y.Doc, threadId: string): CommentThread | undefined => map(doc).get(threadId);

export function startThread(doc: Y.Doc, anchor: { blockIds: string[]; text?: string | null; label: string; chip: string }, first: Omit<CommentMessage, 'id' | 'at'>, origin: unknown = 'comment'): CommentThread {
  const now = Date.now();
  const thread: CommentThread = { id: id('c'), blockIds: anchor.blockIds, text: anchor.text ?? null, label: anchor.label, chip: anchor.chip, resolved: false, createdAt: now, messages: [{ ...first, id: id('m'), at: now }] };
  doc.transact(() => map(doc).set(thread.id, thread), origin);
  return thread;
}
/** A thread is stored as one value, so a change writes it whole. */
function change(doc: Y.Doc, threadId: string, fn: (t: CommentThread) => CommentThread, origin: unknown): CommentThread | null {
  let out: CommentThread | null = null;
  doc.transact(() => { const t = map(doc).get(threadId); if (t) { out = fn(t); map(doc).set(threadId, out); } }, origin);
  return out;
}
export function addMessage(doc: Y.Doc, threadId: string, m: Omit<CommentMessage, 'id' | 'at'>, origin: unknown = 'comment'): CommentMessage | null {
  const message: CommentMessage = { ...m, id: id('m'), at: Date.now() };
  // An answer reopens a thread: there is something new to read.
  return change(doc, threadId, t => ({ ...t, resolved: m.by === 'agent' ? t.resolved : false, messages: [...t.messages, message] }), origin) ? message : null;
}
/** Tie a person's message to the run it started, so the list can show that the agent is on it. */
export const linkRun = (doc: Y.Doc, threadId: string, messageId: string, runId: string, origin: unknown = 'comment') =>
  change(doc, threadId, t => ({ ...t, messages: t.messages.map(m => (m.id === messageId ? { ...m, runId } : m)) }), origin);
export const setResolved = (doc: Y.Doc, threadId: string, resolved: boolean, origin: unknown = 'comment') => change(doc, threadId, t => ({ ...t, resolved }), origin);
export function removeThread(doc: Y.Doc, threadId: string, origin: unknown = 'comment'): void { doc.transact(() => map(doc).delete(threadId), origin); }

/** The earlier messages of a thread as the agent reads them, without the one it is now answering. */
export function threadForAgent(t: CommentThread): string {
  const earlier = t.messages.slice(0, -1);
  if (!earlier.length) return '';
  return `Earlier in this comment thread:\n${earlier.map(m => `- ${m.by === 'agent' ? 'You (the agent)' : m.name || 'A person'}: ${m.body.replace(/\s+/g, ' ').slice(0, 1200)}`).join('\n')}`;
}

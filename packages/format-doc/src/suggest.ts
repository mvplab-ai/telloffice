// Suggesting mode stores pending edits as two optional marks on text: suggestInsert and suggestDelete.
// Each mark is { id, author, at }. Absent marks mean the text is accepted. Older readers keep every character.
import * as Y from 'yjs';
import type { DeltaOp } from './inline.ts';

export const SUGGEST_INSERT = 'suggestInsert', SUGGEST_DELETE = 'suggestDelete', SUGGEST_ORIGIN = 'telloffice-suggest';
export interface SuggestMark { id: string; author: string; at: number }
export interface Suggestion { id: string; kind: 'insert' | 'delete'; text: string; author: string; at: number }

/** A mark is used only when id is a non-empty string, author is a string, and at is a finite number. */
export function parseSuggest(v: unknown): SuggestMark | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  return typeof o.id === 'string' && o.id && typeof o.author === 'string' && typeof o.at === 'number' && Number.isFinite(o.at) ? { id: o.id, author: o.author, at: o.at } : null;
}
export const pendingInsert = (attrs?: Record<string, unknown> | null) => !!parseSuggest(attrs?.[SUGGEST_INSERT]);

/** Accepted text keeps pending deletions and drops pending insertions. Invalid marks are ignored. */
export const acceptedDelta = (delta: DeltaOp[]) => delta.filter(op => typeof op.insert !== 'string' || !pendingInsert(op.attributes));

function walkText(doc: Y.Doc, fn: (t: Y.XmlText) => void) {
  const visit = (n: Y.XmlElement | Y.XmlFragment) => { for (const c of n.toArray()) { if (c instanceof Y.XmlText) fn(c); else if (c instanceof Y.XmlElement) visit(c); } };
  visit(doc.getXmlFragment('default'));
}

/** Every pending suggestion, in document order. Adjacent runs with the same id are one suggestion. */
export function listSuggestions(doc: Y.Doc): Suggestion[] {
  const out: Suggestion[] = [], seen = new Map<string, Suggestion>();
  walkText(doc, t => {
    for (const op of t.toDelta() as DeltaOp[]) {
      if (typeof op.insert !== 'string' || !op.insert) continue;
      const ins = parseSuggest(op.attributes?.[SUGGEST_INSERT]), del = parseSuggest(op.attributes?.[SUGGEST_DELETE]), mark = ins ?? del;
      if (!mark) continue;
      const kind = ins ? 'insert' as const : 'delete' as const, hit = seen.get(mark.id);
      if (hit && hit.kind === kind) { hit.text += op.insert; continue; }
      const row: Suggestion = { id: mark.id, kind, text: op.insert, author: mark.author, at: mark.at };
      seen.set(mark.id, row); out.push(row);
    }
  });
  return out;
}

function applyOne(doc: Y.Doc, id: string, accept: boolean): boolean {
  let found = false;
  const jobs: { t: Y.XmlText; from: number; len: number; kind: 'insert' | 'delete' }[] = [];
  walkText(doc, t => {
    let at = 0;
    for (const op of t.toDelta() as DeltaOp[]) {
      const n = typeof op.insert === 'string' ? op.insert.length : 1;
      if (typeof op.insert === 'string') {
        const ins = parseSuggest(op.attributes?.[SUGGEST_INSERT]), del = parseSuggest(op.attributes?.[SUGGEST_DELETE]);
        if (ins?.id === id) { jobs.push({ t, from: at, len: n, kind: 'insert' }); found = true; }
        else if (del?.id === id) { jobs.push({ t, from: at, len: n, kind: 'delete' }); found = true; }
      }
      at += n;
    }
  });
  for (const job of jobs.reverse()) {
    if ((job.kind === 'insert') !== accept) job.t.delete(job.from, job.len);
    else job.t.format(job.from, job.len, { [job.kind === 'insert' ? SUGGEST_INSERT : SUGGEST_DELETE]: null });
  }
  return found;
}

const decide = (doc: Y.Doc, id: string, accept: boolean, origin: unknown) => { let ok = false; doc.transact(() => { ok = applyOne(doc, id, accept); }, origin); return ok; };
const decideAll = (doc: Y.Doc, accept: boolean, origin: unknown) => { const ids = listSuggestions(doc).map(s => s.id); doc.transact(() => { for (const id of ids) applyOne(doc, id, accept); }, origin); return ids.length; };
export const acceptSuggestion = (doc: Y.Doc, id: string, origin: unknown = SUGGEST_ORIGIN) => decide(doc, id, true, origin);
export const rejectSuggestion = (doc: Y.Doc, id: string, origin: unknown = SUGGEST_ORIGIN) => decide(doc, id, false, origin);
export const acceptAllSuggestions = (doc: Y.Doc, origin: unknown = SUGGEST_ORIGIN) => decideAll(doc, true, origin);
export const rejectAllSuggestions = (doc: Y.Doc, origin: unknown = SUGGEST_ORIGIN) => decideAll(doc, false, origin);

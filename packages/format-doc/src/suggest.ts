// Pending edits live in the optional Y.Map "suggestions". Each record stores Yjs relative positions for its span.
import * as Y from 'yjs';
import { deltaToMarkdown, type DeltaOp } from './inline.ts';
import { plain, texts } from './nodes.ts';

export const SUGGEST_ROOT = 'suggestions', SUGGEST_ORIGIN = 'telloffice-suggest';
export type SuggestKind = 'insert' | 'delete';
export interface Suggestion { id: string; kind: SuggestKind; text: string; author: string; at: number; blockId: string; start: number; from: number[]; to: number[] }

const map = (doc: Y.Doc) => doc.getMap<Suggestion>(SUGGEST_ROOT);
const bytes = (v: unknown) => Array.isArray(v) && v.every(n => typeof n === 'number') ? Uint8Array.from(v as number[]) : null;
export function parseSuggestion(v: unknown): Suggestion | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>, from = bytes(o.from), to = bytes(o.to);
  if (typeof o.id !== 'string' || !o.id || (o.kind !== 'insert' && o.kind !== 'delete') || typeof o.author !== 'string' || typeof o.at !== 'number' || !Number.isFinite(o.at) || typeof o.blockId !== 'string' || !o.blockId || typeof o.text !== 'string' || !o.text || !from || !to) return null;
  return { id: o.id, kind: o.kind, text: o.text, author: o.author, at: o.at, blockId: o.blockId, start: 0, from: [...from], to: [...to] };
}

function findEl(doc: Y.Doc, id: string): Y.XmlElement | null {
  const walk = (n: Y.XmlElement | Y.XmlFragment): Y.XmlElement | null => { for (const c of n.toArray()) if (c instanceof Y.XmlElement) { if (c.getAttribute('id') === id) return c; const hit = walk(c); if (hit) return hit; } return null; };
  return walk(doc.getXmlFragment('default'));
}
export const blockPlain = (node: Y.XmlElement) => texts(node).map(t => plain(t)).join('');

function runAt(block: Y.XmlElement, index: number): { t: Y.XmlText; i: number } | null { let at = 0; for (const t of texts(block)) { if (index <= at + t.length) return { t, i: index - at }; at += t.length; } return null; }
function absIndex(block: Y.XmlElement, doc: Y.Doc, encoded: number[]): number | null {
  const abs = Y.createAbsolutePositionFromRelativePosition(Y.decodeRelativePosition(Uint8Array.from(encoded)), doc); if (!abs) return null;
  let at = 0; for (const t of texts(block)) { if (t === abs.type) return at + abs.index; at += t.length; } return null;
}
export function anchorSpan(doc: Y.Doc, blockId: string, start: number, end: number): { from: number[]; to: number[] } | null {
  const block = findEl(doc, blockId), a = block && runAt(block, start), b = block && runAt(block, end); if (!a || !b) return null;
  return { from: [...Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(a.t, a.i, 0))], to: [...Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(b.t, b.i, -1))] };
}
function resolve(doc: Y.Doc, s: Suggestion): { node: Y.XmlElement; start: number; end: number } | null {
  const node = findEl(doc, s.blockId); if (!node) return null;
  const start = absIndex(node, doc, s.from), end = absIndex(node, doc, s.to);
  return start !== null && end !== null && end >= start && blockPlain(node).slice(start, end) === s.text ? { node, start, end } : null;
}

export function listSuggestions(doc: Y.Doc): Suggestion[] {
  return [...map(doc).values()].map(parseSuggestion).flatMap(s => { const hit = s && resolve(doc, s); return hit ? [{ ...s!, start: hit.start }] : []; }).sort((a, b) => a.at - b.at || a.start - b.start);
}

export function putSuggestion(doc: Y.Doc, s: { id: string; kind: SuggestKind; text: string; author: string; at: number; blockId: string; start: number }, origin: unknown = SUGGEST_ORIGIN) {
  const span = anchorSpan(doc, s.blockId, s.start, s.start + s.text.length); if (!span || !s.id || !s.text) return;
  doc.transact(() => map(doc).set(s.id, { ...s, ...span }), origin);
}

function deleteRange(node: Y.XmlElement, start: number, end: number) {
  let at = 0; const jobs: { t: Y.XmlText; from: number; len: number }[] = [];
  for (const t of texts(node)) { const a = Math.max(start, at), b = Math.min(end, at + t.length); if (b > a) jobs.push({ t, from: a - at, len: b - a }); at += t.length; }
  for (const job of jobs.reverse()) job.t.delete(job.from, job.len);
}

function applyOne(doc: Y.Doc, id: string, accept: boolean): boolean {
  const s = parseSuggestion(map(doc).get(id)); if (!s) return false;
  const hit = resolve(doc, s);
  map(doc).delete(id);
  if (!hit) return true;
  if ((s.kind === 'insert' && !accept) || (s.kind === 'delete' && accept)) deleteRange(hit.node, hit.start, hit.end);
  return true;
}

const decide = (doc: Y.Doc, id: string, accept: boolean, origin: unknown) => { let ok = false; doc.transact(() => { ok = applyOne(doc, id, accept); }, origin); return ok; };
const decideAll = (doc: Y.Doc, accept: boolean, origin: unknown) => { const ids = listSuggestions(doc).map(s => s.id); doc.transact(() => { for (const id of ids) applyOne(doc, id, accept); }, origin); return ids.length; };
export const acceptSuggestion = (doc: Y.Doc, id: string, origin: unknown = SUGGEST_ORIGIN) => decide(doc, id, true, origin);
export const rejectSuggestion = (doc: Y.Doc, id: string, origin: unknown = SUGGEST_ORIGIN) => decide(doc, id, false, origin);
export const acceptAllSuggestions = (doc: Y.Doc, origin: unknown = SUGGEST_ORIGIN) => decideAll(doc, true, origin);
export const rejectAllSuggestions = (doc: Y.Doc, origin: unknown = SUGGEST_ORIGIN) => decideAll(doc, false, origin);

export function insertRanges(doc: Y.Doc, blockId: string): { start: number; end: number }[] {
  return listSuggestions(doc).filter(s => s.kind === 'insert' && s.blockId === blockId).map(s => resolve(doc, s)).filter((r): r is { node: Y.XmlElement; start: number; end: number } => !!r).map(r => ({ start: r.start, end: r.end }));
}

export function acceptedPlainOf(doc: Y.Doc, node: Y.XmlElement): string {
  const hay = blockPlain(node), skip = insertRanges(doc, String(node.getAttribute('id') ?? ''));
  return skip.length ? [...hay].filter((_, i) => !skip.some(r => i >= r.start && i < r.end)).join('') : hay;
}
export function acceptedMdOf(doc: Y.Doc, node: Y.XmlElement): string {
  const skip = insertRanges(doc, String(node.getAttribute('id') ?? '')); if (!skip.length) return texts(node).map(t => deltaToMarkdown(t.toDelta() as DeltaOp[])).join('');
  let i = 0, out = '';
  for (const t of texts(node)) { const kept: DeltaOp[] = []; for (const op of t.toDelta() as DeltaOp[]) { if (typeof op.insert !== 'string') { kept.push(op); continue; } let piece = ''; for (const ch of op.insert) { if (!skip.some(r => i >= r.start && i < r.end)) piece += ch; i++; } if (piece) kept.push({ insert: piece, attributes: op.attributes }); } out += deltaToMarkdown(kept); }
  return out;
}

export function skipInsert(doc: Y.Doc | null, blockId: string, index: number): boolean {
  return !!doc && insertRanges(doc, blockId).some(r => index >= r.start && index < r.end);
}

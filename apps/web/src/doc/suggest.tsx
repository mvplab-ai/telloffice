// Suggesting mode: typed insertions and deletions become marks. Accepted text stays until a suggestion is accepted.
import { Mark, Extension, mergeAttributes, type Editor } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection, type Transaction } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import type * as Y from 'yjs';
import { yUndoPluginKey } from '@tiptap/y-tiptap';
import { newId } from '@telloffice/kernel';
import { acceptAllSuggestions, acceptSuggestion, listSuggestions, rejectAllSuggestions, rejectSuggestion, SUGGEST_ORIGIN } from '@telloffice/format-doc';
import { ago } from '../lib.ts';
import { myName } from '../Comments.tsx';

export interface SuggestStore { on: boolean; insertId: string | null; insertAt: number; deleteId: string | null; deleteAt: number }
const key = new PluginKey('suggesting');
const known = (el: HTMLElement) => { const id = el.getAttribute('data-sid') ?? '', at = Number(el.getAttribute('data-at')); return id && Number.isFinite(at) ? { id, author: el.getAttribute('data-author') ?? '', at } : false; };
function SuggestMark(name: 'suggestInsert' | 'suggestDelete', tag: 'ins' | 'del', cls: string) {
  return Mark.create({
    name, inclusive: false, excludes: 'suggestInsert suggestDelete',
    addAttributes() { return { id: { default: null }, author: { default: '' }, at: { default: 0 } }; },
    parseHTML() { return [{ tag: `${tag}[data-sid]`, getAttrs: known }]; },
    renderHTML({ HTMLAttributes: a }) {
      const id = String(a.id ?? ''), author = String(a.author ?? ''), at = Number(a.at);
      return id && Number.isFinite(at) ? [tag, mergeAttributes({ class: cls, 'data-sid': id, 'data-author': author, 'data-at': String(at), title: `${author}, ${ago(at)}` }), 0] : ['span', { class: cls }, 0];
    },
  });
}
export const SuggestInsert = SuggestMark('suggestInsert', 'ins', 'sg-in');
export const SuggestDelete = SuggestMark('suggestDelete', 'del', 'sg-out');
const storeOf = (editor: Editor) => (editor.storage as unknown as { suggesting: SuggestStore }).suggesting;
export function setSuggesting(editor: Editor, on: boolean) { const s = storeOf(editor); s.on = on; if (!on) { s.insertId = null; s.insertAt = 0; s.deleteId = null; s.deleteAt = 0; } editor.view.dispatch(editor.state.tr.setMeta(key, on).setMeta('addToHistory', false)); }
export const suggestingOn = (editor: Editor) => !!storeOf(editor)?.on;

function markRange(tr: Transaction, from: number, to: number, delId: string, at: number) {
  const author = myName(), ins = tr.doc.type.schema.marks.suggestInsert!, del = tr.doc.type.schema.marks.suggestDelete!, cuts: [number, number][] = [];
  tr.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isText) return;
    const a = Math.max(pos, from), b = Math.min(pos + node.nodeSize, to); if (b <= a) return;
    if (node.marks.some(m => m.type === ins)) cuts.push([a, b]);
    else if (!node.marks.some(m => m.type === del)) tr = tr.addMark(a, b, del.create({ id: delId, author, at }));
  });
  for (const [a, b] of cuts.reverse()) tr = tr.delete(tr.mapping.map(a), tr.mapping.map(b));
  return tr;
}
function applyType(view: EditorView, from: number, to: number, text: string, storage: SuggestStore) {
  storage.deleteId = null; storage.deleteAt = 0;
  let tr = view.state.tr; if (from !== to) tr = markRange(tr, from, to, newId('s', 8), Date.now());
  const atPos = tr.mapping.map(to), id = storage.insertId ?? newId('s', 8); storage.insertId = id;
  if (!storage.insertAt) storage.insertAt = Date.now();
  const insert = view.state.schema.marks.suggestInsert!.create({ id, author: myName(), at: storage.insertAt });
  const keep = (tr.storedMarks ?? view.state.selection.$from.marks()).filter(m => m.type.name !== 'suggestInsert' && m.type.name !== 'suggestDelete');
  tr = tr.insertText(text, atPos); for (const m of keep) tr = tr.addMark(atPos, atPos + text.length, m);
  view.dispatch(tr.addMark(atPos, atPos + text.length, insert).setSelection(TextSelection.create(tr.doc, atPos + text.length)).scrollIntoView());
  return true;
}
function applyDelete(view: EditorView, dir: -1 | 1, storage: SuggestStore) {
  const { from, to, empty, $from } = view.state.selection;
    if (!empty) { view.dispatch(markRange(view.state.tr, from, to, newId('s', 8), Date.now()).scrollIntoView()); storage.insertId = null; storage.insertAt = 0; storage.deleteId = null; return true; }
  if (dir < 0 && $from.parentOffset === 0 || dir > 0 && $from.parentOffset === $from.parent.content.size) return false;
  const a = dir < 0 ? from - 1 : from, id = storage.deleteId ?? newId('s', 8); storage.deleteId = id; if (!storage.deleteAt) storage.deleteAt = Date.now();
  view.dispatch(markRange(view.state.tr, a, dir < 0 ? from : from + 1, id, storage.deleteAt).setSelection(TextSelection.create(view.state.doc, dir < 0 ? a : from)).scrollIntoView());
  storage.insertId = null; storage.insertAt = 0; return true;
}

export const Suggesting = Extension.create<Record<string, never>, SuggestStore>({
  name: 'suggesting', addStorage() { return { on: false, insertId: null, insertAt: 0, deleteId: null, deleteAt: 0 }; },
  addProseMirrorPlugins() {
    const storage = this.storage;
    return [new Plugin({ key, props: {
      handleTextInput(view, from, to, text) { return storage.on ? applyType(view, from, to, text, storage) : false; },
      handlePaste(view, event) {
        if (!storage.on) return false;
        const text = event.clipboardData?.getData('text/plain') ?? ''; if (!text) return false;
        event.preventDefault(); applyType(view, view.state.selection.from, view.state.selection.to, text.replace(/\r\n?/g, '\n'), storage); return true;
      },
      handleKeyDown(view, event) {
        if (!storage.on) return false;
        if (event.key === 'Backspace' || event.key === 'Delete') { const handled = applyDelete(view, event.key === 'Backspace' ? -1 : 1, storage); if (handled) event.preventDefault(); return handled; }
        if (event.key === 'Enter') { storage.insertId = null; storage.insertAt = 0; storage.deleteId = null; storage.deleteAt = 0; } return false;
      },
    } })];
  },
});

export function trackSuggest(editor: Editor, doc: Y.Doc) { yUndoPluginKey.getState(editor.state)?.undoManager?.addTrackedOrigin(SUGGEST_ORIGIN); }
export function decideSuggestion(editor: Editor, doc: Y.Doc, id: string | 'all', accept: boolean) {
  if (!editor.isEditable) return;
  trackSuggest(editor, doc); const um = yUndoPluginKey.getState(editor.state)?.undoManager; um?.stopCapturing();
  if (id === 'all') { if (accept) acceptAllSuggestions(doc); else rejectAllSuggestions(doc); }
  else if (accept) acceptSuggestion(doc, id); else rejectSuggestion(doc, id);
  um?.stopCapturing();
}

export function SuggestBar({ editor, doc }: { editor: Editor; doc: Y.Doc }) {
  const rows = listSuggestions(doc); if (!rows.length && !suggestingOn(editor)) return null;
  const act = (id: string | 'all', accept: boolean) => decideSuggestion(editor, doc, id, accept);
  return <div className="sgbar" role="region" aria-label="Suggestions">
    {suggestingOn(editor) && <span className="sgon" role="status">Suggesting</span>}
    {rows.map(s => <span key={s.id} className={`sgrow ${s.kind}`} data-sid={s.id}><span className="sgtxt">{s.text}</span><span className="sgwho">{s.author}, {ago(s.at)}</span><button type="button" className="btn sm" aria-label={`Accept ${s.kind} ${s.text}`} onClick={() => act(s.id, true)}>Accept</button><button type="button" className="btn sm" aria-label={`Reject ${s.kind} ${s.text}`} onClick={() => act(s.id, false)}>Reject</button></span>)}
    {rows.length > 0 && <><button type="button" className="btn sm" onClick={() => act('all', true)}>Accept all</button><button type="button" className="btn sm" onClick={() => act('all', false)}>Reject all</button></>}
  </div>;
}

export function acceptedPlainDownload(editor: Editor, fallback: string) {
  let marked = false; editor.state.doc.descendants(n => { if (n.marks.some(m => m.type.name === 'suggestInsert' || m.type.name === 'suggestDelete')) marked = true; });
  if (!marked) return fallback;
  const bits: string[] = [];
  editor.state.doc.forEach(n => {
    if (n.type.name === 'horizontalRule' && n.attrs.break === 'page') { bits.push('[page break]'); return; }
    let out = ''; n.descendants(c => { if (c.isText && !c.marks.some(m => m.type.name === 'suggestInsert')) out += c.text ?? ''; }); bits.push(out);
  });
  return bits.join('\n\n');
}

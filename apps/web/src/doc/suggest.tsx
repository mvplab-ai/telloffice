// Suggesting mode writes ordinary text and records ranges in the suggestions map. Decorations show the ranges.
import { Extension, type Editor } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { DOMSerializer, type Node as PMNode } from '@tiptap/pm/model';
import * as Y from 'yjs';
import { isChangeOrigin } from '@tiptap/extension-collaboration';
import { yUndoPluginKey } from '@tiptap/y-tiptap';
import { newId } from '@telloffice/kernel';
import { acceptAllSuggestions, acceptSuggestion, listSuggestions, putSuggestion, rejectAllSuggestions, rejectSuggestion, SUGGEST_ORIGIN, SUGGEST_ROOT, type Suggestion } from '@telloffice/format-doc';
import { ago } from '../lib.ts';
import { myName } from '../Comments.tsx';
import { notices } from './parts.tsx';

export interface SuggestStore { on: boolean; insertId: string | null; deleteId: string | null }
const key = new PluginKey('suggesting');
const say = (message: string) => notices.dispatchEvent(new CustomEvent('note', { detail: message }));
const storeOf = (editor: Editor) => (editor.storage as unknown as { suggesting: SuggestStore }).suggesting;
export function setSuggesting(editor: Editor, on: boolean) { const s = storeOf(editor); s.on = on; s.insertId = null; s.deleteId = null; editor.view.dispatch(editor.state.tr.setMeta(key, 'mode').setMeta('addToHistory', false)); }
export const suggestingOn = (editor: Editor) => !!storeOf(editor)?.on;

function posOf(doc: PMNode, block: string, start: number): number | null {
  let found: number | null = null;
  doc.descendants((node, pos) => { if (found !== null) return false; if (node.isTextblock && String(node.attrs.id ?? '') === block) { found = pos + 1 + start; return false; } return true; });
  return found;
}
function draw(doc: PMNode, rows: Suggestion[]): DecorationSet {
  const out: Decoration[] = [];
  for (const s of rows) {
    const from = posOf(doc, s.blockId, s.start); if (from === null) continue;
    out.push(Decoration.inline(from, from + s.text.length, { class: s.kind === 'insert' ? 'sg-in' : 'sg-out', 'data-sid': s.id, 'data-author': s.author, 'data-at': String(s.at), title: `${s.author}, ${ago(s.at)}` }));
  }
  return DecorationSet.create(doc, out);
}

function insertText(view: EditorView, ydoc: Y.Doc, text: string, storage: SuggestStore) {
  const { from, to } = view.state.selection, id = String(view.state.selection.$from.parent.attrs.id ?? ''); if (!id) return false;
  if (from !== to) markDelete(view, ydoc, from, to, storage);
  const start = view.state.selection.$from.parentOffset;
  let block: Y.XmlElement | null = null; const walk = (n: Y.XmlElement | Y.XmlFragment) => { for (const c of n.toArray()) if (c instanceof Y.XmlElement) { if (c.getAttribute('id') === id) block = c; else walk(c); } }; walk(ydoc.getXmlFragment('default'));
  if (!block) return false;
  ydoc.transact(() => { let at = 0, placed = false; for (const c of block!.toArray()) if (c instanceof Y.XmlText) { if (!placed && start <= at + c.length) { c.insert(start - at, text); placed = true; } at += c.length; } if (!placed) { const t = new Y.XmlText(); t.insert(0, text); block!.insert(block!.length, [t]); } });
  const sid = storage.insertId ?? newId('s', 8); storage.insertId = sid; const prev = listSuggestions(ydoc).find(s => s.id === sid);
  putSuggestion(ydoc, { id: sid, kind: 'insert', text: (prev?.text ?? '') + text, author: myName(), at: prev?.at ?? Date.now(), blockId: id, start: prev?.start ?? start }, null);
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, Math.min(view.state.doc.content.size, view.state.selection.from + text.length))).setMeta(key, 'draw').setMeta('addToHistory', false));
  storage.deleteId = null; return true;
}
function markDelete(view: EditorView, ydoc: Y.Doc, from: number, to: number, storage: SuggestStore) {
  const $from = view.state.doc.resolve(from), id = String($from.parent.attrs.id ?? ''); if (!id || from === to) return;
  const start = $from.parentOffset, text = view.state.doc.textBetween(from, to, '');
  const own = listSuggestions(ydoc).find(s => s.kind === 'insert' && s.blockId === id && start >= s.start && start + text.length <= s.start + s.text.length);
  if (own) { view.dispatch(view.state.tr.delete(from, to).setMeta(key, 'edit')); const next = own.text.slice(0, start - own.start) + own.text.slice(start - own.start + text.length); ydoc.transact(() => { const m = ydoc.getMap(SUGGEST_ROOT); if (next) m.set(own.id, { ...own, text: next }); else m.delete(own.id); }); return; }
  const sid = storage.deleteId ?? newId('s', 8); storage.deleteId = sid; const prev = listSuggestions(ydoc).find(s => s.id === sid);
  if (prev && prev.start + prev.text.length === start) putSuggestion(ydoc, { ...prev, text: prev.text + text }, null);
  else if (prev && start + text.length === prev.start) putSuggestion(ydoc, { ...prev, start, text: text + prev.text }, null);
  else putSuggestion(ydoc, { id: sid, kind: 'delete', text, author: myName(), at: Date.now(), blockId: id, start }, null);
  view.dispatch(view.state.tr.setMeta(key, 'draw').setMeta('addToHistory', false)); storage.insertId = null;
}
function wordRange(view: EditorView, dir: -1 | 1): { from: number; to: number } | null {
  const { $from, empty } = view.state.selection; if (!empty) return { from: view.state.selection.from, to: view.state.selection.to };
  const text = $from.parent.textContent, off = $from.parentOffset, start = $from.start();
  if (dir < 0) { if (off === 0) return null; let i = off; while (i > 0 && /\s/.test(text[i - 1]!)) i--; while (i > 0 && !/\s/.test(text[i - 1]!)) i--; return { from: start + i, to: start + off }; }
  if (off === text.length) return null; let i = off; while (i < text.length && /\s/.test(text[i]!)) i++; while (i < text.length && !/\s/.test(text[i]!)) i++; return { from: start + off, to: start + i };
}

export function Suggesting(ydoc: Y.Doc) {
  return Extension.create<Record<string, never>, SuggestStore>({
    name: 'suggesting', addStorage() { return { on: false, insertId: null, deleteId: null }; },
    addProseMirrorPlugins() {
      const storage = this.storage;
      return [new Plugin({
        key,
        filterTransaction(tr) {
          if (!storage.on || !tr.docChanged || tr.getMeta(key) || isChangeOrigin(tr) || tr.getMeta(yUndoPluginKey)) return true;
          say('Turn Suggesting mode off to change formatting, lists, tables or paragraphs.'); return false;
        },
        state: { init: (_, state) => draw(state.doc, listSuggestions(ydoc)), apply(tr, old, _, state) { return tr.docChanged || tr.getMeta(key) ? draw(state.doc, listSuggestions(ydoc)) : old.map(tr.mapping, tr.doc); } },
        props: {
          decorations: state => key.getState(state),
          handleTextInput(view, _from, _to, text) { return storage.on ? insertText(view, ydoc, text, storage) : false; },
          handlePaste(view, event) {
            if (!storage.on) return false; const text = event.clipboardData?.getData('text/plain') ?? ''; if (!text) return false;
            event.preventDefault(); if (/\n/.test(text)) { say('Turn Suggesting mode off to paste more than one paragraph.'); return true; }
            insertText(view, ydoc, text, storage); return true;
          },
          handleKeyDown(view, event) {
            if (!storage.on) return false;
            if (event.key === 'Enter') { event.preventDefault(); say('Turn Suggesting mode off to add a paragraph.'); return true; }
            if (event.key !== 'Backspace' && event.key !== 'Delete') return false;
            const dir = event.key === 'Backspace' ? -1 : 1, { empty, $from } = view.state.selection;
            if (empty && ((dir < 0 && $from.parentOffset === 0) || (dir > 0 && $from.parentOffset === $from.parent.content.size))) { event.preventDefault(); say('Turn Suggesting mode off to join or split paragraphs.'); return true; }
            event.preventDefault();
            const word = event.ctrlKey || event.altKey || event.metaKey ? wordRange(view, dir) : null;
            if (word) markDelete(view, ydoc, word.from, word.to, storage);
            else if (!empty) markDelete(view, ydoc, view.state.selection.from, view.state.selection.to, storage);
            else { const from = dir < 0 ? $from.pos - 1 : $from.pos; if (from >= $from.start() && from < $from.end()) markDelete(view, ydoc, from, from + 1, storage); if (dir < 0) view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, Math.max($from.start(), from))).setMeta(key, 'draw').setMeta('addToHistory', false)); }
            return true;
          },
          handleDOMEvents: { cut(view, event) { if (!storage.on || view.state.selection.empty) return false; const { from, to } = view.state.selection; event.clipboardData?.setData('text/plain', view.state.doc.textBetween(from, to, '\n')); event.preventDefault(); markDelete(view, ydoc, from, to, storage); return true; } },
        },
        view: editorView => { const redraw = () => { if (!editorView.isDestroyed) editorView.dispatch(editorView.state.tr.setMeta(key, 'draw').setMeta('addToHistory', false)); }; ydoc.getMap(SUGGEST_ROOT).observe(redraw); return { destroy() { ydoc.getMap(SUGGEST_ROOT).unobserve(redraw); } }; },
      })];
    },
  });
}

export function trackSuggest(editor: Editor, doc: Y.Doc) { const um = yUndoPluginKey.getState(editor.state)?.undoManager; um?.addTrackedOrigin(null); um?.addTrackedOrigin(SUGGEST_ORIGIN); um?.addToScope(doc.getMap(SUGGEST_ROOT)); }
export function decideSuggestion(editor: Editor, doc: Y.Doc, id: string | 'all', accept: boolean) {
  if (!editor.isEditable) return;
  trackSuggest(editor, doc); const um = yUndoPluginKey.getState(editor.state)?.undoManager; um?.stopCapturing();
  if (id === 'all') { if (accept) acceptAllSuggestions(doc); else rejectAllSuggestions(doc); } else if (accept) acceptSuggestion(doc, id); else rejectSuggestion(doc, id);
  um?.stopCapturing(); editor.view.dispatch(editor.state.tr.setMeta(key, 'draw').setMeta('addToHistory', false));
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
export function acceptedPlainDownload(editor: Editor, ydoc: Y.Doc, fallback: string) {
  if (!listSuggestions(ydoc).length) return fallback;
  const bits: string[] = [];
  editor.state.doc.forEach(n => {
    if (n.type.name === 'horizontalRule' && n.attrs.break === 'page') { bits.push('[page break]'); return; }
    let i = 0, out = ''; const id = String(n.attrs.id ?? ''), rows = listSuggestions(ydoc);
    n.descendants(c => { if (!c.isText || !c.text) return; for (const ch of c.text) { if (!rows.some(s => s.kind === 'insert' && s.blockId === id && i >= s.start && i < s.start + s.text.length)) out += ch; i++; } });
    bits.push(out);
  });
  return bits.join('\n\n');
}
export function acceptedHtml(editor: Editor, ydoc: Y.Doc) {
  if (!listSuggestions(ydoc).length) return editor.getHTML();
  let tr = editor.state.tr;
  const ranges = listSuggestions(ydoc).filter(s => s.kind === 'insert').map(s => { const from = posOf(editor.state.doc, s.blockId, s.start); return from === null ? null : { from, to: from + s.text.length }; }).filter((r): r is { from: number; to: number } => !!r).sort((a, b) => b.from - a.from);
  for (const r of ranges) tr = tr.delete(r.from, r.to);
  const host = document.createElement('div'); host.append(DOMSerializer.fromSchema(editor.schema).serializeFragment(tr.doc.content));
  return host.innerHTML;
}

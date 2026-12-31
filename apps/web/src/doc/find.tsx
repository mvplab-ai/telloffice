// Find and replace in a doc. Matching is the same literal search the agent's edit_text uses.
import { useEffect, useRef, useState } from 'react';
import { Extension, type Editor } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import { findIn, type FindOpts } from '@telloffice/format-doc';
import { B } from '../ui.tsx';
import { suggestingOn } from './suggest.tsx';

export interface Hit { from: number; to: number }
interface Shown { hits: Hit[]; current: number }
const findKey = new PluginKey<Shown>('docFind');

/** Map each character of a text block to a document position. */
function blockHits(node: PMNode, pos: number, query: string, opts: FindOpts): Hit[] {
  let text = '';
  const at: number[] = [];
  node.forEach((child, offset) => {
    if (child.isText && child.text) for (let i = 0; i < child.text.length; i++) { text += child.text[i]; at.push(pos + 1 + offset + i); }
    else { text += '\uFFFC'; at.push(pos + 1 + offset); }
  });
  return findIn(text, query, opts).map(s => ({ from: at[s.from]!, to: at[s.to - 1]! + 1 }));
}

export function findInDoc(doc: PMNode, query: string, opts: FindOpts): Hit[] {
  const hits: Hit[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    hits.push(...blockHits(node, pos, query, opts));
    return false;
  });
  return hits;
}

function draw(doc: PMNode, shown: Shown): DecorationSet {
  if (!shown.hits.length) return DecorationSet.empty;
  return DecorationSet.create(doc, shown.hits.map((h, i) => Decoration.inline(h.from, h.to, { class: i === shown.current ? 'findhit on' : 'findhit' })));
}

export const FindMarks = Extension.create({
  name: 'docFind',
  addProseMirrorPlugins() {
    return [new Plugin<Shown>({
      key: findKey,
      state: {
        init: () => ({ hits: [], current: 0 }),
        apply(tr, old) {
          const next = tr.getMeta(findKey) as Shown | undefined;
          if (next) return next;
          if (!tr.docChanged) return old;
          return { hits: old.hits.map(h => ({ from: tr.mapping.map(h.from), to: tr.mapping.map(h.to) })), current: old.current };
        },
      },
      props: { decorations: state => draw(state.doc, findKey.getState(state) ?? { hits: [], current: 0 }) },
    })];
  },
});

function show(editor: Editor, hits: Hit[], current: number) {
  if (editor.isDestroyed) return;
  editor.view.dispatch(editor.state.tr.setMeta(findKey, { hits, current }).setMeta('addToHistory', false));
  const hit = hits[current];
  if (!hit) return;
  const node = editor.view.domAtPos(hit.from).node;
  (node instanceof HTMLElement ? node : node.parentElement)?.scrollIntoView({ block: 'center' });
}

function swap(editor: Editor, hits: Hit[], replace: string) {
  if (!hits.length) return;
  const { tr, schema } = editor.state;
  for (const h of [...hits].sort((a, b) => b.from - a.from)) {
    const $ = tr.doc.resolve(h.from), marks = $.nodeAfter?.marks ?? $.marks();
    tr.replaceWith(h.from, h.to, replace ? schema.text(replace, marks) : []);
  }
  editor.view.dispatch(tr);
}

export function FindBar({ editor, onClose }: { editor: Editor; onClose(): void }) {
  const [query, setQuery] = useState('');
  const [repl, setRepl] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [current, setCurrent] = useState(0);
  const box = useRef<HTMLInputElement>(null);
  const opts = { matchCase, wholeWord };
  const hits = findInDoc(editor.state.doc, query, opts);
  const n = hits.length, at = n ? Math.min(current, n - 1) : 0;
  useEffect(() => { box.current?.focus(); box.current?.select(); }, []);
  useEffect(() => () => show(editor, [], 0), [editor]);
  useEffect(() => { show(editor, findInDoc(editor.state.doc, query, { matchCase, wholeWord }), at); }, [editor, query, matchCase, wholeWord, at, editor.state.doc.textContent]);
  const step = (d: number) => { if (n) setCurrent((at + d + n) % n); };
  const blocked = suggestingOn(editor);
  const one = () => { if (!n || blocked) return; const hit = hits[at]!, next = hit.from + repl.length; swap(editor, [hit], repl); const left = findInDoc(editor.state.doc, query, opts), i = left.findIndex(h => h.from >= next); setCurrent(i < 0 ? 0 : i); };
  const all = () => { if (!n || blocked) return; swap(editor, hits, repl); setCurrent(0); };
  const label = !query ? '' : n ? `${at + 1} of ${n}` : 'No matches';
  return (
    <div className="findbar" role="search" aria-label="Find and replace" onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); } }}>
      <input ref={box} aria-label="Find" placeholder="Find" value={query} onChange={e => { setQuery(e.target.value); setCurrent(0); }} />
      <input aria-label="Replace" placeholder="Replace" value={repl} onChange={e => setRepl(e.target.value)} />
      <span className="findcount" role="status" aria-label="Match count">{label}</span>
      <B n="up" label="Previous match" run={() => step(-1)} disabled={!n} />
      <B n="down" label="Next match" run={() => step(1)} disabled={!n} />
      <button type="button" className="btn sm" onClick={one} disabled={!n || blocked} title={blocked ? 'Turn Suggesting mode off to replace text.' : undefined}>Replace</button>
      <button type="button" className="btn sm" onClick={all} disabled={!n || blocked} title={blocked ? 'Turn Suggesting mode off to replace text.' : undefined}>Replace all</button>
      {blocked && <span className="findcount" role="status">Turn Suggesting mode off to replace text.</span>}
      <label className="findopt"><input type="checkbox" checked={matchCase} onChange={e => { setMatchCase(e.target.checked); setCurrent(0); }} /> Match case</label>
      <label className="findopt"><input type="checkbox" checked={wholeWord} onChange={e => { setWholeWord(e.target.checked); setCurrent(0); }} /> Whole word</label>
      <B n="x" label="Close find" run={onClose} />
    </div>
  );
}

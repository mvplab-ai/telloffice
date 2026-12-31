// Horizontal ruler for paragraph indents. Dragging writes the same indent attributes as Format > Paragraph.
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import * as Y from 'yjs';
import { yUndoPluginKey } from '@tiptap/y-tiptap';
import { contentWidth, dragRuler, findBlock, putParaBox, readParaBox, rulerMarks, type ParaBox, type RulerMark } from '@telloffice/format-doc';
import { notices } from './parts.tsx';

export const RULER_ORIGIN = 'telloffice-ruler';
const MARKS: { id: RulerMark; label: string }[] = [{ id: 'left', label: 'Left indent' }, { id: 'first', label: 'First-line or hanging indent' }, { id: 'right', label: 'Right indent' }];

function paraIds(editor: Editor): string[] {
  const { from, to } = editor.state.selection, ids: string[] = [];
  editor.state.doc.forEach((node, offset) => { if (offset < to && offset + node.nodeSize > from && (node.type.name === 'paragraph' || node.type.name === 'heading') && node.attrs.id) ids.push(node.attrs.id as string); });
  if (!ids.length) { const n = editor.state.selection.$from.node(1); if (n && (n.type.name === 'paragraph' || n.type.name === 'heading') && n.attrs.id) ids.push(n.attrs.id as string); }
  return ids;
}
function boxOf(doc: Y.Doc, id: string | undefined, width: number): ParaBox {
  const node = id ? findBlock(doc, id)?.node : null;
  return node && (node.nodeName === 'paragraph' || node.nodeName === 'heading') ? readParaBox(node, width) : {};
}
function writeBox(editor: Editor, doc: Y.Doc, ids: string[], box: ParaBox) {
  const um = yUndoPluginKey.getState(editor.state)?.undoManager;
  um?.addTrackedOrigin(RULER_ORIGIN);
  doc.transact(() => {
    for (const id of ids) {
      const node = findBlock(doc, id)?.node;
      if (node && (node.nodeName === 'paragraph' || node.nodeName === 'heading')) putParaBox(node, { left: box.left ?? null, right: box.right ?? null, first: box.first ?? null, hang: box.hang ?? null });
    }
  }, RULER_ORIGIN);
}

export function DocRuler({ editor, doc, zoom }: { editor: Editor; doc: Y.Doc; zoom: number }) {
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mark: RulerMark; ids: string[]; start: ParaBox } | null>(null);
  const live = useRef({ editor, doc, width: 6.5 });
  const [page, setPage] = useState({ w: 816, pl: 96, pr: 96 });
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    editor.on('transaction', redraw); editor.on('update', redraw); doc.on('update', redraw);
    return () => { editor.off('transaction', redraw); editor.off('update', redraw); doc.off('update', redraw); };
  }, [editor, doc]);
  useLayoutEffect(() => {
    const art = document.querySelector('article.doc'); if (!art) return;
    const cs = getComputedStyle(art), z = zoom / 100;
    const next = { w: art.getBoundingClientRect().width / z, pl: parseFloat(cs.paddingLeft), pr: parseFloat(cs.paddingRight) };
    setPage(prev => (prev.w === next.w && prev.pl === next.pl && prev.pr === next.pr ? prev : next));
  });
  const width = contentWidth(doc), ids = paraIds(editor), box = boxOf(doc, ids[0], width), marks = rulerMarks(box, width);
  live.current = { editor, doc, width };
  const inchAt = (clientX: number) => {
    const el = track.current; if (!el) return 0;
    const r = el.getBoundingClientRect();
    return r.width > 0 ? ((clientX - r.left) / r.width) * live.current.width : 0;
  };
  const applyAt = (clientX: number, fine: boolean) => {
    const cur = drag.current, now = live.current; if (!cur || !now.editor.isEditable) return;
    writeBox(now.editor, now.doc, cur.ids, dragRuler(cur.mark, inchAt(clientX), cur.start, now.width, fine));
  };
  const endDrag = (clientX: number, fine: boolean) => {
    if (!drag.current) return;
    applyAt(clientX, fine); drag.current = null;
    yUndoPluginKey.getState(live.current.editor.state)?.undoManager?.stopCapturing();
  };
  const ticks = [];
  for (let i = 0; i <= Math.floor(width + 1e-6); i++) ticks.push(i);
  return (
    <div className="druler" role="group" aria-label="Ruler" style={{ zoom: zoom / 100, width: page.w }}>
      <div ref={track} className="druler-track" style={{ marginLeft: page.pl, marginRight: page.pr }}>
        <span className="druler-w">{width} in</span>
        {ticks.map(i => <span key={i} className="druler-tick" style={{ left: `${i}in` }}>{i}</span>)}
        {MARKS.map(m => (
          <button key={m.id} type="button" className={`druler-mk ${m.id}`} aria-label={m.label} role="slider" aria-valuemin={0} aria-valuemax={width} aria-valuenow={marks[m.id]} disabled={!editor.isEditable || !ids.length}
            style={{ left: `${marks[m.id]}in` }}
            onPointerDown={e => {
              if (!editor.isEditable) return;
              const next = paraIds(editor); if (!next.length) { notices.dispatchEvent(new CustomEvent('note', { detail: 'Select a paragraph or a heading.' })); return; }
              e.preventDefault();
              const um = yUndoPluginKey.getState(editor.state)?.undoManager; um?.addTrackedOrigin(RULER_ORIGIN); um?.stopCapturing();
              drag.current = { mark: m.id, ids: next, start: boxOf(doc, next[0], width) };
              const move = (ev: PointerEvent) => applyAt(ev.clientX, ev.altKey);
              const up = (ev: PointerEvent) => { endDrag(ev.clientX, ev.altKey); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
              window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
            }}
          />
        ))}
      </div>
    </div>
  );
}

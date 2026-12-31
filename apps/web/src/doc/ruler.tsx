import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import * as Y from 'yjs';
import { yUndoPluginKey } from '@tiptap/y-tiptap';
import { contentWidth, findBlock, readParaBox, rulerMarks, type ParaBox, type RulerMark } from '@telloffice/format-doc';
import { notices } from './parts.tsx';
import { endRulerDrag, moveRulerDrag, RULER_ORIGIN, rulerPreviewKey, setRulerPreview, startRulerDrag } from './ruler-drag.ts';

export { RulerPreview } from './ruler-drag.ts';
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

export function DocRuler({ editor, doc, zoom }: { editor: Editor; doc: Y.Doc; zoom: number }) {
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<ReturnType<typeof startRulerDrag> | null>(null);
  const halt = useRef<(() => void) | null>(null);
  const live = useRef({ editor, doc, width: 6.5 });
  const [page, setPage] = useState({ w: 816, pl: 96, pr: 96 });
  const [preview, setPreview] = useState<ParaBox | null>(null);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const onTx = () => { redraw(); if (drag.current && !rulerPreviewKey.getState(editor.state)) halt.current?.(); };
    editor.on('transaction', onTx); editor.on('update', redraw); doc.on('update', redraw);
    return () => { editor.off('transaction', onTx); editor.off('update', redraw); doc.off('update', redraw); };
  }, [editor, doc]);
  useEffect(() => { if (editor) yUndoPluginKey.getState(editor.state)?.undoManager?.addTrackedOrigin(RULER_ORIGIN); }, [editor]);
  useLayoutEffect(() => {
    const art = document.querySelector('article.doc'); if (!art) return;
    const cs = getComputedStyle(art), z = zoom / 100;
    const next = { w: art.getBoundingClientRect().width / z, pl: parseFloat(cs.paddingLeft), pr: parseFloat(cs.paddingRight) };
    setPage(prev => (prev.w === next.w && prev.pl === next.pl && prev.pr === next.pr ? prev : next));
  });
  const width = contentWidth(doc), ids = paraIds(editor), box = preview ?? boxOf(doc, ids[0], width), marks = rulerMarks(box, width);
  live.current = { editor, doc, width };
  const inchAt = (clientX: number) => { const el = track.current; if (!el) return 0; const r = el.getBoundingClientRect(); return r.width > 0 ? ((clientX - r.left) / r.width) * live.current.width : 0; };
  const ticks = []; for (let i = 0; i <= Math.floor(width + 1e-6); i++) ticks.push(i);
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
              e.preventDefault(); const btn = e.currentTarget, pid = e.pointerId; btn.setPointerCapture(pid);
              drag.current = startRulerDrag(m.id, next, boxOf(doc, next[0], width), e.clientX, e.clientY);
              const show = (box: ParaBox | null) => { setRulerPreview(live.current.editor, box ? { ids: next, box } : null); setPreview(box); };
              const stop = () => { drag.current = null; halt.current = null; show(null); if (btn.hasPointerCapture(pid)) btn.releasePointerCapture(pid); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel); window.removeEventListener('keydown', key); window.removeEventListener('blur', cancel); };
              halt.current = stop;
              const move = (ev: PointerEvent) => { const cur = drag.current; if (!cur) return; const shown = moveRulerDrag(cur, inchAt(ev.clientX), ev.clientX, ev.clientY, live.current.width, ev.altKey); if (cur.moved) show(shown); };
              const up = (ev: PointerEvent) => { const cur = drag.current; if (!cur) return; stop(); const um = yUndoPluginKey.getState(live.current.editor.state)?.undoManager; um?.addTrackedOrigin(RULER_ORIGIN); um?.stopCapturing(); endRulerDrag(live.current.doc, cur, inchAt(ev.clientX), ev.clientX, ev.clientY, live.current.width, ev.altKey); um?.stopCapturing(); };
              const cancel = () => { if (drag.current) stop(); };
              const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { ev.preventDefault(); cancel(); } };
              window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', cancel); window.addEventListener('keydown', key); window.addEventListener('blur', cancel);
            }}
            onLostPointerCapture={() => halt.current?.()}
          />
        ))}
      </div>
    </div>
  );
}

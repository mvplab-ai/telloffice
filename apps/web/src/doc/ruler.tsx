// Horizontal ruler for paragraph indents. Dragging writes the same indent attributes as Format > Paragraph.
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import * as Y from 'yjs';
import { yUndoPluginKey } from '@tiptap/y-tiptap';
import { contentWidth, findBlock, readParaBox, rulerMarks, type ParaBox, type RulerMark } from '@telloffice/format-doc';
import { notices } from './parts.tsx';
import { endRulerDrag, moveRulerDrag, RULER_ORIGIN, startRulerDrag } from './ruler-drag.ts';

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
function paint(ids: string[], look: ParaBox) {
  for (const id of ids) {
    const el = document.querySelector(`[aria-label="Document"] [data-id="${CSS.escape(id)}"]`) as HTMLElement | null; if (!el) continue;
    el.style.marginLeft = look.left ? `${look.left}in` : ''; el.style.marginRight = look.right ? `${look.right}in` : ''; el.style.textIndent = look.hang ? `-${look.hang}in` : look.first ? `${look.first}in` : '';
  }
}

export function DocRuler({ editor, doc, zoom }: { editor: Editor; doc: Y.Doc; zoom: number }) {
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<ReturnType<typeof startRulerDrag> | null>(null);
  const live = useRef({ editor, doc, width: 6.5 });
  const [page, setPage] = useState({ w: 816, pl: 96, pr: 96 });
  const [preview, setPreview] = useState<ParaBox | null>(null);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    editor.on('transaction', redraw); editor.on('update', redraw); doc.on('update', redraw);
    return () => { editor.off('transaction', redraw); editor.off('update', redraw); doc.off('update', redraw); };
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
  const inchAt = (clientX: number) => {
    const el = track.current; if (!el) return 0;
    const r = el.getBoundingClientRect();
    return r.width > 0 ? ((clientX - r.left) / r.width) * live.current.width : 0;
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
              drag.current = startRulerDrag(m.id, next, boxOf(doc, next[0], width), e.clientX, e.clientY);
              const move = (ev: PointerEvent) => {
                const cur = drag.current; if (!cur) return;
                const shown = moveRulerDrag(cur, inchAt(ev.clientX), ev.clientX, ev.clientY, live.current.width, ev.altKey);
                if (cur.moved) { paint(cur.ids, shown); setPreview(shown); }
              };
              const up = (ev: PointerEvent) => {
                const cur = drag.current; drag.current = null;
                window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
                if (!cur) return;
                paint(cur.ids, cur.start); setPreview(null);
                const um = yUndoPluginKey.getState(live.current.editor.state)?.undoManager;
                um?.addTrackedOrigin(RULER_ORIGIN); um?.stopCapturing();
                endRulerDrag(live.current.doc, cur, inchAt(ev.clientX), ev.clientX, ev.clientY, live.current.width, ev.altKey);
                um?.stopCapturing();
              };
              window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
            }}
          />
        ))}
      </div>
    </div>
  );
}

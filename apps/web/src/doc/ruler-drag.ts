import * as Y from 'yjs';
import { Extension, type Editor } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { dragRuler, findBlock, paraBoxStyle, putParaBox, type ParaBox, type RulerMark } from '@telloffice/format-doc';

export const RULER_ORIGIN = 'telloffice-ruler';
export const rulerMoved = (x0: number, y0: number, x1: number, y1: number) => Math.hypot(x1 - x0, y1 - y0) >= 3;
type Preview = { ids: string[]; box: ParaBox } | null;
export const rulerPreviewKey = new PluginKey<Preview>('rulerPreview');

export function commitRulerDrag(doc: Y.Doc, ids: string[], box: ParaBox, moved: boolean): boolean {
  if (!moved || !ids.length) return false;
  doc.transact(() => { for (const id of ids) { const node = findBlock(doc, id)?.node; if (node && (node.nodeName === 'paragraph' || node.nodeName === 'heading')) putParaBox(node, { left: box.left ?? null, right: box.right ?? null, first: box.first ?? null, hang: box.hang ?? null }); } }, RULER_ORIGIN);
  return true;
}
export const startRulerDrag = (mark: RulerMark, ids: string[], start: ParaBox, x: number, y: number) => ({ mark, ids, start, x, y, moved: false, next: start });
export function moveRulerDrag(drag: ReturnType<typeof startRulerDrag>, at: number, x: number, y: number, width: number, fine: boolean) {
  if (rulerMoved(drag.x, drag.y, x, y)) drag.moved = true;
  if (drag.moved) drag.next = dragRuler(drag.mark, at, drag.start, width, fine);
  return drag.next;
}
export function endRulerDrag(doc: Y.Doc, drag: ReturnType<typeof startRulerDrag>, at: number, x: number, y: number, width: number, fine: boolean) {
  moveRulerDrag(drag, at, x, y, width, fine);
  return commitRulerDrag(doc, drag.ids, drag.next, drag.moved);
}
export const setRulerPreview = (editor: Editor, preview: Preview) => { editor.view.dispatch(editor.state.tr.setMeta(rulerPreviewKey, preview).setMeta('addToHistory', false)); };
function redrawPara(view: { state: Editor['state']; dispatch: Editor['view']['dispatch'] }) {
  const was: [number, string | null][] = [], bump = view.state.tr.setMeta('addToHistory', false);
  view.state.doc.forEach((node, pos) => { if (node.type.name === 'paragraph' || node.type.name === 'heading') { was.push([pos, node.attrs.lineHeight ?? null]); bump.setNodeMarkup(pos, undefined, { ...node.attrs, lineHeight: node.attrs.lineHeight === '1' ? '2' : '1' }); } });
  view.dispatch(bump);
  const back = view.state.tr.setMeta('addToHistory', false);
  for (const [pos, lineHeight] of was) { const node = view.state.doc.nodeAt(pos); if (node) back.setNodeMarkup(pos, undefined, { ...node.attrs, lineHeight }); }
  view.dispatch(back);
}
export const RulerPreview = Extension.create({
  name: 'rulerPreview',
  addProseMirrorPlugins: () => [new Plugin<Preview>({
    key: rulerPreviewKey,
    state: { init: () => null, apply: (tr, prev) => { const meta = tr.getMeta(rulerPreviewKey); return meta !== undefined ? meta as Preview : tr.docChanged ? null : prev; } },
    props: { decorations(state) {
      const preview = rulerPreviewKey.getState(state); if (!preview) return null;
      const style = paraBoxStyle(preview.box), decos: Decoration[] = [];
      state.doc.forEach((node, pos) => { if ((node.type.name === 'paragraph' || node.type.name === 'heading') && preview.ids.includes(node.attrs.id)) decos.push(Decoration.node(pos, pos + node.nodeSize, { style: [node.attrs.lineHeight ? `line-height:${node.attrs.lineHeight}` : '', style].filter(Boolean).join(';') })); });
      return DecorationSet.create(state.doc, decos);
    } },
    view: () => { let had = false; return { update(view) { const now = !!rulerPreviewKey.getState(view.state); if (had && !now) queueMicrotask(() => redrawPara(view)); had = now; } }; },
  })],
});

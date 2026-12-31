import * as Y from 'yjs';
import { dragRuler, findBlock, putParaBox, type ParaBox, type RulerMark } from '@telloffice/format-doc';

export const RULER_ORIGIN = 'telloffice-ruler';
export const RULER_MOVE_PX = 3;
export const rulerMoved = (x0: number, y0: number, x1: number, y1: number) => Math.hypot(x1 - x0, y1 - y0) >= RULER_MOVE_PX;

export function commitRulerDrag(doc: Y.Doc, ids: string[], box: ParaBox, moved: boolean): boolean {
  if (!moved || !ids.length) return false;
  doc.transact(() => {
    for (const id of ids) {
      const node = findBlock(doc, id)?.node;
      if (node && (node.nodeName === 'paragraph' || node.nodeName === 'heading')) putParaBox(node, { left: box.left ?? null, right: box.right ?? null, first: box.first ?? null, hang: box.hang ?? null });
    }
  }, RULER_ORIGIN);
  return true;
}

export function startRulerDrag(mark: RulerMark, ids: string[], start: ParaBox, x: number, y: number) {
  return { mark, ids, start, x, y, moved: false, next: start };
}
export function moveRulerDrag(drag: ReturnType<typeof startRulerDrag>, at: number, x: number, y: number, width: number, fine: boolean) {
  if (rulerMoved(drag.x, drag.y, x, y)) drag.moved = true;
  if (drag.moved) drag.next = dragRuler(drag.mark, at, drag.start, width, fine);
  return drag.next;
}
export function endRulerDrag(doc: Y.Doc, drag: ReturnType<typeof startRulerDrag>, at: number, x: number, y: number, width: number, fine: boolean) {
  moveRulerDrag(drag, at, x, y, width, fine);
  return commitRulerDrag(doc, drag.ids, drag.next, drag.moved);
}

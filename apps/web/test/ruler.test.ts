import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { applyTool, findBlock } from '@telloffice/format-doc';
import { endRulerDrag, moveRulerDrag, RULER_ORIGIN, startRulerDrag } from '../src/doc/ruler-drag.ts';

const make = () => {
  const doc = new Y.Doc();
  const id = applyTool(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'Body' }] }, { run: 'ruler' }).changed[0]!;
  return { doc, id, undo: new Y.UndoManager(doc.getXmlFragment('default'), { trackedOrigins: new Set([RULER_ORIGIN]), captureTimeout: 500 }), node: () => findBlock(doc, id)!.node };
};

describe('ruler drag writes', () => {
  it('keeps a paused drag as one undo step past the capture window', async () => {
    const { doc, id, undo, node } = make();
    const drag = startRulerDrag('left', [id], {}, 0, 0);
    moveRulerDrag(drag, 0.5, 40, 0, 6.5, false);
    await new Promise(r => setTimeout(r, 600));
    expect(node().getAttribute('indentLeft')).toBeUndefined();
    endRulerDrag(doc, drag, 1, 80, 0, 6.5, false);
    expect(node().getAttribute('indentLeft')).toBe('1');
    undo.undo();
    expect(node().getAttribute('indentLeft')).toBeUndefined();
  });
  it('writes nothing on a click without movement, for each marker', () => {
    const { doc, id, undo, node } = make();
    for (const mark of ['left', 'first', 'right'] as const) {
      const drag = startRulerDrag(mark, [id], {}, 20, 20);
      expect(endRulerDrag(doc, drag, mark === 'right' ? 6.5 : 0, 21, 20, 6.5, false)).toBe(false);
      expect([node().getAttribute('indentLeft'), node().getAttribute('indentFirst'), node().getAttribute('indentRight')]).toEqual([undefined, undefined, undefined]);
    }
    expect(undo.canUndo()).toBe(false);
  });
});

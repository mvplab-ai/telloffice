import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { acceptAllSuggestions, acceptSuggestion, fragment, listBlocks, listSuggestions, outline, plainText, rejectSuggestion, SUGGEST_DELETE, SUGGEST_INSERT, SUGGEST_ORIGIN, toMarkdown } from '../src/index.ts';
import { el, textNode } from '../src/nodes.ts';

const MARK = { id: 's_keep', author: 'You', at: 1_700_000_000_000 };
function docWith(parts: { text: string; insert?: boolean; del?: boolean; bad?: boolean }[]) {
  const doc = new Y.Doc(), t = new Y.XmlText();
  let at = 0;
  for (const p of parts) {
    t.insert(at, p.text, p.bad ? { [SUGGEST_INSERT]: { id: '', author: 'You', at: 1 } } : p.insert ? { [SUGGEST_INSERT]: MARK } : p.del ? { [SUGGEST_DELETE]: { ...MARK, id: 's_drop' } } : undefined);
    at += p.text.length;
  }
  fragment(doc).insert(0, [el('paragraph', { id: 'b_one' }, [t])]);
  return doc;
}

describe('suggestions', () => {
  it('leaves a doc with no marks unchanged', () => {
    const doc = new Y.Doc(); fragment(doc).insert(0, [el('paragraph', { id: 'b_one' }, [textNode('Keep this.')])]);
    expect(listBlocks(doc)[0]!.text).toBe('Keep this.'); expect(toMarkdown(doc)).toBe('Keep this.\n'); expect(plainText(doc, Infinity)).toBe('Keep this.'); expect(listSuggestions(doc)).toEqual([]);
  });
  it('reads accepted text and ignores a mark with an unknown shape', () => {
    const doc = docWith([{ text: 'Keep' }, { text: ' more', insert: true }, { text: ' this.', del: true }, { text: ' Odd', bad: true }]);
    expect(listBlocks(doc)[0]!.text).toBe('Keep this. Odd'); expect(toMarkdown(doc)).toBe('Keep this. Odd\n'); expect(plainText(doc, Infinity)).toBe('Keep this. Odd'); expect(outline(doc)).toContain('Keep this. Odd');
    expect(listSuggestions(doc)).toEqual([{ id: 's_keep', kind: 'insert', text: ' more', author: 'You', at: MARK.at }, { id: 's_drop', kind: 'delete', text: ' this.', author: 'You', at: MARK.at }]);
  });
  it('accepts an insertion and a deletion, and rejects the opposite', () => {
    const a = docWith([{ text: 'Keep' }, { text: ' more', insert: true }, { text: ' this.', del: true }]);
    expect(acceptSuggestion(a, 's_keep')).toBe(true); expect(rejectSuggestion(a, 's_drop')).toBe(true); expect(listBlocks(a)[0]!.text).toBe('Keep more this.');
    const b = docWith([{ text: 'Keep' }, { text: ' more', insert: true }, { text: ' this.', del: true }]);
    expect(rejectSuggestion(b, 's_keep')).toBe(true); expect(acceptSuggestion(b, 's_drop')).toBe(true); expect(listBlocks(b)[0]!.text).toBe('Keep');
  });
  it('undoes accept with the dedicated origin, and can accept every suggestion', () => {
    const doc = docWith([{ text: 'Keep' }, { text: ' more', insert: true }, { text: ' this.', del: true }]);
    const undo = new Y.UndoManager(fragment(doc), { trackedOrigins: new Set([SUGGEST_ORIGIN]) });
    acceptSuggestion(doc, 's_keep', SUGGEST_ORIGIN); expect(listBlocks(doc)[0]!.text).toBe('Keep more this.');
    undo.undo(); expect(listBlocks(doc)[0]!.text).toBe('Keep this.'); expect(listSuggestions(doc)).toHaveLength(2);
    expect(acceptAllSuggestions(doc)).toBe(2); expect(listBlocks(doc)[0]!.text).toBe('Keep more');
  });
});

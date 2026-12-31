import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { acceptAllSuggestions, acceptSuggestion, fragment, listBlocks, listSuggestions, outline, plainText, putSuggestion, rejectSuggestion, SUGGEST_ORIGIN, toMarkdown } from '../src/index.ts';
import { el, textNode } from '../src/nodes.ts';

const docWith = (text: string) => { const doc = new Y.Doc(); fragment(doc).insert(0, [el('paragraph', { id: 'b_one' }, [textNode(text)])]); return doc; };
const ins = { id: 's_keep', kind: 'insert' as const, text: ' more', author: 'You', at: 1_700_000_000_000, blockId: 'b_one', start: 10 };
const del = { id: 's_drop', kind: 'delete' as const, text: 'Keep', author: 'You', at: 1_700_000_000_001, blockId: 'b_one', start: 0 };

describe('suggestions', () => {
  it('leaves a doc with no suggestions unchanged', () => {
    const doc = docWith('Keep this.'); expect(listBlocks(doc)[0]!.text).toBe('Keep this.'); expect(toMarkdown(doc)).toBe('Keep this.\n'); expect(plainText(doc, Infinity)).toBe('Keep this.'); expect(listSuggestions(doc)).toEqual([]);
  });
  it('keeps every character in the XML and reads accepted text from the map', () => {
    const doc = docWith('Keep this. more');
    putSuggestion(doc, ins); putSuggestion(doc, del);
    expect((fragment(doc).get(0) as Y.XmlElement).get(0)!.toString()).toBe('Keep this. more');
    expect(listBlocks(doc)[0]!.text).toBe('Keep this.'); expect(toMarkdown(doc)).toBe('Keep this.\n'); expect(plainText(doc, Infinity)).toBe('Keep this.'); expect(outline(doc)).toContain('Keep this.');
    expect(listSuggestions(doc).map(s => ({ id: s.id, kind: s.kind, text: s.text }))).toEqual([{ id: 's_keep', kind: 'insert', text: ' more' }, { id: 's_drop', kind: 'delete', text: 'Keep' }]);
  });
  it('accepts an insertion and a deletion, and rejects the opposite', () => {
    const a = docWith('Keep this. more'); putSuggestion(a, ins); putSuggestion(a, del);
    expect(acceptSuggestion(a, 's_keep')).toBe(true); expect(rejectSuggestion(a, 's_drop')).toBe(true); expect(listBlocks(a)[0]!.text).toBe('Keep this. more');
    const b = docWith('Keep this. more'); putSuggestion(b, ins); putSuggestion(b, del);
    expect(rejectSuggestion(b, 's_keep')).toBe(true); expect(acceptSuggestion(b, 's_drop')).toBe(true); expect(listBlocks(b)[0]!.text).toBe(' this.');
  });
  it('undoes accept, keeps older readers whole, and survives a nearby text edit', () => {
    const doc = docWith('Keep this. more'); putSuggestion(doc, ins); putSuggestion(doc, del);
    const undo = new Y.UndoManager([fragment(doc), doc.getMap('suggestions')], { trackedOrigins: new Set([SUGGEST_ORIGIN]) });
    acceptSuggestion(doc, 's_keep', SUGGEST_ORIGIN); expect(listBlocks(doc)[0]!.text).toBe('Keep this. more');
    undo.undo(); expect(listSuggestions(doc)).toHaveLength(2);
    expect(acceptAllSuggestions(doc)).toBe(2); expect(listBlocks(doc)[0]!.text).toBe(' this. more');
    const raw = docWith('Keep this. more'); putSuggestion(raw, ins); const copy = new Y.Doc(); Y.applyUpdate(copy, Y.encodeStateAsUpdate(raw));
    expect((copy.getXmlFragment('default').get(0) as Y.XmlElement).get(0)!.toString()).toBe('Keep this. more');
    ((fragment(raw).get(0) as Y.XmlElement).get(0) as Y.XmlText).insert(4, '!'); expect(listSuggestions(raw)[0]).toMatchObject({ id: 's_keep', text: ' more' });
  });
});

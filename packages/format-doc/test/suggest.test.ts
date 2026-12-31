import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { acceptAllSuggestions, acceptSuggestion, editText, fragment, listBlocks, listSuggestions, plainText, putSuggestion, rejectSuggestion, toMarkdown } from '../src/index.ts';
import { el, textNode } from '../src/nodes.ts';

const docWith = (text: string) => { const doc = new Y.Doc(); fragment(doc).insert(0, [el('paragraph', { id: 'b_one' }, [textNode(text)])]); return doc; };
const mark = (doc: Y.Doc, kind: 'insert' | 'delete', text: string, start: number, id = 's1') => putSuggestion(doc, { id, kind, text, author: 'You', at: 1, blockId: 'b_one', start });
const xml = (doc: Y.Doc) => (fragment(doc).get(0) as Y.XmlElement).get(0)!.toString();

describe('suggestions', () => {
  it('keeps every character and reads accepted text from anchored suggestions', () => {
    const doc = docWith('Keep this. more'); mark(doc, 'insert', ' more', 10); mark(doc, 'delete', 'Keep', 0, 's2');
    expect(xml(doc)).toBe('Keep this. more'); expect(listBlocks(doc)[0]!.text).toBe('Keep this.'); expect(toMarkdown(doc)).toBe('Keep this.\n'); expect(plainText(doc, Infinity)).toBe('Keep this.');
    expect(acceptSuggestion(doc, 's1')).toBe(true); expect(rejectSuggestion(doc, 's2')).toBe(true); expect(listBlocks(doc)[0]!.text).toBe('Keep this. more');
  });
  it('keeps anchors on the same characters after a prefix, an agent edit, and undo', () => {
    const a = docWith('Keep this. more'); mark(a, 'insert', ' more', 10); ((fragment(a).get(0) as Y.XmlElement).get(0) as Y.XmlText).insert(0, 'Z');
    expect(listSuggestions(a)[0]).toMatchObject({ text: ' more', start: 11 }); expect(acceptSuggestion(a, 's1')).toBe(true); expect(xml(a)).toBe('ZKeep this. more');
    const b = docWith('xx hello xx'); mark(b, 'insert', 'xx', 9); expect(editText.run(b, { id: 'b_one', find: 'xx hello', replace: 'Zxx hello' }).ok).toBe(true);
    expect(rejectSuggestion(b, 's1')).toBe(true); expect(xml(b)).toBe('Zxx hello ');
    const c = docWith('aa aa aa'); mark(c, 'delete', 'aa', 3); ((fragment(c).get(0) as Y.XmlElement).get(0) as Y.XmlText).insert(0, 'x');
    expect(acceptSuggestion(c, 's1')).toBe(true); expect(xml(c)).toBe('xaa  aa');
    const d = docWith('Keep this. more'); mark(d, 'insert', ' more', 10); const undo = new Y.UndoManager(fragment(d));
    ((fragment(d).get(0) as Y.XmlElement).get(0) as Y.XmlText).insert(0, 'Z'); undo.undo(); expect(listSuggestions(d)[0]!.start).toBe(10); undo.redo(); expect(listSuggestions(d)[0]!.start).toBe(11);
  });
  it('keeps two suggestions on their own text and drops a span that no longer matches', () => {
    const doc = docWith('one two'); mark(doc, 'insert', 'one', 0, 'a'); mark(doc, 'delete', 'two', 4, 'b');
    expect(acceptAllSuggestions(doc)).toBe(2); expect(xml(doc)).toBe('one ');
    const stale = docWith('Keep this. more'); mark(stale, 'insert', ' more', 10); ((fragment(stale).get(0) as Y.XmlElement).get(0) as Y.XmlText).delete(10, 5);
    expect(listSuggestions(stale)).toEqual([]); expect(acceptSuggestion(stale, 's1')).toBe(true); expect(xml(stale)).toBe('Keep this.');
  });
});

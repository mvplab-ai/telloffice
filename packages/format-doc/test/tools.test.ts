import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { applyTool, deltaToMarkdown, ensureIds, findBlock, fragment, listBlocks, outline, parseInline, type DeltaOp } from '../src/index.ts';

const RUN = { run: 'test' };
const fresh = () => { const doc = new Y.Doc(); return doc; };
const insert = (doc: Y.Doc, after: string, blocks: unknown[]) => applyTool(doc, 'insert_blocks', { after, blocks }, RUN);

describe('inline text', () => {
  it('reads light Markdown into formatting and writes it back', () => {
    const src = 'Plain **bold** and *italic* with `code` and [a link](https://example.com).';
    const segs = parseInline(src);
    expect(segs.map(s => s.text).join('')).toBe('Plain bold and italic with code and a link.');
    expect(segs.find(s => s.text === 'bold')!.marks).toEqual({ bold: {} });
    expect(segs.find(s => s.text === 'a link')!.marks).toEqual({ link: { href: 'https://example.com' } });
    const delta: DeltaOp[] = segs.map(s => ({ insert: s.text, attributes: s.marks }));
    expect(deltaToMarkdown(delta)).toBe(src);
  });
});

describe('doc tools', () => {
  it('inserts blocks in order and reports their ids', () => {
    const doc = fresh();
    const r = insert(doc, 'end', [{ type: 'heading', level: 1, text: 'Plan' }, { type: 'paragraph', text: 'First **point**.' }, { type: 'bullet_list', items: ['One', 'Two'] }]);
    expect(r.ok).toBe(true);
    expect(r.changed).toHaveLength(3);
    const blocks = listBlocks(doc);
    expect(blocks.map(b => b.type)).toEqual(['heading', 'paragraph', 'bullet_list']);
    expect(blocks[1]!.text).toBe('First **point**.');
    expect(blocks[2]!.items).toEqual(['One', 'Two']);
    expect(blocks.map(b => b.id)).toEqual(r.changed);
  });

  it('stores the node structure the editor expects', () => {
    const doc = fresh();
    insert(doc, 'end', [{ type: 'numbered_list', items: ['A'] }, { type: 'heading', level: 2, text: 'H' }]);
    const [list, heading] = fragment(doc).toArray() as Y.XmlElement[];
    expect(list!.nodeName).toBe('orderedList');
    const item = list!.get(0) as Y.XmlElement;
    expect(item.nodeName).toBe('listItem');
    expect((item.get(0) as Y.XmlElement).nodeName).toBe('paragraph');
    expect(heading!.getAttribute('level')).toBe(2);
  });

  it('inserts after a given block and at the start', () => {
    const doc = fresh();
    const a = insert(doc, 'end', [{ type: 'paragraph', text: 'A' }, { type: 'paragraph', text: 'C' }]);
    insert(doc, a.changed[0]!, [{ type: 'paragraph', text: 'B' }]);
    insert(doc, 'start', [{ type: 'paragraph', text: 'Zero' }]);
    expect(listBlocks(doc).map(b => b.text)).toEqual(['Zero', 'A', 'B', 'C']);
  });

  it('edits part of a block and keeps the rest, including formatting', () => {
    const doc = fresh();
    const [id] = insert(doc, 'end', [{ type: 'paragraph', text: 'The launch is in **March** this year.' }]).changed;
    const r = applyTool(doc, 'edit_text', { id, find: 'this year', replace: 'next year' }, RUN);
    expect(r.ok).toBe(true);
    expect(listBlocks(doc)[0]!.text).toBe('The launch is in **March** next year.');
  });

  it('finds a phrase that spans formatted runs and keeps the first run look', () => {
    const doc = fresh();
    const [id] = insert(doc, 'end', [{ type: 'paragraph', text: 'Say **hello** there.' }]).changed;
    const r = applyTool(doc, 'edit_text', { id, find: 'hello there', replace: 'hi' }, RUN);
    expect(r.ok).toBe(true);
    expect(listBlocks(doc)[0]!.text).toBe('Say **hi**.');
  });

  it('honours match case, whole word, replace all and literal punctuation', () => {
    const doc = fresh();
    const [id] = insert(doc, 'end', [{ type: 'paragraph', text: 'Cat catalog. Cost is $5. Use a*b and a.b.' }]).changed;
    expect(applyTool(doc, 'edit_text', { id, find: 'cat', replace: 'dog', match_case: false, whole_word: true, all: true }, RUN).ok).toBe(true);
    expect(listBlocks(doc)[0]!.text).toBe('dog catalog. Cost is $5. Use a*b and a.b.');
    expect(applyTool(doc, 'edit_text', { id, find: '$5', replace: '$6' }, RUN).ok).toBe(true);
    expect(applyTool(doc, 'edit_text', { id, find: 'a*b', replace: 'star' }, RUN).ok).toBe(true);
    expect(applyTool(doc, 'edit_text', { id, find: 'a.b', replace: 'dot' }, RUN).ok).toBe(true);
    expect(listBlocks(doc)[0]!.text).toBe('dog catalog. Cost is $6. Use star and dot.');
    expect(applyTool(doc, 'edit_text', { id, find: 'CAT', replace: 'x' }, RUN).ok).toBe(false);
    expect(applyTool(doc, 'edit_text', { id, find: 'DOG', replace: 'x' }, RUN).ok).toBe(false);
  });

  it('tells the model what the block says when the text to find is missing', () => {
    const doc = fresh();
    const [id] = insert(doc, 'end', [{ type: 'paragraph', text: 'Hello there.' }]).changed;
    const r = applyTool(doc, 'edit_text', { id, find: 'Goodbye', replace: 'x' }, RUN);
    expect(r.ok).toBe(false);
    expect(r.message).toContain('Hello there.');
  });

  it('replaces a block and keeps its id and place', () => {
    const doc = fresh();
    const ids = insert(doc, 'end', [{ type: 'paragraph', text: 'A' }, { type: 'paragraph', text: 'B' }, { type: 'paragraph', text: 'C' }]).changed;
    applyTool(doc, 'replace_block', { id: ids[1], block: { type: 'heading', level: 2, text: 'Bee' } }, RUN);
    const blocks = listBlocks(doc);
    expect(blocks.map(b => b.id)).toEqual(ids);
    expect(blocks[1]).toMatchObject({ type: 'heading', level: 2, text: 'Bee' });
  });

  it('moves and deletes blocks by id', () => {
    const doc = fresh();
    const [a, b, c] = insert(doc, 'end', [{ type: 'paragraph', text: 'A' }, { type: 'paragraph', text: 'B' }, { type: 'paragraph', text: 'C' }]).changed as [string, string, string];
    applyTool(doc, 'move_block', { id: a, after: c }, RUN);
    expect(listBlocks(doc).map(x => x.text)).toEqual(['B', 'C', 'A']);
    expect(findBlock(doc, a)).not.toBeNull();
    const r = applyTool(doc, 'delete_blocks', { ids: [b, 'nope'] }, RUN);
    expect(r.message).toContain('Not found: nope');
    expect(listBlocks(doc).map(x => x.text)).toEqual(['C', 'A']);
  });

  it('adds new content above empty paragraphs left at the bottom', () => {
    const doc = fresh();
    insert(doc, 'end', [{ type: 'paragraph', text: '' }]);
    insert(doc, 'end', [{ type: 'heading', level: 1, text: 'Title' }]);
    insert(doc, 'end', [{ type: 'paragraph', text: 'Body' }]);
    expect(listBlocks(doc).map(b => b.text)).toEqual(['Title', 'Body', '']);
  });

  it('answers bad calls with a message instead of throwing', () => {
    const doc = fresh();
    expect(applyTool(doc, 'insert_blocks', { after: 'missing', blocks: [{ type: 'paragraph', text: 'x' }] }, RUN).message).toContain('No block has the id');
    expect(applyTool(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'table' }] }, RUN).ok).toBe(false);
    expect(applyTool(doc, 'no_such_tool', {}, RUN).ok).toBe(false);
    expect(listBlocks(doc)).toHaveLength(0);
  });

  it('gives the model an outline with ids, and repairs missing ids', () => {
    const doc = fresh();
    insert(doc, 'end', [{ type: 'heading', level: 1, text: 'Title' }, { type: 'bullet_list', items: ['x', 'y'] }]);
    const bare = new Y.XmlElement('paragraph'); fragment(doc).insert(0, [bare]);
    expect(ensureIds(doc)).toBe(1);
    const text = outline(doc);
    expect(text).toMatch(/^\[b_\w+\] paragraph: \n\[b_\w+\] h1: Title\n\[b_\w+\] bullet_list:\n    - x\n    - y$/);
  });

  it('undoes a whole run as one step and leaves other edits alone', () => {
    const doc = fresh();
    const mine = { me: true };
    doc.transact(() => applyTool(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'Typed by a person.' }] }, mine));
    const undo = new Y.UndoManager(fragment(doc), { trackedOrigins: new Set([RUN]), captureTimeout: 1e9 });
    const person = listBlocks(doc)[0]!.id;
    insert(doc, 'end', [{ type: 'heading', level: 2, text: 'Agent heading' }]);
    applyTool(doc, 'edit_text', { id: person, find: 'person', replace: 'human' }, RUN);
    insert(doc, 'end', [{ type: 'paragraph', text: 'Agent paragraph' }]);
    expect(undo.undoStack).toHaveLength(1);
    undo.undo();
    expect(listBlocks(doc).map(b => b.text)).toEqual(['Typed by a person.']);
  });
});

import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { strFromU8, unzipSync } from 'fflate';
import { Document, Packer, Paragraph, SectionType, TextRun } from 'docx';
import { applyTool, docKit, findBlock, listBlocks, outline, plainText, readCols, topLevel } from '../src/index.ts';

const RUN = { run: 'test' }, fresh = () => new Y.Doc();
const run = (doc: Y.Doc, name: string, input: unknown) => { const r = applyTool(doc, name, input, RUN); expect(r.ok, r.message).toBe(true); return r; };
const toWord = docKit.exports!.find(e => e.ext === 'docx')!, fromWord = docKit.imports!.find(i => i.ext === 'docx')!;
const store = () => ({ asset: async () => null, saveAsset: async () => '/api/assets/x' });
const xmlOf = async (doc: Y.Doc) => strFromU8(unzipSync(await toWord.make(doc, store()))['word/document.xml']!);

describe('columns', () => {
  it('leaves a doc with no columns unchanged and stores only known values', () => {
    const doc = fresh();
    run(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'Keep me' }, { type: 'heading', level: 2, text: 'Head' }] });
    const before = Buffer.from(Y.encodeStateAsUpdate(doc)).toString('hex'), ids = listBlocks(doc).map(b => b.id);
    expect(topLevel(doc).every(n => n.getAttribute('cols') === undefined && n.getAttribute('colLine') === undefined)).toBe(true);
    expect(applyTool(doc, 'read_columns', {}, RUN).message).toBe('The document is one column.');
    expect(Buffer.from(Y.encodeStateAsUpdate(doc)).toString('hex')).toBe(before);
    expect(applyTool(doc, 'set_columns', { ids, count: 4 }, RUN).ok).toBe(false);
    run(doc, 'set_columns', { ids: [ids[0]!], count: 2, line: true });
    expect(readCols(findBlock(doc, ids[0]!)!.node)).toEqual({ count: 2, line: true });
    expect(findBlock(doc, ids[1]!)!.node.getAttribute('cols')).toBeUndefined();
    expect(outline(doc)).toContain('2 columns, line between');
    expect(applyTool(doc, 'read_columns', {}, RUN).message).toContain('2 columns, line between');
    findBlock(doc, ids[0]!)!.node.setAttribute('cols', '9');
    expect(readCols(findBlock(doc, ids[0]!)!.node)).toEqual({ count: 1, line: false });
    run(doc, 'set_columns', { ids: ['all'], count: 1 });
    expect(topLevel(doc).every(n => n.getAttribute('cols') === undefined)).toBe(true);
    expect(plainText(doc)).toBe('Keep me\nHead');
  });

  it('rewrites keep columns, older readers keep every character, and undo restores one column', () => {
    const doc = fresh();
    const ids = run(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'Alpha' }, { type: 'bullet_list', items: ['Milk'] }, { type: 'table', rows: [['A', 'B']] }] }).changed;
    run(doc, 'set_columns', { ids, count: 3 });
    run(doc, 'replace_block', { id: ids[0]!, block: { type: 'paragraph', text: 'Alpha two' } });
    expect(readCols(findBlock(doc, ids[0]!)!.node).count).toBe(3);
    const inserted = run(doc, 'insert_blocks', { after: ids[0]!, blocks: [{ type: 'paragraph', text: 'Beta' }] }).changed[0]!;
    expect(readCols(findBlock(doc, inserted)!.node).count).toBe(3);
    const older = new Y.Doc(); Y.applyUpdate(older, Y.encodeStateAsUpdate(doc));
    for (const n of topLevel(older)) { n.removeAttribute('cols'); n.removeAttribute('colLine'); }
    expect(plainText(older)).toBe(plainText(doc));
    expect(plainText(older)).toBe('Alpha two\nBeta\nMilk\nA B');
    expect(readCols(findBlock(doc, inserted)!.node)).toEqual({ count: 3, line: false });
    const undo = new Y.UndoManager(doc.getXmlFragment('default'), { trackedOrigins: new Set([RUN]), captureTimeout: 1 });
    run(doc, 'set_columns', { ids, count: 1 });
    expect(readCols(findBlock(doc, ids[0]!)!.node).count).toBe(1);
    undo.undo();
    expect(readCols(findBlock(doc, ids[0]!)!.node).count).toBe(3);
  });

  it('writes Word columns with a continuous section and reads 2 columns back', async () => {
    const a = fresh(), ids = run(a, 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'Before cols' }, { type: 'paragraph', text: 'Inside cols' }, { type: 'paragraph', text: 'After cols' }] }).changed;
    run(a, 'set_columns', { ids: [ids[1]!], count: 2, line: true });
    const xml = await xmlOf(a);
    expect(xml).toContain('w:num="2"'); expect(xml).toMatch(/w:sep="(1|true)"/); expect(xml).toContain('w:val="continuous"'); expect(xml).toContain('Inside cols');
    const b = fresh(); await fromWord.read(await toWord.make(a, store()), b, store());
    expect(listBlocks(b).map(x => x.text)).toEqual(['Before cols', 'Inside cols', 'After cols']);
    expect(topLevel(b).map(n => n.getAttribute('cols') ?? null)).toEqual([null, '2', null]);
    expect(topLevel(b)[1]!.getAttribute('colLine')).toBe('on');
    const plain = fresh(); run(plain, 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'Only one' }] });
    expect((await xmlOf(plain)).includes('w:num="2"') || (await xmlOf(plain)).includes('w:num="3"')).toBe(false);
    const ids2 = run(plain, 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'Two A' }, { type: 'paragraph', text: 'Three A' }] }).changed;
    run(plain, 'set_columns', { ids: [ids2[0]!], count: 2 }); expect(applyTool(plain, 'set_columns', { ids: [ids2[1]!], count: 3 }, RUN).ok).toBe(false);
    const mixed = await Packer.toBuffer(new Document({ sections: [{ properties: { type: SectionType.CONTINUOUS, column: { count: 2, space: 720 } }, children: [new Paragraph({ children: [new TextRun('Keep two')] })] }, { properties: { type: SectionType.CONTINUOUS, column: { count: 3, space: 720 } }, children: [new Paragraph({ children: [new TextRun('Keep three')] })] }] }));
    const imported = fresh(); await fromWord.read(new Uint8Array(mixed), imported, store());
    expect(plainText(imported)).toBe('Keep two\nKeep three'); expect(topLevel(imported).map(n => n.getAttribute('cols') ?? null)).toEqual(['2', '2']); expect((await xmlOf(imported)).includes('w:num="3"')).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { restoreRoots, rootTypes } from '@telloffice/kernel/kit';
import { applyTool, docThumb, PAGE_DEFAULT, pageCss, pageHtmlCss, pageTwips, putPage, readPage, readPageValue } from '../src/index.ts';
import { docKit } from '../src/kit.ts';

const RUN = { run: 'test' };
const fresh = () => new Y.Doc();

describe('page setup', () => {
  it('keeps today\'s Letter look when unset, stores accepted values, and rejects bad ones', () => {
    const doc = fresh();
    expect(readPage(doc)).toEqual(PAGE_DEFAULT);
    expect(doc.share.has('page')).toBe(false);
    expect(pageCss(readPage(doc))).toBe('');
    expect(applyTool(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'Keep me' }] }, RUN).ok).toBe(true);
    expect(applyTool(doc, 'set_page', { size: 'A4', orientation: 'landscape', margin: 0.5 }, RUN).ok).toBe(true);
    expect(readPage(doc)).toEqual({ size: 'a4', orientation: 'landscape', top: 0.5, right: 0.5, bottom: 0.5, left: 0.5 });
    expect(applyTool(doc, 'read_page', {}, RUN).message).toBe('A4, landscape, margins 0.5 in top, 0.5 in right, 0.5 in bottom, 0.5 in left');
    expect(pageCss(readPage(doc))).toContain('width:841.92pt');
    expect(pageCss(readPage(doc))).toContain('padding:0.5in 0.5in 0.5in 0.5in');
    expect(pageCss(readPage(doc))).toContain('@page{size:841.92pt 594.96pt;margin:0.5in 0.5in 0.5in 0.5in}');
    expect(pageCss({ size: 'a4', orientation: 'portrait', top: 0.5, right: 1.75, bottom: 1.25, left: 0.35 })).toContain('width:594.96pt');
    expect(pageCss({ size: 'a4', orientation: 'portrait', top: 0.5, right: 1.75, bottom: 1.25, left: 0.35 })).toContain('padding:0.5in 1.75in 1.25in 0.35in');
    expect(applyTool(doc, 'set_page', { top: 0.75, left: 1.25 }, RUN).ok).toBe(true);
    expect(readPage(doc)).toMatchObject({ top: 0.75, left: 1.25, right: 0.5, bottom: 0.5 });
    expect(applyTool(doc, 'set_page', { size: 'Legal' }, RUN).ok).toBe(false);
    expect(applyTool(doc, 'set_page', { orientation: 'sideways' }, RUN).ok).toBe(false);
    expect(applyTool(doc, 'set_page', { margin: 0.1 }, RUN).ok).toBe(false);
    expect(applyTool(doc, 'set_page', { top: 3 }, RUN).ok).toBe(false);
    expect(applyTool(doc, 'set_page', {}, RUN).ok).toBe(false);
    putPage(doc, PAGE_DEFAULT);
    expect(readPage(doc)).toEqual(PAGE_DEFAULT);
    doc.getMap('page').set('size', 'tabloid'); doc.getMap('page').set('top', 9); doc.getMap('page').set('left', 'wide');
    expect(readPage(doc)).toEqual(PAGE_DEFAULT);
  });

  it('undoes one change and restores a snapshot', () => {
    const doc = fresh();
    const undo = new Y.UndoManager(rootTypes(doc, docKit.roots), { trackedOrigins: new Set([RUN]), captureTimeout: 1e9 });
    expect(applyTool(doc, 'set_page', { size: 'A4', margin: 0.75 }, RUN).ok).toBe(true);
    undo.undo();
    expect(readPage(doc)).toEqual(PAGE_DEFAULT);
    applyTool(doc, 'set_page', { orientation: 'landscape' }, RUN);
    const snap = new Y.Doc(); Y.applyUpdate(snap, Y.encodeStateAsUpdate(doc));
    applyTool(doc, 'set_page', { size: 'A4' }, RUN);
    doc.transact(() => restoreRoots(doc, snap, docKit.roots));
    expect(readPage(doc)).toMatchObject({ size: 'letter', orientation: 'landscape' });
  });

  it('falls back to defaults for invalid stored values and keeps default HTML and Word sizes', () => {
    expect(readPageValue({ size: 'tabloid', orientation: 'sideways', top: 9, left: 'wide' })).toEqual(PAGE_DEFAULT);
    expect(pageHtmlCss(PAGE_DEFAULT)).toBe('');
    expect(pageTwips(PAGE_DEFAULT)).toEqual({ width: 12240, height: 15840, top: 1440, right: 1440, bottom: 1440, left: 1440 });
    expect(pageTwips({ size: 'a4', orientation: 'portrait', top: 0.75, right: 0.75, bottom: 0.75, left: 0.75 })).toEqual({ width: 11906, height: 16838, top: 1080, right: 1080, bottom: 1080, left: 1080 });
    expect(pageHtmlCss({ size: 'a4', orientation: 'landscape', top: 0.5, right: 0.5, bottom: 0.5, left: 0.5 })).toContain('@page{size:841.92pt 594.96pt;margin:0.5in 0.5in 0.5in 0.5in}');
    expect(pageHtmlCss({ size: 'a4', orientation: 'landscape', top: 0.5, right: 0.5, bottom: 0.5, left: 0.5 })).toContain('Newsreader Variable');
    const doc = fresh();
    expect(docThumb(doc)).toEqual([]);
    applyTool(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'Thumb' }] }, RUN);
    expect(Array.isArray(docThumb(doc))).toBe(true);
    applyTool(doc, 'set_page', { size: 'A4', orientation: 'landscape', margin: 0.5 }, RUN);
    expect(docThumb(doc)).toMatchObject({ page: { size: 'a4', orientation: 'landscape', top: 0.5, right: 0.5, bottom: 0.5, left: 0.5 } });
    const bad = fresh();
    bad.getMap('page').set('size', 'tabloid'); bad.getMap('page').set('top', 9); bad.getMap('page').set('left', 'wide');
    expect(readPage(bad)).toEqual(PAGE_DEFAULT);
    expect(Array.isArray(docThumb(bad))).toBe(true);
  });
});

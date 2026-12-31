import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { restoreRoots, rootTypes } from '@telloffice/kernel/kit';
import { applyTool, cleanDef, docThumb, htmlStylesCss, listBlocks, putStyle, readStyles, STYLE_DEFAULT, styleFromLook, stylesCss } from '../src/index.ts';
import { fontCss } from '@telloffice/kernel/look';
import { docKit } from '../src/kit.ts';

const RUN = { run: 'test' };
const fresh = () => new Y.Doc();
const insert = (doc: Y.Doc, blocks: unknown[]) => applyTool(doc, 'insert_blocks', { after: 'end', blocks }, RUN);

describe('named styles', () => {
  it('reads defaults and writes one style without touching another doc', () => {
    const a = fresh(), b = fresh();
    insert(a, [{ type: 'heading', level: 2, text: 'One' }, { type: 'heading', level: 2, text: 'Two' }, { type: 'paragraph', text: 'Body' }]);
    insert(b, [{ type: 'heading', level: 2, text: 'Other' }]);
    expect(applyTool(a, 'read_styles', {}, RUN).message).toContain('heading: default');
    const set = applyTool(a, 'set_style', { style: 'Heading', color: 'navy', size: 20, bold: true, italic: true, font: 'Lora' }, RUN);
    expect(set.ok).toBe(true);
    expect(set.changed).toEqual(listBlocks(a).filter(x => x.level === 2).map(x => x.id));
    expect(readStyles(a).heading).toMatchObject({ size: 20, color: '#1E3A8A', bold: true, italic: true });
    expect(readStyles(a).heading?.font).toBe(fontCss('Lora'));
    expect(cleanDef({ font: readStyles(a).heading!.font }).font).toBe(fontCss('Lora'));
    expect(applyTool(a, 'read_styles', {}, RUN).message).toContain('heading: Lora');
    expect(applyTool(a, 'set_style', { style: 'Normal text', font: 'Georgia' }, RUN).ok).toBe(true);
    expect(readStyles(a).normal?.font).toBe(fontCss('Georgia'));
    expect(cleanDef(readStyles(a).normal).font).toBe(fontCss('Georgia'));
    expect(readStyles(b)).toEqual({});
    expect(stylesCss(readStyles(a))).toContain('font-size:20pt');
    expect(stylesCss({ normal: { color: '#0F766E' } })).toContain('.ProseMirror>p strong');
    expect(stylesCss({ normal: { color: '#0F766E' } })).not.toContain('.ProseMirror th p,.ProseMirror>p');
    insert(a, [{ type: 'heading', level: 2, text: 'Later' }]);
    expect(listBlocks(a).filter(x => x.level === 2)).toHaveLength(3);
  });

  it('rejects unknown styles and invalid values, and ignores bad stored values', () => {
    const doc = fresh();
    expect(applyTool(doc, 'set_style', { style: 'Caption', color: 'navy' }, RUN).ok).toBe(false);
    expect(applyTool(doc, 'set_style', { style: 'Title', color: 'not-a-colour' }, RUN).ok).toBe(false);
    expect(applyTool(doc, 'set_style', { style: 'Title', size: 0 }, RUN).ok).toBe(false);
    expect(applyTool(doc, 'set_style', { style: 'Title' }, RUN).ok).toBe(false);
    expect(applyTool(doc, 'set_style', { style: 'Title', font: 'A'.repeat(81) }, RUN).ok).toBe(false);
    expect(readStyles(doc)).toEqual({});
    doc.getMap('styles').set('title', { size: 'huge', color: 'nope', font: 3, bold: 'yes', extra: true });
    doc.getMap('styles').set('mystery', { size: 40 });
    expect(cleanDef({ size: 'huge', color: 'nope' })).toEqual({});
    expect(readStyles(doc)).toEqual({});
    expect(stylesCss(readStyles(doc))).toBe('');
  });

  it('keeps every accepted boundary value through read and write', () => {
    const doc = fresh();
    const keep = (input: Record<string, unknown>) => {
      expect(applyTool(doc, 'set_style', input, RUN).ok).toBe(true);
      const once = readStyles(doc);
      expect(cleanDef(doc.getMap('styles').get('title'))).toEqual(once.title);
      return once;
    };
    expect(keep({ style: 'Title', font: 'A'.repeat(72) }).title?.font).toBe(`"${'A'.repeat(72)}", serif`);
    expect(keep({ style: 'Title', font: 'B'.repeat(80) }).title?.font).toBe(`"${'B'.repeat(80)}", serif`);
    expect(applyTool(doc, 'set_style', { style: 'Title', font: 'C'.repeat(81) }, RUN).ok).toBe(false);
    expect(keep({ style: 'Title', size: 1 }).title?.size).toBe(1);
    expect(keep({ style: 'Title', size: 200 }).title?.size).toBe(200);
    expect(applyTool(doc, 'set_style', { style: 'Title', size: 0 }, RUN).ok).toBe(false);
    expect(applyTool(doc, 'set_style', { style: 'Title', size: 201 }, RUN).ok).toBe(false);
    expect(keep({ style: 'Title', color: 'Navy' }).title?.color).toBe('#1E3A8A');
    expect(keep({ style: 'Title', color: '#abc' }).title?.color).toBe('#AABBCC');
    expect(keep({ style: 'Title', font: '  lora  ' }).title?.font).toBe(fontCss('Lora'));
    expect(keep({ style: 'Title', font: 'Foo, Bar' }).title?.font).toBe('"Foo, Bar", serif');
    expect(keep({ style: 'Title', font: 'My "Font"' }).title?.font).toBe('"My Font", serif');
    expect(keep({ style: 'Title', font: 'Odd;Name' }).title?.font).toBe('"OddName", serif');
    expect(keep({ style: 'Title', font: 'Foo, Bar' }).title?.font).toBe('"Foo, Bar", serif');
    const shown = applyTool(doc, 'read_styles', {}, RUN).message;
    expect(shown).toContain('title: Foo, Bar');
    expect(applyTool(doc, 'set_style', { style: 'Title', font: 'Foo, Bar' }, RUN).ok).toBe(true);
    expect(readStyles(doc).title?.font).toBe('"Foo, Bar", serif');
    expect(applyTool(doc, 'set_style', { style: 'Title', font: 'B'.repeat(80) }, RUN).ok).toBe(true);
    expect(applyTool(doc, 'set_style', { style: 'Title', font: 'B'.repeat(80) }, RUN).ok).toBe(true);
    expect(readStyles(doc).title?.font).toBe(`"${'B'.repeat(80)}", serif`);
  });

  it('undoes one agent change, restores a snapshot, and copies with the doc', () => {
    const doc = fresh();
    insert(doc, [{ type: 'heading', level: 1, text: 'Title' }]);
    const undo = new Y.UndoManager(rootTypes(doc, docKit.roots), { trackedOrigins: new Set([RUN]), captureTimeout: 1e9 });
    expect(applyTool(doc, 'set_style', { style: 'Title', color: 'red' }, RUN).ok).toBe(true);
    expect(readStyles(doc).title?.color).toBe('#B42318');
    undo.undo();
    expect(readStyles(doc).title).toBeUndefined();
    applyTool(doc, 'set_style', { style: 'Quote', italic: true }, RUN);
    const snap = new Y.Doc();
    Y.applyUpdate(snap, Y.encodeStateAsUpdate(doc));
    expect(readStyles(snap).quote?.italic).toBe(true);
    applyTool(doc, 'set_style', { style: 'Quote', italic: false, color: 'blue' }, RUN);
    doc.transact(() => restoreRoots(doc, snap, docKit.roots));
    expect(readStyles(doc).quote).toEqual({ italic: true });
  });

  it('writes an update and a reset in the same stored shape as set_style', () => {
    const hand = fresh(), agent = fresh();
    const look = { font: 'Lora', size: 22, color: '#1D4ED8', bold: false, italic: true };
    putStyle(hand, 'heading', look);
    expect(applyTool(agent, 'set_style', { style: 'Heading', ...look }, RUN).ok).toBe(true);
    expect(readStyles(hand).heading).toEqual(readStyles(agent).heading);
    expect(readStyles(hand).heading).toEqual({ font: fontCss('Lora'), size: 22, color: '#1D4ED8', bold: false, italic: true });
    expect(applyTool(hand, 'read_styles', {}, RUN).message).toContain('heading: Lora, 22pt, #1D4ED8, not bold, italic');
    putStyle(hand, 'heading', null);
    expect(readStyles(hand).heading).toBeUndefined();
    expect(applyTool(hand, 'read_styles', {}, RUN).message).toContain('heading: default');
    expect(applyTool(agent, 'set_style', { style: 'Heading', font: null, size: null, color: null, bold: null, italic: null }, RUN).ok).toBe(true);
    expect(readStyles(agent).heading).toBeUndefined();
  });

  it('stores only look that differs from the built-in default, and keeps quote not italic', () => {
    expect(STYLE_DEFAULT.quote.italic).toBe(false);
    expect(STYLE_DEFAULT.heading).toMatchObject({ size: 17, bold: true, italic: false, color: '#141413' });
    expect(styleFromLook({ font: STYLE_DEFAULT.heading.font, size: 17, color: '#141413', bold: true, italic: false }, {}, STYLE_DEFAULT.heading)).toEqual({});
    expect(styleFromLook({ font: fontCss('Lora'), size: 22, color: '#1D4ED8', bold: false, italic: false }, { font: fontCss('Lora') }, STYLE_DEFAULT.heading)).toEqual({ font: fontCss('Lora'), size: 22, color: '#1D4ED8', bold: false });
  });

  it('writes exact HTML CSS for every style and ignores invalid stored values', () => {
    const lora = fontCss('Lora');
    const sheet = {
      title: { font: lora, size: 28, color: '#1D4ED8', bold: false, italic: true },
      heading: { font: lora, size: 22, color: '#B42318', bold: true, italic: false },
      subheading: { font: lora, size: 16, color: '#0F766E', bold: false, italic: true },
      normal: { font: lora, size: 13, color: '#7C4A2D', bold: true, italic: false },
      quote: { font: lora, size: 14, color: '#6D28D9', bold: false, italic: true },
    };
    expect(htmlStylesCss(sheet)).toBe(
      `h1{font-family:${lora};font-size:28pt;color:#1D4ED8;font-weight:400;font-style:italic}h1 strong,h1 em{color:inherit}`
      + `h2{font-family:${lora};font-size:22pt;color:#B42318;font-weight:700;font-style:normal}h2 strong,h2 em{color:inherit}`
      + `h3{font-family:${lora};font-size:16pt;color:#0F766E;font-weight:400;font-style:italic}h3 strong,h3 em{color:inherit}`
      + `body>p,li>p,td p,th p{font-family:${lora};font-size:13pt;color:#7C4A2D;font-weight:700;font-style:normal}body>p strong,body>p em,li>p strong,li>p em,td p strong,td p em,th p strong,th p em{color:inherit}`
      + `blockquote,blockquote p{font-family:${lora};font-size:14pt;color:#6D28D9;font-weight:400;font-style:italic}blockquote strong,blockquote em,blockquote p strong,blockquote p em{color:inherit}`,
    );
    expect(htmlStylesCss({})).toBe('');
    expect(htmlStylesCss({ title: { size: 'huge' as unknown as number, color: 'nope', font: 3 as unknown as string, bold: 'yes' as unknown as boolean } })).toBe('');
    expect(htmlStylesCss({ normal: { color: '#0F766E' } })).toBe('body>p,li>p,td p,th p{color:#0F766E}body>p strong,body>p em,li>p strong,li>p em,td p strong,td p em,th p strong,th p em{color:inherit}');
    expect(htmlStylesCss({ normal: { color: '#0F766E' } })).not.toContain('h1');
    expect(htmlStylesCss({ normal: { color: '#0F766E' } })).not.toContain('blockquote');
    expect(htmlStylesCss({ normal: { color: '#0F766E' } })).not.toContain('pre');
  });

  it('puts named styles on the thumbnail and keeps one doc from changing another', () => {
    const a = fresh(), b = fresh();
    insert(a, [{ type: 'heading', level: 2, text: 'Alpha' }, { type: 'paragraph', text: 'Body line' }, { type: 'quote', text: 'Said' }, { type: 'code', text: 'x = 1' }]);
    insert(b, [{ type: 'heading', level: 2, text: 'Other' }]);
    applyTool(a, 'set_style', { style: 'Heading', font: 'Lora', size: 22, color: '#1D4ED8', bold: false, italic: true }, RUN);
    applyTool(a, 'set_style', { style: 'Normal text', color: '#0F766E', size: 13 }, RUN);
    applyTool(a, 'format', { ids: [listBlocks(a).find(x => x.text === 'Alpha')!.id], color: '#B42318' }, RUN);
    const thumb = docThumb(a);
    expect(Array.isArray(thumb)).toBe(true);
    if (!Array.isArray(thumb)) throw new Error('styles thumbnail was not a line list');
    expect(thumb[0]).toMatchObject({ t: 'heading', text: 'Alpha', font: fontCss('Lora'), color: '#B42318', size: 22, bold: false, italic: true });
    expect(thumb[1]).toMatchObject({ t: 'paragraph', text: 'Body line', color: '#0F766E', size: 13 });
    expect(thumb[2]).toMatchObject({ t: 'quote', text: 'Said' });
    expect(thumb[2]!.color).toBeUndefined();
    expect(thumb[3]).toMatchObject({ t: 'code', text: 'x = 1' });
    expect(thumb[3]!.color).toBeUndefined();
    expect(thumb[3]!.font).toBeUndefined();
    const other = docThumb(b);
    expect(Array.isArray(other) && other[0]).toEqual({ t: 'heading', level: 2, text: 'Other' });
    expect(docThumb(fresh())).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { applyTool, deltaToMarkdown, dragRuler, findBlock, fontCss, fontName, listBlocks, lookOf, outline, parseInline, rulerMarks, snapInch, textNodes, type DeltaOp } from '../src/index.ts';

const RUN = { run: 'test' };
const make = (blocks: unknown[]) => { const doc = new Y.Doc(); const r = applyTool(doc, 'insert_blocks', { after: 'end', blocks }, RUN); return { doc, ids: r.changed }; };
const fmt = (doc: Y.Doc, input: Record<string, unknown>) => applyTool(doc, 'format', input, RUN);
const delta = (doc: Y.Doc, id: string) => textNodes(findBlock(doc, id)!.node).flatMap(t => t.toDelta() as DeltaOp[]);
const style = (op: DeltaOp) => op.attributes?.textStyle as Record<string, string> | undefined;

describe('formatting', () => {
  it('reads and writes strikethrough and underline in the light Markdown', () => {
    const src = 'Keep ~~drop~~ and <u>stress</u> this.';
    const segs = parseInline(src);
    expect(segs.find(s => s.text === 'drop')!.marks).toEqual({ strike: {} });
    expect(segs.find(s => s.text === 'stress')!.marks).toEqual({ underline: {} });
    expect(deltaToMarkdown(segs.map(s => ({ insert: s.text, attributes: s.marks })))).toBe(src);
  });

  it('knows fonts by the name a person would use', () => {
    expect(fontCss('georgia')).toBe('Georgia, serif');
    expect(fontCss('Open Sans')).toContain('Open Sans Variable');
    expect(fontName(fontCss('inter'))).toBe('Inter');
    expect(fontCss('Wingdings')).toBe('"Wingdings", serif');
    expect(fontCss('poppins')).toBe('"Poppins", system-ui, sans-serif');
    expect(fontCss('IBM Plex Sans')).toContain('IBM Plex Sans Variable');
  });

  it('sets font, size and colour on whole blocks without touching the words or other formatting', () => {
    const { doc, ids } = make([{ type: 'heading', level: 1, text: 'Plan' }, { type: 'paragraph', text: 'A **bold** start.' }]);
    const r = fmt(doc, { ids: [ids[1]], font: 'Georgia', size: 14, color: 'blue' });
    expect(r.ok).toBe(true);
    expect(r.changed).toEqual([ids[1]]);
    const ops = delta(doc, ids[1]!);
    expect(ops.map(o => o.insert).join('')).toBe('A bold start.');
    for (const op of ops) expect(style(op)).toEqual({ fontFamily: 'Georgia, serif', fontSize: '14pt', color: '#1D4ED8' });
    expect(ops.find(o => o.insert === 'bold')!.attributes!.bold).toEqual({});
    expect(delta(doc, ids[0]!).every(o => !style(o))).toBe(true);
  });

  it('formats only a phrase when asked, and removes formatting again', () => {
    const { doc, ids } = make([{ type: 'paragraph', text: 'Ship by Friday, not Monday.' }]);
    expect(fmt(doc, { ids: [ids[0]], find: 'Friday', highlight: 'yellow', underline: true }).message).toContain('1 place');
    let ops = delta(doc, ids[0]!);
    expect(ops.map(o => o.insert)).toEqual(['Ship by ', 'Friday', ', not Monday.']);
    expect(style(ops[1]!)).toEqual({ backgroundColor: '#FEF08A' });
    expect(ops[1]!.attributes!.underline).toEqual({});
    fmt(doc, { ids: [ids[0]], find: 'Friday', highlight: 'none', underline: false });
    ops = delta(doc, ids[0]!);
    expect(ops).toHaveLength(1);
    expect(ops[0]!.attributes ?? {}).toEqual({});
  });

  it('changes one thing and keeps the rest of the look', () => {
    const { doc, ids } = make([{ type: 'paragraph', text: 'Steady text.' }]);
    fmt(doc, { ids: [ids[0]], font: 'Lora', size: 12, color: '#b42318' });
    fmt(doc, { ids: [ids[0]], size: 18 });
    expect(style(delta(doc, ids[0]!)[0]!)).toEqual({ fontFamily: fontCss('Lora'), fontSize: '18pt', color: '#B42318' });
    fmt(doc, { ids: [ids[0]], font: 'default', size: 0, color: 'default' });
    expect(delta(doc, ids[0]!)[0]!.attributes ?? {}).toEqual({});
  });

  it('aligns and spaces paragraphs, inside lists too, and "all" reaches every block', () => {
    const { doc, ids } = make([{ type: 'heading', level: 1, text: 'Title' }, { type: 'bullet_list', items: ['one', 'two'] }, { type: 'paragraph', text: 'Body' }]);
    expect(fmt(doc, { ids: ['all'], align: 'center', line_spacing: 1.5, font: 'Inter' }).changed).toEqual(ids);
    const head = findBlock(doc, ids[0]!)!.node;
    expect(head.getAttribute('textAlign')).toBe('center');
    expect(head.getAttribute('lineHeight')).toBe('1.5');
    const li = (findBlock(doc, ids[1]!)!.node.get(0) as Y.XmlElement).get(0) as Y.XmlElement;
    expect(li.getAttribute('textAlign')).toBe('center');
    fmt(doc, { ids: [ids[0]], align: 'left', line_spacing: 0 });
    expect(head.getAttribute('textAlign')).toBeUndefined();
    expect(head.getAttribute('lineHeight')).toBeUndefined();
    expect(outline(doc)).toContain('paragraph {centered, Inter, line spacing 1.5}: Body');
  });

  it('keeps fontWeight and fontStyle off marks when the agent changes colour', () => {
    const { doc, ids } = make([{ type: 'paragraph', text: 'Plain words' }]);
    const text = textNodes(findBlock(doc, ids[0]!)!.node)[0]!;
    text.format(0, text.length, { textStyle: { fontWeight: 'off', fontStyle: 'off' } });
    expect(fmt(doc, { ids: [ids[0]], color: 'blue' }).ok).toBe(true);
    expect(style(delta(doc, ids[0]!)[0]!)).toEqual({ fontWeight: 'off', fontStyle: 'off', color: '#1D4ED8' });
    fmt(doc, { ids: [ids[0]], clear: true });
    expect(delta(doc, ids[0]!)[0]!.attributes ?? {}).toEqual({});
  });

  it('clears character formatting but keeps links', () => {
    const { doc, ids } = make([{ type: 'paragraph', text: '**Loud** and [linked](https://example.com) and ~~gone~~' }]);
    fmt(doc, { ids: [ids[0]], color: 'red', size: 20 });
    fmt(doc, { ids: [ids[0]], clear: true });
    const ops = delta(doc, ids[0]!);
    expect(ops.map(o => o.insert).join('')).toBe('Loud and linked and gone');
    expect(ops.filter(o => o.attributes && Object.keys(o.attributes).length)).toEqual([{ insert: 'linked', attributes: { link: { href: 'https://example.com' } } }]);
  });

  it('keeps the look when the agent rewrites a block or edits a few words', () => {
    const { doc, ids } = make([{ type: 'paragraph', text: 'The old **wording** here.' }]);
    fmt(doc, { ids: [ids[0]], font: 'Georgia', color: 'green', align: 'right' });
    applyTool(doc, 'edit_text', { id: ids[0], find: 'wording', replace: 'phrase' }, RUN);
    let ops = delta(doc, ids[0]!);
    expect(ops.find(o => o.insert === 'phrase')!.attributes).toEqual({ bold: {}, textStyle: { fontFamily: 'Georgia, serif', color: '#2D6A4F' } });
    applyTool(doc, 'replace_block', { id: ids[0], block: { type: 'paragraph', text: 'Entirely *new* text.' } }, RUN);
    ops = delta(doc, ids[0]!);
    expect(ops.map(o => o.insert).join('')).toBe('Entirely new text.');
    for (const op of ops) expect(style(op)).toEqual({ fontFamily: 'Georgia, serif', color: '#2D6A4F' });
    expect(ops.find(o => o.insert === 'new')!.attributes!.italic).toEqual({});
    expect(findBlock(doc, ids[0]!)!.node.getAttribute('textAlign')).toBe('right');
  });

  it('formats one occurrence of a repeated phrase when told which', () => {
    const { doc, ids } = make([{ type: 'paragraph', text: 'H2O covers 20 m2.' }]);
    expect(fmt(doc, { ids: [ids[0]], find: '2', occurrence: 1, subscript: true }).message).toContain('1 place');
    fmt(doc, { ids: [ids[0]], find: '2', occurrence: 3, superscript: true });
    expect(delta(doc, ids[0]!)).toEqual([{ insert: 'H' }, { insert: '2', attributes: { subscript: {} } }, { insert: 'O covers 20 m' }, { insert: '2', attributes: { superscript: {} } }, { insert: '.' }]);
    expect(fmt(doc, { ids: [ids[0]], find: '2', occurrence: 9, bold: true }).message).toContain('appears 3 time(s)');
  });

  it('explains bad formatting calls', () => {
    const { doc, ids } = make([{ type: 'paragraph', text: 'Some text.' }]);
    expect(fmt(doc, { ids: [ids[0]] }).message).toContain('Nothing to change');
    expect(fmt(doc, { ids: [ids[0]], color: 'sparkly' }).message).toContain('not a colour');
    expect(fmt(doc, { ids: [ids[0]], find: 'missing', bold: true }).message).toContain('is not in');
    expect(fmt(doc, { ids: ['b_nope'], bold: true }).message).toContain('None of those ids exist');
    expect(listBlocks(doc)[0]!.text).toBe('Some text.');
  });

  it('sets and clears paragraph indents and spacing, and leaves lists unchanged', () => {
    const { doc, ids } = make([{ type: 'paragraph', text: 'Body' }, { type: 'heading', level: 2, text: 'Head' }, { type: 'bullet_list', items: ['one'] }]);
    expect(fmt(doc, { ids: [ids[0]], left_indent: 0.5, right_indent: 0.25, first_line: 0.5, space_before: 0.2, space_after: 0 }).ok).toBe(true);
    const body = findBlock(doc, ids[0]!)!.node;
    expect(body.getAttribute('indentLeft')).toBe('0.5');
    expect(body.getAttribute('indentRight')).toBe('0.25');
    expect(body.getAttribute('indentFirst')).toBe('0.5');
    expect(body.getAttribute('spaceBefore')).toBe('0.2');
    expect(body.getAttribute('spaceAfter')).toBe('0');
    expect(outline(doc)).toContain('left indent 0.5 in');
    expect(fmt(doc, { ids: [ids[0]], hanging: 0.5 }).ok).toBe(true);
    expect(body.getAttribute('indentHang')).toBe('0.5');
    expect(body.getAttribute('indentFirst')).toBeUndefined();
    expect(fmt(doc, { ids: [ids[1]], left_indent: 0.5, hanging: 0.25 }).ok).toBe(true);
    expect(fmt(doc, { ids: [ids[2]], left_indent: 1 }).changed).toEqual([]);
    expect(((findBlock(doc, ids[2]!)!.node.get(0) as Y.XmlElement).get(0) as Y.XmlElement).getAttribute('indentLeft')).toBeUndefined();
    expect(fmt(doc, { ids: [ids[0]], left_indent: 0, right_indent: 0, hanging: 0, space_before: null, space_after: null }).ok).toBe(true);
    expect(body.getAttribute('indentLeft')).toBeUndefined();
    expect(body.getAttribute('spaceBefore')).toBeUndefined();
    expect(fmt(doc, { ids: [ids[0]], space_before: -1 }).ok).toBe(false);
    expect(fmt(doc, { ids: [ids[0]], left_indent: 6, right_indent: 1 }).ok).toBe(false);
    expect(fmt(doc, { ids: [ids[0]], left_indent: 0.5 }).ok).toBe(true);
    expect(fmt(doc, { ids: [ids[0]], first_line: 0.25, hanging: 0.25 }).message).toContain('cannot both be set');
    expect(body.getAttribute('indentLeft')).toBe('0.5');
    expect(body.getAttribute('indentFirst')).toBeUndefined();
    expect(body.getAttribute('indentHang')).toBeUndefined();
    applyTool(doc, 'set_page', { orientation: 'landscape', margin: 0.25 }, RUN);
    expect(fmt(doc, { ids: [ids[0]], left_indent: 10 }).ok).toBe(true);
    expect(lookOf(body).left).toBe(10);
    applyTool(doc, 'set_page', { size: 'A4', orientation: 'landscape', margin: 0.25 }, RUN);
    expect(fmt(doc, { ids: [ids[0]], left_indent: 10.69 }).ok).toBe(true);
    expect(lookOf(body).left).toBe(10.69);
    body.setAttribute('indentLeft', 'nope');
    expect(lookOf(body).left).toBeUndefined();
  });

  it('snaps ruler drags to 1/8 inch and keeps the dialog indent limits', () => {
    expect(snapInch(0.13)).toBe(0.13);
    expect(snapInch(0.12)).toBe(0.13);
    expect(snapInch(0.12, true)).toBe(0.12);
    expect(rulerMarks({ left: 0.5, hang: 0.5, right: 0.25 }, 6.5)).toEqual({ left: 0.5, first: 0, right: 6.25 });
    expect(dragRuler('left', 0.5, { before: 0.2 }, 6.5)).toEqual({ left: 0.5, before: 0.2 });
    expect(dragRuler('first', 1, { left: 0.5 }, 6.5)).toEqual({ left: 0.5, first: 0.5 });
    expect(dragRuler('first', 0, { left: 0.5 }, 6.5)).toEqual({ left: 0.5, hang: 0.5 });
    expect(dragRuler('right', 6.25, {}, 6.5)).toEqual({ right: 0.25 });
    expect(dragRuler('left', 6.4, {}, 6.5).left).toBe(6);
    expect(dragRuler('left', 0.2, { left: 0.5, hang: 0.5 }, 6.5)).toEqual({ left: 0.5, hang: 0.5 });
    const stored = dragRuler('left', 0.5, {}, 6.5);
    const { doc, ids } = make([{ type: 'paragraph', text: 'Body' }]);
    expect(fmt(doc, { ids: [ids[0]], left_indent: stored.left }).ok).toBe(true);
    expect(findBlock(doc, ids[0]!)!.node.getAttribute('indentLeft')).toBe('0.5');
  });

  it('undoes a run of formatting as one step', () => {
    const { doc, ids } = make([{ type: 'paragraph', text: 'Plain.' }]);
    const origin = { run: 'fmt' };
    const undo = new Y.UndoManager(doc.getXmlFragment('default'), { trackedOrigins: new Set([origin]), captureTimeout: 86_400_000 });
    applyTool(doc, 'format', { ids: [ids[0]], bold: true, color: 'red' }, origin);
    applyTool(doc, 'format', { ids: [ids[0]], align: 'center' }, origin);
    undo.undo();
    expect(delta(doc, ids[0]!)[0]!.attributes ?? {}).toEqual({});
    expect(findBlock(doc, ids[0]!)!.node.getAttribute('textAlign')).toBeUndefined();
  });
});

describe('templates and blocks that carry a look', () => {
  it('builds every template through the same tools the agent uses', async () => {
    const { DOC_TEMPLATES, docKit, docThumb } = await import('../src/index.ts');
    const { fromTemplate } = await import('@telloffice/kernel/kit');
    expect(DOC_TEMPLATES.length).toBeGreaterThanOrEqual(8);
    expect(new Set(DOC_TEMPLATES.map(t => t.id)).size).toBe(DOC_TEMPLATES.length);
    for (const t of DOC_TEMPLATES) {
      const doc = fromTemplate(docKit, t);
      expect(listBlocks(doc).length, t.name).toBeGreaterThan(8);
      expect(docThumb(doc)[0]!.text.length, t.name).toBeGreaterThan(0);
      expect(JSON.stringify(docThumb(doc)).length, t.name).toBeLessThan(6000);
    }
  });
  it('gives a new block the alignment, font, size and colour it asks for, and refuses a colour that is not one', () => {
    const doc = new Y.Doc();
    expect(applyTool(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'heading', level: 1, text: 'Centred', align: 'center', font: 'Fraunces', size: 30, color: 'navy' }, { type: 'paragraph', text: 'Plain' }] }, 't').ok).toBe(true);
    const [title, body] = listBlocks(doc);
    expect(outline(doc)).toContain('center');
    expect(lookOf(findBlock(doc, title!.id)!.node)).toMatchObject({ align: 'center', font: fontCss('Fraunces'), size: '30pt', color: '#1E3A8A' });
    expect(lookOf(findBlock(doc, body!.id)!.node)).toEqual({});
    expect(applyTool(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'x', color: 'sparkly' }] }, 't').message).toContain('not a colour');
    expect(listBlocks(doc).length).toBe(2);
  });
});

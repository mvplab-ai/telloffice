import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { applyTool, docKit, docThumb, findBlock, fontCss, listBlocks, lookOf, outline, plainText, toMarkdown } from '../src/index.ts';
import { grid } from '../src/table.ts';
import { markdownBlocks } from '../src/text.ts';

const run = (doc: Y.Doc, name: string, input: unknown) => applyTool(doc, name, input, 't');
const BUDGET = [['Item', 'Cost', 'Notes'], ['Design', '£12,000', 'Two rounds'], ['Build', '**£21,500**', ''], ['Pilot', '£5,000', 'Ten customers']];
function withTable(rows = BUDGET, header?: boolean) {
  const doc = new Y.Doc();
  const r = run(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'heading', level: 2, text: 'Budget' }, { type: 'table', rows, ...(header === undefined ? {} : { header }) }] });
  expect(r.ok, r.message).toBe(true);
  return { doc, id: r.changed[1]! };
}
const edit = (doc: Y.Doc, id: string, input: Record<string, unknown>) => run(doc, 'edit_table', { id, ...input });
const rows = (doc: Y.Doc, id: string) => listBlocks(doc).find(b => b.id === id)!.rows!;
const cellNames = (doc: Y.Doc, id: string) => grid(findBlock(doc, id)!.node).rowEls.map(r => (r.toArray() as Y.XmlElement[]).map(c => c.nodeName));

describe('tables', () => {
  it('stores a table as one block in the structure the editor uses', () => {
    const { doc, id } = withTable();
    const t = findBlock(doc, id)!.node;
    expect(t.nodeName).toBe('table');
    const [head, second] = t.toArray() as Y.XmlElement[];
    expect(head!.nodeName).toBe('tableRow');
    const th = head!.get(0) as Y.XmlElement, td = second!.get(0) as Y.XmlElement;
    expect(th.nodeName).toBe('tableHeader');
    expect(td.nodeName).toBe('tableCell');
    expect(td.getAttributes()).toMatchObject({ colspan: 1, rowspan: 1 });
    expect((td.get(0) as Y.XmlElement).nodeName).toBe('paragraph');
    expect(listBlocks(doc)[1]).toMatchObject({ type: 'table', header: true, rows: BUDGET });
    expect(listBlocks(doc)).toHaveLength(2);
  });

  it('shows the model the size, the header and every cell, and fills short rows', () => {
    const { doc, id } = withTable([['A', 'B', 'C'], ['1']], false);
    const text = outline(doc);
    expect(text).toContain(`[${id}] table, 2 rows by 3 columns, no header row`);
    expect(text).toContain('row 1: | A | B | C |');
    expect(text).toContain('row 2: | 1 |  |  |');
    expect(cellNames(doc, id)[0]).toEqual(['tableCell', 'tableCell', 'tableCell']);
  });

  it('changes one cell and keeps the rest, formatting included', () => {
    const { doc, id } = withTable();
    expect(run(doc, 'format', { ids: [id], align: 'right', font: 'Inter' }).ok).toBe(true);
    const r = edit(doc, id, { action: 'set_cell', row: 2, column: 2, text: '£13,000' });
    expect(r.ok, r.message).toBe(true);
    expect(r.changed).toEqual([id]);
    expect(rows(doc, id)[1]).toEqual(['Design', '£13,000', 'Two rounds']);
    expect(rows(doc, id)[2]).toEqual(BUDGET[2]);
    expect(lookOf(findBlock(doc, id)!.node)).toMatchObject({ align: 'right' });
    expect(lookOf(findBlock(doc, id)!.node).font).toContain('Inter');
    expect(run(doc, 'edit_text', { id, find: 'Two rounds', replace: 'Three rounds' }).ok).toBe(true);
    expect(rows(doc, id)[1]![2]).toBe('Three rounds');
  });

  it('gives a new table the font of the surrounding text', () => {
    const doc = new Y.Doc();
    expect(run(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'Body in Lora', font: 'Lora' }] }).ok).toBe(true);
    const r = run(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'table', rows: [['North', 'East'], ['South', 'West']] }] });
    expect(r.ok, r.message).toBe(true);
    const table = findBlock(doc, r.changed[0]!)!.node;
    expect(lookOf(table).font).toBe(fontCss('Lora'));
    expect(table.getAttribute('font')).toBe(fontCss('Lora'));
    expect(edit(doc, r.changed[0]!, { action: 'set_cell', row: 2, column: 2, text: 'West wind' }).ok).toBe(true);
    expect(lookOf(table).font).toBe(fontCss('Lora'));
  });

  it('keeps a cleared font when a filled cell is rewritten', () => {
    const doc = new Y.Doc();
    expect(run(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'Body in Lora', font: 'Lora' }] }).ok).toBe(true);
    const r = run(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'table', rows: [['North', 'East'], ['South', '']] }] });
    expect(r.ok, r.message).toBe(true);
    const id = r.changed[0]!;
    expect(run(doc, 'format', { ids: [id], find: 'North', font: 'default' }).ok).toBe(true);
    expect(edit(doc, id, { action: 'set_cell', row: 1, column: 1, text: 'North wind' }).ok).toBe(true);
    const g = grid(findBlock(doc, id)!.node);
    expect(lookOf(g.at[0]![0]!.el).font).toBeUndefined();
    expect(edit(doc, id, { action: 'set_cell', row: 2, column: 2, text: 'West' }).ok).toBe(true);
    expect(lookOf(g.at[1]![1]!.el).font).toBe(fontCss('Lora'));
  });

  it('skips an empty line when it takes the font of the surrounding text', () => {
    const doc = new Y.Doc();
    expect(run(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'Body in Lora', font: 'Lora' }, { type: 'paragraph', text: '' }] }).ok).toBe(true);
    const r = run(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'table', rows: [['North', 'East'], ['South', 'West']] }] });
    expect(r.ok, r.message).toBe(true);
    expect(lookOf(findBlock(doc, r.changed[0]!)!.node).font).toBe(fontCss('Lora'));
  });

  it('leaves a new table in the default font when the doc has no font, and does not restyle an existing table', () => {
    const doc = new Y.Doc();
    expect(run(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'Plain body' }] }).ok).toBe(true);
    const first = run(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'table', rows: [['A', 'B'], ['C', 'D']] }] });
    expect(first.ok, first.message).toBe(true);
    const old = findBlock(doc, first.changed[0]!)!.node;
    expect(lookOf(old).font).toBeUndefined();
    expect(old.getAttribute('font')).toBeUndefined();
    expect(run(doc, 'format', { ids: [first.changed[0]!], font: 'Inter' }).ok).toBe(true);
    expect(run(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'Now Lora', font: 'Lora' }] }).ok).toBe(true);
    const second = run(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'table', rows: [['E', 'F'], ['G', 'H']] }] });
    expect(second.ok, second.message).toBe(true);
    expect(lookOf(old).font).toBe(fontCss('Inter'));
    expect(lookOf(findBlock(doc, second.changed[0]!)!.node).font).toBe(fontCss('Lora'));
  });

  it('gives a new row or column the font of the table it joins', () => {
    const { doc, id } = withTable();
    expect(run(doc, 'format', { ids: [id], font: 'Inter', align: 'right' }).ok).toBe(true);
    expect(edit(doc, id, { action: 'add_row', row: 2, cells: ['Research', '£2,000', 'First'] }).ok).toBe(true);
    expect(edit(doc, id, { action: 'add_column', cells: ['Owner', 'Ana', 'Ben', 'Cy', 'Di'] }).ok).toBe(true);
    // Every cell with words in it is still in the one font, so the whole table reports it.
    const look = lookOf(findBlock(doc, id)!.node);
    expect(look.font).toContain('Inter');
    expect(look.mixed).toBeUndefined();
    // The new row lines up with the rows beside it. A new column borrows no alignment: it holds something else.
    const g = grid(findBlock(doc, id)!.node);
    expect(lookOf(g.at[1]![0]!.el).align).toBe('right');
    expect(lookOf(g.at[1]![3]!.el).align).toBeUndefined();
    expect(rows(doc, id)[1]).toEqual(['Research', '£2,000', 'First', 'Ana']);
  });

  it('adds and removes rows and columns', () => {
    const { doc, id } = withTable();
    expect(edit(doc, id, { action: 'add_row', cells: ['Total', '£38,500'] }).message).toContain('5 row(s) and 3 column(s)');
    expect(rows(doc, id)[4]).toEqual(['Total', '£38,500', '']);
    expect(edit(doc, id, { action: 'add_row', row: 2, cells: ['Research', '£2,000', 'First'] }).ok).toBe(true);
    expect(rows(doc, id).map(r => r[0])).toEqual(['Item', 'Design'.replace('Design', 'Research'), 'Design', 'Build', 'Pilot', 'Total']);
    expect(edit(doc, id, { action: 'remove_row', row: 5 }).ok).toBe(true);
    expect(rows(doc, id).map(r => r[0])).toEqual(['Item', 'Research', 'Design', 'Build', 'Total']);
    expect(edit(doc, id, { action: 'add_column', column: 2, cells: ['Owner', 'Ana', 'Ben'] }).ok).toBe(true);
    expect(rows(doc, id)[0]).toEqual(['Item', 'Owner', 'Cost', 'Notes']);
    expect(rows(doc, id)[2]).toEqual(['Design', 'Ben', '£12,000', 'Two rounds']);
    expect(cellNames(doc, id)[0]).toEqual(['tableHeader', 'tableHeader', 'tableHeader', 'tableHeader']);
    expect(cellNames(doc, id)[1]).toEqual(['tableCell', 'tableCell', 'tableCell', 'tableCell']);
    expect(edit(doc, id, { action: 'remove_column', column: 4 }).ok).toBe(true);
    expect(rows(doc, id)[0]).toEqual(['Item', 'Owner', 'Cost']);
    expect(findBlock(doc, id)!.index).toBe(1);
  });

  it('keeps one header row when a row is put above it, and switches the header off and on', () => {
    const { doc, id } = withTable();
    expect(edit(doc, id, { action: 'add_row', row: 1, cells: ['Thing', 'Price', 'Remarks'] }).ok).toBe(true);
    expect(cellNames(doc, id).map(r => r[0])).toEqual(['tableHeader', 'tableCell', 'tableCell', 'tableCell', 'tableCell']);
    expect(rows(doc, id)[1]).toEqual(BUDGET[0]);
    expect(edit(doc, id, { action: 'set_header', header: false }).ok).toBe(true);
    expect(listBlocks(doc)[1]!.header).toBe(false);
    expect(rows(doc, id)[0]).toEqual(['Thing', 'Price', 'Remarks']);
    expect(edit(doc, id, { action: 'set_header', header: true }).ok).toBe(true);
    expect(listBlocks(doc)[1]!.header).toBe(true);
  });

  it('fills and aligns a cell, a row, a column or the whole table', () => {
    const { doc, id } = withTable();
    expect(edit(doc, id, { action: 'style_cells', row: 4, fill: 'yellow' }).ok).toBe(true);
    expect(edit(doc, id, { action: 'style_cells', column: 2, align: 'right' }).ok).toBe(true);
    const g = grid(findBlock(doc, id)!.node);
    expect(g.at[3]!.map(c => c!.el.getAttribute('backgroundColor'))).toEqual(['#FEF08A', '#FEF08A', '#FEF08A']);
    expect(g.at[1]![0]!.el.getAttribute('backgroundColor')).toBeUndefined();
    expect((g.at[2]![1]!.el.get(0) as Y.XmlElement).getAttribute('textAlign')).toBe('right');
    expect((g.at[2]![0]!.el.get(0) as Y.XmlElement).getAttribute('textAlign')).toBeUndefined();
    expect(outline(doc)).toContain('{fill #FEF08A}');
    expect(edit(doc, id, { action: 'style_cells', row: 4, column: 1, fill: 'none' }).ok).toBe(true);
    expect(grid(findBlock(doc, id)!.node).at[3]![0]!.el.getAttribute('backgroundColor')).toBeUndefined();
    expect(edit(doc, id, { action: 'style_cells', fill: 'sparkly' }).message).toContain('not a colour');
  });

  it('edits around merged cells without breaking the grid', () => {
    const { doc, id } = withTable([['A', 'B', 'C'], ['1', '2', '3'], ['4', '5', '6']], false);
    const t = findBlock(doc, id)!.node;
    // Merge as the editor would: A spans two columns, "2" spans two rows; the covered cells are removed.
    doc.transact(() => {
      const [r0, r1, r2] = t.toArray() as Y.XmlElement[];
      (r0!.get(0) as Y.XmlElement).setAttribute('colspan', 2 as unknown as string); r0!.delete(1, 1);
      (r1!.get(1) as Y.XmlElement).setAttribute('rowspan', 2 as unknown as string); r2!.delete(1, 1);
    });
    expect(rows(doc, id)).toEqual([['A', '', 'C'], ['1', '2', '3'], ['4', '', '6']]);
    expect(outline(doc)).toContain('row 1: | A {2 columns wide} | (merged) | C |');
    expect(outline(doc)).toContain('row 3: | 4 | (merged) | 6 |');
    expect(edit(doc, id, { action: 'add_column', column: 2, cells: ['x', 'y', 'z'] }).ok).toBe(true); // inside the wide cell: it grows
    expect(rows(doc, id)).toEqual([['A', '', '', 'C'], ['1', 'y', '2', '3'], ['4', 'z', '', '6']]);
    expect(grid(t).at[0]![0]!.colspan).toBe(3);
    expect(edit(doc, id, { action: 'add_row', row: 3, cells: ['p', 'q', 'r', 's'] }).ok).toBe(true); // inside the tall cell: it grows
    expect(grid(t).at[1]![2]!.rowspan).toBe(3);
    expect(rows(doc, id)[2]).toEqual(['p', 'q', '', 's']);
    expect(edit(doc, id, { action: 'remove_row', row: 2 }).ok).toBe(true); // the tall cell starts here: it moves down
    expect(rows(doc, id)).toEqual([['A', '', '', 'C'], ['p', 'q', '2', 's'], ['4', 'z', '', '6']]);
    expect(grid(t).at[1]![2]!.rowspan).toBe(2);
    expect(edit(doc, id, { action: 'remove_column', column: 1 }).ok).toBe(true);
    expect(rows(doc, id)).toEqual([['A', '', 'C'], ['q', '2', 's'], ['z', '', '6']]);
    expect(grid(t).at[0]![0]!.colspan).toBe(2);
    for (const line of grid(t).at) expect(line.filter(Boolean)).toHaveLength(3);
  });

  it('answers bad table calls with what to do instead', () => {
    const { doc, id } = withTable();
    const headingId = listBlocks(doc)[0]!.id;
    expect(edit(doc, headingId, { action: 'add_row' }).message).toContain('not a table');
    expect(edit(doc, id, { action: 'set_cell', row: 9, column: 1, text: 'x' }).message).toContain('The table has 4 rows');
    expect(edit(doc, id, { action: 'set_cell', row: 1 }).message).toContain('needs');
    expect(edit(doc, id, { action: 'remove_column', column: 7 }).message).toContain('3 columns');
    expect(run(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'table' }] }).message).toContain('needs "rows"');
    const one = withTable([['only']], false);
    expect(edit(one.doc, one.id, { action: 'remove_row', row: 1 }).message).toContain('delete_blocks');
    expect(rows(doc, id)).toEqual(BUDGET);
  });

  it('replaces a table and keeps its id, writes pipe tables, and copes in previews', () => {
    const { doc, id } = withTable();
    expect(run(doc, 'replace_block', { id, block: { type: 'table', rows: [['Phase', 'Weeks'], ['Build | test', '6']] } }).ok).toBe(true);
    expect(listBlocks(doc)[1]!.id).toBe(id);
    expect(toMarkdown(doc)).toContain('| Phase | Weeks |\n| --- | --- |\n| Build \\| test | 6 |');
    expect(plainText(doc)).toContain('Phase Weeks');
    expect(docThumb(doc)[1]).toMatchObject({ t: 'table', text: '', rows: [['Phase', 'Weeks'], ['Build | test', '6']] });
    const undo = new Y.UndoManager(doc.getXmlFragment('default'), { trackedOrigins: new Set(['t']) });
    edit(doc, id, { action: 'add_row', cells: ['Pilot', '2'] });
    undo.undo();
    expect(rows(doc, id)).toHaveLength(2);
  });
});

describe('images', () => {
  const insert = (doc: Y.Doc, block: Record<string, unknown>) => run(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'image', ...block }] });
  it('places a picture as one block with its address, alt text, width, position and caption', () => {
    const doc = new Y.Doc();
    const r = insert(doc, { url: '/api/assets/a_123', alt: 'A bar chart of sales', caption: 'Figure 1. Sales by month', width: 60, align: 'right' });
    expect(r.ok, r.message).toBe(true);
    const node = findBlock(doc, r.changed[0]!)!.node;
    expect(node.nodeName).toBe('image');
    expect(node.getAttributes()).toMatchObject({ src: '/api/assets/a_123', alt: 'A bar chart of sales', caption: 'Figure 1. Sales by month', width: '60%', align: 'right' });
    expect(outline(doc)).toContain('image {right, 60%}: alt text "A bar chart of sales", caption "Figure 1. Sales by month", url /api/assets/a_123');
    expect(toMarkdown(doc)).toBe('![A bar chart of sales](/api/assets/a_123)\n\n*Figure 1. Sales by month*\n');
    expect(plainText(doc)).toContain('Figure 1');
    expect(docThumb(doc)[0]).toMatchObject({ t: 'image' });
  });
  it('changes size, position, caption and alt text without touching the rest', () => {
    const doc = new Y.Doc();
    const id = insert(doc, { url: 'https://example.com/pic.png' }).changed[0]!;
    const node = () => findBlock(doc, id)!.node.getAttributes();
    expect(node()).toMatchObject({ align: 'center' });
    expect(node().width).toBeUndefined();
    expect(run(doc, 'edit_image', { id, width: '320px', align: 'left', caption: 'The team', alt: 'Five people at a table' }).ok).toBe(true);
    expect(node()).toMatchObject({ src: 'https://example.com/pic.png', width: '320px', align: 'left', caption: 'The team', alt: 'Five people at a table' });
    expect(run(doc, 'edit_image', { id, caption: '', width: 'auto' }).ok).toBe(true);
    expect(node().caption).toBeUndefined();
    expect(node().width).toBeUndefined();
    expect(node().alt).toBe('Five people at a table');
    expect(run(doc, 'format', { ids: [id], align: 'right' }).ok).toBe(true);
    expect(node().align).toBe('right');
  });
  it('refuses a picture with no usable address, and other bad calls', () => {
    const doc = new Y.Doc();
    expect(insert(doc, {}).message).toContain('needs "url"');
    expect(insert(doc, { url: 'javascript:alert(1)' }).message).toContain('cannot be used as a picture');
    expect(insert(doc, { url: '/api/assets/a_1', width: 'wide' }).message).toContain('not a width');
    expect(listBlocks(doc)).toHaveLength(0);
    const id = insert(doc, { url: '/api/assets/a_1' }).changed[0]!;
    expect(run(doc, 'edit_image', { id }).message).toContain('Nothing to change');
    expect(run(doc, 'edit_image', { id, url: 'file:///etc/passwd' }).message).toContain('cannot be used');
    const p = run(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'x' }] }).changed[0]!;
    expect(run(doc, 'edit_image', { id: p, alt: 'x' }).message).toContain('not an image');
  });
});

describe('lists inside lists', () => {
  it('nests an item that starts with two spaces, and reads it back the same way', () => {
    const doc = new Y.Doc();
    const items = ['Fruit', '  Apples', '  Pears', '    Conference', 'Bread'];
    const id = run(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'bullet_list', items }] }).changed[0]!;
    const list = findBlock(doc, id)!.node;
    expect(list.length).toBe(2);
    const fruit = list.get(0) as Y.XmlElement;
    expect((fruit.get(1) as Y.XmlElement).nodeName).toBe('bulletList');
    expect(listBlocks(doc)[0]!.items).toEqual(items);
    expect(outline(doc)).toContain('    - Fruit\n      - Apples');
    expect(toMarkdown(doc)).toBe('- Fruit\n    - Apples\n    - Pears\n        - Conference\n- Bread\n');
  });
});

describe('Markdown and text files', () => {
  it('reads Markdown into blocks', () => {
    const src = '# Title\n\nFirst line\nsecond line.\n\n- One\n  - Inner\n- Two\n\n1. A\n2. B\n\n> Quoted\n\n```\ncode *here*\n```\n\n---\n\n| Name | Qty |\n| --- | ---: |\n| Nuts | 4 |\n\n![A cat](https://example.com/cat.png "Tom")\n';
    expect(markdownBlocks(src)).toEqual([
      { type: 'heading', level: 1, text: 'Title' }, { type: 'paragraph', text: 'First line second line.' },
      { type: 'bullet_list', items: ['One', '  Inner', 'Two'] }, { type: 'numbered_list', items: ['A', 'B'] },
      { type: 'quote', text: 'Quoted' }, { type: 'code', text: 'code *here*' }, { type: 'divider' },
      { type: 'table', rows: [['Name', 'Qty'], ['Nuts', '4']], header: true },
      { type: 'image', url: 'https://example.com/cat.png', alt: 'A cat', caption: 'Tom' },
    ]);
  });
  it('imports .md and .txt through the kit, and Markdown written by a doc reads back as the same blocks', async () => {
    const ctx = { asset: async () => null, saveAsset: async () => '/api/assets/a_saved' };
    const bytes = (s: string) => new TextEncoder().encode(s);
    const by = (ext: string) => docKit.imports!.find(i => i.ext === ext)!;
    const a = new Y.Doc();
    run(a, 'insert_blocks', { after: 'end', blocks: [{ type: 'heading', level: 1, text: 'Plan' }, { type: 'paragraph', text: 'Some **bold** words.' }, { type: 'table', rows: BUDGET }, { type: 'numbered_list', items: ['One', '  Sub', 'Two'] }, { type: 'image', url: '/api/assets/a_1', alt: 'Chart' }] });
    const b = new Y.Doc();
    await by('md').read(bytes(toMarkdown(a)), b, ctx);
    const bare = (d: Y.Doc) => listBlocks(d).map(({ id: _, ...rest }) => rest);
    expect(bare(b)).toEqual(bare(a));
    const c = new Y.Doc();
    await by('md').read(bytes('![dot](data:image/png;base64,iVBORw0KGgo=)\n'), c, ctx);
    expect(listBlocks(c)[0]).toMatchObject({ type: 'image', url: '/api/assets/a_saved', alt: 'dot' });
    const d = new Y.Doc();
    await by('txt').read(bytes('Dear *all*,\r\n\r\nLine one\r\nline two\r\n\r\n\r\nBye'), d, ctx);
    expect(listBlocks(d).map(x => x.type)).toEqual(['paragraph', 'paragraph', 'paragraph']);
    expect(plainText(d)).toBe('Dear *all*,\nLine one\nline two\nBye');
    expect(new Set(listBlocks(d).map(x => x.id)).size).toBe(3);
  });
});

describe('page breaks', () => {
  it('stores a page break as a divider with break=page, and leaves docs without breaks unchanged', () => {
    const plain = new Y.Doc();
    expect(run(plain, 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'Keep me' }, { type: 'divider' }] }).ok).toBe(true);
    expect(listBlocks(plain).map(b => b.type)).toEqual(['paragraph', 'divider']);
    expect(toMarkdown(plain)).toBe('Keep me\n\n---\n');
    expect(plainText(plain)).toBe('Keep me');
    const doc = new Y.Doc();
    const ids = run(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'Before' }, { type: 'page_break' }, { type: 'paragraph', text: 'After' }] }).changed;
    const node = findBlock(doc, ids[1]!)!.node;
    expect(node.nodeName).toBe('horizontalRule');
    expect(node.getAttribute('break')).toBe('page');
    expect(listBlocks(doc).map(b => b.type)).toEqual(['paragraph', 'page_break', 'paragraph']);
    expect(outline(doc)).toContain(`[${ids[1]}] page_break`);
    expect(toMarkdown(doc)).toBe('Before\n\n<!-- page-break -->\n\nAfter\n');
    expect(plainText(doc)).toBe('Before\n[page break]\nAfter');
    node.setAttribute('break', 'column');
    expect(listBlocks(doc)[1]).toMatchObject({ type: 'divider', text: '' });
    node.setAttribute('break', 'page');
    expect(run(doc, 'delete_blocks', { ids: [ids[1]!] }).ok).toBe(true);
    expect(listBlocks(doc).map(b => b.text)).toEqual(['Before', 'After']);
  });

  it('reads the documented Markdown marker and leaves a plain --- as a divider', () => {
    expect(markdownBlocks('Before\n\n<!-- page-break -->\n\nAfter\n\n---\n')).toEqual([
      { type: 'paragraph', text: 'Before' }, { type: 'page_break' }, { type: 'paragraph', text: 'After' }, { type: 'divider' },
    ]);
  });
});

describe('checklists', () => {
  it('stores a checklist as a bullet list with check=list, and older readers still see the item text', () => {
    const doc = new Y.Doc();
    const id = run(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'checklist', items: ['Milk', '[x] Eggs', '  [ ] Oat'] }] }).changed[0]!;
    const list = findBlock(doc, id)!.node;
    expect(list.nodeName).toBe('bulletList');
    expect(list.getAttribute('check')).toBe('list');
    expect((list.get(0) as Y.XmlElement).getAttribute('checked')).toBe('false');
    expect((list.get(1) as Y.XmlElement).getAttribute('checked')).toBe('true');
    expect(listBlocks(doc)[0]).toMatchObject({ type: 'checklist', items: ['[ ] Milk', '[x] Eggs', '  [ ] Oat'] });
    expect(outline(doc)).toContain(`[${id}] checklist:`);
    expect(outline(doc)).toContain('- [x] Eggs');
    expect(toMarkdown(doc)).toBe('- [ ] Milk\n- [x] Eggs\n    - [ ] Oat\n');
    expect(plainText(doc)).toBe('[ ] Milk\n[x] Eggs\n  [ ] Oat');
    list.setAttribute('check', 'box');
    expect(listBlocks(doc)[0]!.type).toBe('bullet_list');
    expect(listBlocks(doc)[0]!.items).toEqual(['Milk', 'Eggs', '  Oat']);
  });

  it('reads GitHub task lists and leaves ordinary bullets unchanged', () => {
    expect(markdownBlocks('- [ ] Milk\n- [x] Eggs\n  - [ ] Oat\n\n- Fruit\n')).toEqual([
      { type: 'checklist', items: ['[ ] Milk', '[x] Eggs', '  [ ] Oat'] },
      { type: 'bullet_list', items: ['Fruit'] },
    ]);
    const a = new Y.Doc();
    run(a, 'insert_blocks', { after: 'end', blocks: [{ type: 'checklist', items: ['[ ] Milk', '[x] Eggs'] }, { type: 'bullet_list', items: ['Fruit'] }] });
    const b = new Y.Doc();
    return docKit.imports!.find(i => i.ext === 'md')!.read(new TextEncoder().encode(toMarkdown(a)), b, { asset: async () => null, saveAsset: async () => '/api/assets/x' }).then(() => {
      expect(listBlocks(b).map(({ id: _, ...rest }) => rest)).toEqual(listBlocks(a).map(({ id: _, ...rest }) => rest));
    });
  });

  it('writes checklist marks into a Word file', async () => {
    const doc = new Y.Doc();
    run(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'checklist', items: ['[ ] Milk', '[x] Eggs'] }] });
    const bytes = await docKit.exports!.find(e => e.ext === 'docx')!.make(doc, { asset: async () => null, saveAsset: async () => '' });
    const { unzipSync, strFromU8 } = await import('fflate');
    const body = strFromU8(unzipSync(bytes)['word/document.xml']!);
    expect(body).toContain('[ ] ');
    expect(body).toContain('[x] ');
    expect(body).toContain('Milk');
    expect(body).toContain('Eggs');
  });

  it('lets the [ ] rule fire only in a top-level paragraph', async () => {
    const { checklistRuleOk } = await import('../../../apps/web/src/doc/parts.tsx');
    expect([checklistRuleOk(1, 'paragraph'), checklistRuleOk(1, 'heading'), checklistRuleOk(3, 'paragraph'), checklistRuleOk(4, 'paragraph')]).toEqual([true, false, false, false]);
  });
});

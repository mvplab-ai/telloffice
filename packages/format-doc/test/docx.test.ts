import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { applyTool, docKit, findBlock, fontCss, listBlocks, lookOf, topLevel } from '../src/index.ts';
import { grid } from '../src/table.ts';
import { imageSize, parseXml } from '../src/docx.ts';

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));
/** A stand-in for the server's picture store. */
function store(seed: Record<string, { bytes: Uint8Array; mime: string }> = {}) {
  const held = new Map(Object.entries(seed));
  return { held, asset: async (url: string) => held.get(url) ?? null, saveAsset: async (bytes: Uint8Array, mime: string) => { const url = `/api/assets/in_${held.size + 1}`; held.set(url, { bytes, mime }); return url; } };
}
const run = (doc: Y.Doc, name: string, input: unknown) => { const r = applyTool(doc, name, input, 't'); expect(r.ok, r.message).toBe(true); return r; };
const toWord = docKit.exports!.find(e => e.ext === 'docx')!, fromWord = docKit.imports!.find(i => i.ext === 'docx')!;
const deltas = (doc: Y.Doc, id: string) => (findBlock(doc, id)!.node.get(0) as Y.XmlText).toDelta() as { insert: string; attributes?: Record<string, unknown> }[];
const cells = (doc: Y.Doc, id: string) => grid(findBlock(doc, id)!.node).cells.map(c => ({ at: [c.row, c.col], name: c.el.nodeName, colspan: c.colspan, rowspan: c.rowspan, fill: c.el.getAttribute('backgroundColor'), width: c.el.getAttribute('colwidth'), align: (c.el.get(0) as Y.XmlElement).getAttribute('textAlign') }));

describe('Word files', () => {
  it('writes a document and reads it back as the same blocks', async () => {
    const a = new Y.Doc(), pictures = store({ '/api/assets/a_1': { bytes: PNG, mime: 'image/png' } });
    const ids = run(a, 'insert_blocks', { after: 'end', blocks: [
      { type: 'heading', level: 1, text: 'Quarterly review', align: 'center', font: 'Fraunces', color: 'navy' },
      { type: 'paragraph', text: 'Plain **bold** *italic* ~~struck~~ <u>under</u> `code` and [a link](https://example.com/page?a=1&b=2) & more.' },
      { type: 'paragraph', text: 'Water is H2O, area is m2, and this matters.' },
      { type: 'paragraph', text: 'Hollis & Reed Ltd\n14 Canal Street', align: 'right', size: 11 },
      { type: 'heading', level: 2, text: 'What happened' },
      { type: 'bullet_list', items: ['Fruit', '  Apples', '  Pears', 'Bread with **seeds**'] },
      { type: 'numbered_list', items: ['First', 'Second', '  Second, part a', 'Third'] },
      { type: 'numbered_list', items: ['A new list', 'that starts again at one'] },
      { type: 'quote', text: 'It lasts for years.' },
      { type: 'code', text: 'const a = 1;\n  return a * 2;' },
      { type: 'divider' },
      { type: 'table', rows: [['Item', 'Cost', 'Notes'], ['Design', '£12,000', 'Two *rounds*'], ['Build', '£21,500', ''], ['Total', '£33,500', 'Fixed']] },
      { type: 'image', url: '/api/assets/a_1', alt: 'A bar chart of sales', caption: 'Figure 1. Sales by month', width: '50%', align: 'right' },
      { type: 'heading', level: 3, text: 'Next' },
      { type: 'paragraph', text: 'Justified closing words.', align: 'justify' },
    ] }).changed;
    run(a, 'format', { ids: [ids[2]], find: '2', occurrence: 1, subscript: true });
    run(a, 'format', { ids: [ids[2]], find: '2', occurrence: 2, superscript: true });
    run(a, 'format', { ids: [ids[2]], find: 'this matters', highlight: 'yellow', font: 'Inter', size: 14, color: '#B42318', underline: true });
    run(a, 'format', { ids: [ids[3]], line_spacing: 2 });
    const table = ids[11]!;
    run(a, 'edit_table', { id: table, action: 'style_cells', row: 4, fill: '#BBF7D0' });
    run(a, 'edit_table', { id: table, action: 'style_cells', column: 2, align: 'right' });
    a.transact(() => { // by hand in the editor: column widths, and "Build" merged across its empty neighbour
      const t = findBlock(a, table)!.node, rows = t.toArray() as Y.XmlElement[];
      const build = rows[2]!.get(1) as Y.XmlElement; build.setAttribute('colspan', 2 as unknown as string); rows[2]!.delete(2, 1);
      for (const c of grid(t).cells) c.el.setAttribute('colwidth', [200, 150, 150].slice(c.col, c.col + c.colspan) as unknown as string);
    });

    const bytes = await toWord.make(a, pictures);
    expect(strFromU8(bytes.slice(0, 2))).toBe('PK');
    const files = unzipSync(bytes), xml = strFromU8(files['word/document.xml']!);
    expect(xml).toMatch(/<w:pgSz[^>]*w:w="12240"[^>]*w:h="15840"/);
    expect(xml).toMatch(/<w:pgMar[^>]*w:top="1440"[^>]*w:right="1440"[^>]*w:bottom="1440"[^>]*w:left="1440"/);
    expect(Object.keys(files).some(n => /^word\/media\/.+\.png$/.test(n))).toBe(true);
    expect(xml).toContain('w:tblHeader');
    expect(xml).toContain('Heading1');

    const b = new Y.Doc(), kept = store();
    await fromWord.read(bytes, b, kept);
    const bare = (d: Y.Doc) => listBlocks(d).map(({ id: _, url: __, ...rest }) => rest);
    expect(bare(b)).toEqual(bare(a));
    expect(topLevel(b).map(n => lookOf(n))).toEqual(topLevel(a).map(n => lookOf(n)));
    const back = listBlocks(b).map(x => x.id);
    expect(deltas(b, back[2]!)).toEqual(deltas(a, ids[2]!));
    expect(deltas(b, back[1]!)).toEqual(deltas(a, ids[1]!));
    expect(deltas(b, back[0]!)[0]!.attributes).toEqual({ textStyle: { fontFamily: fontCss('Fraunces'), color: '#1E3A8A' } });
    expect(findBlock(b, back[3]!)!.node.getAttributes()).toMatchObject({ textAlign: 'right', lineHeight: '2' });
    expect(cells(b, back[11]!)).toEqual(cells(a, table));
    expect(cells(b, back[11]!).find(c => c.at[0] === 2 && c.at[1] === 1)).toMatchObject({ colspan: 2, name: 'tableCell', align: 'right', width: [150, 150] });
    const pic = listBlocks(b)[12]!;
    expect(pic).toMatchObject({ type: 'image', alt: 'A bar chart of sales', caption: 'Figure 1. Sales by month', width: '50%', align: 'right' });
    expect(kept.held.get(pic.url!)).toEqual({ bytes: PNG, mime: 'image/png' });
    expect(new Set(back).size).toBe(back.length);
  });

  it('writes the doc page size, orientation and margins, and keeps today\'s section when unset', async () => {
    const sect = async (doc: Y.Doc) => strFromU8(unzipSync(await toWord.make(doc, store()))['word/document.xml']!);
    const plain = await sect(new Y.Doc());
    expect(plain).toMatch(/<w:pgSz[^>]*w:w="12240"[^>]*w:h="15840"/);
    expect(plain).not.toMatch(/w:orient="landscape"/);
    expect(plain).toMatch(/<w:pgMar[^>]*w:top="1440"[^>]*w:right="1440"[^>]*w:bottom="1440"[^>]*w:left="1440"/);
    const letterLand = new Y.Doc();
    run(letterLand, 'set_page', { orientation: 'landscape' });
    const letterXml = await sect(letterLand);
    expect(letterXml).toMatch(/<w:pgSz[^>]*w:w="15840"[^>]*w:h="12240"[^>]*w:orient="landscape"/);
    const a4 = new Y.Doc();
    run(a4, 'set_page', { size: 'A4', orientation: 'portrait', margin: 0.75 });
    const a4Xml = await sect(a4);
    expect(a4Xml).toMatch(/<w:pgSz[^>]*w:w="11906"[^>]*w:h="16838"/);
    expect(a4Xml).toMatch(/<w:pgMar[^>]*w:top="1080"[^>]*w:right="1080"[^>]*w:bottom="1080"[^>]*w:left="1080"/);
    const uneven = new Y.Doc();
    run(uneven, 'set_page', { size: 'A4', orientation: 'landscape', top: 0.5, right: 1.75, bottom: 1.25, left: 0.35 });
    const unevenXml = await sect(uneven);
    expect(unevenXml).toMatch(/<w:pgSz[^>]*w:w="16838"[^>]*w:h="11906"[^>]*w:orient="landscape"/);
    expect(unevenXml).toMatch(/<w:pgMar[^>]*w:top="720"[^>]*w:right="2520"[^>]*w:bottom="1800"[^>]*w:left="504"/);
    const bad = new Y.Doc();
    bad.getMap('page').set('size', 'tabloid'); bad.getMap('page').set('top', 9); bad.getMap('page').set('left', 'wide');
    const badXml = await sect(bad);
    expect(badXml).toMatch(/<w:pgSz[^>]*w:w="12240"[^>]*w:h="15840"/);
    expect(badXml).toMatch(/<w:pgMar[^>]*w:top="1440"[^>]*w:right="1440"[^>]*w:bottom="1440"[^>]*w:left="1440"/);
  });

  it('writes paragraph indents and spacing as Word properties and reads them back', async () => {
    const a = new Y.Doc();
    const ids = run(a, 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'Indented body that wraps when the line is long enough for a hanging first line test.' }, { type: 'heading', level: 2, text: 'Head' }] }).changed;
    run(a, 'format', { ids: [ids[0]], left_indent: 0.5, right_indent: 0.25, hanging: 0.5, space_before: 0.2, space_after: 0 });
    run(a, 'format', { ids: [ids[1]], left_indent: 0.5, first_line: 0.25, space_before: 0.1 });
    const xml = strFromU8(unzipSync(await toWord.make(a, store()))['word/document.xml']!);
    expect(xml).toContain('w:left="720"');
    expect(xml).toContain('w:right="360"');
    expect(xml).toContain('w:hanging="720"');
    expect(xml).toContain('w:before="288"');
    expect(xml).toContain('w:after="0"');
    expect(xml).toContain('w:firstLine="360"');
    expect(xml).toContain('w:before="144"');
    const b = new Y.Doc();
    await fromWord.read(await toWord.make(a, store()), b, store());
    expect(topLevel(b)[0]!.getAttributes()).toMatchObject({ indentLeft: '0.5', indentRight: '0.25', indentHang: '0.5', spaceBefore: '0.2', spaceAfter: '0' });
    expect(topLevel(b)[1]!.getAttributes()).toMatchObject({ indentLeft: '0.5', indentFirst: '0.25', spaceBefore: '0.1' });
    expect(topLevel(b)[0]!.getAttribute('indentFirst')).toBeUndefined();
    const land = new Y.Doc();
    run(land, 'set_page', { orientation: 'landscape', margin: 0.25 });
    const lid = run(land, 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'Wide' }] }).changed[0]!;
    run(land, 'format', { ids: [lid], left_indent: 10 });
    expect(strFromU8(unzipSync(await toWord.make(land, store()))['word/document.xml']!)).toContain('w:left="14400"');
  });

  it('writes an empty document, and keeps the place of a picture Word cannot show', async () => {
    const empty = await toWord.make(new Y.Doc(), store());
    const b = new Y.Doc();
    await fromWord.read(empty, b, store());
    expect(listBlocks(b)).toEqual([]);
    const a = new Y.Doc();
    run(a, 'insert_blocks', { after: 'end', blocks: [{ type: 'image', url: 'https://example.com/drawing.svg', alt: 'The floor plan', caption: 'Ground floor' }, { type: 'image', url: '/api/assets/gone' }] });
    const c = new Y.Doc();
    await fromWord.read(await toWord.make(a, store()), c, store());
    expect(listBlocks(c).map(x => x.text)).toEqual(['[*[Picture: The floor plan]*](https://example.com/drawing.svg)', 'Ground floor', '*[Picture]*']);
  });

  it('reads a file written by Word, with things the editor has no block for', async () => {
    const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"';
    const p = (inner: string, pPr = '') => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${inner}</w:p>`;
    const r = (text: string, rPr = '') => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:t xml:space="preserve">${text}</w:t></w:r>`;
    const tc = (inner: string, tcPr = '') => `<w:tc><w:tcPr><w:tcW w:w="2000" w:type="dxa"/>${tcPr}</w:tcPr>${inner}</w:tc>`;
    const drawing = (rid: string, cx: number, descr: string) => `<w:r><w:drawing><wp:inline><wp:extent cx="${cx}" cy="952500"/><wp:docPr id="1" name="Picture 1" descr="${descr}"/><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="${rid}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${W}><w:body>
      ${p(r('Annual report'), '<w:pStyle w:val="Title"/><w:jc w:val="center"/>')}
      ${p('')}
      ${p(`${r('Sales rose ')}${r('18%', '<w:b/><w:i/>')}${r(' in ', '<w:b w:val="0"/>')}${r('Q3', '<w:highlight w:val="yellow"/><w:color w:val="C2410C"/><w:sz w:val="28"/><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/>')}<w:del w:id="1" w:author="x"><w:r><w:delText>gone</w:delText></w:r></w:del><w:ins w:id="2" w:author="x">${r(', see ')}</w:ins><w:hyperlink r:id="rId5">${r('the site', '<w:rStyle w:val="Hyperlink"/><w:u w:val="single"/>')}</w:hyperlink><w:r><w:tab/><w:t>R&amp;D &lt;up&gt; &#233;</w:t><w:br/><w:t>next line</w:t><w:br w:type="page"/></w:r>`, '<w:spacing w:line="276" w:lineRule="auto"/>')}
      <w:sdt><w:sdtContent>${p(r('Inside a content control'), '<w:pStyle w:val="Heading2"/>')}</w:sdtContent></w:sdt>
      ${p(r('Milk'), '<w:pStyle w:val="ListBullet"/>')}
      ${p(r('Oat'), '<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="1"/><w:numId w:val="1"/></w:numPr>')}
      ${p(r('Eggs'), '<w:pStyle w:val="ListBullet"/>')}
      ${p(r('Step one'), '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr>')}
      ${p(r('Step two'), '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr>')}
      ${p(r('Said someone.'), '<w:pStyle w:val="MyQuote"/>')}
      ${p('', '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="auto"/></w:pBdr>')}
      <w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr><w:tblGrid><w:gridCol w:w="2000"/><w:gridCol w:w="2000"/><w:gridCol w:w="2000"/></w:tblGrid>
        <w:tr><w:trPr><w:tblHeader/></w:trPr>${tc(p(r('Region', '<w:b/>')))}${tc(p(r('Sales', '<w:b/>')), '<w:gridSpan w:val="2"/>')}</w:tr>
        <w:tr>${tc(p(r('North')), '<w:vMerge w:val="restart"/><w:shd w:val="clear" w:color="auto" w:fill="FFF2CC"/>')}${tc(p(r('10'), '<w:jc w:val="right"/>'))}${tc(`<w:tbl><w:tr><w:tc>${p(r('nested a'))}</w:tc><w:tc>${p(r('nested b'))}</w:tc></w:tr></w:tbl>${p('')}`)}</w:tr>
        <w:tr>${tc(p(''), '<w:vMerge/>')}${tc(p(r('12')))}${tc(`${p(r('line one'))}${p(r('line two'))}`)}</w:tr>
      </w:tbl>
      ${p(drawing('rId7', 2971800, 'A photo of the &quot;team&quot;'), '<w:jc w:val="center"/>')}
      ${p(r('Figure 2. The team'), '<w:pStyle w:val="Caption"/>')}
      ${p(drawing('rId8', 100, 'An old drawing'))}
      ${p(`<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:anchor><a:graphic/></wp:anchor></w:drawing></mc:Choice></mc:AlternateContent></w:r><w:r><w:object><o:OLEObject xmlns:o="urn:x"/></w:object></w:r>${r('After a text box and an embedded sheet.')}<w:bookmarkStart w:id="0" w:name="x"/><w:bookmarkEnd w:id="0"/>`)}
      ${p(r('let x = 1;'), '<w:pStyle w:val="HTMLPreformatted"/>')}${p(r('let y = 2;'), '<w:pStyle w:val="HTMLPreformatted"/>')}
      ${p(r('Small heading by outline level'), '<w:outlineLvl w:val="2"/>')}
      <w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr>
    </w:body></w:document>`;
    const styles = `<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>
      <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
      <w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:rPr><w:sz w:val="56"/></w:rPr></w:style>
      <w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="1"/></w:pPr></w:style>
      <w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/></w:style>
      <w:style w:type="paragraph" w:styleId="ListBullet"><w:name w:val="List Bullet"/><w:basedOn w:val="Normal"/><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr></w:style>
      <w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/></w:style>
      <w:style w:type="paragraph" w:styleId="MyQuote"><w:name w:val="Pull out"/><w:basedOn w:val="Quote"/></w:style>
      <w:style w:type="paragraph" w:styleId="Caption"><w:name w:val="caption"/><w:basedOn w:val="Normal"/></w:style>
      <w:style w:type="paragraph" w:styleId="HTMLPreformatted"><w:name w:val="HTML Preformatted"/><w:basedOn w:val="Normal"/></w:style>
      <w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style></w:styles>`;
    const lvl = (i: number, fmt: string) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="%${i + 1}."/></w:lvl>`;
    const numbering = `<w:numbering ${W}><w:abstractNum w:abstractNumId="0">${lvl(0, 'bullet')}${lvl(1, 'bullet')}</w:abstractNum><w:abstractNum w:abstractNumId="4">${lvl(0, 'decimal')}${lvl(1, 'lowerLetter')}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="4"/></w:num></w:numbering>`;
    const rels = `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/report" TargetMode="External"/><Relationship Id="rId7" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/><Relationship Id="rId8" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image2.emf"/></Relationships>`;
    const bytes = zipSync({ '[Content_Types].xml': strToU8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'), 'word/document.xml': strToU8(document), 'word/styles.xml': strToU8(styles), 'word/numbering.xml': strToU8(numbering), 'word/_rels/document.xml.rels': strToU8(rels), 'word/media/image1.png': PNG, 'word/media/image2.emf': new Uint8Array([1, 2, 3]) });

    const doc = new Y.Doc(), kept = store();
    await fromWord.read(bytes, doc, kept);
    const got = listBlocks(doc).map(({ id: _, ...rest }) => rest);
    expect(got.map(b => b.type)).toEqual(['heading', 'paragraph', 'page_break', 'heading', 'bullet_list', 'numbered_list', 'quote', 'divider', 'table', 'image', 'paragraph', 'paragraph', 'code', 'heading']);
    expect(got[2]).toEqual({ type: 'page_break', text: '' });
    expect(got[0]).toEqual({ type: 'heading', level: 1, text: 'Annual report' });
    expect(lookOf(topLevel(doc)[0]!)).toEqual({ align: 'center' });
    expect(got[1]!.text).toBe('Sales rose ***18%*** in Q3, see [<u>the site</u>](https://example.com/report)\tR&D <up> é\nnext line');
    const runs = (topLevel(doc)[1]!.get(0) as Y.XmlText).toDelta() as { insert: string; attributes?: Record<string, unknown> }[];
    expect(runs.find(x => x.insert === 'Q3')!.attributes).toEqual({ textStyle: { fontFamily: fontCss('Arial'), fontSize: '14pt', color: '#C2410C', backgroundColor: '#FEF08A' } });
    expect(runs[0]!.attributes).toBeUndefined();
    expect(topLevel(doc)[1]!.getAttribute('lineHeight')).toBe('1.15');
    expect(got[3]).toEqual({ type: 'heading', level: 2, text: 'Inside a content control' });
    expect(got[4]!.items).toEqual(['Milk', '  Oat', 'Eggs']);
    expect(got[5]!.items).toEqual(['Step one', 'Step two']);
    expect(got[6]!.text).toBe('Said someone.');
    expect(got[8]).toMatchObject({ header: true, rows: [['Region', 'Sales', ''], ['North', '10', 'nested a\nnested b'], ['', '12', 'line one\nline two']] });
    const t = grid(topLevel(doc)[8]!);
    expect(t.at[0]![1]).toMatchObject({ colspan: 2 });
    expect(t.at[2]![0]).toBe(t.at[1]![0]);
    expect(t.at[1]![0]).toMatchObject({ rowspan: 2 });
    expect(t.at[1]![0]!.el.getAttribute('backgroundColor')).toBe('#FFF2CC');
    expect(t.at[0]![0]!.el.nodeName).toBe('tableHeader');
    expect(t.at[0]![0]!.el.getAttribute('colwidth')).toBeUndefined();
    expect((t.at[1]![1]!.el.get(0) as Y.XmlElement).getAttribute('textAlign')).toBe('right');
    expect(got[9]).toMatchObject({ type: 'image', alt: 'A photo of the "team"', caption: 'Figure 2. The team', width: '50%', align: 'center' });
    expect(kept.held.get(got[9]!.url!)!.mime).toBe('image/png');
    expect(kept.held.size).toBe(1);
    expect(got[10]!.text).toBe('*[Picture: An old drawing]*');
    expect(got[11]!.text).toBe('After a text box and an embedded sheet.');
    expect(got[12]!.text).toBe('let x = 1;\nlet y = 2;');
    expect(got[13]).toEqual({ type: 'heading', level: 3, text: 'Small heading by outline level' });
    expect(new Set(listBlocks(doc).map(b => b.id)).size).toBe(14);
    // The agent can go straight on editing what came in.
    expect(applyTool(doc, 'edit_table', { id: listBlocks(doc)[8]!.id, action: 'set_cell', row: 3, column: 2, text: '14' }, 't').ok).toBe(true);
  });

  it('says plainly when a file is not a Word document', async () => {
    const read = (bytes: Uint8Array) => fromWord.read(bytes, new Y.Doc(), store());
    await expect(read(strToU8('Just some text, not a zip.'))).rejects.toThrow('not a Word document (.docx), or it is damaged');
    await expect(read(new Uint8Array(0))).rejects.toThrow('not a Word document');
    await expect(read(zipSync({ 'xl/workbook.xml': strToU8('<workbook/>') }))).rejects.toThrow('not a Word document');
    await expect(read(zipSync({ 'word/document.xml': strToU8('<html>no body here') }))).rejects.toThrow('not a Word document');
    const good = await toWord.make(new Y.Doc(), store());
    await expect(read(good.slice(0, Math.floor(good.length / 2)))).rejects.toThrow('not a Word document');
    await expect(read(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]))).rejects.toThrow('old Word file (.doc)');
    const doc = new Y.Doc();
    await fromWord.read(strToU8('nope'), doc, store()).catch(() => {});
    expect(listBlocks(doc)).toEqual([]);
  });

  it('keeps the Word code out of what the browser loads', async () => {
    const { readFileSync } = await import('node:fs');
    const src = (name: string) => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');
    // The browser imports model.ts and what it reaches. None of that may load the Word libraries.
    for (const name of ['model.ts', 'nodes.ts', 'table.ts', 'format.ts', 'inline.ts']) expect(src(name), name).not.toMatch(/from '(docx|fflate|\.\/docx\.ts|\.\/kit\.ts|\.\/text\.ts)'/);
    for (const name of ['kit.ts', 'index.ts', 'tools.ts', 'templates.ts']) expect(src(name), name).not.toMatch(/from '(docx|fflate|\.\/docx\.ts)'/);
    expect(src('kit.ts')).toContain("await import('./docx.ts')");
    expect(docKit.exports!.map(e => e.ext)).toEqual(['docx', 'md', 'txt']);
    expect(docKit.imports!.map(i => i.ext)).toEqual(['docx', 'md', 'txt']);
  });

  it('measures pictures and reads XML safely', () => {
    expect(imageSize(PNG)).toEqual({ type: 'png', width: 1, height: 1 });
    expect(imageSize(Uint8Array.from(atob('R0lGODlhAgADAIAAAAAAAP///ywAAAAAAgADAAACAoRRADs='), c => c.charCodeAt(0)))).toEqual({ type: 'gif', width: 2, height: 3 });
    expect(imageSize(new Uint8Array([1, 2, 3]))).toBeNull();
    const x = parseXml('<?xml version="1.0"?><!DOCTYPE a [<!ENTITY big "boom">]><a k="1 &amp; 2"><!-- note --><b>one &big; &#65;</b><c/><![CDATA[<raw>]]></a>');
    expect(x.kids[0]).toMatchObject({ name: 'a', attrs: { k: '1 & 2' }, text: '<raw>' });
    expect(x.kids[0]!.kids.map(k => [k.name, k.text])).toEqual([['b', 'one &big; A'], ['c', '']]);
  });

  it('writes named styles and off marks into Word, and reads the off marks back', async () => {
    const plain = new Y.Doc();
    run(plain, 'insert_blocks', { after: 'end', blocks: [{ type: 'heading', level: 2, text: 'Plain head' }, { type: 'paragraph', text: 'Plain body' }] });
    const plainXml = strFromU8(unzipSync(await toWord.make(plain, store()))['word/styles.xml']!);
    expect(plainXml).toContain('<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="Heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="180" w:before="400" w:line="312" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="Georgia" w:cs="Georgia" w:eastAsia="Georgia" w:hAnsi="Georgia"/><w:b/><w:bCs/><w:color w:val="141413"/><w:sz w:val="34"/><w:szCs w:val="34"/></w:rPr></w:style>');
    expect(plainXml).toContain('<w:rFonts w:ascii="Georgia" w:cs="Georgia" w:eastAsia="Georgia" w:hAnsi="Georgia"/><w:color w:val="3D3D3A"/><w:sz w:val="24"/><w:szCs w:val="24"/>');
    expect(plainXml).not.toContain('w:styleId="Normal"><w:name w:val="Normal"/><w:rPr>');

    const a = new Y.Doc();
    const ids = run(a, 'insert_blocks', { after: 'end', blocks: [
      { type: 'heading', level: 1, text: 'Doc title' },
      { type: 'heading', level: 2, text: 'Section' },
      { type: 'heading', level: 3, text: 'Part' },
      { type: 'paragraph', text: 'Body words' },
      { type: 'quote', text: 'A quoted line' },
      { type: 'code', text: 'keep_code' },
      { type: 'heading', level: 2, text: 'Direct wins' },
    ] }).changed;
    run(a, 'set_style', { style: 'Title', font: 'Lora', size: 28, color: '#1D4ED8', bold: false, italic: true });
    run(a, 'set_style', { style: 'Heading', font: 'Lora', size: 22, color: '#B42318', bold: false, italic: true });
    run(a, 'set_style', { style: 'Subheading', font: 'Lora', size: 16, color: '#0F766E', bold: true, italic: false });
    run(a, 'set_style', { style: 'Normal text', font: 'Lora', size: 13, color: '#7C4A2D', bold: true, italic: false });
    run(a, 'set_style', { style: 'Quote', font: 'Lora', size: 14, color: '#6D28D9', bold: false, italic: true });
    run(a, 'format', { ids: [ids[6]], color: '#1D4ED8', size: 30 });
    a.transact(() => {
      const text = findBlock(a, ids[1]!)!.node.get(0) as Y.XmlText;
      text.format(0, text.length, { textStyle: { fontWeight: 'off', fontStyle: 'off' } });
    });
    a.getMap('styles').set('subheading', { font: fontCss('Lora'), size: 'huge', color: 'nope', bold: true, italic: false });

    const bytes = await toWord.make(a, store());
    const files = unzipSync(bytes), styles = strFromU8(files['word/styles.xml']!), xml = strFromU8(files['word/document.xml']!);
    expect(styles).toContain('<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="Heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="180" w:before="0" w:line="276" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="Lora" w:cs="Lora" w:eastAsia="Lora" w:hAnsi="Lora"/><w:b w:val="false"/><w:bCs w:val="false"/><w:i/><w:iCs/><w:color w:val="1D4ED8"/><w:sz w:val="56"/><w:szCs w:val="56"/></w:rPr></w:style>');
    expect(styles).toContain('<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="Heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="180" w:before="400" w:line="312" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="Lora" w:cs="Lora" w:eastAsia="Lora" w:hAnsi="Lora"/><w:b w:val="false"/><w:bCs w:val="false"/><w:i/><w:iCs/><w:color w:val="B42318"/><w:sz w:val="44"/><w:szCs w:val="44"/></w:rPr></w:style>');
    expect(styles).toContain('<w:rFonts w:ascii="Lora" w:cs="Lora" w:eastAsia="Lora" w:hAnsi="Lora"/><w:b/><w:bCs/><w:i w:val="false"/><w:iCs w:val="false"/><w:color w:val="141413"/><w:sz w:val="27"/><w:szCs w:val="27"/>');
    expect(styles).toContain('<w:style w:type="paragraph" w:styleId="Normal" w:default="1"><w:name w:val="Normal"/><w:rPr><w:rFonts w:ascii="Lora" w:cs="Lora" w:eastAsia="Lora" w:hAnsi="Lora"/><w:b/><w:bCs/><w:i w:val="false"/><w:iCs w:val="false"/><w:color w:val="7C4A2D"/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr></w:style>');
    expect(styles).toContain('<w:rFonts w:ascii="Lora" w:cs="Lora" w:eastAsia="Lora" w:hAnsi="Lora"/><w:b w:val="false"/><w:bCs w:val="false"/><w:i/><w:iCs/><w:color w:val="6D28D9"/><w:sz w:val="28"/><w:szCs w:val="28"/>');
    expect(styles).toContain('<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr>');
    expect(styles).toContain('<w:rFonts w:ascii="Courier New" w:cs="Courier New" w:eastAsia="Courier New" w:hAnsi="Courier New"/><w:b w:val="false"/><w:bCs w:val="false"/><w:i w:val="false"/><w:iCs w:val="false"/><w:color w:val="141413"/><w:sz w:val="21"/><w:szCs w:val="21"/>');
    expect(xml).toContain('<w:b w:val="false"/><w:bCs w:val="false"/><w:i w:val="false"/><w:iCs w:val="false"/>');
    expect(xml).toContain('w:color w:val="1D4ED8"');
    expect(xml).toContain('w:sz w:val="60"');
    expect(bytes[0]).toBe(0x50); expect(bytes[1]).toBe(0x4b);

    const b = new Y.Doc();
    await fromWord.read(bytes, b, store());
    expect(listBlocks(b).map(x => x.text)).toEqual(['Doc title', 'Section', 'Part', 'Body words', 'A quoted line', 'keep_code', 'Direct wins']);
    const section = listBlocks(b).find(x => x.text === 'Section')!;
    expect(deltas(b, section.id)[0]!.attributes).toMatchObject({ textStyle: { fontWeight: 'off', fontStyle: 'off' } });
    const direct = listBlocks(b).find(x => x.text === 'Direct wins')!;
    expect(lookOf(findBlock(b, direct.id)!.node)).toMatchObject({ color: '#1D4ED8', size: '30pt' });
  });

  it('stops Normal properties leaking into styles the editor does not treat as Normal text', async () => {
    const styleOf = (xml: string, id: string) => {
      const start = xml.indexOf(`w:styleId="${id}"`), from = xml.lastIndexOf('<w:style', start);
      return xml.slice(from, xml.indexOf('</w:style>', start));
    };
    const plain = strFromU8(unzipSync(await toWord.make(new Y.Doc(), store()))['word/styles.xml']!);
    expect(styleOf(plain, 'Heading1')).not.toContain('<w:i');
    expect(styleOf(plain, 'ListParagraph')).not.toContain('<w:rPr>');

    const doc = new Y.Doc();
    run(doc, 'insert_blocks', { after: 'end', blocks: [{ type: 'heading', level: 1, text: 'T' }, { type: 'heading', level: 2, text: 'H' }, { type: 'heading', level: 3, text: 'S' }, { type: 'paragraph', text: 'P' }] });
    run(doc, 'set_style', { style: 'Normal text', font: 'Lora', size: 13, color: '#7C4A2D', bold: true, italic: true });
    const styles = strFromU8(unzipSync(await toWord.make(doc, store()))['word/styles.xml']!);
    for (const id of ['Heading1', 'Heading2', 'Heading3']) {
      const block = styleOf(styles, id);
      expect(block).toContain('w:ascii="Georgia"');
      expect(block).toContain('<w:i w:val="false"/>');
      expect(block).not.toContain('w:ascii="Lora"');
      expect(block).not.toContain('w:val="7C4A2D"');
    }
    expect(styleOf(styles, 'Heading1')).toContain('w:sz w:val="52"');
    expect(styleOf(styles, 'Heading2')).toContain('<w:b/>');
    expect(styleOf(styles, 'Quote')).toContain('<w:i w:val="false"/>');
    expect(styleOf(styles, 'Code')).toContain('Courier New');
    expect(styleOf(styles, 'Code')).toContain('<w:i w:val="false"/>');
    expect(styleOf(styles, 'ListParagraph')).not.toContain('<w:rPr>');
    for (const id of ['Title', 'Heading5', 'Heading6', 'Strong', 'Bibliography', 'TOC1', 'FootnoteText', 'EndnoteText']) {
      const block = styleOf(styles, id);
      expect(block, id).toContain('w:ascii="Georgia"');
      expect(block, id).toContain('<w:i w:val="false"/>');
      expect(block, id).not.toContain('Lora');
      expect(block, id).not.toContain('7C4A2D');
    }
    expect(styleOf(styles, 'Heading4')).toContain('<w:i/>');
    expect(styleOf(styles, 'Heading4')).toContain('w:ascii="Georgia"');
    expect(styleOf(styles, 'Caption')).toContain('<w:i/>');
    expect(styleOf(styles, 'Caption')).toContain('w:ascii="Georgia"');
    expect(styleOf(styles, 'Strong')).toContain('<w:b/>');
  });

  it('writes a real page break and reads it back as the same stored break', async () => {
    const a = new Y.Doc();
    run(a, 'insert_blocks', { after: 'end', blocks: [{ type: 'paragraph', text: 'Page one' }, { type: 'page_break' }, { type: 'paragraph', text: 'Page two' }, { type: 'divider' }] });
    const bytes = await toWord.make(a, store());
    const xml = strFromU8(unzipSync(bytes)['word/document.xml']!);
    expect(xml).toContain('w:type="page"');
    expect(xml).toContain('Page one');
    expect(xml).toContain('Page two');
    const b = new Y.Doc();
    await fromWord.read(bytes, b, store());
    expect(listBlocks(b).map(({ id: _, ...rest }) => rest)).toEqual([
      { type: 'paragraph', text: 'Page one' }, { type: 'page_break', text: '' }, { type: 'paragraph', text: 'Page two' }, { type: 'divider', text: '' },
    ]);
    expect(topLevel(b)[1]!.nodeName).toBe('horizontalRule');
    expect(topLevel(b)[1]!.getAttribute('break')).toBe('page');
    expect(topLevel(b)[3]!.getAttribute('break')).toBeUndefined();
  });
});

// Opening a PowerPoint file: text, pictures, places and notes come in, and a bad file is refused.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import * as Y from 'yjs';
import { getSlides, slidesKit } from '../src/index.ts';
import { fromPptx } from '../src/from-pptx.ts';
import { cropPng, pictureSize, toPptx } from '../src/pptx.ts';

const here = dirname(fileURLToPath(import.meta.url));
const fixturePptx = (name: string) => new Uint8Array(readFileSync(join(here, 'fixtures', name)));

const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
const e = (n: number) => Math.round(n * 12700), HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const rels = (items: string) => `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items}</Relationships>`;
const rel = (id: string, type: string, target: string, external = false) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"${external ? ' TargetMode="External"' : ''}/>`;

function fixture(cx = 12192000, cy = 6858000, extra: Record<string, Uint8Array> = {}): Uint8Array {
  return zipSync({
    '[Content_Types].xml': strToU8(`${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`),
    'ppt/presentation.xml': strToU8(`${HEAD}<p:presentation ${NS}><p:sldIdLst><p:sldId id="256" r:id="rId1"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst><p:sldSz cx="${cx}" cy="${cy}"/></p:presentation>`),
    'ppt/_rels/presentation.xml.rels': strToU8(rels(rel('rId1', 'slide', 'slides/slide1.xml') + rel('rId2', 'slide', 'slides/slide2.xml'))),
    'ppt/slides/slide1.xml': strToU8(`${HEAD}<p:sld ${NS}><p:cSld><p:spTree><p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${e(56)}" y="${e(44)}"/><a:ext cx="${e(400)}" cy="${e(80)}"/></a:xfrm></p:spPr><p:txBody><a:p><a:r><a:rPr sz="2800" b="1"><a:solidFill><a:srgbClr val="C00000"/></a:solidFill></a:rPr><a:t>Hello</a:t></a:r><a:r><a:rPr sz="2800" i="1"><a:solidFill><a:srgbClr val="C00000"/></a:solidFill></a:rPr><a:t> world</a:t></a:r></a:p></p:txBody></p:sp><p:pic><p:nvPicPr><p:cNvPr id="3" name="Pic" descr="A dot"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/></p:blipFill><p:spPr><a:xfrm><a:off x="${e(500)}" y="${e(44)}"/><a:ext cx="${e(120)}" cy="${e(80)}"/></a:xfrm></p:spPr></p:pic><p:pic><p:nvPicPr><p:cNvPr id="4" name="Remote"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId3"/></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="10" cy="10"/></a:xfrm></p:spPr></p:pic><p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="5" name="Chart"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr></p:graphicFrame></p:spTree></p:cSld></p:sld>`),
    'ppt/slides/_rels/slide1.xml.rels': strToU8(rels(rel('rId1', 'notesSlide', '../notesSlides/notesSlide1.xml') + rel('rId2', 'image', '../media/image1.png') + rel('rId3', 'image', 'https://example.com/x.png', true))),
    'ppt/slides/slide2.xml': strToU8(`${HEAD}<p:sld ${NS}><p:cSld><p:spTree><p:grpSp><p:nvGrpSpPr><p:cNvPr id="2" name="G"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="${e(100)}" y="${e(200)}"/><a:ext cx="${e(300)}" cy="${e(100)}"/><a:chOff x="0" y="0"/><a:chExt cx="${e(300)}" cy="${e(100)}"/></a:xfrm></p:grpSpPr><p:sp><p:nvSpPr><p:cNvPr id="3" name="In"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${e(10)}" y="${e(20)}"/><a:ext cx="${e(200)}" cy="${e(40)}"/></a:xfrm></p:spPr><p:txBody><a:p><a:r><a:rPr sz="1800"/><a:t>Inside group</a:t></a:r></a:p></p:txBody></p:sp></p:grpSp></p:spTree></p:cSld></p:sld>`),
    'ppt/notesSlides/notesSlide1.xml': strToU8(`${HEAD}<p:notes ${NS}><p:cSld><p:spTree><p:sp><p:nvSpPr><p:cNvPr id="2" name="Img"/><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes"/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>Say hello</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:notes>`),
    'ppt/media/image1.png': PNG, ...extra,
  });
}
function store() {
  const saved = new Map<string, { bytes: Uint8Array; mime: string }>();
  return { ctx: { asset: async (url: string) => saved.get(url) ?? null, saveAsset: async (bytes: Uint8Array, mime: string) => { const url = `/api/assets/a_${saved.size + 1}`; saved.set(url, { bytes, mime }); return url; } } };
}
const near = (a: number, b: number) => Math.abs(a - b) <= 1;

describe('a PowerPoint file as a deck', () => {
  it('is listed as a slides import', () => { expect(slidesKit.imports!.map(i => i.ext)).toEqual(['pptx']); });

  it('keeps text, runs, pictures, places, notes and grouped text, and counts skipped parts', async () => {
    const { ctx } = store(), doc = new Y.Doc(), bytes = fixture();
    expect(bytes.byteLength).toBeLessThan(50 * 1024);
    expect(await fromPptx(bytes, doc, ctx)).toEqual({ skipped: 2, kinds: { picture: 1, chart: 1 } });
    const slides = getSlides(doc), title = slides[0]!.parts.find(p => p.kind === 'text')!, pic = slides[0]!.parts.filter(p => p.kind === 'image');
    expect(slides).toHaveLength(2); expect(slides[0]!.notes).toBe('Say hello');
    expect(title).toMatchObject({ text: '**Hello** *world*', size: 28, color: '#C00000' });
    expect(near(title.x, 56) && near(title.y, 44) && near(title.w, 400) && near(title.h, 80) && pic.length === 1 && pic[0]!.alt === 'A dot' && near(pic[0]!.x, 500)).toBe(true);
    expect(slides[1]!.parts[0]).toMatchObject({ text: 'Inside group' }); expect(near(slides[1]!.parts[0]!.x, 110) && near(slides[1]!.parts[0]!.y, 220)).toBe(true);
  });

  it('scales places to the 960 by 540 page', async () => {
    const doc = new Y.Doc(); await fromPptx(fixture(6096000, 3429000), doc, store().ctx);
    const title = getSlides(doc)[0]!.parts.find(p => p.kind === 'text')!;
    expect(near(title.x, 112) && near(title.y, 88) && near(title.w, 800) && near(title.h, 160)).toBe(true);
  });

  it('round-trips slide count, text, pictures and places within 1 point', async () => {
    const mem = store(), doc = new Y.Doc(); await fromPptx(fixture(), doc, mem.ctx);
    const again = new Y.Doc(); await fromPptx(await toPptx(doc, mem.ctx), again, mem.ctx);
    const a = getSlides(doc), b = getSlides(again);
    expect(b).toHaveLength(a.length); expect(b[0]!.notes).toBe('Say hello');
    expect(b.map(s => s.parts.filter(p => p.kind === 'text').map(p => p.text?.replace(/\*/g, '')))).toEqual(a.map(s => s.parts.filter(p => p.kind === 'text').map(p => p.text?.replace(/\*/g, ''))));
    expect(b.map(s => s.parts.filter(p => p.kind === 'image').length)).toEqual([1, 0]);
    for (let i = 0; i < a.length; i++) for (let j = 0; j < a[i]!.parts.length; j++) { const p = a[i]!.parts[j]!, q = b[i]!.parts[j]!; expect(near(p.x, q.x) && near(p.y, q.y) && near(p.w, q.w) && near(p.h, q.h)).toBe(true); }
  });

  it('counts AlternateContent as skipped', async () => {
    const bytes = zipSync({ 'ppt/presentation.xml': strToU8(`${HEAD}<p:presentation ${NS}><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>`), 'ppt/_rels/presentation.xml.rels': strToU8(rels(rel('rId1', 'slide', 'slides/slide1.xml'))), 'ppt/slides/slide1.xml': strToU8(`${HEAD}<p:sld ${NS} xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><p:cSld><p:spTree><p:sp><p:nvSpPr><p:cNvPr id="2" name="T"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="100" cy="100"/></a:xfrm></p:spPr><p:txBody><a:p><a:r><a:t>Kept</a:t></a:r></a:p></p:txBody></p:sp><mc:AlternateContent><mc:Fallback/></mc:AlternateContent></p:spTree></p:cSld></p:sld>`) });
    const doc = new Y.Doc(); expect(await fromPptx(bytes, doc, store().ctx)).toEqual({ skipped: 1, kinds: { other: 1 } }); expect(getSlides(doc)[0]!.parts.map(p => p.text)).toEqual(['Kept']);
  });

  it('inherits placeholder size, bold and colour, layout bullets, cropped pictures and tables', async () => {
    const crop = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAIAAADwyuo0AAAACXBIWXMAAAABAAAAAQBPJcTWAAAAEElEQVR4nGP4y8AARwzIHABuygfpbgaHdgAAAABJRU5ErkJggg==', 'base64'));
    const bytes = zipSync({
      'ppt/presentation.xml': strToU8(`${HEAD}<p:presentation ${NS}><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`),
      'ppt/_rels/presentation.xml.rels': strToU8(rels(rel('rId1', 'slide', 'slides/slide1.xml') + rel('rId2', 'slideMaster', 'slideMasters/slideMaster1.xml'))),
      'ppt/slides/slide1.xml': strToU8(`${HEAD}<p:sld ${NS}><p:cSld><p:spTree>
        <p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>Inherit me</a:t></a:r></a:p></p:txBody></p:sp>
        <p:sp><p:nvSpPr><p:cNvPr id="3" name="Body"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>First point</a:t></a:r></a:p></p:txBody></p:sp>
        <p:pic><p:nvPicPr><p:cNvPr id="4" name="Crop" descr="Cut"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:srcRect l="50000"/></p:blipFill><p:spPr><a:xfrm><a:off x="${e(40)}" y="${e(300)}"/><a:ext cx="${e(80)}" cy="${e(40)}"/></a:xfrm></p:spPr></p:pic>
        <p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="5" name="Table"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${e(200)}" y="${e(300)}"/><a:ext cx="${e(240)}" cy="${e(80)}"/></a:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1"/><a:tblGrid><a:gridCol w="100"/><a:gridCol w="100"/></a:tblGrid><a:tr h="20"><a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>Item</a:t></a:r></a:p></a:txBody></a:tc><a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>Price</a:t></a:r></a:p></a:txBody></a:tc></a:tr><a:tr h="20"><a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>Tea</a:t></a:r></a:p></a:txBody></a:tc><a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>4</a:t></a:r></a:p></a:txBody></a:tc></a:tr></a:tbl></a:graphicData></a:graphic></p:graphicFrame>
      </p:spTree></p:cSld></p:sld>`),
      'ppt/slides/_rels/slide1.xml.rels': strToU8(rels(rel('rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml') + rel('rId2', 'image', '../media/crop.png'))),
      'ppt/slideLayouts/slideLayout1.xml': strToU8(`${HEAD}<p:sldLayout ${NS}><p:cSld><p:spTree>
        <p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="${e(56)}" y="${e(44)}"/><a:ext cx="${e(400)}" cy="${e(80)}"/></a:xfrm></p:spPr><p:txBody><a:lstStyle><a:lvl1pPr><a:defRPr sz="4400" b="1"><a:solidFill><a:srgbClr val="C00000"/></a:solidFill></a:defRPr></a:lvl1pPr></a:lstStyle></p:txBody></p:sp>
        <p:sp><p:nvSpPr><p:cNvPr id="3" name="Body"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="${e(56)}" y="${e(140)}"/><a:ext cx="${e(400)}" cy="${e(120)}"/></a:xfrm></p:spPr><p:txBody><a:lstStyle><a:lvl1pPr><a:buChar char="•"/><a:defRPr sz="2000"/></a:lvl1pPr></a:lstStyle></p:txBody></p:sp>
      </p:spTree></p:cSld></p:sldLayout>`),
      'ppt/slideLayouts/_rels/slideLayout1.xml.rels': strToU8(rels(rel('rId1', 'slideMaster', '../slideMasters/slideMaster1.xml'))),
      'ppt/slideMasters/slideMaster1.xml': strToU8(`${HEAD}<p:sldMaster ${NS}><p:cSld><p:spTree></p:spTree></p:cSld><p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr sz="3200"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:buChar char="•"/><a:defRPr sz="1800"/></a:lvl1pPr></p:bodyStyle></p:txStyles></p:sldMaster>`),
      'ppt/media/crop.png': crop,
    });
    const mem = store(), doc = new Y.Doc();
    expect(await fromPptx(bytes, doc, mem.ctx)).toEqual({ skipped: 0, kinds: {} });
    const slide = getSlides(doc)[0]!, title = slide.parts.find(p => p.text === 'Inherit me')!, body = slide.parts.find(p => p.kind === 'text' && p.text !== 'Inherit me')!, pic = slide.parts.find(p => p.kind === 'image')!, table = slide.parts.find(p => p.kind === 'table')!;
    expect(title).toMatchObject({ size: 44, bold: true, color: '#C00000' });
    expect(near(title.x, 56) && near(title.y, 44)).toBe(true);
    expect(body.text).toBe('- First point'); expect(body.size).toBe(20);
    expect(pic.alt).toBe('Cut'); expect(pic.fit).toBe('contain');
    const stored = await mem.ctx.asset(pic.url!); expect(pictureSize(stored!.bytes)).toEqual({ ext: 'png', w: 2, h: 2 });
    expect(table.rows).toEqual([['Item', 'Price'], ['Tea', '4']]); expect(table.header).toBe(true);
    expect(near(table.x, 200) && near(table.y, 300) && near(table.w, 240) && near(table.h, 80)).toBe(true);
    const again = new Y.Doc(); await fromPptx(await toPptx(doc, mem.ctx), again, mem.ctx);
    const back = getSlides(again)[0]!, t2 = back.parts.find(p => p.kind === 'table')!;
    expect(t2.rows).toEqual([['Item', 'Price'], ['Tea', '4']]); expect(back.parts.filter(p => p.kind === 'image')).toHaveLength(1);
    expect(near(t2.x, table.x) && near(t2.y, table.y) && near(t2.w, table.w) && near(t2.h, table.h)).toBe(true);
  });

  it('keeps 12 rows and 8 columns of a big table and counts the cut', async () => {
    const cells = (n: number, m: number) => Array.from({ length: n }, (_, r) => `<a:tr h="20">${Array.from({ length: m }, (_, c) => `<a:tc><a:txBody><a:p><a:r><a:t>R${r}C${c}</a:t></a:r></a:p></a:txBody></a:tc>`).join('')}</a:tr>`).join('');
    const bytes = zipSync({
      'ppt/presentation.xml': strToU8(`${HEAD}<p:presentation ${NS}><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>`),
      'ppt/_rels/presentation.xml.rels': strToU8(rels(rel('rId1', 'slide', 'slides/slide1.xml'))),
      'ppt/slides/slide1.xml': strToU8(`${HEAD}<p:sld ${NS}><p:cSld><p:spTree><p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="2" name="T"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="0" y="0"/><a:ext cx="${e(400)}" cy="${e(200)}"/></a:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr/>${cells(13, 9)}</a:tbl></a:graphicData></a:graphic></p:graphicFrame></p:spTree></p:cSld></p:sld>`),
    });
    const doc = new Y.Doc();
    expect(await fromPptx(bytes, doc, store().ctx)).toEqual({ skipped: 1, kinds: { table: 1 } });
    const table = getSlides(doc)[0]!.parts.find(p => p.kind === 'table')!;
    expect(table.rows).toHaveLength(12); expect(table.rows![0]).toHaveLength(8); expect(table.rows![0]![0]).toBe('R0C0'); expect(table.rows![11]![7]).toBe('R11C7');
  });

  it('reads python-pptx master styles, tint, body bullets and a merged table', async () => {
    const titleDoc = new Y.Doc(); await fromPptx(fixturePptx('python-title.pptx'), titleDoc, store().ctx);
    const titleSlide = getSlides(titleDoc)[0]!, title = titleSlide.parts.find(p => p.text === 'Master title')!, sub = titleSlide.parts.find(p => p.text === 'Tinted subtitle')!;
    expect(title).toMatchObject({ size: 44, color: '#000000' });
    expect(sub.color).toBe('#8B8B8B');
    const bodyDoc = new Y.Doc(); await fromPptx(fixturePptx('python-content.pptx'), bodyDoc, store().ctx);
    const bodySlide = getSlides(bodyDoc)[0]!, body = bodySlide.parts.find(p => p.kind === 'text' && p.text?.includes('Level one'))!, table = bodySlide.parts.find(p => p.kind === 'table')!;
    expect(body.text).toBe('- Level one\n  - Level two'); expect(body.size).toBe(32);
    expect(table.rows).toEqual([['H1\nH2', '', 'H3'], ['A', 'B', 'C'], ['D', 'E', 'F']]);
    expect(table.rows!.every(r => r.length === 3)).toBe(true);
  });

  it('keeps vertical merges and LibreOffice theme colours', async () => {
    const cell = (t: string, a = '') => `<a:tc${a}><a:txBody><a:p><a:r><a:t>${t}</a:t></a:r></a:p></a:txBody></a:tc>`;
    const table = async (rows: string) => { const doc = new Y.Doc(); await fromPptx(zipSync({ 'ppt/presentation.xml': strToU8(`${HEAD}<p:presentation ${NS}><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>`), 'ppt/_rels/presentation.xml.rels': strToU8(rels(rel('rId1', 'slide', 'slides/slide1.xml'))), 'ppt/slides/slide1.xml': strToU8(`${HEAD}<p:sld ${NS}><p:cSld><p:spTree><p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="2" name="T"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="0" y="0"/><a:ext cx="100" cy="100"/></a:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblGrid><a:gridCol w="1"/><a:gridCol w="1"/><a:gridCol w="1"/></a:tblGrid>${rows}</a:tbl></a:graphicData></a:graphic></p:graphicFrame></p:spTree></p:cSld></p:sld>`) }), doc, store().ctx); return getSlides(doc)[0]!.parts.find(p => p.kind === 'table')!.rows; };
    for (const [rows, want] of [[`<a:tr>${cell('R0C0', ' rowSpan="2"')}${cell('R0C1')}${cell('R0C2')}</a:tr><a:tr>${cell('', ' vMerge="1"')}${cell('R1C1')}${cell('R1C2')}</a:tr>`, [['R0C0', 'R0C1', 'R0C2'], ['', 'R1C1', 'R1C2']]], [`<a:tr>${cell('R0C0')}${cell('R0C1', ' rowSpan="2"')}${cell('R0C2')}</a:tr><a:tr>${cell('R1C0')}${cell('', ' vMerge="1"')}${cell('R1C2')}</a:tr>`, [['R0C0', 'R0C1', 'R0C2'], ['R1C0', '', 'R1C2']]], [`<a:tr>${cell('R0C0')}${cell('R0C1')}${cell('R0C2', ' rowSpan="2"')}</a:tr><a:tr>${cell('R1C0')}${cell('R1C1')}${cell('', ' vMerge="1"')}</a:tr>`, [['R0C0', 'R0C1', 'R0C2'], ['R1C0', 'R1C1', '']]], [`<a:tr>${cell('A', ' rowSpan="2" gridSpan="2"')}${cell('', ' rowSpan="2" hMerge="1"')}${cell('R0C2')}</a:tr><a:tr>${cell('', ' gridSpan="2" vMerge="1"')}${cell('', ' hMerge="1" vMerge="1"')}${cell('R1C2')}</a:tr>`, [['A', '', 'R0C2'], ['', '', 'R1C2']]], [`<a:tr>${cell('A', ' rowSpan="2" gridSpan="2"')}${cell('', ' rowSpan="2" hMerge="1"')}${cell('R0C2')}</a:tr><a:tr>${cell('', ' gridSpan="2" vMerge="1"')}${cell('', ' hMerge="1" vMerge="1"')}${cell('R1C2')}</a:tr><a:tr>${cell('R2C0')}${cell('B', ' gridSpan="2"')}${cell('', ' hMerge="1"')}</a:tr>`, [['A', '', 'R0C2'], ['', '', 'R1C2'], ['R2C0', 'B', '']]]] as const) expect(await table(rows)).toEqual(want);
    const box = (id: number, name: string, mods: string) => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="0" y="${id * 100}"/><a:ext cx="100" cy="100"/></a:xfrm></p:spPr><p:txBody><a:p><a:r><a:rPr><a:solidFill><a:schemeClr val="accent1">${mods}</a:schemeClr></a:solidFill></a:rPr><a:t>${name}</a:t></a:r></a:p></p:txBody></p:sp>`;
    const doc = new Y.Doc(); await fromPptx(zipSync({ 'ppt/presentation.xml': strToU8(`${HEAD}<p:presentation ${NS}><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>`), 'ppt/_rels/presentation.xml.rels': strToU8(rels(rel('rId1', 'slide', 'slides/slide1.xml') + rel('rId2', 'theme', 'theme/theme1.xml'))), 'ppt/theme/theme1.xml': strToU8(`${HEAD}<a:theme ${NS}><a:themeElements><a:clrScheme name="O"><a:accent1><a:srgbClr val="4F81BD"/></a:accent1></a:clrScheme></a:themeElements></a:theme>`), 'ppt/slides/slide1.xml': strToU8(`${HEAD}<p:sld ${NS}><p:cSld><p:spTree>${box(2, 'shade', '<a:shade val="50000"/>')}${box(3, 'lumMod', '<a:lumMod val="75000"/>')}${box(4, 'lumOff', '<a:lumMod val="20000"/><a:lumOff val="80000"/>')}${box(5, 'tint', '<a:tint val="75000"/>')}</p:spTree></p:cSld></p:sld>`) }), doc, store().ctx);
    expect(Object.fromEntries(getSlides(doc)[0]!.parts.map(p => [p.text, p.color]))).toMatchObject({ shade: '#3A5F8B', lumMod: '#376092', lumOff: '#DCE6F2', tint: '#97ACD0' });
  });

  it('refuses a hostile cropped PNG without hanging, and keeps the uncropped picture', async () => {
    const ihdr = new Uint8Array(13), v = new DataView(ihdr.buffer); v.setUint32(0, 20000); v.setUint32(4, 20000); ihdr[8] = 8; ihdr[9] = 2;
    const chunk = (type: string, data: Uint8Array) => { const out = new Uint8Array(12 + data.length), d = new DataView(out.buffer); d.setUint32(0, data.length); for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i); out.set(data, 8); return out; };
    const png = new Uint8Array(8 + 25 + 12 + 12); png.set([137, 80, 78, 71, 13, 10, 26, 10]); png.set(chunk('IHDR', ihdr), 8); png.set(chunk('IEND', new Uint8Array()), 33);
    expect(cropPng(png, 10000, 0, 0, 0)).toBeNull();
    const bytes = zipSync({
      'ppt/presentation.xml': strToU8(`${HEAD}<p:presentation ${NS}><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>`),
      'ppt/_rels/presentation.xml.rels': strToU8(rels(rel('rId1', 'slide', 'slides/slide1.xml'))),
      'ppt/slides/slide1.xml': strToU8(`${HEAD}<p:sld ${NS}><p:cSld><p:spTree><p:pic><p:nvPicPr><p:cNvPr id="2" name="Bomb" descr="Bomb"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:srcRect l="10000"/></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="1000000" cy="1000000"/></a:xfrm></p:spPr></p:pic></p:spTree></p:cSld></p:sld>`),
      'ppt/slides/_rels/slide1.xml.rels': strToU8(rels(rel('rId2', 'image', '../media/bomb.png'))),
      'ppt/media/bomb.png': png,
    });
    const t0 = Date.now(), doc = new Y.Doc();
    expect(await fromPptx(bytes, doc, store().ctx)).toEqual({ skipped: 1, kinds: { crop: 1 } });
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(getSlides(doc)[0]!.parts.filter(p => p.kind === 'image')).toHaveLength(1);
  });

  it('refuses empty, damaged, old, empty-deck and over-cap files, and leaves the document empty', async () => {
    const { ctx } = store(), read = (bytes: Uint8Array) => fromPptx(bytes, new Y.Doc(), ctx);
    await expect(read(new Uint8Array())).rejects.toThrow('not a PowerPoint file');
    await expect(read(strToU8('not a zip'))).rejects.toThrow('not a PowerPoint file');
    await expect(read(zipSync({ 'word/document.xml': strToU8('<w:document/>') }))).rejects.toThrow('not a PowerPoint file');
    await expect(read(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))).rejects.toThrow('password');
    await expect(read(zipSync({ 'ppt/presentation.xml': strToU8(`${HEAD}<p:presentation ${NS}><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`) }))).rejects.toThrow('no slides');
    const many: Record<string, Uint8Array> = { 'ppt/presentation.xml': strToU8('<p:presentation/>') };
    for (let i = 0; i < 2001; i++) many[`x/${i}.xml`] = strToU8('<x/>');
    await expect(read(zipSync(many))).rejects.toThrow('more than 2000 parts');
    const huge = new Uint8Array(10 * 1024 * 1024 + 1); huge.set(PNG);
    await expect(fromPptx(fixture(12192000, 6858000, { 'ppt/media/image1.png': huge }), new Y.Doc(), ctx)).rejects.toThrow('larger than 10 MB');
    const doc = new Y.Doc(); await fromPptx(strToU8('nope'), doc, ctx).catch(() => {}); expect(getSlides(doc)).toEqual([]);
  });
});
